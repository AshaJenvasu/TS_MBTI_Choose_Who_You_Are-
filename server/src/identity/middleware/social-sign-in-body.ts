import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { errorBody } from "../../errors";

/** Longest redirect URL accepted: Better Auth stores them in `verification` for 10 minutes. */
const MAX_URL_LENGTH = 512;
const redirectUrl = z.string().max(MAX_URL_LENGTH).optional();

/**
 * Everything a client may send to sign-in/social. An allowlist: anything else is refused,
 * including fields a library upgrade adds. That closes `additionalData` (stored as sent) and
 * `idToken` (sign-in without the redirect flow). If ID token sign-in is ever needed, review
 * security findings S-1 and S-5 before adding it here.
 */
const SocialSignInBody = z.strictObject({
  provider: z.literal("google"),
  callbackURL: redirectUrl,
  errorCallbackURL: redirectUrl,
  newUserCallbackURL: redirectUrl,
});

const INVALID_BODY = errorBody("INVALID_SIGN_IN_REQUEST", "Invalid sign-in request");

/** Parsed JSON, or undefined when the text is not JSON. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Runs before Better Auth's handler. Reads a copy of the body, so the handler still gets the
 * request untouched. Never echoes the input.
 */
export const socialSignInBody = createMiddleware(async (c, next) => {
  const mediaType = c.req.header("content-type")?.split(";")[0]?.trim().toLowerCase();
  // The global error handler turns this into the API's 415 body.
  if (mediaType !== "application/json") throw new HTTPException(415);

  const body = parseJson(await c.req.raw.clone().text());
  if (!SocialSignInBody.safeParse(body).success) return c.json(INVALID_BODY, 400);
  await next();
});
