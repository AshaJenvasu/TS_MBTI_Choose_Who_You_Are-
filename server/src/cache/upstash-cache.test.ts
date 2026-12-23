import { afterEach, describe, expect, it, vi } from "vitest";
import { createUpstashCache, type UpstashClient, upstashCacheFromConfig } from "./upstash-cache";

// T9: the Upstash adapter, without any network. Either a stub client, or the real client
// with globalThis.fetch stubbed (never a real Upstash call).

afterEach(() => {
  vi.restoreAllMocks();
});

function stubClient(stored: string | null) {
  const get = vi.fn(async () => stored);
  const set = vi.fn(async () => "OK" as const);
  return { client: { get, set } as unknown as UpstashClient, get, set };
}

describe("createUpstashCache (stub client)", () => {
  it("set passes the TTL as Redis EX seconds", async () => {
    const { client, set } = stubClient(null);
    await createUpstashCache(client).set("type-compat:v1:ENFP", "[]", 86_400);
    expect(set).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith("type-compat:v1:ENFP", "[]", { ex: 86_400 });
  });

  it("get returns the stored string as is", async () => {
    const { client, get } = stubClient('[{"otherType":"INFJ","kind":"compatible"}]');
    expect(await createUpstashCache(client).get("k")).toBe(
      '[{"otherType":"INFJ","kind":"compatible"}]',
    );
    expect(get).toHaveBeenCalledWith("k");
  });

  it("get returns null on a miss", async () => {
    const { client } = stubClient(null);
    expect(await createUpstashCache(client).get("k")).toBeNull();
  });
});

describe("upstashCacheFromConfig (real client, fetch stubbed)", () => {
  const config = { url: "https://cache.example.test", token: "test-token-not-real" };
  // The client auto-pipelines by default: POST <url>/pipeline, body = list of commands,
  // response = one { result } per command.
  const pipelineReply = (result: unknown) => Response.json([{ result }]);

  it("get returns the raw string: no automatic JSON deserialization by the client", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(pipelineReply('[{"a":1}]'));
    const value = await upstashCacheFromConfig(config).get("k");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(value).toBe('[{"a":1}]');
  });

  it("set sends SET key value EX ttl", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(pipelineReply("OK"));
    await upstashCacheFromConfig(config).set("type-compat:v1:ENFP", "[]", 86_400);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const init = fetchSpy.mock.calls[0]?.[1];
    expect(JSON.parse(String(init?.body))).toEqual([
      ["set", "type-compat:v1:ENFP", "[]", "ex", 86_400],
    ]);
  });
});
