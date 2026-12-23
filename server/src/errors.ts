import { z } from "@hono/zod-openapi";
import { DrizzleQueryError } from "drizzle-orm";
import type { ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";

/**
 * Shape of the 401 response from `requireAuth`. Shared: any protected route lists it under
 * `responses[401]`. One fixed body for every reason (no cookie, expired, revoked, tampered).
 */
export const UnauthorizedResponse = z
  .object({
    error: z.object({
      code: z.literal("UNAUTHORIZED"),
      message: z.string(),
    }),
  })
  .openapi("UnauthorizedResponse");

/**
 * The one error body of the API: `{ error: { code, message } }` and nothing else.
 * Generic so the code keeps its literal type ("INVALID_PAGE", not string). A route
 * handler that returns it with a code the route's response schema does not list
 * fails `tsc`. A `defaultHook` is NOT checked (zod-openapi types its return as
 * `any`), so codes returned from hooks are guarded only by src/error-responses.test.ts.
 * Knows no context's codes.
 */
export function errorBody<C extends string>(
  code: C,
  message: string,
): { error: { code: C; message: string } } {
  return { error: { code, message } };
}

/** Shape of the 500 response. Shared: any route can list it under `responses[500]`. */
export const InternalServerErrorResponse = z
  .object({
    error: z.object({
      code: z.literal("INTERNAL_SERVER_ERROR"),
      message: z.string(),
    }),
  })
  .openapi("InternalServerErrorResponse");

/** 413: sent by the body limit in app.ts, before any route runs. */
export const PAYLOAD_TOO_LARGE_BODY = errorBody("PAYLOAD_TOO_LARGE", "Request body is too large");
export const PayloadTooLargeResponse = z
  .object({
    error: z.object({
      code: z.literal("PAYLOAD_TOO_LARGE"),
      message: z.string(),
    }),
  })
  .openapi("PayloadTooLargeResponse");

/** 415: zod-openapi refuses a body that is not the declared media type. */
const UNSUPPORTED_MEDIA_TYPE_BODY = errorBody(
  "UNSUPPORTED_MEDIA_TYPE",
  "Content-Type must be application/json",
);
export const UnsupportedMediaTypeResponse = z
  .object({
    error: z.object({
      code: z.literal("UNSUPPORTED_MEDIA_TYPE"),
      message: z.string(),
    }),
  })
  .openapi("UnsupportedMediaTypeResponse");

/** 404 for a path or method that no route matches. */
export const NOT_FOUND_BODY = errorBody("NOT_FOUND", "Not found");

const PARAMS_IN_TEXT = /\nparams: [\s\S]*$/;
const MAX_REDACT_DEPTH = 5;

/** The stack without its "Name: message" head, which for a failed query holds the params. */
function stackFrames(err: Error): string {
  const stack = err.stack ?? "";
  const at = stack.indexOf(err.message);
  return at === -1 ? "" : stack.slice(at + err.message.length);
}

function copyError(source: Error, name: string, message: string, cause: unknown): Error {
  const copy = new Error(message, cause === undefined ? undefined : { cause });
  copy.name = name;
  copy.stack = `${name}: ${message}${stackFrames(source)}`;
  return copy;
}

/**
 * A failed query: the SQL (placeholders only) and the driver's message, code and constraint
 * name. Never the params, nor the driver's `detail` (it repeats key values): they hold guest/share/session
 * tokens. A driver message may still quote a value Postgres could not parse.
 */
function redactQueryError(err: DrizzleQueryError): Error {
  const { cause } = err;
  let safeCause: Error | undefined;
  if (cause instanceof Error) {
    safeCause = new Error(cause.message);
    safeCause.stack = `${cause.name}: ${cause.message}`;
    const { code, constraint } = cause as { code?: unknown; constraint?: unknown };
    if (code !== undefined) Object.assign(safeCause, { code });
    if (constraint !== undefined) Object.assign(safeCause, { constraint });
  }
  return copyError(err, "DrizzleQueryError", `Failed query: ${err.query}`, safeCause);
}

/**
 * Anything about to be logged → the same thing without query parameter values. Looks inside
 * `cause`, arrays and plain objects. Values with nothing to hide are returned unchanged.
 */
export function redactForLog(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return value.replace(PARAMS_IN_TEXT, "\nparams: [redacted]");
  if (typeof value !== "object" || value === null) return value;
  if (depth >= MAX_REDACT_DEPTH) return "[redacted: nested too deep]";
  if (value instanceof DrizzleQueryError) return redactQueryError(value);

  if (value instanceof Error) {
    const message = value.message.replace(PARAMS_IN_TEXT, "\nparams: [redacted]");
    const cause = redactForLog(value.cause, depth + 1);
    if (message === value.message && cause === value.cause) return value;
    return copyError(value, value.name, message, cause);
  }

  if (Array.isArray(value)) return value.map((item) => redactForLog(item, depth + 1));
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, redactForLog(item, depth + 1)]),
  );
}

/**
 * Global error handler, shared by the whole app (and by routers that mount their own
 * onError, since Hono routes a sub-app's errors to the sub-app's handler first).
 * Every unhandled error becomes { error: { code, message } } with status 500.
 * The real error is only logged; its message never reaches the client.
 */
export const globalErrorHandler: ErrorHandler = (err, c) => {
  if (err instanceof HTTPException) {
    // zod-openapi's media type check throws a plain-text 415.
    if (err.status === 415) return c.json(UNSUPPORTED_MEDIA_TYPE_BODY, 415);
    // Hono's other HTTP errors (thrown with a specific status) keep their response.
    return err.getResponse();
  }

  console.error(redactForLog(err));
  return c.json(
    {
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred",
      },
    },
    500,
  );
};
