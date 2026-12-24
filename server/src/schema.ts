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
  // Task dependency (LangGraph edge): this card cannot start until the
  // dependency card is 已完成. Null = no dependency, can run in parallel.
  dependsOnId: integer("depends_on_id"),
  retryCount: integer("retry_count").notNull().default(0),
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
  // Termination conditions (AutoGen-style): cap agent replies per send and
  // how many bounded rounds a full discussion runs.
  maxRounds: integer("max_rounds").notNull().default(6),
  discussionRounds: integer("discussion_rounds").notNull().default(1),
  parallelLimit: integer("parallel_limit").notNull().default(3),
});

// User-editable member persona (CrewAI role/goal + speaking style). Absent row
// means the built-in default in actions.ts MEMBERS.
export const memberConfigs = sqliteTable("member_configs", {
  memberId: text("member_id").primaryKey(),
  role: text("role").notNull(),
  goal: text("goal").notNull(),
  skills: text("skills").notNull(),
  style: text("style").notNull().default(""),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Run trace / timeline (LangGraph-style): every dispatch decision, card,
// handoff, review and completion leaves one row.
export const traces = sqliteTable("traces", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind", {
    enum: ["dispatch", "decision", "handoff", "review", "complete", "advance", "goal", "template", "config", "system", "import", "summary", "memory", "rollback", "parallel", "route"],
  }).notNull(),
  memberId: text("member_id").notNull().default("system"),
  title: text("title").notNull(),
  detail: text("detail").notNull().default(""),
  messageId: integer("message_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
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

// Shared / per-member memory (CrewAI memory): pinned facts injected into
// every agent reply prompt so context survives across sends.
export const memories = sqliteTable("memories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  memberId: text("member_id").notNull().default("shared"),
  content: text("content").notNull(),
  pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
  source: text("source").notNull().default("manual"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// User-saved task templates (cards_json: [{step,assigneeId,detail,expectedOutput,priority}]).
export const customTemplates = sqliteTable("custom_templates", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  cardsJson: text("cards_json").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
