import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JoinCodeCard } from "@/features/sessions/components/JoinCodeCard";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("JoinCodeCard", () => {
  it.each([
    { baseUrl: "/", path: "/play/042317" },
    { baseUrl: "/quiz/", path: "/quiz/play/042317" }
  ])("copies a join link that works when served from $baseUrl", async ({ baseUrl, path }) => {
    vi.stubEnv("BASE_URL", baseUrl);
    const user = userEvent.setup();
    render(<JoinCodeCard sessionPin="042317" quizTitle="Easter Quiz" />);

    await user.click(screen.getByRole("button", { name: /copy join details/i }));

    await waitFor(async () =>
      expect(await navigator.clipboard.readText()).toBe(
        `Join Easter Quiz\n\nCode: 042317\n\n${window.location.origin}${path}`
      )
    );
  });
});
