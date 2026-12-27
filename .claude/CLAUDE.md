## 🧠 AI Context Header

PROJECT: TS_MBTI_Choose_Who_You_Are!
WEIGHT: 🔴 Core
BOUNDED CONTEXTS:

- Assessment (🔴 Core) — ทำ test, แมตช์ตัวละคร, ดูผล+ประวัติ
- Identity (🟡 Supporting) — สมัคร/login, claim ผล guest เข้าบัญชี
- Sharing (🟡 Supporting) — share link + compare compatibility
  UBIQUITOUS LANGUAGE:
- TestResult = ผลการทำ test 1 ครั้ง (ผูกกับ user หรือ guest_token)
- Character = ข้อมูลภาพ/ชื่อตัวละคร (16 ตัว, 1 ต่อ MBTI type)
- MbtiTypeInfo = ความหมาย/ของแต่ละ type (แยกจาก Character)
- Claim = การผูกผล guest เข้ากับบัญชีที่สมัคร/login
- ShareLink = ลิงก์สาธารณะสำหรับแชร์ผล (1 ผล = 1 ลิงก์, ตาราง share_link)
- shareToken = token สาธารณะของ ShareLink (UUID จาก crypto.randomUUID()) ที่ใช้เปิดผลที่แชร์
- SharedResultView = มุมมองผลที่แชร์ แบบ Anonymous เสมอ (mbtiType, character, house, goldenPair) ไม่มีชื่อ/ข้อมูลส่วนตัว/id ภายใน
- CompatibilityLabel = ป้ายความเข้ากันของ 2 type: SAME_TYPE / GOLDEN_PAIR / COMPATIBLE / CHALLENGING / NEUTRAL (ตัดสินตามลำดับนี้ โดย COMPATIBLE/CHALLENGING มาจากตาราง mbti_type_compatibility)
  LATEST EVENT FLOW: เจ้าของผล → ShareResultLink (POST /api/share, X-Guest-Token หรือ session) → ShareLinkGenerated (201 ใหม่ / 200 ลิงก์เดิม, 1 ผล = 1 ลิงก์); Visitor → ViewSharedResult (GET /api/share/:shareToken, public) → SharedResultViewed (Anonymous view); Visitor (มีผลของตัวเอง) → CompareWithSharedResult (GET /api/share/:shareToken/compare?myResultId) → CompatibilityCalculated ({ label, myType, theirType }) | ไม่มี proof → 400 AUTH_REQUIRED | token ไม่พบ → 404 SHARE_NOT_FOUND | ไม่ใช่เจ้าของ/ไม่มีผล → 404 RESULT_NOT_FOUND
  CURRENT FEATURE: DESIGN.md ทิศทาง C "ไพ่คัดบ้าน" เสร็จ (2026-12-15, แทน B โถงเทียน) · F1-1 ถึง F1-3c commit แล้ว · F1-3d พิธีเปิดไพ่ครบ + ปุ่ม "ข้าม" (2026-12-27) commit แล้ว · pair-reasons ticket 1-2 (เหตุผลของคู่ครบ 16 type, 2026-12-22) commit แล้ว · F1-4 ประตู intro (2026-12-22) commit แล้ว · F1-5 e2e ของ Epic 1 (2026-12-27) commit แล้ว · ดู .scratch/pair-reasons/HANDOFF.md, .scratch/fe-epic-1/HANDOFF.md, .scratch/design-system/HANDOFF.md, .scratch/fe-1/HANDOFF.md, .scratch/code-review/HANDOFF.md, docs/architecture.md

## Working style

- ทำเฉพาะสิ่งที่ถูกขอเท่านั้น ห้ามเพิ่มงานนอก AC / refactor / ฟีเจอร์โดยไม่ถามก่อน · เจอเรื่องอื่นให้รายงาน ยังไม่ทำ
- ถ้าไม่แน่ใจ scope ให้ถามก่อน อย่าเดาเอง
- เขียนแผนและรอตรวจก่อนแก้ ถ้างานแตะ: login/สิทธิ์ · schema/migration · transaction · ย้าย route/middleware · config/env · cache/seed
  นอกนั้นทำได้เลย
