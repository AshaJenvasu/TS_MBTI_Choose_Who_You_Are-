# สถาปัตยกรรมตอนรัน

เส้นทึบ = มีในโค้ด · เส้นประ = ยังไม่มี

```mermaid
flowchart LR
  U["👤 Browser"]
  FE["🎨 Frontend · vinext · React · TanStack Query<br/>รูปตัวละคร static"]
  LS[("localStorage<br/>คำตอบร่าง · guest token ต่อผล<br/>id ผลล่าสุด · ลิงก์เพื่อนที่รอเทียบ")]
  subgraph API["🔒 API · Hono · zod-openapi · Bun :8787"]
    MW["🛡️ bodyLimit · session · validate"]
    AS["📝 assessment<br/>ชุดคำถาม · ให้คะแนน"]
    ID["🪪 identity · Better Auth"]
    SH["🔗 sharing"]
  end
  DB[("💾 Postgres 17")]
  CACHE[("⚡ Upstash Redis<br/>เมื่อตั้ง env")]
  G["🔐 Google OAuth"]
  CF["☁️ Cloudflare Workers"]:::future
  NEON[("Neon ผ่าน Hyperdrive")]:::future

  U -->|"dev :5173"| FE
  FE <--> LS
  FE -->|"/api/* rewrite (origin เดียว)<br/>GET /questions<br/>POST /test/submit<br/>GET /results/:resultId + X-Guest-Token<br/>POST /share + X-Guest-Token<br/>GET /share/:shareToken<br/>GET /share/:shareToken/compare + X-Guest-Token"| MW
  FE -.->|"sign-in · ประวัติ · claim"| MW
  MW --> AS
  MW -->|"session · /api/auth/* · /api/me"| ID
  MW --> SH
  SH -->|"assessment/public"| AS
  AS -->|"ผลทดสอบ · ข้อมูลอ้างอิง"| DB
  ID -->|"บัญชี · session"| DB
  SH -->|"share_link"| DB
  AS -->|"ความเข้ากันต่อ type"| CACHE
  ID --> G
  FE -.-> CF
  API -.-> CF
  CF -.-> NEON
  classDef future stroke-dasharray: 5 5
```

## เส้นข้อมูลหลัก

1. **โหลดคำถาม:** `GET /api/questions` ตอบจากชุดคำถามในโค้ด
2. **ส่งคำตอบ:** `POST /api/test/submit` → ให้คะแนน → บันทึก `test_result` เป็นของ user (จาก session) หรือ guest token ใหม่ → `201` มี `resultId` และ `guestToken` → หน้าบ้านเก็บ token ใน localStorage แยกตามผล
3. **ดูผล:** `GET /api/results/:resultId` พร้อม header `X-Guest-Token` (หรือ session cookie) → ตรวจเจ้าของ → type · ตัวละคร · % รายแกน · คู่ที่เข้ากันและเหตุผล
4. **แชร์:** `POST /api/share` + `X-Guest-Token` (หรือ session cookie) → ตรวจเจ้าของ → `shareToken` (1 ผล 1 ลิงก์: ใหม่ `201` · เดิม `200`)
5. **เปิดลิงก์:** `GET /api/share/:shareToken` (public) → type · ตัวละคร · บ้าน · คู่ทอง ไม่มีชื่อหรือ id ของเจ้าของ
6. **เทียบ:** `GET /api/share/:shareToken/compare?myResultId=…` + `X-Guest-Token` (หรือ session cookie) → ตรวจเจ้าของผลของผู้เทียบ → ป้ายความเข้ากัน · type ทั้งสองฝั่ง

## ข้อมูลใน DB

| กลุ่ม | ตาราง |
|---|---|
| ข้อมูลอ้างอิง (seed) | `mbti_type_info` · `character` (เก็บ path รูป) · `mbti_type_compatibility` · `mbti_type_pair_reason` |
| ผลทดสอบ | `test_result`: คะแนน 4 แกน · type · ตัวละคร · `user_id` หรือ `guest_token` (ไม่เก็บคำตอบรายข้อ) |
| บัญชี | `user` · `session` · `account` · `verification` |
| แชร์ | `share_link` |
