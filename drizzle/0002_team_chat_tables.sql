DROP TABLE entries;
--> statement-breakpoint
DROP TABLE entry_details;
--> statement-breakpoint
CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  task_title TEXT,
  task_assignee TEXT,
  task_status TEXT,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE settings (
  id INTEGER PRIMARY KEY,
  goal TEXT NOT NULL DEFAULT ''
);
