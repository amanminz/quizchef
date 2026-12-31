import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { currentPath, renderApp } from "@/test/testUtils";

describe("routing", () => {
  it("renders the home page at /", async () => {
    renderApp("/");
    expect(
      await screen.findByRole("heading", { name: "BELC Family Quiz Platform" })
    ).toBeInTheDocument();
    expect(screen.getByText(/join a game/i)).toBeInTheDocument();
  });

  it("renders the not-found page for unknown routes", async () => {
    renderApp("/definitely-not-a-route");
    expect(await screen.findByText("404")).toBeInTheDocument();
  });

  it("redirects unauthenticated visitors from the dashboard to login", async () => {
    renderApp("/dashboard");
    expect(await screen.findByRole("heading", { name: /sign in/i })).toBeInTheDocument();
    expect(currentPath()).toBe("/login");
  });

  it("keeps public play reachable without authentication", async () => {
    renderApp("/play");
    expect(await screen.findByRole("heading", { name: /join a game/i })).toBeInTheDocument();
  });

  it("keeps a public play-by-pin route reachable without authentication", async () => {
    renderApp("/play/042317");
    expect(await screen.findByLabelText(/your name/i)).toBeInTheDocument();
  });

  it.each([
    "/profile",
    "/profile/host-access",
    "/quizzes",
    "/quizzes/new",
    "/quizzes/some-id",
    "/quizzes/some-id/questions",
    "/quizzes/some-id/review",
    "/sessions",
    "/sessions/new",
    "/sessions/some-id",
    "/sessions/some-id/lobby",
    "/sessions/some-id/play"
  ])("redirects unauthenticated visitors from %s to login", async (route) => {
    renderApp(route);
    expect(await screen.findByRole("heading", { name: /sign in/i })).toBeInTheDocument();
    expect(currentPath()).toBe("/login");
  });
});

describe("base path", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    window.history.replaceState(null, "", "/");
  });

  // The real browser router, not the memory router above: the basename is
  // applied where the module creates it.
  async function routerFor(baseUrl: string, path: string) {
    vi.resetModules();
    vi.stubEnv("BASE_URL", baseUrl);
    window.history.replaceState(null, "", path);
    return (await import("@/app/Router")).router;
  }

  it("serves routes from the root by default", async () => {
    const router = await routerFor("/", "/play/042317");
    expect(router.state.matches.at(-1)?.params).toEqual({ pin: "042317" });
    expect(router.basename).toBe("/");
  });

  it("serves the same routes under a path, including a refreshed deep link", async () => {
    const router = await routerFor("/quiz/", "/quiz/play/042317");
    expect(router.state.matches.at(-1)?.params).toEqual({ pin: "042317" });
    expect(router.basename).toBe("/quiz");
  });

  it("matches the landing page without a trailing slash", async () => {
    const router = await routerFor("/quiz/", "/quiz");
    expect(router.state.matches.at(-1)?.route.path).toBe("/");
  });
});
