# ADR-007: Origin เดียว + ทุก route อยู่ใต้ `/api`

**Status:** ✅ Accepted (2026-12-03)

## Context
หน้าบ้านคือ Next.js ตาม ADR-002 ส่วน **รูปแบบ hosting บน Cloudflare ยังไม่ตัดสินใจ** (รอการวิจัยรอบถัดไป)
session ใช้ cookie `SameSite=Lax` ถ้าหน้าบ้านกับ API อยู่คนละ origin ต้องเปิด CORS แบบมี credentials และถ้าเป็นคนละ site cookie จะไม่ถูกส่ง (วิเคราะห์ — ยังไม่ได้ทดสอบ)
ที่มา: code review ข้อ 7-5 และ 4-2 (`.scratch/code-review/REPORT.md`)

## Decision

### 1) เบราว์เซอร์เห็น origin เดียว
- proxy หน้า API ส่งต่อด้วยกฎเดียว: path ที่ขึ้นต้น `/api` ไป API ที่เหลือเป็นของ Next.js
- API **ไม่เปิด CORS** เทสล็อกว่าไม่มี header `Access-Control-*` ทุก route ทั้ง request จริงและ preflight (`server/src/no-cors.test.ts`)

### 2) ทุก route อยู่ใต้ `/api`
- `API_BASE` ใน `server/src/app.ts` เป็นจุดเดียวที่ใส่ prefix controller ประกาศ path โดยไม่มี `/api`
- `/api/auth/*` ของ Better Auth ไม่เปลี่ยน (`basePath` เป็น `/api/auth` อยู่แล้ว)
- route ของ dev (`/api/doc`, `/api/scalar`, `/api/dev/auth-test`) อยู่ใน `server/src/dev-routes.ts` mount จาก `dev.ts` เท่านั้น `createApp` ไม่ mount
- path เดิมได้ 404 ในรูป error กลาง ไม่มี alias เพราะยังไม่มี client
- ล็อกด้วย `server/src/api-prefix.test.ts`

### 3) `GET /api/questions`
- ตอบ `{ questions: [{ id, text }] }` เท่านั้น ไม่ส่ง `dichotomy` หรือ `pole`
- ข้อความตอนนี้เป็น placeholder กลาง `Placeholder question N` (N = id)

### 4) ข้อกำหนดของ proxy (ยังไม่มีโค้ด proxy เพราะยังไม่มีหน้าบ้าน — ทั้งหมดในหัวข้อนี้ยังไม่ได้ทดสอบ)
- dev proxy ชี้ `http://127.0.0.1:8787` **ไม่ใช่ `localhost`** เพราะ dev server ฟังที่ `127.0.0.1` เท่านั้น และ `localhost` อาจแปลงเป็น `::1`
- ส่ง header `Origin` และ `Cookie` ต่อ และส่ง `Set-Cookie` กลับ
- ส่ง redirect 302 ของ OAuth กลับถึงเบราว์เซอร์ ห้าม proxy ตาม redirect เอง
- `BETTER_AUTH_URL` และ redirect URI ที่ Google ต้องเป็น origin ที่เบราว์เซอร์เห็น (ของ proxy ไม่ใช่ของ API)

## หนี้
- ⚠️ **ข้อความคำถามจริงต้องเสร็จก่อน deploy** เป็นขั้นแยก ต้องถามผู้ใช้ก่อนเริ่ม และต้องไม่บอกแกนหรือทิศ (เทส `list-questions.controllers.test.ts` ล็อก placeholder ตรงตัว ต้องแก้คู่กัน)
- ⚠️ **rate limit (SD-1, review กลุ่ม 3) ต้องอ่าน IP จริงหลัง proxy:** เชื่อเฉพาะ header ที่ proxy ของเราตั้ง ไม่เชื่อ `X-Forwarded-For` ที่ client ส่งมา และต้องตั้งของ Better Auth ด้วย (`advanced.ipAddress`) ไม่เช่นนั้นผู้ใช้ทุกคนจะถูกนับเป็น IP ของ proxy (วิเคราะห์ — ยังไม่ได้ทดสอบ)
- ⚠️ API ต้องไม่ถูกเรียกตรงจากอินเทอร์เน็ตโดยข้าม proxy ถ้าจะเชื่อ header IP จาก proxy (ผูกกับรูปแบบ hosting)

