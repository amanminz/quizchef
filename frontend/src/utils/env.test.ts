import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "@/utils/env";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("env.basePath", () => {
  it("is empty at the root, so existing URLs are unchanged", () => {
    expect(env.basePath).toBe("");
  });

  it("drops the trailing slash Vite adds", () => {
    vi.stubEnv("BASE_URL", "/quiz/");

    expect(env.basePath).toBe("/quiz");
  });
});

describe("env.wsUrl", () => {
  it("uses an explicit VITE_WS_URL that already names the raw transport", () => {
    vi.stubEnv("VITE_WS_URL", "wss://realtime.example.com/ws/websocket");
    vi.stubEnv("VITE_API_BASE_URL", "https://api.example.com");

    expect(env.wsUrl()).toBe("wss://realtime.example.com/ws/websocket");
  });

  it("appends the SockJS raw-transport suffix when VITE_WS_URL names the endpoint root", () => {
    vi.stubEnv("VITE_WS_URL", "wss://api.example.com/ws");

    expect(env.wsUrl()).toBe("wss://api.example.com/ws/websocket");
  });

  it("normalizes an https VITE_WS_URL to wss — a browser WebSocket accepts nothing else", () => {
    vi.stubEnv("VITE_WS_URL", "https://api.example.com/ws");

    expect(env.wsUrl()).toBe("wss://api.example.com/ws/websocket");
  });

  it("normalizes an http VITE_WS_URL to plain ws", () => {
    vi.stubEnv("VITE_WS_URL", "http://localhost:8080/ws");

    expect(env.wsUrl()).toBe("ws://localhost:8080/ws/websocket");
  });

  it("tolerates a trailing slash without doubling separators", () => {
    vi.stubEnv("VITE_WS_URL", "wss://api.example.com/ws/");

    expect(env.wsUrl()).toBe("wss://api.example.com/ws/websocket");
  });

  it("derives the realtime endpoint from the API origin when only VITE_API_BASE_URL is set", () => {
    // The split-domain production topology (RFC-008): the frontend host
    // serves static files only, so same-origin would 404 the handshake.
    vi.stubEnv("VITE_API_BASE_URL", "https://api.example.com");

    expect(env.wsUrl()).toBe("wss://api.example.com/ws/websocket");
  });

  it("resolves the production Railway variables to the deployed raw transport", () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://quizchef-backend-production.up.railway.app");

    expect(env.wsUrl()).toBe("wss://quizchef-backend-production.up.railway.app/ws/websocket");
  });

  it("keeps plain ws for an http API origin", () => {
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost:8080");

    expect(env.wsUrl()).toBe("ws://localhost:8080/ws/websocket");
  });

  it.each(["/quiz", "/quiz/"])("keeps the path when the API is served under %s", (base) => {
    vi.stubEnv("VITE_API_BASE_URL", base);

    expect(env.wsUrl()).toBe(`ws://${window.location.host}/quiz/ws/websocket`);
  });

  it("keeps the path of an absolute API URL", () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://www.example.com/quiz");

    expect(env.wsUrl()).toBe("wss://www.example.com/quiz/ws/websocket");
  });

  it("accepts a VITE_WS_URL that is only a path", () => {
    vi.stubEnv("VITE_WS_URL", "/quiz/ws");

    expect(env.wsUrl()).toBe(`ws://${window.location.host}/quiz/ws/websocket`);
  });

  it("falls back to same-origin when nothing is configured", () => {
    const scheme = window.location.protocol === "https:" ? "wss" : "ws";

    expect(env.wsUrl()).toBe(`${scheme}://${window.location.host}/ws/websocket`);
  });
});
