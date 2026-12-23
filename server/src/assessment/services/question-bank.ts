export type Dichotomy = "EI" | "SN" | "TF" | "JP";

/** The two letters of each axis: [first (E/S/T/J), second (I/N/F/P)]. */
type AxisLetters = {
  EI: "E" | "I";
  SN: "S" | "N";
  TF: "T" | "F";
  JP: "J" | "P";
};

export type Question = {
  id: number;
  /** The situation, shown as the heading. */
  scene: string;
  /** What the reader might do, shown on the left side (answer 1 leans here the most). */
  left: string;
  /** The other way, shown on the right side (answer 5 leans here the most). */
  right: string;
  dichotomy: Dichotomy;
  /**
   * The letter of the RIGHT side: the letter a high answer (5) points to.
   * A low answer (1) points to the other letter of the axis.
   */
  pole: AxisLetters[Dichotomy];
};

type Item<D extends Dichotomy> = Pick<Question, "scene" | "left" | "right"> & {
  pole: AxisLetters[D];
};

/**
 * Exactly 9 items per axis: a tenth item, a missing one, or a pole letter of another axis
 * does not compile.
 */
type AxisTable<D extends Dichotomy> = readonly [
  Item<D>,
  Item<D>,
  Item<D>,
  Item<D>,
  Item<D>,
  Item<D>,
  Item<D>,
  Item<D>,
  Item<D>,
];

export const ITEMS_PER_AXIS: AxisTable<Dichotomy>["length"] = 9;

// CONTENT-3: the wording is approved content (36 two-sided questions). Do not edit it here
// without a new approval; list-questions.controllers.test.ts holds the approved copy.
// scene, left and right are sent to clients (GET /api/questions): they must never name the
// axis or the pole.
//
// Layout: ids follow from the position, axis by axis: 1-9 EI, 10-18 SN, 19-27 TF, 28-36 JP
// (fixed, never shuffled here; the client interleaves the axes on screen).
// Each axis has 5 items whose right side is the second letter (I/N/F/P) and 4 whose right
// side is the first letter (E/S/T/J), alternating [second, first, second, ..., second].
// The uneven 5:4 split is on purpose: answering the same end everywhere (all 5 or all 1)
// can never tie, because the 5-item side always outweighs the 4-item side. Answering the
// middle (3) everywhere still ties and goes to the first letter (see scoring.ts).

const EI: AxisTable<"EI"> = [
  {
    scene: "เลิกเรียนคาถาภาคปฏิบัติ พลังเวทใกล้หมด",
    left: "แวะห้องโถงใหญ่คุยกับเพื่อนให้ชาร์จพลัง",
    right: "กลับหอเงียบๆ ให้ใจสงบก่อน",
    pole: "I",
  },
  {
    scene: "วันแรกของชั้นเรียนใหม่ ไม่รู้จักใครเลย",
    left: "นั่งสังเกตก่อน รอจังหวะที่เหมาะ",
    right: "เดินเข้าไปทักคนแรกที่เจอ",
    pole: "E",
  },
  {
    scene: "คิดวิธีแก้ปริศนาประตูเวทอยู่",
    left: "พูดทบทวนกับเพื่อนไปด้วย ความคิดชัดตอนพูด",
    right: "คิดในใจให้ตกผลึก แล้วค่อยบอก",
    pole: "I",
  },
  {
    scene: "งานเลี้ยงฉลองปิดเทอม",
    left: "ชอบมุมเล็กๆ คุยลึกกับไม่กี่คน",
    right: "ชอบลานใหญ่ที่คนเต็ม ยิ่งคึกยิ่งสนุก",
    pole: "E",
  },
  {
    scene: "มีเรื่องสำคัญอยากบอกเพื่อนสนิท",
    left: "ไปหาที่หอแล้วเล่าให้ฟังตรงนั้นเลย",
    right: "เขียนจดหมายส่งนกฮูก จัดคำให้ครบก่อน",
    pole: "I",
  },
  {
    scene: "อาจารย์เลือกให้ขึ้นเวทีสาธิตคาถา",
    left: "อยากอยู่หลังฉากมากกว่า",
    right: "ตื่นเต้นและชอบ ได้เป็นจุดสนใจ",
    pole: "E",
  },
  {
    scene: "ได้วันว่างทั้งวัน",
    left: "ชวนคนไปเที่ยวตลาดเวทมนตร์",
    right: "หลบไปอ่านตำราหรือทำสิ่งที่รักคนเดียว",
    pole: "I",
  },
  {
    scene: "คิดคาถาใหม่ได้สำเร็จ",
    left: "ซ้อมคนเดียวจนมั่นใจก่อนค่อยเปิดเผย",
    right: "อยากโชว์ให้เพื่อนดูทันที",
    pole: "E",
  },
  {
    scene: "วงกลุ่มเพื่อนของตัวเอง",
    left: "รู้จักคนหลากหลาย ทักได้ทุกกลุ่ม",
    right: "มีเพื่อนสนิทไม่กี่คน ลึกซึ้ง",
    pole: "I",
  },
];