## Consequences
- ✅ ไม่ต้องตั้ง CORS และ `trustedOrigins`, cookie เป็น first-party
- ✅ กฎ proxy ข้อเดียว
- ⚠️ หน้าของ Next.js ห้ามใช้ path ที่ขึ้นต้น `/api` (รวม API route ของ Next.js เอง)
- ⚠️ ทุก request ของ API ผ่าน proxy เพิ่มหนึ่งช่วง

## Alternatives Considered
- **คนละ origin + CORS** — ปัดตก เพราะต้องดูแลรายการ origin, `trustedOrigins` และเงื่อนไข cookie เพิ่ม
- **proxy หลายกฎตาม path เดิม (`/test`, `/results`, `/share`)** — ปัดตก เพราะ `/share/...` และ `/results` น่าจะชนกับหน้าของหน้าบ้าน

## หมายเหตุอัปเดต (2026-12-04)
- หนี้ "ข้อความคำถามจริงต้องเสร็จก่อน deploy" ปิดแล้ว: `GET /api/questions` ส่งข้อความจริง 24 ข้อ ข้อความในหัวข้อ 3 และหัวข้อหนี้ที่ว่าเป็น `Placeholder question N` ล้าสมัยแล้ว
- เทส `list-questions.controllers.test.ts` ล็อกข้อความจริงแบบตรงตัว เปลี่ยนถ้อยคำต้องแก้คู่กัน
- หนี้อีก 2 ข้อ (IP หลัง proxy และการเรียก API ข้าม proxy) ยังค้าง

## หมายเหตุอัปเดต (2026-12-08): dev proxy มีแล้วใน `client/`
- หัวข้อ 4 ("ยังไม่มีโค้ด proxy", "ยังไม่ได้ทดสอบ") ล้าสมัยสำหรับ dev: ใช้ `rewrites` ใน `client/next.config.ts` ปลายทาง `API_PROXY_TARGET` (ค่าเริ่มต้น `http://127.0.0.1:8787`) พอร์ต dev `5173` (ไม่ล็อก ถ้าถูกใช้อยู่จะย้ายพอร์ต)
- พิสูจน์ 4 รายการ (ไม่ใช่ 4 bullet ของหัวข้อ 4) รันซ้ำด้วย `cd client && bun run proxy:verify`
  - 1–3 ด้วย stub: `Origin` + `Cookie` ถึงปลายทาง · `Set-Cookie` 2 ตัวกลับครบ attribute · 302 กลับถึง client โดย proxy ไม่ตาม
  - 4 ด้วย API จริง: `GET /api/questions` ได้ body ตรงกับยิงตรง และได้ 24 ข้อ
- **ยังไม่ได้ทดสอบ:** บน Workers · `BETTER_AUTH_URL` / redirect URI ยังไม่ได้ทำ
- หัวข้อ 2: เหตุผล "ยังไม่มี client" ล้าสมัย (ยังไม่มี alias เหมือนเดิม)
- **หนี้ของ SD-1 (วัดบน dev server 2026-12-08 ไม่มีเทสถาวร):** `X-Forwarded-For` และ `X-Real-IP` ที่ client ส่งมาเองผ่านถึง API ตามค่าเดิม ห้ามเชื่อค่าเหล่านี้

## หมายเหตุอัปเดต (2026-12-17): CONTENT-3
- `GET /api/questions` ส่ง `{ questions: [{ id, scene, left, right }] }` 36 ข้อ (แทน `{ id, text }` 24 ข้อ ในหัวข้อ 3 และหมายเหตุ 2026-12-04, 2026-12-08) ยังไม่ส่ง `dichotomy` หรือ `pole` · ข้อ 4 ของ `bun run proxy:verify` ตรวจว่าได้ 36 ข้อ (`QUESTION_COUNT`)
