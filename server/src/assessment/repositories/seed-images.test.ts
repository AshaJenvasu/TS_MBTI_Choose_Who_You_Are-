// CONTENT-2: every seeded character points at a real picture in the client's static folder.
// The seed only stores a path, so without this a missing or wrong-sized file would only show
// up as the stand-in picture on the result page. Size and format: DESIGN.md, "รูปตัวละคร".
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CHARACTERS } from "./seed-data";

/** client/public is served at the site root, so image_url "/x" is the file client/public/x. */
const STATIC_DIR = resolve(__dirname, "../../../../client/public");

/** Width and height from a WebP header (lossy, lossless or extended); null if not a WebP. */
function webpSize(file: Buffer): { width: number; height: number } | null {
  if (file.toString("latin1", 0, 4) !== "RIFF" || file.toString("latin1", 8, 12) !== "WEBP") {
    return null;
  }
  switch (file.toString("latin1", 12, 16)) {
    case "VP8 ":
      return { width: file.readUInt16LE(26) & 0x3fff, height: file.readUInt16LE(28) & 0x3fff };
    case "VP8L": {
      const bits = file.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case "VP8X":
      return { width: file.readUIntLE(24, 3) + 1, height: file.readUIntLE(27, 3) + 1 };
    default:
      return null;
  }
}

describe("CONTENT-2 character pictures — seed-data.ts against client/public", () => {
  it("seeds 16 characters", () => {
    expect(CHARACTERS).toHaveLength(16);
  });

  it.each(CHARACTERS)("$mbtiType: /characters/<type>.webp, a 900×1200 WebP that exists", (c) => {
    expect(c.imageUrl).toBe(`/characters/${c.mbtiType.toLowerCase()}.webp`);

    const path = resolve(STATIC_DIR, `.${c.imageUrl}`);
    expect(existsSync(path), `no file for ${c.imageUrl} in client/public`).toBe(true);
    expect(webpSize(readFileSync(path))).toEqual({ width: 900, height: 1200 });
  });
});
