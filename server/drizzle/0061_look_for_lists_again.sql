-- Sent a release after the code it's for (811187e3): an older server would read a series being reread as finished.
-- Series found on no list, or on one of two, while only the site they're read from first was asked for
-- their page there (trackers/ids.ts): looked for again at the next run, not a week on.
UPDATE "tracker_series" SET "found_at" = "found_at" - interval '7 days'
 WHERE "sure" AND ("anilist_id" IS NULL OR "mal_id" IS NULL) AND "found_at" IS NOT NULL;
--> statement-breakpoint
-- Series marked finished, sent at the chapter they were read to: looked at again, and sent whole.
UPDATE "tracker_series" t SET "sent" = '{}'::jsonb
  FROM "library_items" i
 WHERE i."library_id" = t."library_id" AND i."book_id" = t."book_id" AND i."edit_status" = 'completed';
