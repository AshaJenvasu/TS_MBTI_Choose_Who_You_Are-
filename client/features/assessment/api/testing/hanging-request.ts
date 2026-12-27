import { vi } from "vitest";

/** `AbortSignal.timeout` on the faked clock: `vi.useFakeTimers()` does not move the real one. */
export function fakeTimeoutSignal(): void {
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException("timed out", "TimeoutError")), ms);
    return controller.signal;
  });
}

/** A server that takes the request and never answers: only the signal of the request can end it. */
export function hangingFetch() {
  return vi.fn(
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      }),
  );
}
