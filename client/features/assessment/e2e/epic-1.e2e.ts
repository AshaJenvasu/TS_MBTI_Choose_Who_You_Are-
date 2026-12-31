import { expect, type Page, type Request, test } from "@playwright/test";
import { guestTokenKey } from "../../../shared/utils/guest-token-storage";
import { DRAFT_STORAGE_KEY } from "../schemas/draft-answers.schema";
import { GetResultResponse } from "../schemas/get-result.schema";

// The main path of each acceptance criterion of FE Epic 1, on the real app and API.
// Edge cases belong to the unit tests. A test fakes a server answer only to make a failure.
// The quiz holds 36 questions (the ticket texts still say 24).
const TOTAL = 36;
const HOUSE = /^บ้าน (Foxwit|Moonmoth|Wolfward|Swiftwing)$/;
const TYPE = /^[EI][SN][TF][JP]$/;

// Matched on the path alone: a glob like "**/api/**" also catches the source files.
// Named once each: unroute only takes away the very function that route was given.
const questionsPath = (url: URL) => url.pathname === "/api/questions";
const submitPath = (url: URL) => url.pathname === "/api/test/submit";
const resultPath = (url: URL) => url.pathname.startsWith("/api/results/");

// Exact: the live region says the same words after "ไพ่ใบที่ …".
const progress = (page: Page, answered: number) =>
  page.getByText(`ตอบแล้ว ${answered}/${TOTAL}`, { exact: true });
// By its words too: the router keeps an empty alert of its own on every page.
const notice = (page: Page, words: string) => page.getByRole("alert").filter({ hasText: words });
const sendButton = (page: Page) => page.getByRole("button", { name: "ส่งคำตอบ" });
const cardBack = (page: Page) => page.getByRole("button", { name: "แตะเพื่อพลิกไพ่" });
const skipShow = (page: Page) => page.getByRole("button", { name: "ข้าม ›" });

/** The door loads the questions once it is live: a press before that leaves at once, with no show. */
async function openDoorPage(page: Page) {
  const live = page.waitForResponse((response) => questionsPath(new URL(response.url())));
  await page.goto("/");
  await live;
}

/** Picks the same step on the card that is on screen, which moves the quiz on by itself. */
async function answer(page: Page, from: number, to: number) {
  for (let number = from; number <= to; number++) {
    await expect(page.getByText(`ไพ่ใบที่ ${number}`, { exact: true })).toBeVisible();
    await page.getByRole("radiogroup").getByText("ค่อนไปซ้าย").click();
    await expect(progress(page, number)).toBeVisible();
  }
}

async function answerAll(page: Page) {
  await page.goto("/quiz");
  await answer(page, 1, TOTAL);
  await expect(sendButton(page)).toBeEnabled();
}

async function expectWholeResult(page: Page) {
  await expect(page.getByRole("heading", { level: 1, name: TYPE })).toBeVisible();
  await expect(page.getByText(HOUSE)).toBeVisible();
  await expect(page.getByRole("img", { name: /^ตัวละคร / })).toBeVisible();
  for (const name of ["สัดส่วนของแต่ละแกน", "คู่ทอง", "เข้ากันดี", "ต้องระวัง"]) {
    await expect(page.getByRole("heading", { name })).toBeVisible();
  }
  await expect(page.getByText("ความเข้ากันนี้ตามความนิยมในชุมชน MBTI")).toBeVisible();
}

/** The page shows what the API answered, not only the right headings. */
async function expectShown(page: Page, result: GetResultResponse) {
  const { character, breakdown } = result;
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(result.mbtiType);
  await expect(page.getByText(`บ้าน ${result.house}`, { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: `ตัวละคร ${character.name}` })).toBeVisible();
  await expect(page.getByText(character.tagline, { exact: true })).toBeVisible();
  await expect(page.getByText(character.body, { exact: true })).toBeVisible();
  const axes = page.getByRole("region", { name: "สัดส่วนของแต่ละแกน" });
  for (const [first, second, percent] of [
    ["E", "I", breakdown.ei],
    ["S", "N", breakdown.sn],
    ["T", "F", breakdown.tf],
    ["J", "P", breakdown.jp],
  ] as const) {
    await expect(axes).toContainText(`${first} ${percent}%`);
    await expect(axes).toContainText(`${second} ${100 - percent}%`);
  }
  for (const [name, types] of [
    ["คู่ทอง", [result.goldenPair]],
    ["เข้ากันดี", result.compatibleTypes],
    ["ต้องระวัง", result.challengingTypes],
  ] as const) {
    for (const type of types) {
      await expect(page.getByRole("region", { name }).getByText(type, { exact: true })).toBeVisible();
    }
  }
}