- พิสูจน์ว่า tool ทำงาน ใช้หลักฐาน 1 ชุดพอ
- commit เองได้เมื่อ `verify` เขียวและ `decisions.md` อัปเดตแล้ว · 1 ticket = 1 commit · `git add` ทีละไฟล์ของ ticket เท่านั้น ห้าม `git add .` / `-A` · ห้ามแตะ `.claude/settings.local.json` และ `.env*` · ห้าม `--no-verify` / `--amend` / rebase / `reset --hard` · จบงานที่ "commit แล้ว พร้อมรีวิว" แล้วรายงาน hash + ข้อความ commit
- ห้าม push / เปิด PR / merge เอง ผู้ใช้เป็นคนทำเท่านั้น
- ข้อความ commit: เขียนภาษาอังกฤษเสมอ (หัวข้อและเนื้อความ) · หัวข้อ 10–72 ตัวอักษร · เนื้อความบอกว่าทำไม · ตรงกับ diff · ห้ามมี secret, fixes #n, [skip ci], @ชื่อ · ส่งผ่าน `git commit -F - <<'EOF'` · ห้ามแก้ `core.hooksPath`
- ตัวสแกน secret ตรวจบรรทัดที่เพิ่มใหม่: ค่าปลอมใน test ใส่ `secret-ok: <เหตุผล>` บนบรรทัดเดียวกันและรายงานในช่อง ⚠️ · clone ใหม่ผู้ใช้ต้องตั้ง `core.hooksPath` เอง
- repo นี้ **public**: `.scratch/` ไม่ commit (ยังเขียนและอัปเดตตามเดิม · ข้อนี้ชนะข้อที่ให้ commit หรือ `git rm` ไฟล์ในนั้น) · จุดอ่อนที่ยังไม่แก้ ห้ามเขียนลงไฟล์ที่ track หรือข้อความ commit

## Code & data rules

- ห้าม log secret, token หรือข้อมูลส่วนตัว
- เข้าฐานข้อมูลผ่าน ORM · จำเป็นต้องเขียน SQL เอง ใช้แบบ parameterized และถามก่อน
- แก้โครงสร้างตารางผ่าน migration เท่านั้น
- repository ทำแค่อ่าน/เขียนข้อมูล · business logic อยู่ที่ service

## Session Management

- เมื่อจบ ticket หรือก่อนจบ session: เขียนรายงานตาม `docs/ai/ticket-report.md` ลง `.scratch/<feature>/HANDOFF.md` (เขียนทับ · หนี้ที่ยังค้างให้คงไว้) และแสดงในคำตอบให้ copy ได้

## Auth endpoints (Better Auth)

- `/api/auth/*` เป็นของ Better Auth เอง mount ใน `server/src/app.ts` **เฉพาะรายการใน `AUTH_ENDPOINTS`** (sign-in/social, callback/google, get-session, sign-out, error) path อื่นได้ 404 จะเปิดเพิ่มต้องใส่ในรายการและอัปเดต `identity/auth-surface.test.ts` · `get-session` ไม่คืน `token`/`ipAddress`/`userAgent` (customSession ใน `identity/auth.ts`) · ไม่ผ่าน `@hono/zod-openapi` และไม่อยู่ใน `/doc` (OpenAPI)
- ห้ามสร้าง OpenAPI entry ปลอมให้ route เหล่านี้ — ดู spec ที่ Better Auth docs: https://www.better-auth.com/docs/concepts/api

## Tests (database)

