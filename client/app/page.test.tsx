// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Home from "./page";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, prefetch: () => {} }),
  redirect: (to: string) => {
    throw new Error(`redirected to ${to}`);
  },
}));

afterEach(cleanup);

it("AC16: the first page is the door, and it stays there until the reader acts", () => {
  vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Home />
    </QueryClientProvider>,
  );
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("โรงเรียนเวทมนตร์");
  expect(screen.getByRole("button", { name: "คลายผนึก" })).toBeTruthy();
  expect(push).not.toHaveBeenCalled();
});
