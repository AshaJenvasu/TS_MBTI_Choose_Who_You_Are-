// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "./button";

afterEach(cleanup);

describe("Button", () => {
  it("does not submit a form unless asked (type defaults to button)", () => {
    render(<Button>ส่ง</Button>);
    expect(screen.getByRole("button", { name: "ส่ง" }).getAttribute("type")).toBe("button");
  });

  it("calls onClick", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>ส่ง</Button>);
    fireEvent.click(screen.getByRole("button", { name: "ส่ง" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("does not call onClick when disabled", () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        ส่ง
      </Button>,
    );
    fireEvent.click(screen.getByRole("button", { name: "ส่ง" }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("is busy and does not call onClick while loading, and keeps its text", () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        กำลังส่ง
      </Button>,
    );
    const button = screen.getByRole("button", { name: "กำลังส่ง" });
    expect(button.getAttribute("aria-busy")).toBe("true");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("is not busy when it is not loading", () => {
    render(<Button>ส่ง</Button>);
    expect(screen.getByRole("button").getAttribute("aria-busy")).not.toBe("true");
  });

  it("marks its variant, so the two cannot look the same", () => {
    render(
      <>
        <Button variant="primary">หลัก</Button>
        <Button variant="secondary">รอง</Button>
      </>,
    );
    expect(screen.getByRole("button", { name: "หลัก" }).className).not.toBe(
      screen.getByRole("button", { name: "รอง" }).className,
    );
  });
});