- รัน: `cd server && bun run test` (ต้องเปิด Postgres ก่อน: `bun run db:up`) ไม่ต้อง migrate/seed ฐาน test เอง
- test ใช้ฐานแยกชื่อ `mbti_test` ใน Postgres container เดียวกับ dev: `src/db/testing/global-setup.ts` สร้างฐาน (ถ้ายังไม่มี) → migrate ทุกไฟล์ใน `server/drizzle` → seed ข้อมูลอ้างอิง ทุกครั้งที่รัน (idempotent)
- `TEST_DATABASE_URL` (ไม่บังคับ): ชี้ฐาน test อื่น ชื่อฐานต้องเป็น `[a-z0-9_]` และลงท้าย `_test` และต้องไม่ใช่ฐานเดียวกับ `DATABASE_URL` ไม่งั้น `vitest.config.ts` จะล้มทันทีก่อนต่อฐาน ถ้าไม่ตั้งจะใช้ `mbti_test` บน server ของ `DEFAULT_DATABASE_URL`
- **กฎ: test ห้ามใช้ `DATABASE_URL`** (Bun โหลดจาก `server/.env` ให้เองอยู่แล้ว และวันหน้าจะชี้ฐานจริงตอน deploy)
  - ไฟล์ test อ่าน URL ด้วย `testDatabaseUrl()` (`src/db/testing/test-db-url.ts`) เท่านั้น
  - ล้างข้อมูลด้วย `clearTestData(pool)` (`src/db/testing/test-database.ts`) ซึ่งถาม `current_database()` ก่อนลบทุกครั้ง
  - `vitest.config.ts` ตั้ง `test.env.DATABASE_URL` เป็นฐาน test ให้โค้ดที่ยังอ่าน `DATABASE_URL` ข้างใน test ด้วย
- ห้ามตั้ง `TEST_DATABASE_URL` บนระบบ deploy และห้ามรัน test ใน pipeline ที่ต่อฐานจริง

## Cache (Upstash Redis, CACHE-1)

- env (ไม่บังคับ): `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`
  - ตั้งครบทั้งคู่ = เปิดแคช
  - ไม่ตั้งทั้งคู่ = ปิดแคช (อ่าน DB ตามเดิม)
  - ตั้งตัวเดียว = ปิดแคช + เตือนครั้งเดียวตอนสตาร์ท (บอกแค่ชื่อตัวที่ขาด)
  - อ่านที่ `cacheFromEnv()` (`server/src/cache/cache-from-env.ts`) ครั้งเดียวใน `src/dev.ts`
- แคชเฉพาะ compatibility ต่อ type ของ GET /api/results/:resultId (key `type-compat:v2:<TYPE>`, TTL 24 ชม.) หลัง ownership check เท่านั้น
- **กฎ: แก้ seed ของ `mbti_type_compatibility` เมื่อไหร่ ต้องเพิ่มเวอร์ชัน key** (`COMPAT_CACHE_KEY_VERSION` ใน `server/src/assessment/services/compatibility-cache.ts`, v1 → v2) TTL เป็นแค่เซฟตี้เน็ต
- Assessment ใช้แคชผ่าน `CachePort` + `cacheAside` (`server/src/cache/`) เท่านั้น ห้าม import adapter ของ Upstash ตรง fail-open/timeout/validate อยู่ใน `cacheAside` จุดเดียว
- test ห้ามต่อ Upstash จริง: ใช้ fake ใน `server/src/cache/testing/memory-cache.ts` smoke กับของจริงรันมือ: `cd server && bun run cache:smoke` (พิมพ์แค่ OK/FAIL)

## Dependency rules (lint:deps)

- warning `missing-tsc-transpiler` ของ `bun run lint:deps` รู้แล้วและปลอดภัย: `tsPreCompilationDeps: true` ต้องใช้ tsc แต่ typescript 7.0 อยู่นอกช่วงที่ depcruise รองรับ ตัวที่แยก import จริงคือ swc (ตรวจแล้วว่าเห็นครบ รวม `import type`)
- ห้ามเอา `tsPreCompilationDeps` ออกเพื่อกำจัด warning: ตอนนี้ swc นับ `import type` เองจึงไม่ต่าง แต่ถ้า depcruise ใช้ tsc ได้ (TS 7.1) การปิดจะทำให้ `import type` หายจากการตรวจ ถ้า TS 7.1 ออกและ depcruise เปลี่ยนไปใช้ tsc ให้รัน canary ใน `server/src/dependency-rules.test.ts` ยืนยันว่ายังจับ `import type` ได้ก่อนปรับ option ใดๆ
- หลักฐาน: `.scratch/dependency-rules/HANDOFF.md` (session 2026-11-27) และ canary `server/src/dependency-rules.test.ts` ทบทวนเมื่อ typescript 7.1 ตัวจริงออก

## Lint & format (Biome)

