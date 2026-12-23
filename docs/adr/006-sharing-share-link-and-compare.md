# ADR-006: Sharing — Share Link, Anonymous View & Compare

**Status:** ✅ Accepted (2026-12-01)

## Context
Epic 4 เพิ่ม Bounded Context **Sharing** (🟡 Supporting) โดยมี 3 endpoint:
- `POST /share`: สร้างลิงก์ (S1)
- `GET /share/{shareToken}`: เปิดดูผลแบบ public (S2)
- `GET /share/{shareToken}/compare?myResultId=`: เทียบ type ของตัวเองกับลิงก์ (S3)

ADR-001 กำหนดให้ Assessment→Sharing เป็น ACL เพื่อป้องกันข้อมูลภายใน (privacy)
Sharing ต้องอ่านผลของ Assessment โดยไม่ทำให้ข้อมูลเจ้าของ (user_id, guest_token, ชื่อ, อีเมล) หรือคะแนนรายแกนรั่วไปถึงผู้เยี่ยมชม และต้องไม่เขียนนิยาม "เจ้าของผล" ซ้ำ

ที่มา: ticket `.scratch/sharing/issues/00`–`03` และ `.scratch/sharing/HANDOFF.md`

## Decision

### 1) 1 ผล = 1 ลิงก์ ไม่มีวันหมดอายุ และเพิกถอนไม่ได้
- ตาราง `share_link`: `id` uuid PK, `result_id` uuid NOT NULL UNIQUE, `token` uuid NOT NULL UNIQUE, `created_at` timestamptz NOT NULL default now()
  - FK `result_id` → `test_result.id` เป็น **ON DELETE RESTRICT**
  - migration คือ `server/drizzle/0008_volatile_phantom_reporter.sql`
- get-or-create เป็น statement เดียวที่อะตอมมิก: `INSERT ... ON CONFLICT ("result_id") DO NOTHING RETURNING "token"`
  - ถ้าได้ 1 แถวคืนมา ตอบ `201`
  - ถ้าได้ 0 แถว ให้ select token เดิมแล้วตอบ `200`
  - ไม่ใช้วิธีเช็กก่อนแล้วค่อยเขียน (`server/src/sharing/repositories/share-link.repository.ts`)
- shareToken สร้างด้วย `crypto.randomUUID()`
- ไม่มีวันหมดอายุ และไม่มีการเพิกถอนหรือลบลิงก์

### 2) มุมมองที่แชร์เป็น Anonymous
- SharedResultView มีแค่ `mbtiType`, `character { name, imageUrl, description }`, `house`, `goldenPair` (ชื่อและรูปเดียวกับฟิลด์ชุดนี้ใน `GET /results/{resultId}`) (ปรับ 2 ธ.ค. 2026 ตาม SHAPE-1: `character` เป็น `{ name, imageUrl, tagline, body }` แทน `description` ก้อนเดียว; `house` ยังอยู่ระดับบนและเป็นหนึ่งใน 4 บ้าน)
- ไม่มี id, ชื่อ, อีเมล, คะแนน, `createdAt`, `guestToken`, `userId` หรือ `resultId`
- `GET /share/{shareToken}` เป็น public: `createShareViewRoutes(db)` ไม่รับตัวอ่านตัวตน ไม่มี header schema และไม่มี `security` ดังนั้น credential ที่ผู้เยี่ยมชมส่งมาจะถูกเมินทั้งหมด
- ตัวละคร join ด้วย `character.id = test_result.matched_character_id` เหมือน `GET /results/{resultId}` หน้า Share จึงแสดงตัวละครตัวเดียวกับที่เจ้าของเห็นเสมอ แม้วันหน้าการจับคู่จะไม่ผูกกับ type
  - `house` และ `goldenPair` join `mbti_type_info.type_code = test_result.mbti_type`