/**
 * What sticks out of the screen, also where a parent cuts it off (`overflow-x-clip`), which
 * `scrollWidth` cannot see. Decoration (aria-hidden) is allowed to be wider than the screen.
 */
const outsideTheScreen = (page: Page) =>
  page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return [...document.body.querySelectorAll("*")]
      .filter((element) => !element.closest('[aria-hidden="true"]'))
      .filter((element) => {
        const box = element.getBoundingClientRect();
        // Half a pixel of rounding is not an overflow.
        return box.width > 0 && (box.left < -0.5 || box.right > width + 0.5);
      })
      .map((element) => `${element.tagName.toLowerCase()} ${element.getAttribute("class") ?? ""}`);
  });

async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  expect(await outsideTheScreen(page)).toEqual([]);
}

test("door to result: answer, send, open the card, and the result stays after a reload", async ({
  page,
}) => {
  const resultRequests: Request[] = [];
  page.on("request", (request) => {
    if (resultPath(new URL(request.url()))) resultRequests.push(request);
  });

  await test.step("AC16: the first page is the door, and opening it leads to the quiz", async () => {
    await openDoorPage(page);
    await expect(page.getByRole("heading", { name: "โรงเรียนเวทมนตร์" })).toBeVisible();
    await page.getByRole("button", { name: "คลายผนึก" }).click();
    await expect(page).toHaveURL(/\/quiz$/);
  });

  await test.step("AC1: all questions can be answered on five named steps, with progress", async () => {
    await expect(progress(page, 0)).toBeVisible();
    for (const label of ["เอนฝั่งซ้ายมาก", "ค่อนไปซ้าย", "กลางๆ", "ค่อนไปขวา", "เอนฝั่งขวามาก"]) {
      await expect(page.getByRole("radio", { name: label })).toBeAttached();
    }
    await answer(page, 1, TOTAL);
    await expect(page.getByRole("progressbar", { name: "ความคืบหน้า" })).toHaveAttribute(
      "aria-valuenow",
      String(TOTAL),
    );
  });

  const answered = page.waitForResponse((response) => resultPath(new URL(response.url())));
  await test.step("AC6: sending keeps the guest token with the result and opens it", async () => {
    await sendButton(page).click();
    await expect(page).toHaveURL(/\/result\/[0-9a-f-]{36}$/);
  });
  const resultId = new URL(page.url()).pathname.split("/").pop() ?? "";
  const token = await page.evaluate((key) => localStorage.getItem(key), guestTokenKey(resultId));
  expect(token).toBeTruthy();

  await test.step("AC12, AC23, AC24: loading, a closed card, a tap, the show, the result", async () => {
    await expect(page.getByRole("status").filter({ hasText: "กำลังคัดบ้านให้คุณ" })).toBeAttached();
    await expect(cardBack(page)).toBeEnabled();
    await cardBack(page).click();
    await expect(skipShow(page)).toBeVisible();
    // The beats are timed by the unit tests: here the show only has to end by itself.
    await expect(skipShow(page)).toHaveCount(0, { timeout: 30_000 });
  });

  const result = GetResultResponse.parse(await (await answered).json());
  await test.step("AC9, AC13: the whole result the API sent is on the page", async () => {
    await expectWholeResult(page);
    await expectShown(page, result);
    await noSidewaysScroll(page);
    // For the report: this test ends on the quiz, so its own screenshot has no result.
    await test.info().attach("result", {
      body: await page.screenshot({ fullPage: true }),
      contentType: "image/png",
    });
  });

  await test.step("AC10, AC14: a reload shows the same result at once, without the show", async () => {
    await page.reload();
    await expectShown(page, result);
    await expect(cardBack(page)).toHaveCount(0);
    await expect(skipShow(page)).toHaveCount(0);
  });

  await test.step("AC10: the token travels in the X-Guest-Token header, never in a URL", async () => {
    expect(resultRequests.length).toBeGreaterThan(0);
    for (const request of resultRequests) {
      expect(request.url()).not.toContain(token);
      expect(await request.headerValue("x-guest-token")).toBe(token);
    }
    expect(page.url()).not.toContain(token);
  });

  await test.step("AC20: after a sent quiz the next one starts empty", async () => {
    await page.goto("/quiz");
    await expect(progress(page, 0)).toBeVisible();
  });
});

