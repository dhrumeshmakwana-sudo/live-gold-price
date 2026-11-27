// Drizzle schema for this space.
//
// One table: `cache` holds the latest fetched snapshots (gold spot + quote,
// and the FX rate table) as JSON payloads keyed by name, with the fetch time.
// The page always fetches live on open; the cache only shields repeat opens
// inside the staleness budget and provides an honest stale fallback when a
// source is unreachable.

import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const cache = sqliteTable("cache", {
  key: text("key").primaryKey(),
  payload: text("payload").notNull(),
  fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull(),
});
