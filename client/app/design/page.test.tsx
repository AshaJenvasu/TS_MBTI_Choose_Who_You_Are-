// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// next/navigation is not installed under vitest (vinext provides it at build time).
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/shared/ui/design-screen", () => ({
  DesignScreen: () => <p>design screen</p>,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("/design route (AC5)", () => {
  it("is a 404 in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { default: DesignPage } = await import("./page");
    expect(() => render(<DesignPage />)).toThrow("NEXT_NOT_FOUND");
  });

  it("shows the design screen in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const { default: DesignPage } = await import("./page");
    expect(render(<DesignPage />).container.textContent).toBe("design screen");
  });
});
