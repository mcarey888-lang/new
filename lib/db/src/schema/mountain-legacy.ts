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
  localOptIn: boolean("local_opt_in").notNull().default(false),
  coarseRegion: text("coarse_region"),
  eligibleAfter: timestamp("eligible_after", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Media bytes remain in existing approved private App Storage. */
export const mountainLegacyPhotos = pgTable("mountain_legacy_photos", {
  ownerUserId: text("owner_user_id").notNull(),
  photoId: text("photo_id").notNull(),
  objectPath: text("object_path").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  contentType: text("content_type").notNull(),
  state: text("state").notNull().default("reserved"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.ownerUserId, t.photoId] }), index("mountain_legacy_photos_owner_idx").on(t.ownerUserId)]);

/** Prospective GPS summaries only; original private fixes stay in backups. */
export const mountainLegacyVerifications = pgTable("mountain_legacy_verifications", {
  ownerUserId: text("owner_user_id").notNull(),
  hikeId: text("hike_id").notNull(),
  sourceRevision: text("source_revision").notNull(),
  trackHash: text("track_hash").notNull(),
  result: jsonb("result").notNull(),
  evaluatedAt: timestamp("evaluated_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.ownerUserId, t.hikeId] }), index("mountain_legacy_verifications_track_idx").on(t.trackHash)]);
