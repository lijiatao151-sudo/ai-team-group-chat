ALTER TABLE messages ADD COLUMN depends_on_id integer;
--> statement-breakpoint
ALTER TABLE messages ADD COLUMN retry_count integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN parallel_limit integer NOT NULL DEFAULT 3;
--> statement-breakpoint
CREATE TABLE memories (
  id integer PRIMARY KEY AUTOINCREMENT,
  member_id text NOT NULL DEFAULT 'shared',
  content text NOT NULL,
  pinned integer NOT NULL DEFAULT 0,
  source text NOT NULL DEFAULT 'manual',
  created_at integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE custom_templates (
  id integer PRIMARY KEY AUTOINCREMENT,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  cards_json text NOT NULL,
  created_at integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX idx_messages_depends_on ON messages (depends_on_id);
--> statement-breakpoint
CREATE INDEX idx_memories_member ON memories (member_id, pinned);