test("AC3, AC18: a reload in the middle of the quiz keeps the answers", async ({ page }) => {
  await page.goto("/quiz");
  await answer(page, 1, 5);

  await page.reload();

  await expect(progress(page, 5)).toBeVisible();
  // The quiz opens where the reader stopped, and the earlier answer is still picked.
  await expect(page.getByText("ไพ่ใบที่ 6", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "ข้อก่อนหน้า" }).click();
  await expect(page.getByRole("radio", { name: "ค่อนไปซ้าย" })).toBeChecked();
  await expect(sendButton(page)).toBeDisabled();
  await expect(page.getByText(`เหลืออีก ${TOTAL - 5} ข้อ`)).toBeVisible();
});

test("AC4: at 360px nothing scrolls sideways and the keyboard can answer", async ({ page }) => {
  await page.goto("/quiz");
  await expect(progress(page, 0)).toBeVisible();
  await noSidewaysScroll(page);

  const first = page.getByRole("radio", { name: "เอนฝั่งซ้ายมาก" });
  for (let presses = 0; presses < 10; presses++) {
    await page.keyboard.press("Tab");
    if (await first.evaluate((input) => input === document.activeElement)) break;
  }
  await expect(first).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "ค่อนไปซ้าย" })).toBeChecked();
  await page.keyboard.press("Enter");

  await expect(page.getByText("ไพ่ใบที่ 2", { exact: true })).toBeVisible();
  await expect(progress(page, 1)).toBeVisible();
});

test("AC2: questions that fail to load can be asked for again", async ({ page }) => {
  // Held until the loading words have been seen.
  let fail = () => {};
  const held = new Promise<void>((resolve) => {
    fail = resolve;
  });
  await page.route(questionsPath, async (route) => {
    await held;
    await route.fulfill({ status: 500 });
  });
  await page.goto("/quiz");
  await expect(page.getByText("กำลังโหลดคำถาม…")).toBeVisible();
  fail();
  await expect(notice(page, "โหลดคำถามไม่สำเร็จ ลองอีกครั้งนะ")).toBeVisible();

  await page.unroute(questionsPath);
  await page.getByRole("button", { name: "ลองใหม่" }).click();

  await expect(progress(page, 0)).toBeVisible();
});

test("AC19: a broken saved draft does not break the quiz", async ({ page }) => {
  await page.goto("/quiz");
  await expect(progress(page, 0)).toBeVisible();
  await page.evaluate((key) => localStorage.setItem(key, "{not json"), DRAFT_STORAGE_KEY);

  await page.reload();

  await expect(progress(page, 0)).toBeVisible();
  await answer(page, 1, 1);
});

test("AC7, AC8, AC20: a failed send keeps the answers, and a second press sends once", async ({ page }) => {
  await answerAll(page);
  await page.route(submitPath, (route) => route.fulfill({ status: 500 }));
  await sendButton(page).click();
  await expect(notice(page, "ส่งคำตอบไม่สำเร็จ คำตอบของคุณยังอยู่")).toBeVisible();
  await expect(progress(page, TOTAL)).toBeVisible();
  // AC20: a failed send keeps the saved draft too.
  await page.reload();
  await expect(progress(page, TOTAL)).toBeVisible();
  await sendButton(page).click();
  await expect(page.getByRole("button", { name: "ส่งอีกครั้ง" })).toBeVisible();
  await page.unroute(submitPath);

  // The real API answers, held back for a moment so that the second press finds the send going.
  let sends = 0;
  await page.route(submitPath, async (route) => {
    sends++;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    await route.continue();
  });
  await page.getByRole("button", { name: "ส่งอีกครั้ง" }).dblclick();

  await expect(page).toHaveURL(/\/result\/[0-9a-f-]{36}$/);
  expect(sends).toBe(1);
});

