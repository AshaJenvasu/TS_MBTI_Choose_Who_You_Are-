import { expect, type Page, type Request, test } from "@playwright/test";
import { guestTokenKey } from "../../../shared/utils/guest-token-storage";

// The main path of each acceptance criterion of FE Epic 4, on the real app and API: an owner shares
// a result, a friend compares with it. Edge cases belong to the unit tests, the show to Epic 1.
// The quiz helpers are written again here: features/sharing never imports features/assessment.
const TOTAL = 36;
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

test.use({ contextOptions: { reducedMotion: "reduce" } });

const resultLink = (page: Page) => page.getByRole("textbox", { name: "ลิงก์ผลของคุณ" });
const inviteCard = (page: Page) => page.getByRole("dialog", { name: "ชวนเพื่อนมาเทียบ" });
const shareButton = (page: Page) => page.getByRole("button", { name: "แชร์ผลของฉัน" });
const compareWithFriend = (page: Page) => page.getByRole("button", { name: "เทียบกับเพื่อน" });

/** The same step on every card, then send and open the result card. Gives back what the API said. */
async function doTheQuiz(page: Page, step: "ค่อนไปซ้าย" | "ค่อนไปขวา") {
  await expect(page).toHaveURL(/\/quiz$/);
  for (let number = 1; number <= TOTAL; number++) {
    await expect(page.getByText(`ไพ่ใบที่ ${number}`, { exact: true })).toBeVisible();
    await page.getByRole("radiogroup").getByText(step).click();
    await expect(page.getByText(`ตอบแล้ว ${number}/${TOTAL}`, { exact: true })).toBeVisible();
  }
  const answered = page.waitForResponse((response) =>
    new URL(response.url()).pathname.startsWith("/api/results/"),
  );
  await page.getByRole("button", { name: "ส่งคำตอบ" }).click();
  await page.getByRole("button", { name: "แตะเพื่อพลิกไพ่" }).click();
  const { mbtiType } = (await (await answered).json()) as { mbtiType: string };
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(mbtiType);
  const resultId = new URL(page.url()).pathname.split("/").pop() ?? "";
  const token = await page.evaluate((key) => localStorage.getItem(key), guestTokenKey(resultId));
  return { mbtiType, resultId, token: token ?? "" };
}

/** The compare page, with my card on the side of "คุณ" and the friend's on the side of "เพื่อน". */
async function expectPair(page: Page, mine: string, theirs: string) {
  await expect(page).toHaveURL(new RegExp(`/share/${UUID}/compare\\?result=${UUID}$`));
  await expect(page.getByRole("heading", { name: "คำทำนายของคู่นี้" })).toBeVisible();
  // A paragraph: "เพื่อน" is also the name of a tab.
  for (const [who, type] of [
    ["คุณ", mine],
    ["เพื่อน", theirs],
  ] as const) {
    const card = page.locator("p", { hasText: new RegExp(`^${who}$`) }).locator("..");
    await expect(card).toContainText(type);
  }
}

