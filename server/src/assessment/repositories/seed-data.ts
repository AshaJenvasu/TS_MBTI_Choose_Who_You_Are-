// Reference data for the 16 MBTI types (CONTENT-1): houses, characters and the compatibility rule.
// imageUrl is a path the client serves from client/public (checked by seed-images.test.ts).
// The wording is pinned by content-lock.test.ts; do not reword it without updating that file.

/**
 * Each type with its golden pair (the type with first and last letter flipped)
 * and its house. Four houses of four types:
 * Foxwit (NT), Moonmoth (NF), Wolfward (SJ), Swiftwing (SP).
 */
export const MBTI_TYPES = [
  { typeCode: "INFJ", goldenPairType: "ENFP", house: "Moonmoth" },
  { typeCode: "INFP", goldenPairType: "ENFJ", house: "Moonmoth" },
  { typeCode: "INTJ", goldenPairType: "ENTP", house: "Foxwit" },
  { typeCode: "INTP", goldenPairType: "ENTJ", house: "Foxwit" },
  { typeCode: "ISFJ", goldenPairType: "ESFP", house: "Wolfward" },
  { typeCode: "ISFP", goldenPairType: "ESFJ", house: "Swiftwing" },
  { typeCode: "ISTJ", goldenPairType: "ESTP", house: "Wolfward" },
  { typeCode: "ISTP", goldenPairType: "ESTJ", house: "Swiftwing" },
  { typeCode: "ENFJ", goldenPairType: "INFP", house: "Moonmoth" },
  { typeCode: "ENFP", goldenPairType: "INFJ", house: "Moonmoth" },
  { typeCode: "ENTJ", goldenPairType: "INTP", house: "Foxwit" },
  { typeCode: "ENTP", goldenPairType: "INTJ", house: "Foxwit" },
  { typeCode: "ESFJ", goldenPairType: "ISFP", house: "Wolfward" },
  { typeCode: "ESFP", goldenPairType: "ISFJ", house: "Swiftwing" },
  { typeCode: "ESTJ", goldenPairType: "ISTP", house: "Wolfward" },
  { typeCode: "ESTP", goldenPairType: "ISTJ", house: "Swiftwing" },
] as const;

type TypeCode = (typeof MBTI_TYPES)[number]["typeCode"];

