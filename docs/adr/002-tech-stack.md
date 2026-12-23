# ADR-002: Tech Stack — Cloudflare Workers + Neon (Hybrid)

**Status:** ✅ Accepted (2026-11-23)

## Context
ผู้ใช้ต้องการฝึกของใหม่ (Cloudflare, Next.js+TanStack Query, Better Auth) แทนการใช้ stack เดิมที่พิสูจน์แล้ว
(Vercel+Render+Neon จากโปรเจกต์แรก) เพื่อการเรียนรู้ — และยังต้องการฝึก transaction/ACID เต็มรูปแบบ

## Decision
| Layer | เลือก | เหตุผล |
| --- | --- | --- |
| Frontend | Next.js + TanStack Query | ของใหม่ที่อยากฝึก |
| Backend Runtime | Cloudflare Workers (Hono) | Edge, V8 isolate ไม่มี cold-spin-down แบบ Render free tier |
| Database | **Neon Postgres** (ไม่ใช่ Cloudflare D1) | D1 (SQLite-based) ไม่รองรับ interactive `BEGIN TRANSACTION` — ขัดกับเป้าหมายฝึก ACID โดยตรง |
| ORM | Drizzle | ยืนยันจาก tech stack template ส่วนตัวของผู้ใช้ |
| Auth | Better Auth + OAuth | รองรับ Hono/Workers/Drizzle/Neon ครบ, มี provider สำเร็จรูป 30+ ตัว |

เหตุผลหลักของ "Hybrid" (Workers รัน compute, Neon เก็บข้อมูล แทนที่จะใช้ D1 ล้วน):
รักษาความสามารถทำ transaction/ACID จริงไว้ ซึ่งเป็นเป้าหมายการเรียนรู้หลักของโปรเจกต์นี้

## Consequences
- ✅ ได้ฝึก Cloudflare ecosystem ของใหม่ตามที่ต้องการ
- ✅ ยังฝึก transaction/ACID เต็มรูปแบบได้ (ผ่าน Neon)
- ⚠️ Next.js บน Cloudflare ต้องพึ่ง `vinext` adapter ที่ยังใหม่/ไม่ stable เต็มที่ (ความเสี่ยงหลักของ stack นี้)
- ⚠️ Neon serverless driver ต้องใช้ HTTP แทน raw TCP (ข้อจำกัดจาก Workers runtime)

## Alternatives Considered
- **Vercel + Render + Neon (stack เดิมจากโปรเจกต์แรก)** — ปลอดภัยกว่า เรียนรู้น้อยกว่า ปัดตกเพราะผู้ใช้ต้องการฝึกของใหม่โดยเฉพาะ
- **Cloudflare D1 ล้วน (ไม่ใช้ Neon)** — ปัดตกเพราะไม่รองรับ interactive transaction ขัดกับเป้าหมายการเรียนรู้

## หมายเหตุ 2026-12-04: Workers ต่อ Neon ด้วย Hyperdrive + `pg`

**ตัดสินแล้ว (ยังไม่ได้ทำและยังไม่ได้ทดสอบ):** production ใช้ Hyperdrive + `pg` (`drizzle-orm/node-postgres`)

- **เลือก Hyperdrive + `pg`:** ใช้ `db.transaction()` ของ claim ต่อได้ เป็น driver เดียวกับ dev และเทส และเอกสาร Cloudflare แนะนำ `pg` สำหรับ Hyperdrive
- **ทิ้ง Neon HTTP** (`drizzle-orm/neon-http`): `db.transaction()` โยน `No transactions support in neon-http driver` ทำให้ claim พัง (code review 8-1, ยืนยันจากซอร์สของ library ยังไม่ได้รันกับ Neon)
- **ทิ้ง Neon WebSocket** (`drizzle-orm/neon-serverless`): ปัญหาไม่ใช่ transaction แต่เป็น driver คนละตัวกับ dev และเทส ต้องเพิ่ม package `@neondatabase/serverless` และเปลี่ยนโค้ดที่ผูกกับ type `NodePgDatabase`
- **ข้อความใน Consequences ที่ว่าต้องใช้ HTTP แทน raw TCP ล้าสมัยแล้ว:** เอกสาร Hyperdrive รองรับ `pg` บน Workers และ `pg` มีทางต่อ TCP ผ่าน `cloudflare:sockets`

