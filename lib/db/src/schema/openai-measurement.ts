import { pgTable, text, jsonb, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

/** Restricted optional measurement state. Matches the reviewed prepared SQL:
 * no state default, FK, cascade, policy or automatic consent initialization.
 * Replay/deduplication tombstones are erased by the existing account lifecycle.
 */
export const openaiMeasurement = pgTable("openai_measurement", {
  ownerUserId: text("owner_user_id").primaryKey(),
  state: jsonb("state").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertOpenaiMeasurementSchema = createInsertSchema(openaiMeasurement).omit({ updatedAt: true });
export type InsertOpenaiMeasurement = typeof openaiMeasurement.$inferInsert;
export type OpenaiMeasurement = typeof openaiMeasurement.$inferSelect;
