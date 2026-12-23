// PreToolUse hook: ปล่อยให้ agent commit เองได้ แต่กันของที่ออกนอกเครื่องหรือพาของที่ไม่ควรเข้าประวัติ
// ปล่อย: git commit ปกติ (ตามกติกา commit ใน CLAUDE.md)
// กัน: git push · gh pr create|merge · git add แบบเหมารวม (. / -A / -u) · git add ไฟล์ settings.local.json / .env*
//      git commit -a / --all / --no-verify / --amend · git rebase · git reset --hard
// เป็นตัวกันพลาด ไม่ใช่กำแพงความปลอดภัย (ดูข้อจำกัดใน SKILL.md ของ repo-agent-setup)
export {};

type HookInput = { tool_input?: { command?: string } };

const unquote = (t: string) => t.replace(/^["']|["']$/g, "");

// หา subcommand ของ git โดยข้าม option ที่มีค่าตามหลัง (-C <path>, -c <k=v>) และ option อื่นที่ขึ้นต้นด้วย - แล้วคืน argument ที่ตามหลัง
function parseGit(tokens: string[]): { sub?: string; args: string[] } {
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === "-C" || t === "-c") {
      i++;
      continue;
    }
    if (t.startsWith("-")) continue;
    return { sub: t, args: tokens.slice(i + 1).map(unquote) };
  }
  return { args: [] };
}

// รูปแบบ git add ที่กวาดทุกไฟล์ในครั้งเดียว
const SWEEPING_ADD = new Set([".", "./", "*", "-A", "--all", "-u", "--update"]);
// ไฟล์ที่ห้ามเข้าประวัติ (ไฟล์ตัวอย่างอย่าง .env.example ปล่อยได้)
const FORBIDDEN_PATH = /(^|[\\/])(settings\.local\.json|\.env(\.[^\\/]+)?)$/;
const SAFE_SUFFIX = /\.(example|sample|template)$/;

function reasonForGit(sub: string | undefined, args: string[]): string | undefined {
  if (sub === "push") return "ห้าม push เอง ผู้ใช้เป็นคน push";
  if (sub === "rebase") return "ห้าม rebase เอง";
  if (sub === "reset" && args.includes("--hard")) return "ห้าม reset --hard เอง";

  if (sub === "add") {
    if (args.some((a) => a === "--force" || /^-[A-Za-z]*f/.test(a))) {
      return "ห้าม git add -f / --force: ไฟล์ที่ถูก ignore ตั้งใจไม่ให้ขึ้น repo";
    }
    if (args.some((a) => SWEEPING_ADD.has(a))) {
      return "ห้าม git add แบบเหมารวม (. / -A / -u) ให้ add ทีละไฟล์ของ ticket";
    }
    if (args.some((a) => FORBIDDEN_PATH.test(a) && !SAFE_SUFFIX.test(a))) {
      return "ห้าม add settings.local.json หรือ .env*";
    }
  }

  if (sub === "commit") {
    if (args.some((a) => a === "--all" || a === "--no-verify" || a === "--amend")) {
      return "ห้าม commit ด้วย --all / --no-verify / --amend ให้แก้เป็น commit ใหม่";
    }
    // กลุ่ม option สั้น เช่น -a -am -n -nm
    if (args.some((a) => /^-[A-Za-z]+$/.test(a) && /[an]/.test(a.slice(1)))) {
      return "ห้าม commit -a / -n ให้ add ทีละไฟล์ แล้ว commit ปกติ";
    }
  }
  return undefined;
}

function blockReason(command: string): string | undefined {
  // แยกคำสั่งที่ต่อกันด้วย && || ; | หรือขึ้นบรรทัดใหม่
  const segments = command.split(/&&|\|\||;|\||\n/);
  for (const segment of segments) {
    // แยกคำ โดยเก็บข้อความในเครื่องหมายคำพูดไว้เป็นก้อนเดียว
    const raw = segment.match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
    const tokens = raw
      .map((t) => t.replace(/&/g, ""))
      .filter((t) => t.length > 0)
      .filter((t) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(t)); // ตัด VAR=value ที่นำหน้าคำสั่ง
    if (tokens.length === 0) continue;

    // ชื่อโปรแกรม = ชื่อไฟล์ท้ายสุดของ path ตัวพิมพ์เล็ก ไม่รวม .exe
    const program = (unquote(tokens[0]).split(/[\\/]/).pop() ?? "").toLowerCase().replace(/\.exe$/, "");
    const rest = tokens.slice(1);

    if (program === "git") {
      const { sub, args } = parseGit(rest);
      const reason = reasonForGit(sub, args);
      if (reason) return reason;
    }
    if (program === "gh") {
      if (rest[0] === "pr" && (rest[1] === "create" || rest[1] === "merge")) {
        return "ห้ามเปิดหรือ merge PR เอง ผู้ใช้เป็นคนทำ";
      }
    }
  }
  return undefined;
}

const input = (await Bun.stdin.json()) as HookInput;
const command = input.tool_input?.command ?? "";
const reason = blockReason(command);

if (reason) {
  // exit 2 = บล็อกการเรียกเครื่องมือ และส่งข้อความนี้กลับไปให้ Claude
  console.error(
    `${reason} · commit ได้ตามกติกา (verify เขียว · 1 ticket = 1 commit · git add ทีละไฟล์) แล้วหยุดที่ 'commit แล้ว พร้อมรีวิว'`,
  );
  process.exit(2);
}

process.exit(0);
