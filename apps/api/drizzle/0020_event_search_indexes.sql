-- Text search over events: pg_trgm, an immutable fold (the SQL twin of
-- foldForSearch in calendar/shared.ts: lowercase, then FOLD_FROM -> FOLD_TO)
-- and the folded document of an event, stored so a trigram index can serve
-- `like` and its recheck is a plain string match.
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE FUNCTION "calendar_search_fold"(text) RETURNS text
	LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
	RETURN translate(lower($1), 'àáâãäåāăąçćčďèéêëēėęěìíîïīįľłñńňòóôõöøōőŕřśšşťùúûüūůűýÿžźż', 'aaaaaaaaacccdeeeeeeeeiiiiiillnnnoooooooorrssstuuuuuuuyyzzz');--> statement-breakpoint
-- Title, description and links, one per line: a query word never holds a line
-- break, so no word matches across two fields.
CREATE FUNCTION "calendar_event_search_text"(title text, description text, links text[]) RETURNS text
	LANGUAGE sql IMMUTABLE PARALLEL SAFE
	RETURN calendar_search_fold(coalesce(title, '') || E'\n' || coalesce(description, '') || E'\n' || coalesce(array_to_string(links, ' '), ''));--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "search_text" text GENERATED ALWAYS AS (calendar_event_search_text("title", "description", "links")) STORED;--> statement-breakpoint
CREATE INDEX "eventActivity_deleted_idx" ON "event_activity" USING btree ("organization_id","created_at") WHERE "event_activity"."action" = 'deleted';--> statement-breakpoint
CREATE INDEX "eventActivity_eventId_updatedAt_idx" ON "event_activity" USING btree ("event_id","updated_at");--> statement-breakpoint
CREATE INDEX "events_searchText_trgm_idx" ON "events" USING gin ("search_text" gin_trgm_ops);