const SN: AxisTable<"SN"> = [
  {
    scene: "ได้ตำราคาถาเล่มใหม่",
    left: "ทำตามขั้นตอนที่เขียนไว้ทีละข้อ",
    right: "จับหลักการให้ได้ แล้วดัดแปลงตามใจ",
    pole: "N",
  },
  {
    scene: "เดินผ่านปราสาทเก่าแก่",
    left: "จินตนาการว่าเคยมีเรื่องราวอะไรซ่อนอยู่",
    right: "สังเกตรอยแตก ลวดลาย สิ่งที่เห็นจริง",
    pole: "S",
  },
  {
    scene: "เล่าเหตุการณ์ในห้องทดลองให้เพื่อนฟัง",
    left: "เล่าตามลำดับว่าเกิดอะไรขึ้นบ้าง",
    right: "เล่าภาพรวมและความหมายของมัน",
    pole: "N",
  },
  {
    scene: "ความรู้แบบไหนน่าสนใจกว่า",
    left: "ทฤษฎีใหม่ๆ แม้ยังไม่รู้จะใช้ตอนไหน",
    right: "วิชาที่เอาไปใช้ได้จริงทันที",
    pole: "S",
  },
  {
    scene: "ต้องเลือกวิธีร่ายเวทในสถานการณ์เสี่ยง",
    left: "ใช้วิธีมาตรฐานที่พิสูจน์แล้วว่าได้ผล",
    right: "ลองผสมวิธีใหม่ที่ยังไม่มีใครลอง",
    pole: "N",
  },
  {
    scene: "สอนรุ่นน้องเรื่องการควบคุมพลัง",
    left: "เปรียบเป็นภาพและแนวคิดให้เห็นหลัก",
    right: "ยกตัวอย่างที่จับต้องได้ให้ลองทำ",
    pole: "S",
  },
  {
    scene: "เพื่อนถามถึงอนาคตหลังเรียนจบ",
    left: "โฟกัสสิ่งที่ต้องทำตอนนี้ก่อน",
    right: "มองภาพไกลว่าทุกอย่างนำไปสู่อะไร",
    pole: "N",
  },
  {
    scene: "ต้องไว้ใจอะไรสักอย่างเพื่อตัดสินใจ",
    left: "สัญชาตญาณที่รู้สึกว่าใช่",
    right: "ประสบการณ์และข้อเท็จจริงที่เห็น",
    pole: "S",
  },
  {
    scene: "คิดไอเดียค้นคว้าสำหรับโครงงานเวท",
    left: "ต่อยอดจากของที่มีอยู่จริง ปรับให้ดีขึ้น",
    right: "คิดสิ่งที่ยังไม่เคยมีมาก่อน",
    pole: "N",
  },
];

const TF: AxisTable<"TF"> = [
  {
    scene: "เพื่อนปรุงน้ำยาพลาดและมาขอคำแนะนำ",
    left: "ชี้ว่าพลาดตรงไหนอย่างตรงไปตรงมา",
    right: "ให้กำลังใจก่อน แล้วค่อยบอกจุดแก้",
    pole: "F",
  },
  {
    scene: "ต้องตัดสินใจเรื่องสำคัญของกลุ่ม",
    left: "ดูว่าใครได้รับผลกระทบและรู้สึกอย่างไร",
    right: "ดูข้อเท็จจริงและเหตุผลเป็นหลัก",
    pole: "T",
  },
  { scene: "อยากถูกจดจำในแบบไหน", left: "คนที่ฉลาดและแม่นยำ", right: "คนที่ใจดีและเข้าใจคนอื่น", pole: "F" },
  {
    scene: "กฎของสถาบันถูกท้าทาย",
    left: "ควรยืดหยุ่นตามเหตุจำเป็นของแต่ละคน",
    right: "กฎต้องใช้กับทุกคนเท่ากันจึงยุติธรรม",
    pole: "T",
  },
  {
    scene: "โต้เถียงกับเพื่อนเรื่องแผน",
    left: "ยึดเหตุผล แม้อีกฝ่ายจะไม่พอใจ",
    right: "รักษาบรรยากาศ ยอมถอยได้เพื่อความสัมพันธ์",
    pole: "F",
  },
  {
    scene: "เป็นหัวหน้ากลุ่มภารกิจ",
    left: "เข้าใจสภาพของลูกทีมแต่ละคนก่อน",
    right: "ตัดสินเด็ดขาดโดยดูที่ผลลัพธ์",
    pole: "T",
  },
  { scene: "เพื่อนเล่าว่ากำลังเครียดมาก", left: "เสนอวิธีแก้ปัญหาให้", right: "นั่งฟังอยู่เป็นเพื่อน", pole: "F" },
  {
    scene: "ต้องให้คำวิจารณ์ผลงานของเพื่อน",
    left: "เลือกคำนุ่มนวลเพื่อไม่ให้เสียใจ",
    right: "พูดตรงๆ ให้ชัด เพราะมีประโยชน์กว่า",
    pole: "T",
  },
  {
    scene: "ต้องเลือกสมาชิกเข้าทีมแข่งเวท",
    left: "เลือกคนที่เก่งที่สุดตามผลฝึก",
    right: "เลือกคนที่เข้ากับทีมและเต็มใจช่วยกัน",
    pole: "F",
  },
];

