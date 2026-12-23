// DEV ONLY. Checks the /api dev proxy of ADR-007 by really running `bun run dev`.
// Run (in client/):  bun run proxy:verify      Stop your own dev server first: Vite allows one.
//
//   1-3  use the stub (scripts/dev/proxy-stub.ts); this script starts it.
//   4    needs the REAL API already running:  cd server && bun run dev
//        This script never starts it. Without it, check 4 is reported as skipped.
//
// Exit code: 0 = all four passed, 1 = a check failed, 2 = 1-3 passed but 4 was skipped.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { QUESTION_COUNT } from "../../features/assessment/hooks/question-order.ts";
import { QuestionsResponse } from "../../features/assessment/schemas/list-questions.schema.ts";

const CLIENT_DIR = fileURLToPath(new URL("../..", import.meta.url));
const STUB_URL = "http://127.0.0.1:8799";
const API_URL = "http://127.0.0.1:8787"; // the default target of next.config.ts

const children: ChildProcess[] = [];
const failed: string[] = [];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function stop(child: ChildProcess) {
  if (child.pid === undefined || child.exitCode !== null) return;
  try {
    // `bun run` starts a child of its own, so stop the whole tree.
    if (process.platform === "win32") {
      execFileSync("taskkill", ["/T", "/F", "/PID", String(child.pid)], { stdio: "ignore" });
    } else {
      process.kill(-child.pid, "SIGTERM");
    }
  } catch {
    // already gone
  }
}

/** Starts `bun run <script>` and resolves with the first match of `ready` in its output. */
async function start(script: string, env: Record<string, string>, ready: RegExp) {
  const child = spawn("bun", ["run", script], {
    cwd: CLIENT_DIR,
    env: { ...process.env, ...env, NO_COLOR: "1" },
    detached: process.platform !== "win32",
  });
  children.push(child);
  let out = "";
  const take = (data: Buffer) => {
    out += data.toString().replace(/\x1b\[[0-9;]*m/g, "");
  };
  child.stdout.on("data", take);
  child.stderr.on("data", take);
  for (let waited = 0; waited < 90_000 && child.exitCode === null; waited += 250) {
    const match = out.match(ready);
    if (match) return { child, match };
    await sleep(250);
  }
  throw new Error(`"bun run ${script}" did not become ready:\n${out}`);
}

async function startDev(target: string) {
  const { child, match } = await start(
    "dev",
    { API_PROXY_TARGET: target },
    /Local:\s+(http:\/\/localhost:\d+)/,
  );
  return { child, base: match[1]! };
}

function check(name: string, ok: boolean, got: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${JSON.stringify(got)}`);
  if (!ok) failed.push(name);
}

const request = (url: string, init: RequestInit = {}) =>
  fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(60_000) });

async function stubChecks() {
  const stub = await start("proxy-stub", { STUB_PORT: new URL(STUB_URL).port }, /proxy stub on/);
  const dev = await startDev(STUB_URL);

  const echo = await request(`${dev.base}/api/_stub/echo`, {
    headers: { origin: dev.base, cookie: "a=1; b=two" },
  });
  const seen = await echo.text();
  check(
    "1 Origin and Cookie reach the target",
    seen === JSON.stringify({ origin: dev.base, cookie: "a=1; b=two" }),
    seen,
  );

  const cookies = (await request(`${dev.base}/api/_stub/cookie`)).headers.getSetCookie();
  check(
    "2 both Set-Cookie headers come back with every attribute",
    JSON.stringify(cookies) ===
      JSON.stringify([
        "stub_session=abc123; Path=/; Max-Age=3600; HttpOnly; SameSite=Lax",
        "stub_theme=dark; Path=/; SameSite=Lax",
      ]),
    cookies,
  );

  const redirect = await request(`${dev.base}/api/_stub/redirect`);
  const got = { status: redirect.status, location: redirect.headers.get("location") };
  check(
    "3 the 302 reaches the client, not followed",
    got.status === 302 && got.location === "https://example.invalid/landing",
    got,
  );

  stop(dev.child);
  stop(stub.child);
  await sleep(1500);
}

/** Returns false when there is no real API, so that check 4 could not run. */
async function realApiCheck() {
  let direct: string;
  try {
    const res = await request(`${API_URL}/api/questions`);
    direct = await res.text();
  } catch {
    console.log(
      `\nข้ามข้อ 4 (SKIPPED): ไม่มี API จริงที่ ${API_URL}\n` +
        "เปิดก่อนด้วย `cd server && bun run dev` แล้วรันใหม่ ผลรอบนี้ยังไม่ครบ 4 ข้อ",
    );
    return false;
  }
  const dev = await startDev(API_URL);
  const res = await request(`${dev.base}/api/questions`);
  const proxied = await res.text();
  let count: number | null = null;
  try {
    count = QuestionsResponse.parse(JSON.parse(proxied)).questions.length;
  } catch {
    // count stays null and the check fails
  }
  const got = { status: res.status, identical: proxied === direct, questions: count };
  check(
    "4 real API: GET /api/questions is the same through the proxy",
    got.status === 200 && got.identical && count === QUESTION_COUNT,
    got,
  );
  stop(dev.child);
  return true;
}

let exitCode = 1;
try {
  await stubChecks();
  const ranFour = await realApiCheck();
  if (failed.length > 0) {
    console.log(`\nFAILED: ${failed.join(" · ")}`);
  } else if (ranFour) {
    console.log("\nผ่านครบ 4 ข้อ");
    exitCode = 0;
  } else {
    console.log("\nผ่านข้อ 1-3 · ข้ามข้อ 4 (exit 2)");
    exitCode = 2;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
} finally {
  for (const child of children) stop(child);
}
process.exit(exitCode);
