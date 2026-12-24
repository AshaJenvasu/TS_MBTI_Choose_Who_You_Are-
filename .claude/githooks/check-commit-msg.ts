// ตรวจข้อความ commit ของ agent ก่อนเข้าประวัติ (เรียกจาก git hook `commit-msg` จึงเห็นข้อความจริง ไม่ว่าจะส่งมาด้วย -m, -F หรือ heredoc)
// เป็นตัวกันพลาด ไม่ใช่กำแพงความปลอดภัย: ตรวจได้แค่รูปแบบ ตรวจไม่ได้ว่าข้อความ "จริง" หรือ "ตรงกับ diff"
export {};

const path = process.argv[2];
if (!path) {
  console.error("check-commit-msg: ไม่ได้รับไฟล์ข้อความ commit");
  process.exit(1);
}
const message = (await Bun.file(path).text()).replace(/\r/g, "");
const subject = message.split("\n").find((l) => l.trim() !== "")?.trim() ?? "";
// นับความยาวโดยไม่นับสระบน/ล่างและวรรณยุกต์ ข้อความไทยจะได้ไม่ยาวเกินจริง
const width = [...subject.replace(/\p{M}/gu, "")].length;
const summary = subject.replace(/^[a-z]+(\([^)]*\))?!?:\s*/i, "");
const problems: string[] = [];

// 1) ข้อความมั่วหรืออ่านยาก
if (width < 10 || /^(updates?|fix(es)?|wip|changes?|misc|tests?|temp|commit|done|stuff)\.?$/i.test(summary)) {
  problems.push("หัวข้อสั้นหรือกว้างเกินไป ให้บอกว่าแก้อะไรและทำไม (อย่างน้อย 10 ตัวอักษร)");
}
if (width > 72 && !/^(Merge|Revert|fixup!|squash!)/.test(subject)) {
  problems.push("หัวข้อยาวเกิน 72 ตัวอักษร ย้ายรายละเอียดไปไว้ในเนื้อความ");
}

// 2) ความลับ (ไม่พิมพ์ค่าที่เจอออกมา)
const SECRETS: [string, RegExp][] = [
  ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["GitHub token", /\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/],
  ["API key ขึ้นต้น sk-", /\bsk-[A-Za-z0-9_-]{20,}/],
  ["Slack token", /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ["JWT", /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/],
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["URL ที่มีรหัสผ่าน", /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/i],
  ["ค่า password / secret / token", /(password|passwd|secret|api[_-]?key|token)\s*[=:]\s*["']?(?=[^\s"']*\d)[^\s"']{8,}/i],
];
for (const [name, re] of SECRETS) {
  if (re.test(message)) problems.push(`ดูเหมือนมีความลับ (${name}) ลบออก และถ้าเป็นค่าจริงให้บอกผู้ใช้เพื่อเปลี่ยนค่านั้น`);
}

// 2b) ความลับในบรรทัดที่เพิ่มใหม่ของไฟล์ที่กำลังจะ commit (hook นี้เห็น index จริง แม้ add กับ commit ในคำสั่งเดียว)
// ในโค้ดจับเฉพาะค่าที่เขียนตรงๆ ในเครื่องหมายคำพูด · URL ที่ชี้เครื่องตัวเองปล่อยผ่าน · ค่าปลอมที่ตั้งใจใส่ ให้เขียน `secret-ok: <เหตุผล>` บนบรรทัดเดียวกัน
const CODE_SECRETS: [string, RegExp][] = [
  ...SECRETS.filter(([name]) => name !== "URL ที่มีรหัสผ่าน" && !name.startsWith("ค่า password")),
  ["URL ที่มีรหัสผ่าน", /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@'"`$]+:(?!\$)[^\s/@'"`]+@(?!(localhost|127\.0\.0\.1|db)\b)/i],
  ["ค่า password / secret / token", /(password|passwd|secret|api[_-]?key|token)["']?\s*[=:]\s*(["'`])(?=[^"'`\s]*\d)[^"'`\s$]{8,}\2/i],
];
const diff = Bun.spawnSync(["git", "diff", "--cached", "-U0", "--no-color", "--no-ext-diff"]);
if (diff.exitCode !== 0) {
  problems.push("อ่าน diff ที่ stage ไม่ได้ จึงตรวจความลับในไฟล์ไม่ได้");
} else {
  let file = "";
  for (const line of diff.stdout.toString().split("\n")) {
    if (line.startsWith("+++ ")) {
      file = line.slice(4).replace(/^b\//, "");
      continue;
    }
    if (!line.startsWith("+") || /secret-ok:\s*\S/.test(line)) continue;
    const hit = CODE_SECRETS.find(([, re]) => re.test(line));
    if (hit) problems.push(`ดูเหมือนมีความลับในไฟล์ ${file} (${hit[0]}) ย้ายไป .env แล้ว add ใหม่`);
  }
}

// 3) คำที่สั่งให้ GitHub ทำอะไรเองตอน push
if (/\b(close[sd]?|fix(es|ed)?|resolve[sd]?)\b\s*:?\s+(([\w.-]+\/[\w.-]+)?#\d+|https?:\/\/github\.com\/\S+\/issues\/\d+)/i.test(message)) {
  problems.push('มีคำที่จะปิด issue อัตโนมัติ (เช่น "fixes #12") การปิด issue เป็นของผู้ใช้ ถ้าหมายถึง ticket ให้เขียน "ticket 12"');
}
if (/\[(skip ci|ci skip|no ci|skip actions|actions skip)\]|^skip-checks:\s*true/im.test(message)) {
  problems.push("มีคำสั่งข้าม CI ห้ามใส่");
}
if (/(^|[\s([{,:])@[A-Za-z0-9][A-Za-z0-9-]*(\/[\w.-]+)?(?![\w@/-])/m.test(message)) {
  problems.push("มี @ชื่อ ซึ่ง GitHub อาจแจ้งเตือนคนจริง ให้เขียนชื่อโดยไม่ใส่ @");
}

if (problems.length > 0) {
  console.error(`ห้าม commit: ตรวจไม่ผ่าน\n- ${problems.join("\n- ")}\nแก้แล้ว commit ใหม่ (ห้ามใช้ --no-verify)`);
  process.exit(1);
}
process.exit(0);
