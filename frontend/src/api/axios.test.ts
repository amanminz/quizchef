import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { isApiClientError } from "@/api/apiError";
import { apiClient } from "@/api/axios";
import { identityApi } from "@/api/identityApi";
import { useAuthStore } from "@/auth/authStore";
import { apiError } from "@/test/handlers";
import { server } from "@/test/server";

describe("api client", () => {
  it("injects the bearer token from the auth store", async () => {
    useAuthStore.setState({ token: "jwt-123" });
    let seenAuthorization: string | null = null;
    server.use(
      http.get("/api/v1/probe", ({ request }) => {
        seenAuthorization = request.headers.get("Authorization");
        return HttpResponse.json({});
      })
    );

    await apiClient.get("/api/v1/probe");

    expect(seenAuthorization).toBe("Bearer jwt-123");
  });

  it("sends no Authorization header when unauthenticated", async () => {
    let seenAuthorization: string | null = "unset";
    server.use(
      http.get("/api/v1/probe", ({ request }) => {
        seenAuthorization = request.headers.get("Authorization");
        return HttpResponse.json({});
      })
    );

    await apiClient.get("/api/v1/probe");

    expect(seenAuthorization).toBeNull();
  });

  it("maps a backend ApiError body onto ApiClientError", async () => {
    server.use(
      http.post("/api/v1/probe", () =>
        HttpResponse.json(
          {
            ...apiError("quiz.content.locked", "Published quizzes cannot change content"),
            fieldErrors: [{ field: "title", message: "must not be blank" }]
          },
          { status: 409 }
        )
      )
    );

    const failure = await apiClient.post("/api/v1/probe").catch((error: unknown) => error);

    expect(isApiClientError(failure)).toBe(true);
    if (isApiClientError(failure)) {
      expect(failure.code).toBe("quiz.content.locked");
      expect(failure.status).toBe(409);
      expect(failure.fieldErrors).toEqual([{ field: "title", message: "must not be blank" }]);
    }
  });

  it.each(["AUTH_TOKEN_EXPIRED", "identity.token.invalid", "identity.session.revoked"])(
    "expires the local session when the backend rejects the token with %s",
    async (code) => {
      useAuthStore.setState({ token: "stale-token" });
      server.use(
        http.get("/api/v1/probe", () =>
          HttpResponse.json(apiError(code, "raw backend text"), { status: 401 })
        )
      );

      const failure = await apiClient.get("/api/v1/probe").catch((error: unknown) => error);

      expect(useAuthStore.getState()).toMatchObject({ token: null, sessionExpired: true });
      expect(isApiClientError(failure) && failure.message).toBe(
        "Your previous session has expired. Please sign in again."
      );
    }
  );

  it.each([
    ["validation failure", 400, "validation.failed"],
    ["wrong credentials", 401, "AUTH_INVALID_CREDENTIALS"],
    ["forbidden", 403, "auth.permission.denied"],
    ["server error", 500, "internal.error"]
  ])("keeps the session on an unrelated error: %s", async (_name, status, code) => {
    useAuthStore.setState({ token: "good-token" });
    server.use(http.get("/api/v1/probe", () => HttpResponse.json(apiError(code, "x"), { status })));

    await apiClient.get("/api/v1/probe").catch(() => undefined);

    expect(useAuthStore.getState()).toMatchObject({ token: "good-token", sessionExpired: false });
  });

  it("keeps the session on a network failure", async () => {
    useAuthStore.setState({ token: "good-token" });
    server.use(http.get("/api/v1/probe", () => HttpResponse.error()));

    await apiClient.get("/api/v1/probe").catch(() => undefined);

    expect(useAuthStore.getState().token).toBe("good-token");
  });

  it("does not let a delayed 401 for an old token end the session that replaced it", async () => {
    useAuthStore.setState({ token: "old-token" });
    let arrived = () => {};
    let release = () => {};
    const requestArrived = new Promise<void>((resolve) => (arrived = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http.get("/api/v1/probe", async () => {
        arrived();
        await released;
        return HttpResponse.json(apiError("AUTH_TOKEN_EXPIRED", "x"), { status: 401 });
      })
    );

    const pending = apiClient.get("/api/v1/probe").catch(() => undefined);
    await requestArrived;
    useAuthStore.getState().signIn("new-token");
    release();
    await pending;

    expect(useAuthStore.getState()).toMatchObject({ token: "new-token", sessionExpired: false });
  });

  it.each([
    ["login", () => identityApi.login({ email: "a@example.com", password: "x" })],
    [
      "register",
      () => identityApi.register({ email: "a@example.com", password: "x", displayName: "A" })
    ]
  ])("never attaches a stored token to %s", async (path, send) => {
    useAuthStore.setState({ token: "expired-token" });
    let seenAuthorization: string | null = "unset";
    server.use(
      http.post(`/api/v1/auth/${path}`, ({ request }) => {
        seenAuthorization = request.headers.get("Authorization");
        return HttpResponse.json({});
      })
    );

    await send();

    expect(seenAuthorization).toBeNull();
  });

  it("maps a 429 response's Retry-After header onto retryAfterSeconds", async () => {
    server.use(
      http.post("/api/v1/probe", () =>
        HttpResponse.json(apiError("rate-limit.exceeded", "Too many requests. Please try again later."), {
          status: 429,
          headers: { "Retry-After": "42" }
        })
      )
    );

    const failure = await apiClient.post("/api/v1/probe").catch((error: unknown) => error);

    expect(isApiClientError(failure)).toBe(true);
    if (isApiClientError(failure)) {
      expect(failure.status).toBe(429);
      expect(failure.retryAfterSeconds).toBe(42);
    }
  });

  it("leaves retryAfterSeconds null when there is no Retry-After header", async () => {
    server.use(
      http.post("/api/v1/probe", () =>
        HttpResponse.json(apiError("quiz.not-found", "Quiz not found"), { status: 404 })
      )
    );

    const failure = await apiClient.post("/api/v1/probe").catch((error: unknown) => error);

    expect(isApiClientError(failure)).toBe(true);
    if (isApiClientError(failure)) {
      expect(failure.retryAfterSeconds).toBeNull();
    }
  });

  it("maps a connection failure to a network error code", async () => {
    server.use(http.get("/api/v1/probe", () => HttpResponse.error()));

    const failure = await apiClient.get("/api/v1/probe").catch((error: unknown) => error);

    expect(isApiClientError(failure)).toBe(true);
    if (isApiClientError(failure)) {
      expect(failure.code).toBe("network.unavailable");
      expect(failure.status).toBeNull();
    }
  });
});
