// Review finding 4-2: the frontend gets the questions from the API, so ids cannot drift.
// Only id, scene, left and right leave the server: never the axis or the pole of a question.
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, OPENAPI_CONFIG } from "../../app";
import { createDb } from "../../db/client";
import { clearTestData } from "../../db/testing/test-database";
import { testDatabaseUrl } from "../../db/testing/test-db-url";
import { QUESTIONS } from "../services/question-bank";

const url = testDatabaseUrl();
const pool = new pg.Pool({ connectionString: url });
const { db, close } = createDb(url);
const app = createApp(db);

beforeAll(() => clearTestData(pool));
afterAll(async () => {
  await clearTestData(pool);
  await pool.end();
  await close();
});

// Written out here, not imported from the bank: a changed wording must fail this file.
// CONTENT-3: generated from the approved table of the ticket, never typed by hand.
const APPROVED: Record<number, readonly [scene: string, left: string, right: string]> = {
  1: ["เลิกเรียนคาถาภาคปฏิบัติ พลังเวทใกล้หมด", "แวะห้องโถงใหญ่คุยกับเพื่อนให้ชาร์จพลัง", "กลับหอเงียบๆ ให้ใจสงบก่อน"],
  2: ["วันแรกของชั้นเรียนใหม่ ไม่รู้จักใครเลย", "นั่งสังเกตก่อน รอจังหวะที่เหมาะ", "เดินเข้าไปทักคนแรกที่เจอ"],
  3: ["คิดวิธีแก้ปริศนาประตูเวทอยู่", "พูดทบทวนกับเพื่อนไปด้วย ความคิดชัดตอนพูด", "คิดในใจให้ตกผลึก แล้วค่อยบอก"],
  4: ["งานเลี้ยงฉลองปิดเทอม", "ชอบมุมเล็กๆ คุยลึกกับไม่กี่คน", "ชอบลานใหญ่ที่คนเต็ม ยิ่งคึกยิ่งสนุก"],
  5: ["มีเรื่องสำคัญอยากบอกเพื่อนสนิท", "ไปหาที่หอแล้วเล่าให้ฟังตรงนั้นเลย", "เขียนจดหมายส่งนกฮูก จัดคำให้ครบก่อน"],
  6: ["อาจารย์เลือกให้ขึ้นเวทีสาธิตคาถา", "อยากอยู่หลังฉากมากกว่า", "ตื่นเต้นและชอบ ได้เป็นจุดสนใจ"],
  7: ["ได้วันว่างทั้งวัน", "ชวนคนไปเที่ยวตลาดเวทมนตร์", "หลบไปอ่านตำราหรือทำสิ่งที่รักคนเดียว"],
  8: ["คิดคาถาใหม่ได้สำเร็จ", "ซ้อมคนเดียวจนมั่นใจก่อนค่อยเปิดเผย", "อยากโชว์ให้เพื่อนดูทันที"],
  9: ["วงกลุ่มเพื่อนของตัวเอง", "รู้จักคนหลากหลาย ทักได้ทุกกลุ่ม", "มีเพื่อนสนิทไม่กี่คน ลึกซึ้ง"],
  10: ["ได้ตำราคาถาเล่มใหม่", "ทำตามขั้นตอนที่เขียนไว้ทีละข้อ", "จับหลักการให้ได้ แล้วดัดแปลงตามใจ"],
  11: ["เดินผ่านปราสาทเก่าแก่", "จินตนาการว่าเคยมีเรื่องราวอะไรซ่อนอยู่", "สังเกตรอยแตก ลวดลาย สิ่งที่เห็นจริง"],
  12: ["เล่าเหตุการณ์ในห้องทดลองให้เพื่อนฟัง", "เล่าตามลำดับว่าเกิดอะไรขึ้นบ้าง", "เล่าภาพรวมและความหมายของมัน"],
  13: ["ความรู้แบบไหนน่าสนใจกว่า", "ทฤษฎีใหม่ๆ แม้ยังไม่รู้จะใช้ตอนไหน", "วิชาที่เอาไปใช้ได้จริงทันที"],
  14: ["ต้องเลือกวิธีร่ายเวทในสถานการณ์เสี่ยง", "ใช้วิธีมาตรฐานที่พิสูจน์แล้วว่าได้ผล", "ลองผสมวิธีใหม่ที่ยังไม่มีใครลอง"],
  15: ["สอนรุ่นน้องเรื่องการควบคุมพลัง", "เปรียบเป็นภาพและแนวคิดให้เห็นหลัก", "ยกตัวอย่างที่จับต้องได้ให้ลองทำ"],
  16: ["เพื่อนถามถึงอนาคตหลังเรียนจบ", "โฟกัสสิ่งที่ต้องทำตอนนี้ก่อน", "มองภาพไกลว่าทุกอย่างนำไปสู่อะไร"],
  17: ["ต้องไว้ใจอะไรสักอย่างเพื่อตัดสินใจ", "สัญชาตญาณที่รู้สึกว่าใช่", "ประสบการณ์และข้อเท็จจริงที่เห็น"],
  18: ["คิดไอเดียค้นคว้าสำหรับโครงงานเวท", "ต่อยอดจากของที่มีอยู่จริง ปรับให้ดีขึ้น", "คิดสิ่งที่ยังไม่เคยมีมาก่อน"],
  19: ["เพื่อนปรุงน้ำยาพลาดและมาขอคำแนะนำ", "ชี้ว่าพลาดตรงไหนอย่างตรงไปตรงมา", "ให้กำลังใจก่อน แล้วค่อยบอกจุดแก้"],
  20: ["ต้องตัดสินใจเรื่องสำคัญของกลุ่ม", "ดูว่าใครได้รับผลกระทบและรู้สึกอย่างไร", "ดูข้อเท็จจริงและเหตุผลเป็นหลัก"],
  21: ["อยากถูกจดจำในแบบไหน", "คนที่ฉลาดและแม่นยำ", "คนที่ใจดีและเข้าใจคนอื่น"],
  22: ["กฎของสถาบันถูกท้าทาย", "ควรยืดหยุ่นตามเหตุจำเป็นของแต่ละคน", "กฎต้องใช้กับทุกคนเท่ากันจึงยุติธรรม"],
  23: ["โต้เถียงกับเพื่อนเรื่องแผน", "ยึดเหตุผล แม้อีกฝ่ายจะไม่พอใจ", "รักษาบรรยากาศ ยอมถอยได้เพื่อความสัมพันธ์"],
  24: ["เป็นหัวหน้ากลุ่มภารกิจ", "เข้าใจสภาพของลูกทีมแต่ละคนก่อน", "ตัดสินเด็ดขาดโดยดูที่ผลลัพธ์"],
  25: ["เพื่อนเล่าว่ากำลังเครียดมาก", "เสนอวิธีแก้ปัญหาให้", "นั่งฟังอยู่เป็นเพื่อน"],
  26: ["ต้องให้คำวิจารณ์ผลงานของเพื่อน", "เลือกคำนุ่มนวลเพื่อไม่ให้เสียใจ", "พูดตรงๆ ให้ชัด เพราะมีประโยชน์กว่า"],
  27: ["ต้องเลือกสมาชิกเข้าทีมแข่งเวท", "เลือกคนที่เก่งที่สุดตามผลฝึก", "เลือกคนที่เข้ากับทีมและเต็มใจช่วยกัน"],
  28: ["สัปดาห์สอบเวทใกล้เข้ามา", "วางตารางอ่านล่วงหน้าเป็นขั้นเป็นตอน", "ลุยตามอารมณ์ ใกล้วันสอบค่อยเร่งเครื่อง"],
  29: ["ได้รับภารกิจกลุ่มใหม่", "เริ่มลงมือก่อน แล้วปรับแผนระหว่างทาง", "ตกลงแผนและหน้าที่ให้ชัดก่อนเริ่ม"],
  30: ["ห้องพักของตัวเอง", "ของวางเป็นที่เป็นทาง หยิบง่าย", "กองดูรก แต่รู้ว่าอะไรอยู่ตรงไหน"],
  31: ["แผนวันนี้ถูกเปลี่ยนกะทันหัน", "สนุกที่ได้ลองไปตามจังหวะ ไม่ต้องรีบจัดใหม่", "รีบจัดแผนใหม่ให้ชัด แล้วลุยต่ออย่างมั่นใจ"],
  32: [
    "กำลังทำการบ้านอยู่ แล้วมีเรื่องน่าสนใจอื่นแทรกเข้ามา",
    "ทำให้เสร็จก่อน ค่อยไปดูเรื่องนั้น",
    "ไปดูเลย เดี๋ยวค่อยกลับมาทำต่อ",
  ],
  33: ["ต้องเลือกระหว่างหลายตัวเลือก", "เปิดตัวเลือกไว้นานๆ เผื่อมีสิ่งที่ดีกว่า", "เลือกแล้วจบ ไปต่อ"],
  34: ["ไปทริปที่หมู่บ้านเวทมนตร์", "จองที่พักและวางเส้นทางล่วงหน้า", "ไปแล้วค่อยดูว่าเจออะไรระหว่างทาง"],
  35: ["รายการสิ่งที่ต้องทำ", "จดไว้หลวมๆ หรือไม่จดเลย ทำตามสถานการณ์", "ชอบจดและติ๊กทีละข้อ รู้สึกดี"],
  36: ["มีเรื่องที่ยังไม่ได้ข้อสรุป", "อยากสรุปให้จบ แล้วใจโล่งไปต่อ", "ปล่อยเรื่องเปิดไว้ก่อน รอข้อมูลเพิ่มแล้วค่อยสรุป"],
};

