import { pgTable, text, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

/** Global hashed attribution/payment claims, scoped to an owner by the store.
 * No FK to a local user table: Clerk owns identity and explicit erasure removes
 * these claims before measurement state. Never expose through public reads.
 */
export const openaiMeasurementClicks = pgTable("openai_measurement_clicks", {
  clickKey: text("click_key").primaryKey(),
  ownerUserId: text("owner_user_id").notNull(),
}, t => [index("openai_measurement_clicks_owner").on(t.ownerUserId)]);

export const insertOpenaiMeasurementClickSchema = createInsertSchema(openaiMeasurementClicks);
export type InsertOpenaiMeasurementClick = typeof openaiMeasurementClicks.$inferInsert;
export type OpenaiMeasurementClick = typeof openaiMeasurementClicks.$inferSelect;
