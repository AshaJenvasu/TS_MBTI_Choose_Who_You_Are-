// Dev-only routes: API docs and the manual Google sign-in page. Mounted by src/dev.ts only,
// never by createApp, so they cannot reach production (locked by api-prefix.test.ts).
// They live under /api like everything else (ADR-007: one proxy rule).
import { Scalar } from "@scalar/hono-api-reference";
import { API_BASE, type createApp, OPENAPI_CONFIG } from "./app";
import { AUTH_TEST_PAGE_PATH, authTestPageHtml } from "./identity/dev/auth-test-page";

export const DEV_PATHS = {
  openapi: `${API_BASE}/doc`,
  scalar: `${API_BASE}/scalar`,
  authTest: AUTH_TEST_PAGE_PATH,
} as const;

export function mountDevRoutes(app: ReturnType<typeof createApp>) {
  app.doc(DEV_PATHS.openapi, OPENAPI_CONFIG);
  app.get(DEV_PATHS.scalar, Scalar({ url: DEV_PATHS.openapi }));
  app.get(DEV_PATHS.authTest, (c) => c.html(authTestPageHtml));
}
