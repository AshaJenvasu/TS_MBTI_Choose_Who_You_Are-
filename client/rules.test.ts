import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "tailwindcss";
import { afterAll, describe, expect, it } from "vitest";
import { REVEAL_TIMING, revealStyle } from "./features/assessment/hooks/reveal-phase";

// Rules of CLAUDE.md that a machine can hold. Each scanner takes the folder as an argument,
// so the "does it catch a bad case" tests run on a fixture in the temp dir, never on src.
const CLIENT_DIR = fileURLToPath(new URL(".", import.meta.url));

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

/** Folders of the app router whose route path starts with /api (route groups in () do not count). */
function apiRouteDirs(appDir: string): string[] {
  const found: string[] = [];
  const visit = (dir: string, isRoot: boolean) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const isGroup = entry.name.startsWith("(") && entry.name.endsWith(")");
      if (isRoot && entry.name === "api") found.push(join(dir, entry.name));
      visit(join(dir, entry.name), isRoot && isGroup);
    }
  };
  visit(appDir, true);
  return found;
}

const COLOUR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\(/;

/** App source (not tests) that writes a colour value. Colours live in app/globals.css only. */
function colourLiterals(dir: string): string[] {
  return walk(dir)
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .filter((file) => COLOUR_LITERAL.test(readFileSync(file, "utf8")))
    .map((file) => relative(dir, file).replaceAll("\\", "/"));
}

const scratch: string[] = [];
function fixture(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "client-rules-"));
  scratch.push(dir);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}
afterAll(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
});

describe("rule: no page or route starts with /api (ADR-007)", () => {
  it("the scanner finds app/api and (group)/api, not apiary or nested api", () => {
    const dir = fixture({
      "api/route.ts": "",
      "(site)/api/route.ts": "",
      "apiary/page.tsx": "",
      "quiz/api/page.tsx": "",
    });
    expect(apiRouteDirs(dir).map((d) => relative(dir, d).replaceAll("\\", "/")).sort()).toEqual([
      "(site)/api",
      "api",
    ]);
  });

  it("client/app has none", () => {
    expect(apiRouteDirs(join(CLIENT_DIR, "app"))).toEqual([]);
  });
});

describe("rule: components use tokens, never a colour value", () => {
  it("the scanner finds hex, rgb(), hsl() and oklch(), not a plain id", () => {
    const dir = fixture({
      "a.tsx": 'const x = "#241719";',
      "b.tsx": 'const y = "text-[#f6ecdd]";',
      "c.ts": "const z = `rgb(0 0 0)`;",
      "d.tsx": "const w = 'oklch(50% 0 0)';",
      "ok.tsx": 'const link = "#main-content"; const c = "bg-base-100 text-muted";',
      "skipped.test.tsx": 'const t = "#ffffff";',
    });
    expect(colourLiterals(dir).sort()).toEqual(["a.tsx", "b.tsx", "c.ts", "d.tsx"]);
  });

  it.each(["app", "features", "shared"])("client/%s has none", (folder) => {
    expect(colourLiterals(join(CLIENT_DIR, folder))).toEqual([]);
  });
});

describe("rule: nothing in the app logs (a guest token must never reach a log)", () => {
  const CONSOLE_CALL = /\bconsole\s*\./;

  function appSourceWithConsole(dir: string): string[] {
    return walk(dir)
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .filter((file) => CONSOLE_CALL.test(readFileSync(file, "utf8")))
      .map((file) => relative(dir, file).replaceAll("\\", "/"));
  }

  it("the scanner finds console.log/error, not a word that only contains it", () => {
    const dir = fixture({
      "a.ts": 'console.log("x");',
      "b.tsx": "console.error(e);",
      "ok.ts": 'const consoleLike = "x"; // the console is not used',
      "skipped.test.ts": "console.log(1);",
    });
    expect(appSourceWithConsole(dir).sort()).toEqual(["a.ts", "b.tsx"]);
  });

  it.each(["app", "features", "shared"])("client/%s has none", (folder) => {
    expect(appSourceWithConsole(join(CLIENT_DIR, folder))).toEqual([]);
  });
});