// The character table has one description column, so a profile is stored as
// "<tagline>\n\n<body>" (tagline, one blank line, body). Typed as a Record over all 16
// codes: a missing type is a compile error.
const PROFILES: Record<TypeCode, { tagline: string; body: string }> = {
  INTJ: {
    tagline: "คนที่วางแผนไว้ล่วงหน้าสามก้าวเสมอ",
    body: "เงียบๆ แต่หัวไม่เคยหยุดคิด ชอบมองภาพใหญ่แล้วไล่วางแผนทีละขั้น พูดน้อยแต่ทุกคำมีน้ำหนัก ในโรงเรียนเวทมนตร์ คือคนที่รู้ก่อนใครว่าข้อสอบจะออกอะไร แต่มักแบกทุกอย่างไว้คนเดียวจนลืมขอความช่วยเหลือ",
  },
  INTP: {
    tagline: "คนที่ปล่อยให้สมองเดินไปไกลกว่าตัวเองเสมอ",
    body: "สงสัยทุกเรื่องและต้องรู้ให้ถึงรากว่ามันทำงานยังไง จมกับไอเดียของตัวเองจนลืมเวลา ลืมกินข้าว และลืมตอบแชท ในโรงเรียนเวทมนตร์ คือคนที่หายเข้าห้องสมุดทั้งวันแล้วโผล่มาพร้อมคาถาใหม่ที่ไม่มีใครเคยคิด แต่มักคิดเยอะกว่าลงมือทำ",
  },
  ENTJ: {
    tagline: "คนที่ลุกขึ้นนำก่อนใครจะทันถามว่าใครเป็นหัวหน้า",
    body: "ตัดสินใจเร็ว พูดตรง และมีเป้าหมายชัดเสมอ ชอบเห็นทั้งทีมไปถึงเส้นชัยด้วยกัน ในโรงเรียนเวทมนตร์ คือประธานนักเรียนที่ทุกคนไว้ใจให้คุมงานใหญ่ แต่บางทีก็เร็วเกินจนคนข้างหลังตามแทบไม่ทัน",
  },
  ENTP: {
    tagline: 'คนที่ถามว่า "แล้วถ้าลองอย่างอื่นล่ะ?" ได้ทุกเรื่อง',
    body: "มีไอเดียใหม่ทุกวัน ชอบเถียงเพื่อความสนุก และเห็นกฎทุกข้อเป็นเกมให้หาทางเล่นนอกกรอบ เข้ากับคนง่ายและทำให้บรรยากาศไม่เคยเงียบ ในโรงเรียนเวทมนตร์ คือคนที่ดัดแปลงคาถาเล่นๆ จนครูต้องกุมขมับ แต่มักเริ่มโปรเจกต์ใหม่ก่อนอันเก่าจะเสร็จ",
  },
  INFJ: {
    tagline: "คนที่เข้าใจความรู้สึกคนอื่นก่อนที่เขาจะพูดออกมา",
    body: "อ่านอารมณ์คนได้ละเอียดจนเหมือนมีตาที่สาม ใจดีแต่มีหลักการแน่วแน่ และฝันถึงโลกที่ดีกว่าอย่างจริงจัง ในโรงเรียนเวทมนตร์ คือคนที่เพื่อนๆ เดินมาปรึกษาตอนดึกโดยไม่รู้ตัวว่าทำไม แต่มักเก็บความรู้สึกตัวเองไว้จนเหนื่อยใจเงียบๆ และถ้าใครข้ามเส้นซ้ำๆ เธอจะเงียบหายไปโดยไม่ต้องทะเลาะ",
  },
  INFP: {
    tagline: "คนที่มีโลกทั้งใบอยู่ในหัวและหัวใจ",
    body: "ละเอียดอ่อน จินตนาการล้นเหลือ และยึดค่านิยมของตัวเองอย่างเงียบๆ แต่แน่วแน่ มักมีเพลง เรื่องราว หรือตัวละครโปรดที่รู้สึกเหมือนเป็นส่วนหนึ่งของตัวเอง ในโรงเรียนเวทมนตร์ คือคนที่นั่งฝันกลางวันใต้ต้นไม้ใหญ่จนครูต้องเรียกชื่อสองรอบ แต่บางทีก็เก็บความฝันไว้ในหัวนานจนไม่ได้เริ่มลงมือสักที",
  },
  ENFJ: {
    tagline: "คนที่ทำให้ทุกคนรู้สึกว่าตัวเองสำคัญ",
    body: "อบอุ่น มีเสน่ห์ และเห็นศักยภาพในตัวคนอื่นก่อนที่เจ้าตัวจะเห็น ชอบรวมคนให้เป็นทีมและช่วยให้ทุกคนไปถึงฝัน ในโรงเรียนเวทมนตร์ คือรุ่นพี่ที่ทุกคนอยากเข้าไปคุยด้วยและมักเป็นคนจัดกิจกรรมของบ้าน แต่ใส่ใจคนอื่นมากจนลืมดูแลตัวเอง",
  },
  ENFP: {
    tagline: "คนที่ทำให้ทุกที่ที่ไปมีสีสันขึ้นมาทันที",
    body: "กระตือรือร้น เป็นมิตร และเห็นความเป็นไปได้ในทุกอย่าง คุยกับใครก็สนิทได้ในห้านาทีและมีไอเดียสนุกๆ ผุดตลอด ในโรงเรียนเวทมนตร์ คือคนที่ชวนทั้งบ้านไปผจญภัยกลางดึกโดยไม่มีแผน แต่ความสนใจเปลี่ยนเร็วจนงานที่ค้างไว้กองสูง",
  },
  ISTJ: {
    tagline: "คนที่พูดว่าจะทำ แล้วทำจริงทุกครั้ง",
    body: "จริงจัง เป็นระเบียบ และเชื่อถือได้ที่สุดในกลุ่ม ชอบทำตามแผนและรักษาคำพูดมากกว่าคำหวาน ในโรงเรียนเวทมนตร์ คือคนที่ส่งการบ้านก่อนกำหนดเสมอและมีสมุดจดครบทุกวิชา แต่บางทีก็ยึดวิธีเดิมแน่นจนไม่อยากลองทางใหม่",
  },
  ISFJ: {
    tagline: "คนที่จำได้ว่าคุณชอบกินอะไร และเตรียมไว้ให้โดยไม่ต้องบอก",
    body: "อ่อนโยน ใส่ใจรายละเอียด และดูแลคนรอบตัวอย่างเงียบๆ จำเรื่องเล็กๆ ของทุกคนได้เสมอ ในโรงเรียนเวทมนตร์ คือคนที่แอบเตรียมยาและขนมไว้ให้เพื่อนก่อนสอบโดยไม่เคยเอ่ยปากเอาความดี แต่มักเกรงใจจนไม่กล้าปฏิเสธและรับงานคนอื่นมาแบกเอง",
  },
  ESTJ: {
    tagline: "คนที่ทำให้ทุกอย่างเดินตามระบบ และงานเสร็จตรงเวลา",
    body: "ตรงไปตรงมา จัดการเก่ง และชอบให้ทุกอย่างมีกฎมีขั้นตอนชัดเจน ในโรงเรียนเวทมนตร์ คือหัวหน้าห้องที่ทำตารางกิจกรรมทั้งเทอมเสร็จตั้งแต่วันแรก ทุกคนรู้ว่าพึ่งได้ แต่บางทีก็พูดตรงจนคนฟังสะดุ้งและไม่ค่อยอดทนกับคนที่ทำงานช้า",
  },
  ESFJ: {
    tagline: "คนที่ทำให้ทุกคนในบ้านรู้สึกว่าที่นี่คือบ้านจริงๆ",
    body: "ร่าเริง ใส่ใจคนรอบข้าง และเก่งเรื่องรวมคนให้อบอุ่น จำวันเกิดทุกคนได้และชอบจัดงานเล็กๆ ให้เพื่อน ในโรงเรียนเวทมนตร์ คือคนที่จัดปาร์ตี้ต้อนรับเด็กใหม่ทุกปี แต่ถ้าใครไม่พอใจเธอ จะรู้สึกหนักใจไปทั้งวันและมักเอาความเห็นของคนอื่นมาคิดมากเกินไป",
  },
  ISTP: {
    tagline: "คนที่ถอดแยกทุกอย่างเพื่อดูว่ามันทำงานยังไง",
    body: "เงียบ สงบ และมือไวกว่าปาก ชอบแก้ปัญหาตรงหน้าด้วยการลงมือทำมากกว่าคุยยาว เก่งเรื่องเครื่องมือและกลไก ในโรงเรียนเวทมนตร์ คือคนที่ซ่อมไม้กวาดเพื่อนได้ในห้านาทีโดยไม่พูดสักคำ แต่พูดน้อยจนบางทีเพื่อนไม่รู้ว่าเขาแคร์อยู่ และเบื่อง่ายถ้าเรื่องไม่ท้าทาย",
  },
  ISFP: {
    tagline: "คนที่รู้สึกทุกอย่างลึกกว่าที่แสดงออกมา",
    body: "อ่อนโยน รักความอิสระ และมีรสนิยมเป็นของตัวเอง ชอบใช้ศิลปะ ดนตรี หรือการกระทำแทนคำพูด ในโรงเรียนเวทมนตร์ คือคนที่วาดสเกตช์สัตว์วิเศษลงขอบสมุดและเลือกเส้นทางกลับหอแบบไม่เหมือนใคร แต่เกลียดการถูกบังคับ และมักเก็บความรู้สึกไว้เงียบๆ จนไม่มีใครรู้ว่าเธอเสียใจอยู่",
  },
  ESTP: {
    tagline: "คนที่กระโดดลงไปก่อนแล้วค่อยคิดว่าจะลงยังไง",
    body: "กล้า ว่องไว และมีเสน่ห์แบบตรงๆ ชอบความตื่นเต้นและแก้ปัญหาเฉพาะหน้าได้เก่งที่สุดในกลุ่ม ในโรงเรียนเวทมนตร์ คือคนที่ชนะการแข่งบินด้วยการเลี้ยวหักศอกกลางอากาศ แต่บางทีก็ลุยเร็วจนลืมอ่านกติกา และเบื่อเร็วกับงานที่ต้องนั่งนิ่ง",
  },
  ESFP: {
    tagline: "คนที่ทำให้ทุกวินาทีเหมือนงานปาร์ตี้",
    body: "สนุก ใจกว้าง และเป็นศูนย์กลางของงานเสมอ ชอบทำให้คนรอบตัวยิ้มและใช้ชีวิตอยู่กับตอนนี้เต็มที่ ในโรงเรียนเวทมนตร์ คือคนที่เปลี่ยนห้องเรียนน่าเบื่อให้เป็นโชว์ได้ในพริบตา แต่บางทีก็ใช้เวลาไปกับความสนุกจนลืมเตรียมสอบ",
  },
};

