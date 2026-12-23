// CONTENT-1: locks the decided content of all 16 types (house, character name, description).
// The literal table below is the agreed text and is deliberately NOT derived from seed-data.ts:
// it is the independent copy the seed is checked against. Other tests take their expected
// character/house values from seed-data.ts, so this is the one place that pins the wording.
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { testDatabaseUrl } from "../../db/testing/test-db-url";
import { CHARACTERS, MBTI_TYPES } from "./seed-data";

// [type, house, tagline, body]. description = tagline + blank line + body (one column).
const EXPECTED = [
  [
    "INTJ",
    "Foxwit",
    "คนที่วางแผนไว้ล่วงหน้าสามก้าวเสมอ",
    "เงียบๆ แต่หัวไม่เคยหยุดคิด ชอบมองภาพใหญ่แล้วไล่วางแผนทีละขั้น พูดน้อยแต่ทุกคำมีน้ำหนัก ในโรงเรียนเวทมนตร์ คือคนที่รู้ก่อนใครว่าข้อสอบจะออกอะไร แต่มักแบกทุกอย่างไว้คนเดียวจนลืมขอความช่วยเหลือ",
  ],
  [
    "INTP",
    "Foxwit",
    "คนที่ปล่อยให้สมองเดินไปไกลกว่าตัวเองเสมอ",
    "สงสัยทุกเรื่องและต้องรู้ให้ถึงรากว่ามันทำงานยังไง จมกับไอเดียของตัวเองจนลืมเวลา ลืมกินข้าว และลืมตอบแชท ในโรงเรียนเวทมนตร์ คือคนที่หายเข้าห้องสมุดทั้งวันแล้วโผล่มาพร้อมคาถาใหม่ที่ไม่มีใครเคยคิด แต่มักคิดเยอะกว่าลงมือทำ",
  ],
  [
    "ENTJ",
    "Foxwit",
    "คนที่ลุกขึ้นนำก่อนใครจะทันถามว่าใครเป็นหัวหน้า",
    "ตัดสินใจเร็ว พูดตรง และมีเป้าหมายชัดเสมอ ชอบเห็นทั้งทีมไปถึงเส้นชัยด้วยกัน ในโรงเรียนเวทมนตร์ คือประธานนักเรียนที่ทุกคนไว้ใจให้คุมงานใหญ่ แต่บางทีก็เร็วเกินจนคนข้างหลังตามแทบไม่ทัน",
  ],
  [
    "ENTP",
    "Foxwit",
    'คนที่ถามว่า "แล้วถ้าลองอย่างอื่นล่ะ?" ได้ทุกเรื่อง',
    "มีไอเดียใหม่ทุกวัน ชอบเถียงเพื่อความสนุก และเห็นกฎทุกข้อเป็นเกมให้หาทางเล่นนอกกรอบ เข้ากับคนง่ายและทำให้บรรยากาศไม่เคยเงียบ ในโรงเรียนเวทมนตร์ คือคนที่ดัดแปลงคาถาเล่นๆ จนครูต้องกุมขมับ แต่มักเริ่มโปรเจกต์ใหม่ก่อนอันเก่าจะเสร็จ",
  ],
  [
    "INFJ",
    "Moonmoth",
    "คนที่เข้าใจความรู้สึกคนอื่นก่อนที่เขาจะพูดออกมา",
    "อ่านอารมณ์คนได้ละเอียดจนเหมือนมีตาที่สาม ใจดีแต่มีหลักการแน่วแน่ และฝันถึงโลกที่ดีกว่าอย่างจริงจัง ในโรงเรียนเวทมนตร์ คือคนที่เพื่อนๆ เดินมาปรึกษาตอนดึกโดยไม่รู้ตัวว่าทำไม แต่มักเก็บความรู้สึกตัวเองไว้จนเหนื่อยใจเงียบๆ และถ้าใครข้ามเส้นซ้ำๆ เธอจะเงียบหายไปโดยไม่ต้องทะเลาะ",
  ],
  [
    "INFP",
    "Moonmoth",
    "คนที่มีโลกทั้งใบอยู่ในหัวและหัวใจ",
    "ละเอียดอ่อน จินตนาการล้นเหลือ และยึดค่านิยมของตัวเองอย่างเงียบๆ แต่แน่วแน่ มักมีเพลง เรื่องราว หรือตัวละครโปรดที่รู้สึกเหมือนเป็นส่วนหนึ่งของตัวเอง ในโรงเรียนเวทมนตร์ คือคนที่นั่งฝันกลางวันใต้ต้นไม้ใหญ่จนครูต้องเรียกชื่อสองรอบ แต่บางทีก็เก็บความฝันไว้ในหัวนานจนไม่ได้เริ่มลงมือสักที",
  ],
  [
    "ENFJ",
    "Moonmoth",
    "คนที่ทำให้ทุกคนรู้สึกว่าตัวเองสำคัญ",
    "อบอุ่น มีเสน่ห์ และเห็นศักยภาพในตัวคนอื่นก่อนที่เจ้าตัวจะเห็น ชอบรวมคนให้เป็นทีมและช่วยให้ทุกคนไปถึงฝัน ในโรงเรียนเวทมนตร์ คือรุ่นพี่ที่ทุกคนอยากเข้าไปคุยด้วยและมักเป็นคนจัดกิจกรรมของบ้าน แต่ใส่ใจคนอื่นมากจนลืมดูแลตัวเอง",
  ],
  [
    "ENFP",
    "Moonmoth",
    "คนที่ทำให้ทุกที่ที่ไปมีสีสันขึ้นมาทันที",
    "กระตือรือร้น เป็นมิตร และเห็นความเป็นไปได้ในทุกอย่าง คุยกับใครก็สนิทได้ในห้านาทีและมีไอเดียสนุกๆ ผุดตลอด ในโรงเรียนเวทมนตร์ คือคนที่ชวนทั้งบ้านไปผจญภัยกลางดึกโดยไม่มีแผน แต่ความสนใจเปลี่ยนเร็วจนงานที่ค้างไว้กองสูง",
  ],
  [
    "ISTJ",
    "Wolfward",
    "คนที่พูดว่าจะทำ แล้วทำจริงทุกครั้ง",
    "จริงจัง เป็นระเบียบ และเชื่อถือได้ที่สุดในกลุ่ม ชอบทำตามแผนและรักษาคำพูดมากกว่าคำหวาน ในโรงเรียนเวทมนตร์ คือคนที่ส่งการบ้านก่อนกำหนดเสมอและมีสมุดจดครบทุกวิชา แต่บางทีก็ยึดวิธีเดิมแน่นจนไม่อยากลองทางใหม่",
  ],
  [
    "ISFJ",
    "Wolfward",
    "คนที่จำได้ว่าคุณชอบกินอะไร และเตรียมไว้ให้โดยไม่ต้องบอก",
    "อ่อนโยน ใส่ใจรายละเอียด และดูแลคนรอบตัวอย่างเงียบๆ จำเรื่องเล็กๆ ของทุกคนได้เสมอ ในโรงเรียนเวทมนตร์ คือคนที่แอบเตรียมยาและขนมไว้ให้เพื่อนก่อนสอบโดยไม่เคยเอ่ยปากเอาความดี แต่มักเกรงใจจนไม่กล้าปฏิเสธและรับงานคนอื่นมาแบกเอง",
  ],
  [
    "ESTJ",
    "Wolfward",
    "คนที่ทำให้ทุกอย่างเดินตามระบบ และงานเสร็จตรงเวลา",
    "ตรงไปตรงมา จัดการเก่ง และชอบให้ทุกอย่างมีกฎมีขั้นตอนชัดเจน ในโรงเรียนเวทมนตร์ คือหัวหน้าห้องที่ทำตารางกิจกรรมทั้งเทอมเสร็จตั้งแต่วันแรก ทุกคนรู้ว่าพึ่งได้ แต่บางทีก็พูดตรงจนคนฟังสะดุ้งและไม่ค่อยอดทนกับคนที่ทำงานช้า",
  ],
  [
    "ESFJ",
    "Wolfward",
    "คนที่ทำให้ทุกคนในบ้านรู้สึกว่าที่นี่คือบ้านจริงๆ",
    "ร่าเริง ใส่ใจคนรอบข้าง และเก่งเรื่องรวมคนให้อบอุ่น จำวันเกิดทุกคนได้และชอบจัดงานเล็กๆ ให้เพื่อน ในโรงเรียนเวทมนตร์ คือคนที่จัดปาร์ตี้ต้อนรับเด็กใหม่ทุกปี แต่ถ้าใครไม่พอใจเธอ จะรู้สึกหนักใจไปทั้งวันและมักเอาความเห็นของคนอื่นมาคิดมากเกินไป",
  ],
  [
    "ISTP",
    "Swiftwing",
    "คนที่ถอดแยกทุกอย่างเพื่อดูว่ามันทำงานยังไง",
    "เงียบ สงบ และมือไวกว่าปาก ชอบแก้ปัญหาตรงหน้าด้วยการลงมือทำมากกว่าคุยยาว เก่งเรื่องเครื่องมือและกลไก ในโรงเรียนเวทมนตร์ คือคนที่ซ่อมไม้กวาดเพื่อนได้ในห้านาทีโดยไม่พูดสักคำ แต่พูดน้อยจนบางทีเพื่อนไม่รู้ว่าเขาแคร์อยู่ และเบื่อง่ายถ้าเรื่องไม่ท้าทาย",
  ],
  [
    "ISFP",
    "Swiftwing",
    "คนที่รู้สึกทุกอย่างลึกกว่าที่แสดงออกมา",
    "อ่อนโยน รักความอิสระ และมีรสนิยมเป็นของตัวเอง ชอบใช้ศิลปะ ดนตรี หรือการกระทำแทนคำพูด ในโรงเรียนเวทมนตร์ คือคนที่วาดสเกตช์สัตว์วิเศษลงขอบสมุดและเลือกเส้นทางกลับหอแบบไม่เหมือนใคร แต่เกลียดการถูกบังคับ และมักเก็บความรู้สึกไว้เงียบๆ จนไม่มีใครรู้ว่าเธอเสียใจอยู่",
  ],
  [
    "ESTP",
    "Swiftwing",
    "คนที่กระโดดลงไปก่อนแล้วค่อยคิดว่าจะลงยังไง",
    "กล้า ว่องไว และมีเสน่ห์แบบตรงๆ ชอบความตื่นเต้นและแก้ปัญหาเฉพาะหน้าได้เก่งที่สุดในกลุ่ม ในโรงเรียนเวทมนตร์ คือคนที่ชนะการแข่งบินด้วยการเลี้ยวหักศอกกลางอากาศ แต่บางทีก็ลุยเร็วจนลืมอ่านกติกา และเบื่อเร็วกับงานที่ต้องนั่งนิ่ง",
  ],
  [
    "ESFP",
    "Swiftwing",
    "คนที่ทำให้ทุกวินาทีเหมือนงานปาร์ตี้",
    "สนุก ใจกว้าง และเป็นศูนย์กลางของงานเสมอ ชอบทำให้คนรอบตัวยิ้มและใช้ชีวิตอยู่กับตอนนี้เต็มที่ ในโรงเรียนเวทมนตร์ คือคนที่เปลี่ยนห้องเรียนน่าเบื่อให้เป็นโชว์ได้ในพริบตา แต่บางทีก็ใช้เวลาไปกับความสนุกจนลืมเตรียมสอบ",
  ],
] as const;