type Body = { questions: Array<{ id: number; scene: string; left: string; right: string }> };
const getQuestions = async () => (await app.request("/api/questions")).json() as Promise<Body>;
const submit = (ids: number[]) =>
  app.request("/api/test/submit", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ answers: ids.map((questionId) => ({ questionId, value: 3 })) }),
  });

describe("GET /api/questions", () => {
  it("is public and answers 200 with exactly { questions: [{ id, scene, left, right }] }", async () => {
    const res = await app.request("/api/questions");
    const body = (await res.json()) as Body;

    expect(res.status).toBe(200);
    expect(Object.keys(body)).toEqual(["questions"]);
    expect(body.questions).toHaveLength(QUESTIONS.length);
    for (const question of body.questions) {
      expect(Object.keys(question)).toEqual(["id", "scene", "left", "right"]);
    }
  });

  it("sends the approved scene, left and right: no axis, no pole, no letter of a direction", async () => {
    const { questions } = await getQuestions();

    expect(questions).toHaveLength(Object.keys(APPROVED).length);
    for (const { id, scene, left, right } of questions) {
      expect([scene, left, right], `question ${id}`).toEqual(APPROVED[id]);
    }
    expect(JSON.stringify(questions)).not.toMatch(/pole|dichotomy|\b(EI|SN|TF|JP)\b/i);
  });

  it("lists ids 1..36 in order", async () => {
    const { questions } = await getQuestions();

    expect(questions.map((q) => q.id)).toEqual(Array.from({ length: 36 }, (_, i) => i + 1));
  });

  it("the ids it sends are exactly the ids submit accepts", async () => {
    const ids = (await getQuestions()).questions.map((q) => q.id);

    expect((await submit(ids)).status).toBe(201);
    // Swapping any one of them for an id that was not sent is refused.
    const outside = Math.max(...ids) + 1;
    for (const index of ids.keys()) {
      expect((await submit(ids.map((id, i) => (i === index ? outside : id)))).status).toBe(400);
    }
  });

  it("is documented as public, with exactly id, scene, left and right", () => {
    const doc = app.getOpenAPIDocument(OPENAPI_CONFIG) as any;
    const operation = doc.paths["/api/questions"]?.get;

    expect(operation?.security).toBeUndefined();
    expect(Object.keys(operation.responses).sort()).toEqual(["200", "500"]);
    expect(Object.keys(doc.components.schemas.Question.properties)).toEqual([
      "id",
      "scene",
      "left",
      "right",
    ]);
  });
});