const JP: AxisTable<"JP"> = [
  {
    scene: "สัปดาห์สอบเวทใกล้เข้ามา",
    left: "วางตารางอ่านล่วงหน้าเป็นขั้นเป็นตอน",
    right: "ลุยตามอารมณ์ ใกล้วันสอบค่อยเร่งเครื่อง",
    pole: "P",
  },
  {
    scene: "ได้รับภารกิจกลุ่มใหม่",
    left: "เริ่มลงมือก่อน แล้วปรับแผนระหว่างทาง",
    right: "ตกลงแผนและหน้าที่ให้ชัดก่อนเริ่ม",
    pole: "J",
  },
  {
    scene: "ห้องพักของตัวเอง",
    left: "ของวางเป็นที่เป็นทาง หยิบง่าย",
    right: "กองดูรก แต่รู้ว่าอะไรอยู่ตรงไหน",
    pole: "P",
  },
  {
    scene: "แผนวันนี้ถูกเปลี่ยนกะทันหัน",
    left: "สนุกที่ได้ลองไปตามจังหวะ ไม่ต้องรีบจัดใหม่",
    right: "รีบจัดแผนใหม่ให้ชัด แล้วลุยต่ออย่างมั่นใจ",
    pole: "J",
  },
  {
    scene: "กำลังทำการบ้านอยู่ แล้วมีเรื่องน่าสนใจอื่นแทรกเข้ามา",
    left: "ทำให้เสร็จก่อน ค่อยไปดูเรื่องนั้น",
    right: "ไปดูเลย เดี๋ยวค่อยกลับมาทำต่อ",
    pole: "P",
  },
  {
    scene: "ต้องเลือกระหว่างหลายตัวเลือก",
    left: "เปิดตัวเลือกไว้นานๆ เผื่อมีสิ่งที่ดีกว่า",
    right: "เลือกแล้วจบ ไปต่อ",
    pole: "J",
  },
  {
    scene: "ไปทริปที่หมู่บ้านเวทมนตร์",
    left: "จองที่พักและวางเส้นทางล่วงหน้า",
    right: "ไปแล้วค่อยดูว่าเจออะไรระหว่างทาง",
    pole: "P",
  },
  {
    scene: "รายการสิ่งที่ต้องทำ",
    left: "จดไว้หลวมๆ หรือไม่จดเลย ทำตามสถานการณ์",
    right: "ชอบจดและติ๊กทีละข้อ รู้สึกดี",
    pole: "J",
  },
  {
    scene: "มีเรื่องที่ยังไม่ได้ข้อสรุป",
    left: "อยากสรุปให้จบ แล้วใจโล่งไปต่อ",
    right: "ปล่อยเรื่องเปิดไว้ก่อน รอข้อมูลเพิ่มแล้วค่อยสรุป",
    pole: "P",
  },
];

const TABLES: { readonly [D in Dichotomy]: AxisTable<D> } = { EI, SN, TF, JP };
const AXIS_ORDER: readonly Dichotomy[] = ["EI", "SN", "TF", "JP"];

export const QUESTIONS: readonly Question[] = AXIS_ORDER.flatMap((dichotomy, axisIndex) =>
  TABLES[dichotomy].map((item, i) => ({
    id: axisIndex * ITEMS_PER_AXIS + i + 1,
    scene: item.scene,
    left: item.left,
    right: item.right,
    dichotomy,
    pole: item.pole,
  })),
);