### 3) Sharing เข้า Assessment ผ่าน `src/assessment/public/` เท่านั้น
- กฎ dependency-cruiser `sharing-to-assessment-only-via-public` (`server/.dependency-cruiser.cjs`): ทุกไฟล์ใน `src/sharing/` (รวม `acl/` และไฟล์เทส) import `src/assessment/` ได้เฉพาะ `public/`
- ใน Context Map (ADR-001) ความสัมพันธ์นี้ยังเรียกว่า ACL ส่วนการบังคับจริงคือ public/ + กฎนี้
- public/ (`server/src/assessment/public/index.ts`) export ดังนี้:
  - `findOwnedResult`: ห่อ `isOwner` เดิม คืน `{ id, mbtiType }`
  - `findResultAfterShareTokenCheck`
  - `findTypePairFacts`
  - `createViewerReader`
  - `testResult` (ใช้อ้าง FK เท่านั้น)
  - type `SharedResultData` และ `ShareVerifiedResultId`
  - (เพิ่ม 2 ธ.ค. 2026 ตาม SHAPE-1) `Character` และ `House` (Zod ชิ้นส่วนกลางของ response ที่ view-share อ้าง `$ref` ร่วมกับ submit และ get-by-id); `findResultAfterShareTokenCheck` คืน `character` ที่แยก `tagline`/`body` แล้ว
  - มีเทสล็อกรายการ export (`server/src/assessment/public/public.test.ts`)
- Sharing ไม่ import identity (กฎ `sharing-not-to-identity`):
  - route factory รับฟังก์ชันอ่านตัวตน (`ReadViewer` ซึ่งนิยามใน Sharing)
  - `app.ts` ต่อสายด้วย `createViewerReader(auth)` แบบเดียวกับการฉีด `CachePort`
  - ค่า OpenAPI security `[{}, { sessionCookie: [] }]` เขียนเองใน Sharing (`SHARE_OPTIONAL_SESSION_SECURITY`) และมีเทสเทียบกับ `/results/{resultId}`

### 4) ชั้นป้องกันข้อมูลรั่ว 3 ชั้น
1. **ทางเข้า (public/):** `findResultAfterShareTokenCheck` select แค่ 6 คอลัมน์ใน query เดียว ไม่มีคอลัมน์เจ้าของ คะแนน หรือวันที่
2. **ACL ที่เลือกฟิลด์ทีละตัว:** `toSharedResultView` (`server/src/sharing/acl/shared-result-view.ts`) สร้าง object ใหม่ ไม่ใช้ spread หรือ omit เพราะ `c.json` ไม่ตัดฟิลด์ตาม response schema
3. **กฎ dependency:** ข้อ 3)

mutation ยืนยันว่าชั้น 1 กับชั้น 2 กันรั่วได้อิสระจากกัน: ให้ repository select `createdAt` เกินมา เทส public/ แดง แต่เทส endpoint ยังเขียวเพราะ ACL กรองไว้ (รัน mutation 1 ครั้งตอน S2 GREEN แล้วย้อนกลับ ไม่มีเทสถาวร)

### 5) branded type `ShareVerifiedResultId` + เทสล็อกจุด cast
- `findResultAfterShareTokenCheck(db, resultId: ShareVerifiedResultId)` โหลดผลโดยไม่เช็กเจ้าของ จึงต้องเรียกได้เฉพาะหลังหา share token เจอแล้ว
- จุดเดียวที่ cast เป็น type นี้คือ `findResultIdByToken` ใน `share-link.repository.ts`
- `server/src/share-verified-cast.test.ts` สแกน `src/` (ไม่นับไฟล์เทส) ให้มี cast ได้แค่ในไฟล์นั้น
- ผู้เรียกในโค้ดจริงมี 2 ไฟล์: `view-share.services.ts` และ `compare-share.services.ts`

