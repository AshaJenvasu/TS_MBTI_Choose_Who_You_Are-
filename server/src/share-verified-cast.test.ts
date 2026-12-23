import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// S2/S3: a ShareVerifiedResultId may be minted in ONE place only (the share_link lookup by
// token). Every other cast would let the no-owner-check load run without a share token.
const SRC = resolve(__dirname);
const MINT = "sharing/repositories/share-link.repository.ts";
const CAST = /as\s+(unknown\s+as\s+)?ShareVerifiedResultId\b|<ShareVerifiedResultId>/;

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sourceFiles(join(dir, e.name))
      : e.name.endsWith(".ts")
        ? [join(dir, e.name)]
        : [],
  );

describe("ShareVerifiedResultId — minted only by findResultIdByToken", () => {
  it(`no cast to ShareVerifiedResultId outside ${MINT} (tests excluded)`, () => {
    const files = sourceFiles(SRC).filter((f) => !f.endsWith(".test.ts"));
    const casting = files
      .filter((f) => CAST.test(readFileSync(f, "utf8")))
      .map((f) => relative(SRC, f).replaceAll("\\", "/"));

    expect(casting, `cast found in: ${casting.join(", ")}`).toEqual([MINT]);
  });
});
