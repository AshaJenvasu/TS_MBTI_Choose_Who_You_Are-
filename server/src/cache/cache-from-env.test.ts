import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheFromEnv } from "./cache-from-env";

// T7: the cache switch. Fake values only; nothing here may reach the network.
const URL_VALUE = "https://fake-cache-url.example.test";
const TOKEN_VALUE = "fake-token-value-0123456789";

let fetchSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  fetchSpy = vi.spyOn(globalThis, "fetch");
});
afterEach(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe("cacheFromEnv", () => {
  it("neither variable set → no cache, no warning", () => {
    const warn = vi.fn();
    expect(cacheFromEnv({}, warn)).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });

  it("both set but empty → no cache, no warning (empty counts as not set)", () => {
    const warn = vi.fn();
    const env = { UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "" };
    expect(cacheFromEnv(env, warn)).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ["URL only", { UPSTASH_REDIS_REST_URL: URL_VALUE }, "UPSTASH_REDIS_REST_TOKEN"],
    ["TOKEN only", { UPSTASH_REDIS_REST_TOKEN: TOKEN_VALUE }, "UPSTASH_REDIS_REST_URL"],
  ])(
    "%s → no cache, one warning that names the missing variable and no value",
    (_, env, missing) => {
      const warn = vi.fn();
      expect(cacheFromEnv(env, warn)).toBeUndefined();
      expect(warn).toHaveBeenCalledTimes(1);
      const message = String(warn.mock.calls[0]?.[0]);
      expect(message).toContain(missing);
      expect(message).not.toContain(URL_VALUE);
      expect(message).not.toContain(TOKEN_VALUE);
    },
  );

  it("both set → a cache, no warning (and no network call to build it)", () => {
    const warn = vi.fn();
    const consoleWarn = vi.spyOn(console, "warn");
    const cache = cacheFromEnv(
      { UPSTASH_REDIS_REST_URL: URL_VALUE, UPSTASH_REDIS_REST_TOKEN: TOKEN_VALUE },
      warn,
    );
    expect(cache).toBeDefined();
    expect(typeof cache?.get).toBe("function");
    expect(typeof cache?.set).toBe("function");
    expect(warn).not.toHaveBeenCalled();
    expect(consoleWarn).not.toHaveBeenCalled();
  });
});
