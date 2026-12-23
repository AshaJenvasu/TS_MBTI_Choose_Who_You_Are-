// PreToolUse hook: ก่อน `git commit` ต้องรัน `verify` ให้เขียว และห้ามมี test ถูกข้ามหรือถูกโฟกัสใหม่ใน diff ที่ stage ไว้
// บล็อก (exit 2) เมื่อ: verify แดง · มี `.only` ใหม่ · มี `.skip` / `.todo` / `.fixme` ใหม่ที่ไม่มีคำว่า `reason:` บนบรรทัดเดียวกัน
// ปล่อย (exit 0) เมื่อ: ไม่ใช่ `git commit` · ยังไม่มีสคริปต์ `verify` ที่ root หรือโฟลเดอร์ย่อยชั้นเดียว (ticket วางฐานยังไม่เสร็จ)
// monorepo: ไม่มี verify ที่ root → รัน verify เฉพาะแพ็กเกจที่มีไฟล์ stage · ไฟล์นอกแพ็กเกจที่ไม่รู้จัก = รันทุกแพ็กเกจ · ตั้งความเกี่ยวข้องข้ามแพ็กเกจที่ `.claude/verify-map.json`
// เป็นตัวกันพลาด ไม่ใช่กำแพงความปลอดภัย: ไม่จับตัวห่อคำสั่ง (bash -c "git commit") เหมือน block-git-write.ts
export {};

type HookInput = { tool_input?: { command?: string }; cwd?: string };

const unquote = (t: string) => t.replace(/^["']|["']$/g, "");

// คืน true ถ้าคำสั่งมี segment ที่เป็น `git ... commit`
function hasGitCommit(command: string): boolean {
  for (const segment of command.split(/&&|\|\||;|\||\n/)) {
    const raw = segment.match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
    const tokens = raw
      .map((t) => t.replace(/&/g, ""))
      .filter((t) => t.length > 0)
      .filter((t) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(t));
    if (tokens.length === 0) continue;
    const program = (unquote(tokens[0]).split(/[\\/]/).pop() ?? "").toLowerCase().replace(/\.exe$/, "");
    if (program !== "git") continue;
    const rest = tokens.slice(1);
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === "-C" || rest[i] === "-c") {
        i++;
        continue;
      }
      if (rest[i].startsWith("-")) continue;
      if (rest[i] === "commit") return true;
      break;
    }
  }
  return false;
}