### เงื่อนไขของ D-1 (ยังไม่ได้พิสูจน์)

1. สร้าง Hyperdrive แบบปิด query cache (`--caching-disabled`) เพราะมี auth/session และอ่านหลังเขียน เอกสารระบุว่า cache เปิดเป็นค่าเริ่มต้น และการเขียนไม่ล้าง cache
2. สร้าง db client และ auth ภายใน handler ไม่ใช้ connection ข้าม request
3. เปิด Node.js compatibility: ตั้ง `nodejs_compat` หรือใช้ compatibility date ตั้งแต่ `2026-08-04` ซึ่งเปิดให้เอง
4. คู่มือ Better Auth บน Cloudflare ระบุว่า auth instance ระดับ module ถือ client ที่เปิด connection ค้างไม่ได้ เช่น `pg` pool แม้ผ่าน Hyperdrive และแนะนำ driver แบบ HTTP แทน ข้อ 2 น่าจะเลี่ยงกรณีนี้ได้ (วิเคราะห์ คู่มือไม่ได้ยืนยันวิธีนี้) จึงต้องทดสอบจริง
5. smoke test บน Workers จริง: claim, sign-in ครั้งแรก, อ่าน session หลัง logout
6. ข้อเสนอ: `db:seed` และ `db:migrate` ต่อ Neon ตรง ไม่ผ่าน Hyperdrive (เอกสารที่อ้างอิงไม่ได้พูดเรื่องนี้)

อ้างอิง (อ่านเมื่อ 2026-12-04):
- https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/
- https://developers.cloudflare.com/hyperdrive/concepts/query-caching
- https://developers.cloudflare.com/hyperdrive/concepts/connection-lifecycle
- https://better-auth.com/docs/guides/cloudflare
- `.scratch/workers-compat/REPORT.md` (สำรวจโค้ดก่อนตัดสินใจ)

## หมายเหตุ 2026-12-08: ยอมรับ prerelease ของฝั่งหน้าบ้าน

- **ตัดสินแล้ว:** pin ตรงตัว 3 ตัว: `vinext 1.4.7` (beta), `@cloudflare/vite-plugin 2.0.0-rc.9`, `cf 1.0.0-rc.7`
- **ผลตรวจ `cf`:** ของ Cloudflare จริง (maintainer ชุดเดียวกับ `wrangler`, provenance ชี้ `github.com/cloudflare/cf`; อ่านจาก metadata ไม่ได้ verify ลายเซ็นเอง)
- **เหตุผล:** `vinext` คือ adapter ที่ ADR นี้เลือก · plugin รุ่น 1 ไม่เห็น `cloudflare.config.ts` (dev ตอบ 404 ทุกหน้า) · ไฟล์นั้น import `cf/config`
- **จุดทบทวน:** (ก) ตอนปิด Epic ④ (ข) ก่อน D-1 ตรวจว่าเอกสารทางการของ Cloudflare (https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/) และ README ของ vinext ยังเขียน beta หรือ experimental ไหม และมีรุ่นใหม่ไหม (2026-12-08: เอกสาร Cloudflare เขียน "vinext is in beta." ส่วน README ใน package ไม่มีป้ายของ vinext เอง)
  - ยกเวอร์ชันเฉพาะเมื่อพ้น beta หรือเจอบั๊กที่รุ่นใหม่แก้ แล้วรันเทสทั้งชุด + proxy 4 ข้อซ้ำ · ที่ D-1 ให้ลอง `cf` rc.9 คู่กับ plugin rc.9
- **เงื่อนไขหยุด:** ถ้า D-1 ล้มเพราะกลุ่มนี้ ให้ทบทวนเฟรมเวิร์ก
- รายละเอียด: `.scratch/frontend-foundation/HANDOFF.md`