describe("rule: features/sharing never imports features/assessment (F4-1)", () => {
  // The alias and a relative path, static or dynamic. Tests count too.
  const IMPORTS_ASSESSMENT = /(?:\bfrom|\bimport)\s*\(?\s*["'](?:@\/features\/|(?:\.\.\/)+(?:features\/)?)assessment(?:\/|["'])/;

  function importingAssessment(dir: string): string[] {
    return walk(dir)
      .filter((file) => /\.tsx?$/.test(file) && IMPORTS_ASSESSMENT.test(readFileSync(file, "utf8")))
      .map((file) => relative(dir, file).replaceAll("\\", "/"));
  }

  it("the scanner finds alias, relative, dynamic and bare imports, not other folders", () => {
    const dir = fixture({
      "a.ts": 'import { x } from "@/features/assessment/api/result";',
      "b.ts": 'export { y } from "../../assessment/hooks/x";',
      "c.ts": 'const z = await import("@/features/assessment/api/result");',
      "d.ts": 'import "../assessment";',
      "e.test.ts": 'import type { T } from "../../../features/assessment/schemas/t";',
      "ok.ts": 'import { a } from "@/shared/ui/button"; const assessment = "features/assessment";',
      "ok2.ts": 'import { b } from "@/features/assessment-like/x";',
    });
    expect(importingAssessment(dir).sort()).toEqual(["a.ts", "b.ts", "c.ts", "d.ts", "e.test.ts"]);
  });

  it("client/features/sharing has none", () => {
    expect(importingAssessment(join(CLIENT_DIR, "features/sharing"))).toEqual([]);
  });
});

describe("rule: shared/ never imports features/ (dependencies point one way)", () => {
  // The alias and a relative path, static or dynamic. Tests count too.
  const IMPORTS_FEATURE = /(?:\bfrom|\bimport)\s*\(?\s*["'](?:@\/|(?:\.\.\/)+)features(?:\/|["'])/;

  function importingFeatures(dir: string): string[] {
    return walk(dir)
      .filter((file) => /\.tsx?$/.test(file) && IMPORTS_FEATURE.test(readFileSync(file, "utf8")))
      .map((file) => relative(dir, file).replaceAll("\\", "/"));
  }

  it("the scanner finds alias, relative and dynamic imports, not other folders", () => {
    const dir = fixture({
      "a.ts": 'import { x } from "@/features/assessment/api/result";',
      "b.ts": 'export { y } from "../../features/sharing/hooks/x";',
      "c.ts": 'const z = await import("@/features/sharing/api/share");',
      "ok.ts": 'import { a } from "@/shared/ui/button"; const path = "features/sharing";',
      "ok2.ts": 'import { b } from "@/features-like/x";',
    });
    expect(importingFeatures(dir).sort()).toEqual(["a.ts", "b.ts", "c.ts"]);
  });

  it("client/shared has none", () => {
    expect(importingFeatures(join(CLIENT_DIR, "shared"))).toEqual([]);
  });
});

describe("rule: every variant a class uses is declared", () => {
  // Tailwind drops a class with an unknown variant without a word: the style is simply not there.
  const VARIANT_CLASS = /^(?:[a-z][a-z0-9-]*:)+(?=[a-z[(!-])/;
  const variantsIn = (source: string) =>
    source.split(/[\s"'`]+/).flatMap((word) => word.match(VARIANT_CLASS)?.[0] ?? []);

  /** The prefixes that Tailwind, with the @custom-variant lines of `css`, makes no style for. */
  async function unknownVariants(prefixes: string[], css: string): Promise<string[]> {
    const theme = readFileSync(join(CLIENT_DIR, "node_modules/tailwindcss/theme.css"), "utf8");
    const declared = css.match(/^@custom-variant .*;$/gm) ?? [];
    const input = [theme, ...declared, "@tailwind utilities;"].join("\n");
    const unknown: string[] = [];
    for (const prefix of prefixes) {
      // One compiler each: a build also returns what was asked of it before.
      const built = (await compile(input)).build([`${prefix}flex`]);
      if (!built.includes("display: flex")) unknown.push(prefix);
    }
    return unknown;
  }

  it("the scanner finds a variant that is not declared, and passes one that is", async () => {
    const used = variantsIn('const c = "tall:flex-col md:py-12 motion-safe:animate-[x_1s] p-4";');
    expect(used).toEqual(["tall:", "md:", "motion-safe:"]);
    expect(await unknownVariants(used, "")).toEqual(["tall:"]);
    expect(await unknownVariants(used, "@custom-variant tall (@media (height >= 500px));")).toEqual([]);
  });

  it("the app uses none that is unknown", async () => {
    const sources = ["app", "features", "shared"]
      .flatMap((folder) => walk(join(CLIENT_DIR, folder)))
      .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
      .map((file) => readFileSync(file, "utf8"));
    const used = [...new Set(sources.flatMap(variantsIn))].sort();
    expect(used).toContain("tall:");
    expect(await unknownVariants(used, readFileSync(join(CLIENT_DIR, "app/globals.css"), "utf8"))).toEqual([]);
  });
});

describe("rule: every sharing animation has its keyframes", () => {
  it("every share-* animation has keyframes, and no keyframes are left unused", () => {
    const sources = walk(join(CLIENT_DIR, "features/sharing/components"))
      .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    const css = readFileSync(join(CLIENT_DIR, "app/globals.css"), "utf8");
    const names = (text: string, pattern: RegExp) => [...new Set([...text.matchAll(pattern)].map((m) => m[1]))].sort();
    const used = names(sources, /animate-\[(share-[a-z-]+?)_/g);
    expect(used.length).toBeGreaterThan(0);
    expect(used).toEqual(names(css, /@keyframes (share-[a-z-]+)/g));
  });
});

describe("rule: the verify script runs test, then typecheck, and stops at the first failure", () => {
  it("package.json has it, joined with && in that order", () => {
    const pkg = JSON.parse(readFileSync(join(CLIENT_DIR, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts.verify).toBe("bun run test && bun run typecheck");
  });
});

describe("rule: Button is a client component", () => {
  // It wraps onClick in a function. A server screen (design-screen) renders it, and React then
  // fails at request time with "Event handlers cannot be passed to Client Component props".
  it("shared/ui/button.tsx starts with 'use client'", () => {
    const source = readFileSync(join(CLIENT_DIR, "shared/ui/button.tsx"), "utf8");
    expect(source.trimStart().startsWith('"use client"')).toBe(true);
  });
});

describe("rule: the FE-0 smoke page is gone", () => {
  it("no questions-smoke file is left in the client", () => {
    const left = ["app", "features", "shared"].flatMap((folder) =>
      walk(join(CLIENT_DIR, folder)).filter((file) => file.includes("questions-smoke")),
    );
    expect(left.map((file) => relative(CLIENT_DIR, file))).toEqual([]);
  });
});

describe("rule: every reveal animation gets its variables and its keyframes", () => {
  // A missing --reveal-* or @keyframes does not fail anything in a browser: the animation is
  // simply not there.
  const uses = (text: string, pattern: RegExp) => [...new Set([...text.matchAll(pattern)].map((m) => m[1]))].sort();
  const variables = (text: string) => uses(text, /(--reveal-[a-z-]*[a-z])/g);
  const animations = (text: string) => uses(text, /animate-\[(reveal-[a-z-]+?)_/g);
  const keyframes = (css: string) => uses(css, /@keyframes (reveal-[a-z-]+)/g);

  const read = (path: string) => readFileSync(join(CLIENT_DIR, path), "utf8");
  // Every component of the feature, so that a new file cannot slip past these checks.
  const sources = walk(join(CLIENT_DIR, "features/assessment/components"))
    .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");
  const css = read("app/globals.css");

  it("the scanners find a variable and an animation name", () => {
    const text = "animate-[reveal-x_var(--reveal-x-ms)_both] delay-(--reveal-y)";
    expect(variables(text)).toEqual(["--reveal-x-ms", "--reveal-y"]);
    expect(animations(text)).toEqual(["reveal-x"]);
    expect(keyframes("@keyframes reveal-x {}")).toEqual(["reveal-x"]);
  });

  it("the style sets exactly the --reveal-* variables that are read", () => {
    expect(variables(sources + css)).toEqual(Object.keys(revealStyle(REVEAL_TIMING.full)).sort());
  });

  it("every reveal-* animation has keyframes, and no keyframes are left unused", () => {
    expect(animations(sources)).toEqual(keyframes(css));
  });

  // The house colour grows out of the centre until it covers the corners; it never fades or blinks.
  it("the splash is a circle that only grows", () => {
    const splash = css.match(/@keyframes reveal-splash \{([\s\S]*?)\r?\n\}/)?.[1] ?? "";
    const radii = [...splash.matchAll(/clip-path:\s*circle\((\d+)%? at 50% 50%\)/g)].map((m) => Number(m[1]));
    expect(radii).toHaveLength(2);
    expect(radii[0]).toBe(0);
    // 71% of the reference length reaches the corners from the centre.
    expect(radii[1]).toBeGreaterThanOrEqual(71);
    expect(splash).not.toMatch(/opacity/);
  });

  // The wave of house colour is light too: soft, gone at the end, and never repeated.
  it("the wave starts soft, ends invisible and never repeats", () => {
    const wave = css.match(/@keyframes reveal-wave \{([\s\S]*?)\r?\n\}/)?.[1] ?? "";
    const opacities = [...wave.matchAll(/opacity:\s*([\d.]+)/g)].map((m) => Number(m[1]));
    expect(opacities).toHaveLength(2);
    expect(opacities[0]).toBeLessThanOrEqual(0.6);
    expect(opacities[1]).toBe(0);
    expect(sources).not.toMatch(/reveal-wave_[^\]]*(infinite|_\d+_)/);
  });

  // Light safety: one peak per play, soft, and never repeated.
  it("the flash peaks once, stays soft and never repeats", () => {
    const flash = css.match(/@keyframes reveal-flash \{([\s\S]*?)\r?\n\}/)?.[1] ?? "";
    const peaks = [...flash.matchAll(/opacity:\s*([\d.]+)/g)].map((m) => Number(m[1])).filter((o) => o > 0);
    expect(peaks).toHaveLength(1);
    expect(peaks[0]).toBeLessThanOrEqual(0.55);
    expect(sources).not.toMatch(/reveal-flash_[^\]]*(infinite|_\d+_)/);
  });

  // F1-3d Must never: no light of the show is more solid than the flash may be.
  it.each(["reveal-flash", "reveal-core", "reveal-squeeze", "reveal-burst", "reveal-wave", "reveal-halo"])(
    "the light of %s stays at 0.55 or less",
    (name) => {
      const body = css.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\r?\\n\\}`))?.[1] ?? "";
      const opacities = [...body.matchAll(/opacity:\s*([\d.]+)/g)].map((m) => Number(m[1]));
      expect(opacities.length).toBeGreaterThan(0);
      expect(Math.max(...opacities)).toBeLessThanOrEqual(0.55);
    },
  );

  // F1-3d AC23: the celebration plays one round and stops.
  it("no reveal animation loops", () => {
    expect(sources).not.toMatch(/animate-\[reveal-[^\]]*(infinite|_\d+_)/);
  });
});

describe("rule: the door animations (F1-4)", () => {
  const css = readFileSync(join(CLIENT_DIR, "app/globals.css"), "utf8");
  const sources = walk(join(CLIENT_DIR, "features/assessment/components"))
    .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");
  const names = (text: string, pattern: RegExp) => [...new Set([...text.matchAll(pattern)].map((m) => m[1]))].sort();

  it("every door-* animation has keyframes, and no keyframes are left unused", () => {
    const used = names(sources, /animate-\[(door-[a-z-]+?)_/g);
    expect(used.length).toBeGreaterThan(0);
    expect(used).toEqual(names(css, /@keyframes (door-[a-z-]+)/g));
  });

  it("an endless animation of the still door stops for a reader who asks for less motion", () => {
    const endless = [...sources.matchAll(/(\S*)animate-\[door-[^\]]*infinite[^\]]*\]/g)].map((m) => m[1]);
    expect(endless.length).toBeGreaterThan(0);
    expect(endless.filter((prefix) => !prefix?.endsWith("motion-safe:"))).toEqual([]);
  });

  // Light safety (DESIGN.md, Intro): one peak, at most 0.55, played once.
  it("the flash peaks once, at 0.55 at most, and never repeats", () => {
    const flash = css.match(/@keyframes door-flash \{([\s\S]*?)\r?\n\}/)?.[1] ?? "";
    const peaks = [...flash.matchAll(/opacity:\s*([\d.]+)/g)].map((m) => Number(m[1])).filter((o) => o > 0);
    expect(peaks).toHaveLength(1);
    expect(peaks[0]).toBeLessThanOrEqual(0.55);
    expect(sources.match(/animate-\[door-flash_/g)).toHaveLength(1);
    expect(sources).not.toMatch(/door-flash_[^\]]*(infinite|_\d+_)/);
  });
});

describe("rule: text stays readable on every house colour (DESIGN.md, contrast >= 4.5:1)", () => {
  const css = readFileSync(join(CLIENT_DIR, "app/globals.css"), "utf8");
  const token = (pattern: RegExp): string => {
    const found = css.match(pattern)?.[1];
    if (!found) throw new Error(`globals.css has no ${pattern}`);
    return found;
  };
  const hex = (name: string) => token(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`));
  const rgb = (value: string) => [1, 3, 5].map((i) => Number.parseInt(value.slice(i, i + 2), 16));
  const luminance = (channels: number[]) => {
    const [r, g, b] = channels.map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
  };
  const contrast = (a: number[], b: number[]) => {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
  };

  const share = Number(token(/color-mix\(\s*in srgb,\s*var\(--color-house\)\s*(\d+)%,\s*var\(--color-base-100\)\s*\)/));
  const night = rgb(hex("base-100"));

  it.each(["Foxwit", "Moonmoth", "Wolfward", "Swiftwing"])("%s", (house) => {
    const colour = rgb(token(new RegExp(`\\[data-house="${house}"\\]\\s*\\{[^}]*--color-house:\\s*(#[0-9a-fA-F]{6})`)));
    const page = colour.map((c, i) => Math.round((c * share) / 100 + (night[i] ?? 0) * (1 - share / 100)));
    expect(share).toBe(28);
    expect(contrast(rgb(hex("base-content")), page)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgb(hex("muted")), page)).toBeGreaterThanOrEqual(4.5);
  });
});

