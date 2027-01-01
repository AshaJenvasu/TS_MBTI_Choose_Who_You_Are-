import { z } from "zod";
import { keptValue } from "@/shared/utils/kept-value";

const kept = keptValue("mbti:pending-share:v1");
const ShareToken = z.uuid();

/** The link a friend came from when they left to do the test: the result page offers to compare with it. */
export const pendingShare = {
  ...kept,
  /**
   * The token comes from the address bar. What cannot be a share token (the server takes a UUID
   * only) is not written over a link that may be good.
   */
  write(storage: Parameters<typeof kept.write>[0], shareToken: string): void {
    if (ShareToken.safeParse(shareToken).success) kept.write(storage, shareToken);
  },
};