export const CHARACTERS = MBTI_TYPES.map(({ typeCode }) => ({
  mbtiType: typeCode,
  name: typeCode,
  imageUrl: `/characters/${typeCode.toLowerCase()}.webp`, // file in client/public (CONTENT-2)
  description: `${PROFILES[typeCode].tagline}\n\n${PROFILES[typeCode].body}`,
}));

type CompatibilityRow = {
  typeCode: string;
  otherType: string;
  kind: "compatible" | "challenging";
};

/**
 * Compatibility rule (CONTENT-1). Self and the golden pair never get a row.
 * - compatible:  the "silver pair": same N/S, and E/I, T/F and J/P all flipped (1 per type)
 * - challenging: both N/S and T/F differ (4 per type)
 * Every other pair has no row (the compare label is NEUTRAL).
 * Both rules are symmetric, so every pair is stored in both directions: 16 + 64 = 80 rows.
 * Changing this table means bumping COMPAT_CACHE_KEY_VERSION.
 */
export const COMPATIBILITY: CompatibilityRow[] = MBTI_TYPES.flatMap((a) =>
  MBTI_TYPES.flatMap((b): CompatibilityRow[] => {
    const isSelf = a.typeCode === b.typeCode;
    const isGolden = a.goldenPairType === b.typeCode;
    if (isSelf || isGolden) return [];

    // The letters are binary, so "differs" means "flipped".
    const differs = (index: 0 | 1 | 2 | 3) => a.typeCode[index] !== b.typeCode[index];

    const isSilver = !differs(1) && differs(0) && differs(2) && differs(3);
    const isChallenging = differs(1) && differs(2);

    if (isSilver) return [{ typeCode: a.typeCode, otherType: b.typeCode, kind: "compatible" }];
    if (isChallenging)
      return [{ typeCode: a.typeCode, otherType: b.typeCode, kind: "challenging" }];
    return [];
  }),
);