// บรรทัดที่เพิ่มใหม่ใน diff ที่ stage ไว้ และเป็นการข้าม/โฟกัส test
const SKIP_RE = /\.(skip|todo|fixme|fail)\s*\(|\b(?:it|test|describe)\.(?:skipIf|runIf)\s*\(/;
const ONLY_RE = /\.only\s*\(/;

function addedLines(diff: string): string[] {
  return diff
    .split("\n")
    .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
    .map((l) => l.slice(1));
}

function skipProblems(diff: string): string[] {
  const problems: string[] = [];
  for (const line of addedLines(diff)) {
    if (ONLY_RE.test(line)) problems.push(`.only ใหม่ (ห้ามเด็ดขาด): ${line.trim()}`);
    else if (SKIP_RE.test(line) && !/reason:/.test(line)) {
      problems.push(`skip ใหม่ไม่มี "reason:" บนบรรทัดเดียวกัน: ${line.trim()}`);
    }
  }
  return problems;
}

async function sh(cmd: string[], cwd: string): Promise<{ code: number; out: string; stdout: string }> {
  const proc = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
  const [o, e] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  const code = await proc.exited;
  return { code, out: o + e, stdout: o };
}

async function readJson<T>(path: string): Promise<T | null> {
  try {
    return (await Bun.file(path).json()) as T;
  } catch {
    return null;
  }
}

async function hasVerifyScript(dir: string): Promise<boolean> {
  const pkg = await readJson<{ scripts?: Record<string, string> }>(`${dir}/package.json`);
  return typeof pkg?.scripts?.verify === "string";
}

// monorepo: แพ็กเกจ = โฟลเดอร์ย่อยชั้นเดียวที่มี package.json พร้อมสคริปต์ verify
async function findPackages(root: string): Promise<string[]> {
  const found: string[] = [];
  for await (const file of new Bun.Glob("*/package.json").scan({ cwd: root })) {
    const dir = file.replace(/\\/g, "/").split("/")[0];
    if (dir.startsWith(".") || dir === "node_modules") continue;
    if (await hasVerifyScript(`${root}/${dir}`)) found.push(dir);
  }
  return found.sort();
}

// ไฟล์ที่ไม่กระทบ verify ของแพ็กเกจใดเลย (ขยายได้ใน .claude/verify-map.json ช่อง "safe") · ไฟล์นอกแพ็กเกจที่ไม่อยู่ในนี้ = รันทุกแพ็กเกจ
const DEFAULT_SAFE = [".claude/", ".scratch/", "docs/"];
type VerifyMap = { also?: Record<string, string[]>; safe?: string[] };

async function pickRunner(cwd: string): Promise<string> {
  const has = (f: string) => Bun.file(`${cwd}/${f}`).exists();
  if ((await has("bun.lock")) || (await has("bun.lockb"))) return "bun";
  if (await has("pnpm-lock.yaml")) return "pnpm";
  if (await has("yarn.lock")) return "yarn";
  return "npm";
}

const input = (await Bun.stdin.json()) as HookInput;
const command = input.tool_input?.command ?? "";
if (!hasGitCommit(command)) process.exit(0);

const cwd = process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd();

// 1) test ที่ถูกข้ามหรือโฟกัสใหม่ใน diff ที่ stage ไว้
const diff = await sh(["git", "diff", "--cached", "-U0"], cwd);
if (diff.code === 0) {
  const problems = skipProblems(diff.out);
  if (problems.length > 0) {
    console.error(
      `ห้าม commit: ${problems.slice(0, 5).join(" | ")} · แก้ให้ test รันจริง หรือใส่เหตุผลเป็น "reason: <เหตุผล> #<เลข ticket>" บนบรรทัดเดียวกัน แล้วรายงานในช่อง ⏭️`,
    );
    process.exit(2);
  }
}

// repo public: มีบรรทัด `.scratch/` ใน .gitignore ที่ root = ห้าม commit ไฟล์ในนั้น (ลบหรือเลิก track ได้) แม้ถูก add มาด้วยวิธีอื่น
const ignore = Bun.file(`${cwd}/.gitignore`);
const hidesScratch = (await ignore.exists()) && /^\/?\.scratch\/?\s*$/m.test(await ignore.text());
if (hidesScratch) {
  const added = await sh(["git", "diff", "--cached", "--name-only", "-z", "--diff-filter=ACMR"], cwd);
  const leaked = added.stdout.split("\0").filter((f) => f.startsWith(".scratch/"));
  if (leaked.length > 0) {
    console.error(`ห้าม commit: repo นี้ซ่อน .scratch/ ไว้ แต่มีไฟล์ถูก stage: ${leaked.slice(0, 5).join(", ")} · ใช้ \`git restore --staged <ไฟล์>\` เอาออกก่อน`);
    process.exit(2);
  }
}

// 2) verify ต้องเขียว
async function runVerify(dir: string, label: string): Promise<boolean> {
  const runner = await pickRunner(dir);
  const res = await sh([runner, "run", "verify"], dir);
  if (res.code === 0) return true;
  const tail = res.out.trim().split("\n").slice(-40).join("\n");
  console.error(`ห้าม commit: \`${runner} run verify\` ใน ${label} ยังแดง · แก้ให้เขียวก่อน แล้วค่อย commit\n${tail}`);
  return false;
}

// 2a) verify อยู่ที่ root → รันที่ root (พฤติกรรมเดิม)
if (await hasVerifyScript(cwd)) {
  process.exit((await runVerify(cwd, "root")) ? 0 : 2);
}

// 2b) ไม่มี verify ที่ root → หาแพ็กเกจย่อย (monorepo)
const packages = await findPackages(cwd);
if (packages.length === 0) {
  console.error("verify-before-commit: ไม่พบสคริปต์ verify ที่ root หรือในโฟลเดอร์ย่อยชั้นเดียว จึงยังไม่ตรวจ (ต้องมีหลัง ticket วางฐาน)");
  process.exit(0);
}

// เลือกแพ็กเกจจากไฟล์ที่ stage (-z กันชื่อไฟล์ที่ไม่ใช่ ASCII) · ไม่แน่ใจ = รันทั้งหมด ไม่ปล่อยเงียบ
const map = await readJson<VerifyMap>(`${cwd}/.claude/verify-map.json`);
const safe = [...DEFAULT_SAFE, ...(map?.safe ?? [])];
const also = map?.also ?? {};
const names = await sh(["git", "diff", "--cached", "--name-only", "-z"], cwd);
const staged = names.code === 0 ? names.stdout.split("\0").filter(Boolean) : [];

const targets = new Set<string>();
let runAll = staged.length === 0; // ไม่มีไฟล์ stage (เช่น `git commit <path>`) = ตรวจทั้งหมด
for (const f of staged) {
  let covered = false;
  const owner = packages.find((p) => f.startsWith(`${p}/`));
  if (owner) {
    targets.add(owner);
    covered = true;
  }
  for (const [prefix, extra] of Object.entries(also)) {
    if (!f.startsWith(prefix)) continue;
    covered = true;
    for (const e of extra) {
      if (packages.includes(e)) targets.add(e);
      else {
        console.error(`verify-before-commit: verify-map.json ชี้ไปแพ็กเกจที่ไม่มี verify: ${e} จึงรันทุกแพ็กเกจ`);
        runAll = true;
      }
    }
  }
  const isSafe = safe.some((s) => f.startsWith(s)) || (!f.includes("/") && f.endsWith(".md"));
  if (!covered && !isSafe) runAll = true;
}

const toRun = runAll ? packages : [...targets].sort();
if (toRun.length === 0) {
  console.error("verify-before-commit: ไฟล์ที่ stage ไม่อยู่ในแพ็กเกจใดและอยู่ในรายการที่ไม่กระทบ verify จึงข้ามการตรวจ");
  process.exit(0);
}
for (const dir of toRun) {
  if (!(await runVerify(`${cwd}/${dir}`, dir))) process.exit(2);
}
process.exit(0);