- **Definition of Done ของ backend**: `cd server && bun run verify` ต้องเขียว (check → typecheck → lint:deps → test หยุดทันทีที่ขั้นใดล้ม) แก้ format ด้วย `bun run check:fix`
- `noExplicitAny` และ `noNonNullAssertion` เป็น error ใน production ปิดใน `**/*.test.ts` ถ้าจะใช้ `biome-ignore` ต้องมีเหตุผลที่ตรวจสอบได้อยู่ในคอมเมนต์บรรทัดเดียวกัน
- `noFloatingPromises` (nursery) จับการลืม `await` ของ async function ได้ รวมข้ามไฟล์ (พิสูจน์แล้ว) แต่**ไม่จับ** query builder ของ Drizzle และ class ที่เป็น thenable
  - กติกา: เรียก Drizzle builder เฉพาะใน repository function และ `await` ตรงจุดที่สร้างเสมอ
  - ห้ามปิดกฎนี้: ถ้าลืม `await claimGuestResult` ใน transaction ไม่มี test ไหนจับได้ มีแค่ Biome
- `void promise` ผ่านกฎได้ (ยังไม่ห้าม)
- ESLint: ยังไม่ใช้ เพราะ typescript-eslint ไม่รองรับ TS 7.0.2 ให้ประเมินใหม่เมื่อ TS 7.1 stable และ typescript-eslint รองรับ (trigger เดียวกับหมายเหตุ depcruise)
- หลักฐาน: `.scratch/tooling-biome/HANDOFF.md`

## client/ (Frontend)

- โครงสร้าง (Screaming Architecture + Package by Feature แบบ ADR-004 · รายละเอียด client ใน ADR-008):
  ```text
  client/
  ├── app/                    # routing ของ Next.js: layout.tsx, page.tsx, globals.css (ธีม + token สี), quiz/, design/ (dev only)
  ├── features/assessment/    # Bounded Context ชื่อเดียวกับ server/src
  │   ├── api/                # questions.ts + เทส
  │   ├── components/         # quiz-screen.tsx + component ของหน้าทำแบบทดสอบ + เทส
  │   ├── hooks/              # ลำดับคำถาม · ความคืบหน้า · คำตอบร่างใน localStorage + เทส
  │   ├── schemas/            # list-questions.schema.ts, draft-answers.schema.ts
  │   └── e2e/                # epic-1.e2e.ts (Playwright)
  ├── shared/providers/       # providers.tsx
  ├── shared/ui/              # button.tsx, design-screen.tsx (หน้า /design) + เทส
  └── scripts/dev/            # proxy-stub.ts, verify-proxy.ts
  ```
  - route หน้าผล: `/result/[resultId]` (resultId อยู่ใน URL ได้ · guest token อยู่ใน localStorage คีย์ `mbti:guest-token:v1:<resultId>` และส่งทาง header `X-Guest-Token` เท่านั้น **ห้ามอยู่ใน URL** · ห้ามมี `console.*` ใน ts/tsx ของ `app/` `features/` `shared/` — `rules.test.ts` ล็อก)
  - config อยู่ root: `next.config.ts` (proxy), `vite.config.ts`, `cloudflare.config.ts`, `vitest.config.ts`, `playwright.config.ts` · `package.json` และ `bun.lock` แยกจาก `server/`
  - `rules.test.ts` (root) ล็อกกฎด้วยเครื่อง: ไม่มี route ขึ้นต้น `/api` · ไม่มีค่าสี (hex/rgb/hsl/oklch) ใน ts/tsx ของ `app/` `features/` `shared/` (ค่าสีอยู่ `app/globals.css` ที่เดียว) · ไม่มีไฟล์ `questions-smoke*`
  - `/design` = หน้า component dev only: `app/design/page.tsx` เรียก `notFound()` เมื่อ `NODE_ENV=production`