### 6) CompatibilityLabel (compare)
- 5 รหัส ตัดสินตามลำดับ: `SAME_TYPE` → `GOLDEN_PAIR` → ตาราง `mbti_type_compatibility` (`COMPATIBLE` / `CHALLENGING`) → `NEUTRAL`
- เป็นฟังก์ชัน pure `compatibilityLabel(myType, theirType, facts)` ที่ `server/src/sharing/services/compatibility-label.ts` เพราะ label เป็นภาษาของ Sharing ส่วน Assessment ส่งแค่ข้อมูลดิบผ่าน `findTypePairFacts` (1 query: `mbti_type_info` left join `mbti_type_compatibility`)
- ล็อกจาก seed (`server/src/compatibility-label.test.ts`) ว่าครบ 256 คู่ได้ `SAME_TYPE` 16, `GOLDEN_PAIR` 16, `COMPATIBLE` 16, `CHALLENGING` 64, `NEUTRAL` 144 และสมมาตรทุกคู่ (ปรับ 2 ธ.ค. 2026 ตาม CONTENT-1 (เดิม 32/128))
- `myType` มาจากผลที่ผู้ถามพิสูจน์ได้ว่าเป็นเจ้าของ ส่วน `theirType` มาจากผลของลิงก์ ไม่รับ type จาก client

### 7) ลำดับ validation ตามเฟรมเวิร์ก
- `@hono/zod-openapi` (`^1.6.3` ใน `server/package.json`, lockfile ล็อกที่ 1.6.3) ตรวจ query → param → header → body ตามลำดับ หลังจากนั้นจึงถึง handler (proof → token → เจ้าของ)
- ผลที่ล็อกด้วยเทส:
  - compare: `myResultId` และ `shareToken` ผิดทั้งคู่ได้ `INVALID_RESULT_ID`
  - POST /share: `X-Guest-Token` ว่าง และ `resultId` ผิดได้ `AUTH_REQUIRED`

### 8) Sharing มี error module ของตัวเอง
- `server/src/sharing/schema/errors.ts` ใช้ `errorBody` กลาง ได้รูป JSON เดียวกับของเดิม `{ error: { code, message } }`
- code ที่ใช้ร่วมกับ Assessment สะกดเหมือนเดิมทุกตัวอักษร: `RESULT_NOT_FOUND`, `AUTH_REQUIRED`, `INVALID_RESULT_ID`
- code ใหม่: `SHARE_NOT_FOUND` ("Share link not found") และ `INVALID_SHARE_TOKEN` ("shareToken must be a valid UUID")
- body ไม่ใช่ JSON ของ POST /share ได้ `INVALID_RESULT_ID` + "Request body must be valid JSON" เป็นรูปเดียวกับ POST /test/submit
- "ไม่มีผล" กับ "ไม่ใช่เจ้าของ" ได้ 404 `RESULT_NOT_FOUND` body เดียวกันทุกตัวอักษร (OWASP API1 ตาม ADR-003)

## Consequences
- ✅ กดแชร์ซ้ำหรือกดพร้อมกันได้ลิงก์เดิมและมีแถวเดียว มีเทส race ที่กำหนดผลได้แน่นอน (`server/src/sharing/services/create-share.race.test.ts`)
- ✅ ข้อมูลส่วนตัวไม่ไหลออกไปเองเมื่อเพิ่มคอลัมน์ใน `test_result` (ACL เลือกฟิลด์ทีละตัว)
- ✅ นิยามเจ้าของผลมีที่เดียว (`isOwner`) Sharing ใช้ผ่าน public/
- ⚠️ **FK RESTRICT:** ผลที่มีลิงก์ลบไม่ได้ ต้องคิดใหม่เมื่อมีฟีเจอร์ลบผลหรือลบบัญชี (ตอนนี้ `test_result.user_id` ก็เป็น RESTRICT อยู่แล้ว)
- ⚠️ **ไม่มี rate-limit (OWASP API4):** ทั้ง 3 endpoint ติด `TODO(security-debt)` ... `SD-1` เป็นหนี้ร่วมกับ submit/claim ใน backlog Epic 5
- ✅ **415 (ปรับ 3 ธ.ค. 2026 ตาม code review 7-3; เดิมเป็น Known gap):** `Content-Type` ที่ไม่ใช่ JSON ของ POST /share และ POST /test/submit ได้ `415` ในรูป error กลาง `UNSUPPORTED_MEDIA_TYPE` (แปลงที่ `globalErrorHandler`) ประกาศใน OpenAPI และมีเทสล็อก (`server/src/request-limits.test.ts`) พร้อมเพดาน body 16 KB ที่ตอบ `413` `PAYLOAD_TOO_LARGE`
- ⚠️ **ฐาน test:** `seedReferenceData` ใช้ `onConflictDoNothing` จึงไม่อัปเดตแถวเดิม ถ้าแก้ seed ของคู่ที่มีอยู่แล้ว ฐาน `mbti_test` จะยังเป็นค่าเก่า (เทส pure ของ label อ่าน `seed-data.ts` ตรงๆ จึงเห็นค่าใหม่) (วิเคราะห์/สังเกต — ยังไม่ได้ทดสอบ)
- ⚠️ **การเช็กเจ้าของกับ insert ของ POST /share ไม่อยู่ใน transaction เดียวกัน** ผลอาจถูก claim ระหว่างนั้นได้ ยอมรับได้เพราะลิงก์ผูกกับผล ไม่ได้ผูกกับเจ้าของ แต่ยังไม่มีเทสครอบ
- ⚠️ **ลิงก์ที่หลุดออกไปเปิดได้ตลอด** เพราะไม่มีวันหมดอายุและไม่มีการเพิกถอน

