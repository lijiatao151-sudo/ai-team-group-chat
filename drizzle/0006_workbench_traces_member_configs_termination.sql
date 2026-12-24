ALTER TABLE settings ADD COLUMN max_rounds INTEGER NOT NULL DEFAULT 6;
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN discussion_rounds INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
CREATE TABLE member_configs (
  member_id TEXT PRIMARY KEY NOT NULL,
  role TEXT NOT NULL,
  goal TEXT NOT NULL,
  skills TEXT NOT NULL,
  style TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE traces (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  kind TEXT NOT NULL,
  member_id TEXT NOT NULL DEFAULT 'system',
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  message_id INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX traces_created_idx ON traces (created_at);
--> statement-breakpoint
INSERT INTO traces (kind, member_id, title, detail, message_id, created_at)
SELECT CASE WHEN kind = 'task' THEN 'dispatch' ELSE 'system' END,
  sender_id,
  CASE WHEN kind = 'task' THEN '派卡：' || COALESCE(task_title, '') ELSE substr(text, 1, 80) END,
  CASE WHEN kind = 'task' THEN '派给 ' || COALESCE(task_assignee, '') || ' · ' || COALESCE(task_stage, '') ELSE '' END,
  id, created_at
FROM messages WHERE kind IN ('task', 'system');