- **กฎ: ไฟล์ใหม่วางใน `features/<context>/` หรือ `shared/` · `app/` บางที่สุด แค่ประกอบ feature เข้า route ห้ามมี logic**
  - `app/.../page.tsx` = บอก route แล้วเรียก screen 1 ตัว
  - `features/<ctx>/components/*-screen.tsx` = ดึงข้อมูล + ประกอบหน้า + loading/error/empty
  - component อื่น (`features/<ctx>/components/`, `shared/ui/`) = รับ props อย่างเดียว ไม่ดึง API · ใช้ ≥ 2 context → `shared/ui/`
  - ใน `features/<context>/` มีได้: `components/`, `hooks/`, `api/`, `schemas/`, `e2e/` · `shared/` เก็บของที่ใช้ข้าม context (`ui/`, `providers/`, `utils/`) · สร้างโฟลเดอร์เมื่อมีของจริงเท่านั้น
  - "schema" = Zod validation ความหมายเดียวกับฝั่ง server (โฟลเดอร์ฝั่ง client ชื่อ `schemas/`)
  - ห้ามตั้ง top-level ตามหน้าจอหรือชนิดไฟล์ (เช่น `quiz/`, `components/`, `lib/`)
- scripts/ = เครื่องมือ dev ไม่ใช่โค้ดแอป ไม่ถูก import จากโค้ดแอป · ข้อยกเว้นนี้ใช้กับ scripts/ เท่านั้น
- คำสั่ง (ใน `client/`): `bun run dev` · `bun run verify` (= `bun run test && bun run typecheck` หยุดทันทีที่ขั้นใดล้ม · Definition of Done ของ client) · `bun run test` · `bun run typecheck` · `bun run proxy-stub` · `bun run proxy:verify` (ปิด dev server ก่อน · ข้อ 4 ต้องเปิด API จริง ไม่เปิด = ข้าม, exit 2) · หน้าที่เรียก API ต้องเปิด `cd server && bun run dev` ด้วย
- e2e (ใน `client/`): `bun run e2e` · ต้องเปิด Postgres ก่อน (`cd server && bun run db:up`) · สตาร์ต API (:8791 บนฐาน `mbti_test` ผ่าน `server` `bun run e2e:server`) กับ dev server (:5183) เอง · ปิด dev server ของตัวเองก่อนรัน · ไม่อยู่ใน `verify` · ห้ามรันพร้อม test ของ server (ใช้ฐานเดียวกันและ test ของ server ล้างตาราง) · รันด้วย Node เท่านั้น ห้าม `--bun` (`cloudflare.config.ts` โหลดบน Bun ไม่ได้) · เครื่องใหม่ลง browser ด้วย `bun run playwright install chromium` · รายงานอยู่ `client/playwright-report/`
- proxy: `/api/*` ไป API ตาม `rewrites` ใน `next.config.ts` ปลายทางคือ env `API_PROXY_TARGET` (ค่าเริ่มต้น `http://127.0.0.1:8787`) ทดสอบกับ stub: `API_PROXY_TARGET=http://127.0.0.1:8799`
- พอร์ต dev `5173` (ไม่ได้ตั้ง `strictPort`: ถ้าพอร์ตถูกใช้อยู่จะย้ายไป `5174`) · รัน dev ซ้อนในโปรเจกต์เดียวกันไม่ได้ (Vite ฟ้องว่ามี process อยู่แล้ว)
- **กฎ: หน้าและ route ของ Next.js ห้ามใช้ path ที่ขึ้นต้น `/api`** (เป็นของ API ทั้งหมด, ADR-007)
- เวอร์ชันกลุ่ม vinext pin ตรงตัว ห้ามเติม `^` จุดทบทวนและเงื่อนไขหยุดอยู่ใน ADR-002 (หมายเหตุ 2026-12-08)

## docs/ai

- รีวิว/ปิดด่าน QA → เปิด `docs/ai/review.md` ก่อน
- เขียนหรือแก้ test → เปิด `docs/ai/testing.md` ก่อน (4 คำถาม · mock policy · ห้ามลบ test ที่ผ่านแล้ว)
- เมื่อจบ ticket: เปิด docs/ai/ticket-report.md แล้วเขียนรายงานตามรูปในไฟล์นั้น (ภาษาคน แสดงในคำตอบให้ copy ได้) และอัปเดต .scratch/<feature>/HANDOFF.md (สถานะล่าสุด · เขียนทับ · หนี้ที่ยังค้างให้คงไว้)
