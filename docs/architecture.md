# สถาปัตยกรรมตอนรัน (8 ธ.ค. 2026)

ภาพตอนรัน · แก้เมื่อปิด Epic ที่มีกล่อง/ลูกศรใหม่ · โค้ดคือความจริงสูงสุด

## วิธีอ่าน
- เส้นทึบ = มีในโค้ดแล้ว
- เส้นประ = ยังไม่มี/ยังไม่ตัดสิน
- ❓ = ค่า production ที่ยังไม่ตัดสิน

```mermaid
flowchart LR
  subgraph PUBLIC["🌐 Public"]
    U["👤 ผู้ใช้ · Browser"]
    FE["🎨 Frontend — vinext 1.4 · React 19 · TanStack Query<br/>dev: Vite · prod: Cloudflare Workers (มี config · ยังไม่ deploy)"]
    IMG["🖼️ รูปตัวละคร 16 ตัว — static ไปกับ frontend<br/>client/public/characters/*.webp · imageUrl = /characters/intj.webp เป็นต้น"]
  end
  subgraph APP["🔒 Backend — Hono 4 + zod-openapi · dev: Bun · 127.0.0.1:8787 · prod: Workers ❓ ยังไม่มี entry"]
    MW["🛡️ bodyLimit → auth (require/optional) → validate → handler<br/>/api/auth/* → Better Auth handler"]
    RL["🚦 rate limit + request_id — เพิ่มหลัง SD-1 (S-2)"]:::future
    ID["🪪 identity · Better Auth · Google"]
    AS["📝 assessment"]
    SH["🔗 sharing"]
  end
  DB[("💾 Postgres 17 · dev: Docker :5433<br/>เก็บ: ผลทดสอบ · type/ตัวละคร · user + session · share link")]
  NEON[("☁️ Neon ผ่าน Hyperdrive + pg — ทำตอน D-1 (ADR-002)")]:::future
  CACHE[("⚡ Upstash Redis · REST<br/>เก็บ: ความเข้ากันต่อ type · TTL 24 ชม. · เปิดเมื่อมี env")]
  G["🔐 Google OAuth"]

  U -.->|"① HTTP :5173 (dev) · HTTPS (prod) · กดส่งคำตอบ — UI ยังไม่มี (Epic Frontend)"| FE
  FE -.->|"② POST /api/test/submit · JSON + cookie (HttpOnly · SameSite=Lax · Secure บน https)<br/>dev: rewrite → :8787 · prod: proxy ❓"| MW
  MW -->|"③ อ่าน session (optional)"| ID
  ID -->|"SQL · ตาราง session · เมื่อมี session cookie"| DB
  MW -->|"④ ให้คะแนน"| AS
  AS -->|"⑤ TCP · SQL · อ่าน type/ตัวละคร + insert test_result"| DB
  MW -.->|"⑥ 201 · JSON ผลลัพธ์"| FE
  SH -->|"ผ่าน public/index.ts เท่านั้น"| AS
  SH -->|"SQL · share_link"| DB
  AS -->|"HTTPS · GET /results/:id · fail-open 300 ms"| CACHE
  ID -->|"HTTPS · OAuth"| G
  MW -.- RL
  FE --- IMG
  APP -.->|"prod"| NEON
  classDef future stroke-dasharray: 5 5
```

## เส้นหลัก: ส่งคำตอบแบบทดสอบ
- ① ผู้ใช้กดส่งคำตอบที่หน้าบ้าน
- ② หน้าบ้านส่ง `POST /api/test/submit` ไป origin เดียวกัน แล้ว proxy ส่งต่อไป API
- ③ API อ่าน session ถ้ามี (ไม่มีหรือใช้ไม่ได้ = guest) แล้ว validate คำตอบ
- ④ assessment ให้คะแนนและแปลงเป็น MBTI type
- ⑤ อ่าน type/ตัวละคร แล้วบันทึก `test_result` เป็นของ user หรือ guest token ใหม่
- ⑥ ตอบ `201` พร้อมผลลัพธ์ (guest ได้ `guestToken` กลับไปด้วย)

①②⑥ เป็นเส้นประเพราะหน้าบ้านยังไม่เรียก submit · ตอนนี้หน้าบ้านเรียกแค่ `GET /api/questions`

## เหตุผลของการตัดสินใจ
- [ADR-002](adr/002-tech-stack.md): tech stack และ DB driver
- [ADR-004](adr/004-project-folder-structure.md): โครงโฟลเดอร์ backend
- [ADR-006](adr/006-sharing-share-link-and-compare.md): sharing
- [ADR-007](adr/007-single-origin-api-prefix.md): origin เดียว + `/api`
- [ADR-008](adr/008-client-folder-structure.md): โครงโฟลเดอร์ `client/`