test("AC11: a result that cannot be seen says so, and a server error can be retried", async ({
  page,
}) => {
  const unknown = "/result/00000000-0000-4000-8000-000000000000";

  await page.route(resultPath, (route) => route.fulfill({ status: 503 }));
  await page.goto(unknown);
  await expect(notice(page, "โหลดผลไม่สำเร็จ ลองอีกครั้งนะ")).toBeVisible();

  await page.unroute(resultPath);
  await page.getByRole("button", { name: "ลองใหม่" }).click();
  // Now the real API answers: no token, no such result.
  await expect(notice(page, "ไม่พบผลนี้")).toBeVisible();

  await page.getByRole("button", { name: "ไปทำแบบทดสอบ" }).click();
  await expect(page).toHaveURL(/\/quiz$/);
});

test("AC17: the door can be skipped", async ({ page }) => {
  await openDoorPage(page);
  await page.getByRole("button", { name: "ข้าม", exact: true }).click();
  await expect(page).toHaveURL(/\/quiz$/);
});

test.describe("with reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("AC17: the door leads straight in, with no show", async ({ page }) => {
    await openDoorPage(page);
    // Shorter than the 3.4 s show.
    await page.getByRole("button", { name: "คลายผนึก" }).click();
    await expect(page).toHaveURL(/\/quiz$/, { timeout: 3_000 });
  });

  test("AC15, AC26: the card opens without a show", async ({ page }) => {
    await answerAll(page);
    await sendButton(page).click();
    await cardBack(page).click();

    // The full show keeps its skip button for seconds: the limit has to be well under that.
    await expect(skipShow(page)).toHaveCount(0, { timeout: 2_000 });
    // The card back is gone for good once the fade is over.
    await expect(page.getByText("กำลังคัดบ้าน…")).toHaveCount(0, { timeout: 2_000 });
    await expectWholeResult(page);
  });
});

test("AC25: the skip button ends the show with the whole result", async ({ page }) => {
  await answerAll(page);
  await sendButton(page).click();
  await cardBack(page).click();

  await skipShow(page).click();

  // Far sooner than the show would end by itself.
  await expect(skipShow(page)).toHaveCount(0, { timeout: 2_000 });
  await expect(cardBack(page)).toHaveCount(0);
  await expectWholeResult(page);
});

test("AC5: the design page shows the buttons in their states", async ({ page }) => {
  await page.goto("/design");
  for (const name of ["ปกติ", "ปิดใช้งาน", "กำลังส่ง"]) {
    await expect(page.getByRole("button", { name })).toHaveCount(2);
  }
});

test("AC4: the 360px check sees a box that the result page cuts off", async ({ page }) => {
  await page.goto("/result/00000000-0000-4000-8000-000000000000");
  await expect(notice(page, "ไม่พบผลนี้")).toBeVisible();
  await noSidewaysScroll(page);

  await page.evaluate(() => {
    const wide = document.createElement("div");
    wide.className = "too-wide";
    wide.style.width = "900px";
    wide.style.height = "10px";
    document.querySelector("main")?.appendChild(wide);
  });

  await expect(noSidewaysScroll(page)).rejects.toThrow("too-wide");
});

test.describe("before the page is live (no script has run)", () => {
  test.use({ javaScriptEnabled: false });

  for (const name of ["คลายผนึก", "ข้าม"]) {
    test(`AC16, AC17: a press on "${name}" still leads to the quiz`, async ({ page }) => {
      await page.goto("/");
      await page.getByRole("button", { name, exact: true }).click();
      await expect(page).toHaveURL(/\/quiz\??$/);
    });
  }
});