const expectedByType = EXPECTED.map(([type, house, tagline, body]) => ({
  type,
  house,
  name: type,
  imageUrl: `/characters/${type.toLowerCase()}.webp`, // CONTENT-2; files: seed-images.test.ts
  description: `${tagline}\n\n${body}`,
}));

const pool = new pg.Pool({ connectionString: testDatabaseUrl() });
afterAll(() => pool.end());

describe("CONTENT-1 content lock — seed-data.ts (pure, no database)", () => {
  it("covers exactly the 16 types, once each", () => {
    expect(expectedByType).toHaveLength(16);
    expect(new Set(expectedByType.map((e) => e.type)).size).toBe(16);
    expect(MBTI_TYPES.map((t) => t.typeCode).sort()).toEqual(
      expectedByType.map((e) => e.type).sort(),
    );
  });

  it("every type has the agreed house", () => {
    expect(
      MBTI_TYPES.map((t) => ({ type: t.typeCode, house: t.house })).sort((a, b) =>
        a.type.localeCompare(b.type),
      ),
    ).toEqual(
      expectedByType
        .map((e) => ({ type: e.type, house: e.house }))
        .sort((a, b) => a.type.localeCompare(b.type)),
    );
  });

  it("every character is named exactly like its type, with the agreed description and picture path", () => {
    expect(
      [...CHARACTERS]
        .map((c) => ({
          type: c.mbtiType,
          name: c.name,
          imageUrl: c.imageUrl,
          description: c.description,
        }))
        .sort((a, b) => a.type.localeCompare(b.type)),
    ).toEqual(
      expectedByType
        .map((e) => ({
          type: e.type,
          name: e.name,
          imageUrl: e.imageUrl,
          description: e.description,
        }))
        .sort((a, b) => a.type.localeCompare(b.type)),
    );
  });

  it("4 houses of 4 types: Foxwit, Moonmoth, Wolfward, Swiftwing", () => {
    const typesIn = (house: string) =>
      MBTI_TYPES.filter((t) => t.house === house)
        .map((t) => t.typeCode as string)
        .sort();
    expect([...new Set(MBTI_TYPES.map((t) => t.house))].sort()).toEqual([
      "Foxwit",
      "Moonmoth",
      "Swiftwing",
      "Wolfward",
    ]);
    expect(typesIn("Foxwit")).toEqual(["ENTJ", "ENTP", "INTJ", "INTP"]);
    expect(typesIn("Moonmoth")).toEqual(["ENFJ", "ENFP", "INFJ", "INFP"]);
    expect(typesIn("Wolfward")).toEqual(["ESFJ", "ESTJ", "ISFJ", "ISTJ"]);
    expect(typesIn("Swiftwing")).toEqual(["ESFP", "ESTP", "ISFP", "ISTP"]);
  });

  it("description is tagline + one blank line + body (no stray whitespace)", () => {
    for (const c of CHARACTERS) {
      const parts = c.description.split("\n\n");
      expect(parts, c.mbtiType).toHaveLength(2);
      for (const part of parts) expect(part, c.mbtiType).toBe(part.trim());
      expect(parts[0], c.mbtiType).not.toContain("\n");
      expect(parts[1], c.mbtiType).not.toContain("\n");
    }
  });
});

describe("CONTENT-1 content lock — the seeded test database", () => {
  it("house, character name, image and description of all 16 types match the agreed content", async () => {
    const { rows } = await pool.query<{
      type: string;
      house: string;
      name: string;
      imageUrl: string;
      description: string;
    }>(
      `select i.type_code as type, i.house, c.name, c.image_url as "imageUrl", c.description
       from mbti_type_info i join "character" c on c.mbti_type = i.type_code`,
    );
    expect([...rows].sort((a, b) => a.type.localeCompare(b.type))).toEqual(
      [...expectedByType]
        .sort((a, b) => a.type.localeCompare(b.type))
        .map((e) => ({
          type: e.type,
          house: e.house,
          name: e.name,
          imageUrl: e.imageUrl,
          description: e.description,
        })),
    );
  });
});
