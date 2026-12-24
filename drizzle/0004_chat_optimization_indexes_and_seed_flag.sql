ALTER TABLE settings ADD COLUMN seeded INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS messages_kind_status_idx ON messages (kind, task_status);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS messages_sender_idx ON messages (sender_id, id);
