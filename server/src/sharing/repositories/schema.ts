import { pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { testResult } from "../../assessment/public";

// One public link per result (S1). testResult comes from Assessment's published API and is
// used for this FK only: Sharing never queries test_result itself.
// RESTRICT: a result that has a link cannot be deleted by accident.
export const shareLink = pgTable("share_link", {
  id: uuid("id").primaryKey().defaultRandom(),
  resultId: uuid("result_id")
    .notNull()
    .unique()
    .references(() => testResult.id, { onDelete: "restrict" }),
  token: uuid("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
