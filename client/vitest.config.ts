import { defineConfig } from "vitest/config";

// Separate from vite.config.ts on purpose: that one loads vinext and the Cloudflare plugin,
// which tests do not need. Per-file `// @vitest-environment jsdom` opts a test into the DOM.
export default defineConfig({
  // tsconfig has jsx: "preserve" (vinext compiles it); tests need it compiled.
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    tsconfigPaths: true, // the "@/*" alias of tsconfig.json
    // vinext maps next/navigation to its shim at build time; tests need the same name to resolve.
    alias: { "next/navigation": "vinext/shims/navigation" },
  },
  test: {
    environment: "node",
    include: ["**/*.test.{ts,tsx}"],
    exclude: ["node_modules/**", "dist/**", ".vinext/**", ".cloudflare/**"],
  },
});
