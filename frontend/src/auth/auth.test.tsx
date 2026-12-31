import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { useAuthStore } from "@/auth/authStore";
import { publicQueryMeta } from "@/auth/publicQuery";
import { apiError, testIdentity } from "@/test/handlers";
import { server } from "@/test/server";
import { currentPath, renderApp } from "@/test/testUtils";

async function signIn(email: string, password: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Email"), email);
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: /sign in/i }));
  return user;
}

describe("authentication", () => {
  it("logs in, stores the token, and lands on the dashboard with the current user", async () => {
    renderApp("/login");

    await signIn(testIdentity.email, testIdentity.password);

    expect(await screen.findByText("Test Host")).toBeInTheDocument();
    expect(currentPath()).toBe("/dashboard");
    expect(useAuthStore.getState().token).toBe(testIdentity.token);
    // The default test identity is a host — the hosting workflow renders.
    expect(screen.getByText(/host a session/i)).toBeInTheDocument();
  });

  it("shows the backend's error message for a rejected login and stores nothing", async () => {
    renderApp("/login");

    await signIn(testIdentity.email, "WrongPassword123");

    expect(await screen.findByRole("alert")).toHaveTextContent(/invalid email or password/i);
    expect(useAuthStore.getState().token).toBeNull();
  });

  it("returns the visitor to the page they were headed for after login", async () => {
    renderApp("/quizzes");
    expect(await screen.findByRole("heading", { name: /sign in/i })).toBeInTheDocument();

    await signIn(testIdentity.email, testIdentity.password);

    expect(await screen.findByRole("heading", { name: "Quizzes" })).toBeInTheDocument();
    expect(currentPath()).toBe("/quizzes");
  });

  it("treats a rejected token as an expired session: clears auth and returns to login", async () => {
    useAuthStore.setState({ token: "a-revoked-token" });
    renderApp("/dashboard");

    expect(await screen.findByText(/session has expired/i)).toBeInTheDocument();
    expect(currentPath()).toBe("/login");
    expect(useAuthStore.getState().token).toBeNull();
  });

  it("logs out from the dashboard back to the public area", async () => {
    useAuthStore.setState({ token: testIdentity.token });
    renderApp("/dashboard");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /log out/i }));

    expect(await screen.findByRole("heading", { name: /sign in/i })).toBeInTheDocument();
    expect(currentPath()).toBe("/login");
    expect(useAuthStore.getState().token).toBeNull();
  });

  it.each(["a-still-valid-token", "an-expired-token"])(
    "opens the login page, with no error, while %s is stored",
    async (token) => {
      useAuthStore.setState({ token });
      renderApp("/login");

      expect(await screen.findByLabelText("Email")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.queryByText(/expired/i)).not.toBeInTheDocument();
    }
  );

  it("signs in over an expired stored token and replaces it everywhere", async () => {
    // The server as it was when this broke: it refuses a login that carries
    // a stale token, whatever the credentials.
    server.use(
      http.post("/api/v1/auth/login", ({ request }) =>
        request.headers.has("Authorization")
          ? HttpResponse.json(apiError("AUTH_TOKEN_EXPIRED", "Token has expired"), { status: 401 })
          : undefined
      )
    );
    useAuthStore.setState({ token: "an-expired-token" });
    renderApp("/login");

    await signIn(testIdentity.email, testIdentity.password);

    expect(await screen.findByText("Test Host")).toBeInTheDocument();
    expect(useAuthStore.getState().token).toBe(testIdentity.token);
    expect(localStorage.getItem("quizchef.auth.v1")).toContain(testIdentity.token);
    expect(localStorage.getItem("quizchef.auth.v1")).not.toContain("an-expired-token");
  });

  it("shows the expiry notice once, then only the outcome of the new attempt", async () => {
    useAuthStore.setState({ token: "an-expired-token" });
    renderApp("/quizzes?search=psalms");
    const notice = "Your previous session has expired. Please sign in again.";
    expect(await screen.findByText(notice)).toBeInTheDocument();

    const user = await signIn(testIdentity.email, "WrongPassword123");
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password.");
    expect(screen.queryByText(notice)).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText("Password"));
    await user.type(screen.getByLabelText("Password"), testIdentity.password);
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByRole("heading", { name: "Quizzes" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(useAuthStore.getState().sessionExpired).toBe(false);
  });

  it("drops what was cached for the previous user but not public session data", async () => {
    useAuthStore.setState({ token: "somebody-else" });
    const { queryClient } = renderApp("/login");
    queryClient.setQueryData(["quizzes", "detail", "theirs"], { title: "Private" });
    await queryClient.fetchQuery({
      queryKey: ["sessions", "detail", "s1"],
      queryFn: () => ({ state: "LOBBY" }),
      meta: publicQueryMeta
    });

    await signIn(testIdentity.email, testIdentity.password);

    expect(await screen.findByText("Test Host")).toBeInTheDocument();
    expect(queryClient.getQueryData(["quizzes", "detail", "theirs"])).toBeUndefined();
    expect(queryClient.getQueryData(["sessions", "detail", "s1"])).toEqual({ state: "LOBBY" });
  });

  it("adopts the token another tab signed in with", async () => {
    useAuthStore.setState({ token: "revoked-by-the-other-tab" });
    renderApp("/login");
    const newValue = JSON.stringify({ state: { token: testIdentity.token }, version: 0 });
    localStorage.setItem("quizchef.auth.v1", newValue);

    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "quizchef.auth.v1", newValue }));
    });
    // The old token's rejection, arriving late, finds nothing to end.
    act(() => useAuthStore.getState().expireSession("revoked-by-the-other-tab"));

    expect(useAuthStore.getState().token).toBe(testIdentity.token);
    expect(localStorage.getItem("quizchef.auth.v1")).toContain(testIdentity.token);
  });

  it.each(["/", "/register", "/play", "/play/042317"])(
    "keeps the public page %s reachable with an expired token",
    async (path) => {
      useAuthStore.setState({ token: "an-expired-token" });
      renderApp(path);

      expect(
        await screen.findByRole("heading", {
          name: /^(BELC Family Quiz Platform|Create your account|Join a game)$/
        })
      ).toBeInTheDocument();
      expect(currentPath()).toBe(path);
    }
  );
});
