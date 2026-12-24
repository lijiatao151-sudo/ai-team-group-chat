import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const messages = sqliteTable("messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  senderId: text("sender_id").notNull(),
  kind: text("kind", { enum: ["user", "agent", "system", "task"] }).notNull(),
  text: text("text").notNull(),
  taskTitle: text("task_title"),
  taskAssignee: text("task_assignee"),
  taskStatus: text("task_status", { enum: ["进行中", "已完成"] }),
  taskExpectedOutput: text("task_expected_output"),
  taskPriority: text("task_priority", { enum: ["高", "中", "低"] }).notNull().default("中"),
  taskStage: text("task_stage", { enum: ["待执行", "执行中", "审查中", "已完成"] }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  goal: text("goal").notNull().default(""),
  // True once the starter messages have been created, so clearing the chat
  // stays cleared instead of re-seeding on the next read.
  seeded: integer("seeded", { mode: "boolean" }).notNull().default(false),
  dispatchMode: text("dispatch_mode", { enum: ["secretary", "round_robin", "discussion"] })
    .notNull()
    .default("secretary"),
  roundRobinIndex: integer("round_robin_index").notNull().default(0),
});

// Login-connection state per AI member. Never stores passwords, codes, or API
// keys — only whether the user has signed in on the official site/app and an
// optional non-secret account note they typed themselves.
export const connections = sqliteTable("connections", {
  memberId: text("member_id").primaryKey(),
  status: text("status", { enum: ["not_started", "logged_in", "no_account"] })
    .notNull()
    .default("not_started"),
  accountLabel: text("account_label").notNull().default(""),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
