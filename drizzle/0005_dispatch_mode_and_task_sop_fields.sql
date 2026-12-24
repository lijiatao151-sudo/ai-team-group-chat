ALTER TABLE messages ADD COLUMN task_expected_output TEXT;
--> statement-breakpoint
ALTER TABLE messages ADD COLUMN task_priority TEXT NOT NULL DEFAULT '中';
--> statement-breakpoint
ALTER TABLE messages ADD COLUMN task_stage TEXT;
--> statement-breakpoint
UPDATE messages SET task_stage = CASE WHEN task_status = '已完成' THEN '已完成' ELSE '执行中' END WHERE kind = 'task';
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN dispatch_mode TEXT NOT NULL DEFAULT 'secretary';
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN round_robin_index INTEGER NOT NULL DEFAULT 0;
