import { pgTable, text, integer, jsonb, timestamp, primaryKey, boolean, index } from "drizzle-orm/pg-core";

/** Additive, private claims only. Does not write activity/expedition ledgers. */
export const mountainLegacyOutings = pgTable("mountain_legacy_outings", {
  ownerUserId: text("owner_user_id").notNull(),
  outingId: text("outing_id").notNull(),
  revision: integer("revision").notNull(),
  payload: jsonb("payload").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [
  primaryKey({ columns: [t.ownerUserId, t.outingId] }),
  index("mountain_legacy_owner_updated_idx").on(t.ownerUserId, t.updatedAt),
]);

/** Ranking consent is separate from posts, recording and partner analytics. */
export const mountainLegacyPreferences = pgTable("mountain_legacy_preferences", {
  ownerUserId: text("owner_user_id").primaryKey(),
  optIn: boolean("opt_in").notNull().default(false),
  displayName: text("display_name").notNull().default("Mountain walker"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
