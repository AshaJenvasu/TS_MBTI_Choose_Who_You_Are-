# ADR-008: โครงโฟลเดอร์ `client/` แบบ feature-based ตาม Bounded Context

**Status:** ✅ Accepted (2026-12-08)

## Context
- ใช้ภาษาเดียวกับ backend (ADR-004) · งานคนละ context ไม่ชนกัน · ย้ายตอนนี้ถูกที่สุด เพราะยังมีแค่ไม่กี่ไฟล์

## Decision
- `app/` = route อย่างเดียว เรียก screen 1 ตัว
- `features/<context>/` ชื่อเดียวกับ `server/src` · ซ้อน `components/`, `api/`, `schemas/` (`hooks/` เมื่อมีของจริง)
- `*-screen.tsx` = ดึงข้อมูล + ประกอบหน้า · component อื่นรับ props อย่างเดียว
- `shared/` = ของที่ใช้ ≥ 2 context (`ui/`, `providers/`, `utils/`)
- ข้อยกเว้น: `scripts/` = เครื่องมือ dev ไม่ถูก import จากโค้ดแอป
- ต้นไม้และกฎที่ใช้งานจริง: หัวข้อ [client/ ใน `.claude/CLAUDE.md`](../../.claude/CLAUDE.md#client-frontend)

## Consequences
- ⚠️ ยังไม่มี lint บังคับขอบเขตระหว่าง context (หนี้)

## Alternatives Considered
- **`components/` + `pages/` รวมที่ top-level (type-based)** — ปัดตก เพราะโตแล้วกลายเป็นกองรวม, ไม่ตรงกับ backend, และใน Next.js โฟลเดอร์ `pages/` เปิด Pages Router
  - ยังใช้หลัก 2 ชั้น Component/Page เหมือนเดิม ต่างแค่ที่วางไฟล์

อ้างอิง: https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md