## Alternatives Considered (สิ่งที่ไม่ได้ทำ)
- **เช็กก่อนแล้วค่อยสร้างลิงก์:** ปัดตก เพราะมีช่องว่างระหว่างเช็กกับเขียน: request ที่สองซึ่งเช็กแล้วไม่เจอก่อนอีกฝั่ง commit จะ INSERT ชน UNIQUE(result_id) ได้ error แทนที่จะได้ลิงก์เดิม (ถ้าไม่มี UNIQUE จะได้ 2 แถว) (วิเคราะห์ตามพฤติกรรม unique index ของ Postgres — ยังไม่ได้ทดสอบ)
- **`ON CONFLICT DO UPDATE ... RETURNING`:** ปัดตก เพราะได้แถวคืนทุกครั้ง จึงแยก 201/200 ไม่ได้ถ้าไม่ใช้ `xmax` (วิเคราะห์/สังเกต — ยังไม่ได้ทดสอบ)
- **มี `shareUrl` ใน response:** ปัดตก ให้ frontend ประกอบ URL เอง
- **ให้ข้อยกเว้นกับ `src/sharing/acl/` ในกฎ dependency:** ปัดตกใน S0 เพราะ ACL ก็ต้องผ่าน public/ เหมือนกัน
- **ใช้ `getResult` ของ Assessment:** ปัดตก เพราะโหลด compatibility และแตะแคชเกินจำเป็น
- **กฎ depcruise ล็อกรายชื่อผู้เรียก `findResultAfterShareTokenCheck`:** ไม่ทำ
  - id ปลอมเกิดได้ทางเดียวคือการ cast ซึ่งล็อกด้วยเทสแล้ว
  - กฎแบบรายชื่อต้องย้ายฟังก์ชันไปไฟล์แยก เลิก re-export จาก index และแก้รายชื่อทุกครั้งที่มีผู้เรียกใหม่ (วิเคราะห์/สังเกต — ยังไม่ได้ทดสอบ)
- **`vi.mock` spy ยืนยันว่า "โหลดผลไม่ถูกเรียกเมื่อ token ไม่พบ":** ไม่ทำ เพราะ branded type ทำให้กรณีนี้เกิดไม่ได้ตั้งแต่ compile และไม่เปิด pattern `vi.mock` ใหม่
- **แคช compatibility (CACHE-1) ใน compare:** ไม่ใช้ใน Epic นี้
- **วันหมดอายุ การเพิกถอน การนับจำนวนเปิดลิงก์ และ OG image:** อยู่นอกขอบเขต

## หมายเหตุอัปเดต (2026-12-03)
- path ในเอกสารนี้ย้ายไปอยู่ใต้ `/api` แล้ว (`/api/share`, `/api/share/{shareToken}`, `/api/share/{shareToken}/compare`, `/api/results/{resultId}`) ดู ADR-007