test("share to compare: the owner shares, a friend does the quiz and compares, then shares back", async ({
  page: owner,
  browser,
  baseURL,
}) => {
  const web = baseURL ?? "";
  const shareLink = new RegExp(`^${web}/share/${UUID}$`);
  // Another device: its own storage and cookies.
  const friendDevice = await browser.newContext({ reducedMotion: "reduce" });
  // A guest has no cookie, so one is planted: without it "no cookie" would pass by itself.
  await friendDevice.addCookies([{ name: "e2e-probe", value: "1", url: web }]);
  const friend = await friendDevice.newPage();

  // Every address either device asked for or stood on, and every request about a link.
  const urls: string[] = [];
  const linkViews: { request: Request; from: string }[] = [];
  const compares: Request[] = [];
  for (const device of [owner, friend]) {
    device.on("request", (request) => {
      urls.push(request.url());
      const { pathname } = new URL(request.url());
      if (/^\/api\/share\/[^/]+$/.test(pathname) && request.method() === "GET") {
        linkViews.push({ request, from: device.url() });
      }
      if (/^\/api\/share\/[^/]+\/compare$/.test(pathname)) compares.push(request);
    });
    device.on("framenavigated", (frame) => urls.push(frame.url()));
  }

  let link = "";
  let ownerResult = { mbtiType: "", resultId: "", token: "" };
  await test.step("AC1: the owner of a result presses share and gets a link", async () => {
    await owner.goto("/quiz");
    ownerResult = await doTheQuiz(owner, "ค่อนไปซ้าย");
    await shareButton(owner).click();
    await expect(inviteCard(owner)).toBeVisible();
    await expect(resultLink(owner)).toHaveValue(shareLink);
    link = await resultLink(owner).inputValue();
  });

  let friendResult = { mbtiType: "", resultId: "", token: "" };
  await test.step("AC2: a new friend opens the link, does the quiz, sees their result, compares", async () => {
    await friend.goto(link);
    await expect(friend.getByRole("heading", { name: "ไพ่ของ Anonymous" })).toBeVisible();
    await expect(friend.getByRole("button", { name: "เทียบกับผลของฉัน" })).toHaveCount(0);
    await friend.getByRole("button", { name: "ทำแบบทดสอบ แล้วมาเทียบกัน" }).click();
    await friend.getByRole("button", { name: "คลายผนึก" }).click();
    friendResult = await doTheQuiz(friend, "ค่อนไปขวา");

    await compareWithFriend(friend).click();
    await expectPair(friend, friendResult.mbtiType, ownerResult.mbtiType);

    await friend.getByRole("button", { name: "ดูผลของฉัน" }).click();
    await expect(friend).toHaveURL(new RegExp(`/result/${friendResult.resultId}$`));
    // The page has its buttons, so the missing one is not only a page still loading.
    await expect(shareButton(friend)).toBeVisible();
    await expect(compareWithFriend(friend)).toHaveCount(0);
  });

  await test.step("AC3: a friend who has a result opens the link and compares at once", async () => {
    await friend.goto(link);
    await friend.getByRole("button", { name: "เทียบกับผลของฉัน" }).click();
    await expectPair(friend, friendResult.mbtiType, ownerResult.mbtiType);
  });

  await test.step("AC4: sharing back from the compare page opens the invite card", async () => {
    await friend.getByRole("button", { name: "แชร์ผลของคุณกลับไป" }).click();
    await expect(inviteCard(friend)).toBeVisible();
    await expect(resultLink(friend)).toHaveValue(shareLink);
    // The friend's own result, not the link they came from.
    await expect(resultLink(friend)).not.toHaveValue(link);
  });

  await test.step("AC5: no guest token in an address; asking to see a link says nothing of the reader", async () => {
    const tokens = [ownerResult.token, friendResult.token];
    expect(tokens.filter(Boolean)).toHaveLength(2);
    expect(urls.length).toBeGreaterThan(0);
    for (const token of tokens) {
      expect(urls.filter((url) => url.includes(token))).toEqual([]);
    }

    // Both pages that show a friend's card asked for it.
    expect(linkViews.map(({ from }) => new URL(from).pathname.endsWith("/compare"))).toEqual(
      expect.arrayContaining([true, false]),
    );
    for (const { request } of linkViews) {
      const headers = await request.allHeaders();
      expect(headers["x-guest-token"]).toBeUndefined();
      expect(headers.cookie).toBeUndefined();
    }
    // The compare request is the reader's own: it does carry the token and the planted cookie.
    expect(compares.length).toBeGreaterThan(0);
    for (const request of compares) {
      const headers = await request.allHeaders();
      expect(headers["x-guest-token"]).toBe(friendResult.token);
      expect(headers.cookie).toContain("e2e-probe=1");
    }
  });

  await friendDevice.close();
});
