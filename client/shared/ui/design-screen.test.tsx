// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DesignScreen } from "./design-screen";

// Every button on /design must come from shared/ui/button. This stand-in tags what it renders,
// so a <button> written by hand in the screen (a copied class) has no tag and fails below.
vi.mock("./button", () => ({
  Button: ({
    variant,
    loading,
    children,
    ...rest
  }: {
    variant?: string;
    loading?: boolean;
    children?: React.ReactNode;
  } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button
      {...rest}
      data-from-shared-ui={variant ?? "primary"}
      aria-busy={loading ? "true" : undefined}
    >
      {children}
    </button>
  ),
}));

afterEach(cleanup);

describe("DesignScreen", () => {
  it("builds every button from shared/ui/button, none by hand", () => {
    render(<DesignScreen />);
    const buttons = screen.getAllByRole("button");
    expect(buttons.length).toBeGreaterThanOrEqual(6);
    for (const button of buttons) {
      expect(button.getAttribute("data-from-shared-ui")).toBeTruthy();
    }
  });

  it.each(["primary", "secondary"])("shows the %s variant in default, disabled and loading", (variant) => {
    render(<DesignScreen />);
    const section = within(screen.getByRole("region", { name: variant }));
    const buttons = section.getAllByRole("button") as HTMLButtonElement[];
    expect(buttons.every((b) => b.getAttribute("data-from-shared-ui") === variant)).toBe(true);
    expect(buttons.some((b) => !b.disabled && b.getAttribute("aria-busy") !== "true")).toBe(true);
    expect(buttons.some((b) => b.disabled)).toBe(true);
    expect(buttons.some((b) => b.getAttribute("aria-busy") === "true")).toBe(true);
  });

  it("tells how to see hover, pressed and focus (they need a pointer or the keyboard)", () => {
    render(<DesignScreen />);
    const text = document.body.textContent ?? "";
    expect(text).toMatch(/hover/i);
    expect(text).toMatch(/pressed/i);
    expect(text).toMatch(/focus/i);
  });
});
