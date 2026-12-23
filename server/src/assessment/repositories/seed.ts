import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { findReferenceDataDrift, formatDriftReport } from "./reference-data-drift";
import { seedReferenceData } from "./seed-reference-data";

// CLI wrapper for `bun run db:seed`: owns the connection, the upserts live in seedReferenceData.
// Run by hand only; nothing runs it automatically on a deployed database.

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL ?? "postgres://mbti:mbti@localhost:5433/mbti",
});
const db = drizzle(pool);

// Driver messages can name the host or user from DATABASE_URL, so only an error code is printed.
function errorCode(error: unknown): string {
  // Drizzle wraps the driver error and keeps it as `cause`.
  const cause = (error as { cause?: unknown } | null)?.cause;
  for (const candidate of [error, cause]) {
    const code = (candidate as { code?: unknown } | null | undefined)?.code;
    if (typeof code === "string" && /^[A-Z0-9_]+$/.test(code)) return code;
  }
  return "UNKNOWN";
}

try {
  try {
    await seedReferenceData(db);

    // The seed never deletes, so say which rows it does not know. Exit 1 so it is not missed.
    const drift = await findReferenceDataDrift(db);
    if (drift.length > 0) {
      console.error(formatDriftReport(drift));
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
} catch (error) {
  console.error(`db:seed failed (code: ${errorCode(error)})`);
  process.exitCode = 1;
}
