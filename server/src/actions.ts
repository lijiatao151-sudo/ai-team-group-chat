import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { desc, eq, lt, sql } from "drizzle-orm";
import * as schema from "./schema";

export const MEMBERS = [
  { id: "gao", name: "Gao", role: "群主", goal: "定目标、拍板验收", skills: "决策、验收、提需求" },
  {
    id: "muse",
    name: "Muse 秘书pp",
    role: "调度秘书",
    goal: "拆解目标、调度成员、汇总进度",
    skills: "任务拆分、排期、汇总汇报、跟进催办",
  },
  {
    id: "antigravity",
    name: "Antigravity",
    role: "界面与体验",
    goal: "让界面好看好用、验收体验细节",
    skills: "UI 设计、交互体验、视觉还原、可用性检查",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    role: "审查席",
    goal: "挑出逻辑漏洞和风险，把住质量关",
    skills: "代码审查、方案评审、风险分析、找边界情况",
  },
  {
    id: "codex",
    name: "Codex",
    role: "工程师",
    goal: "把方案落地成能跑的代码",
    skills: "写代码、修 bug、跑测试、工程实现",
  },
  {
    id: "claude",
    name: "Claude",
    role: "架构与文案",
    goal: "理清结构、写清方案和文案",
    skills: "架构设计、方案撰写、文档、长文表达",
  },
  {
    id: "trae",
    name: "Trae CN",
    role: "全栈助手",
    goal: "快速补齐前后端、跑通最小版本",
    skills: "全栈开发、快速原型、联调、补细节",
  },
] as const;

export const DISPATCH_MODES = ["secretary", "round_robin", "discussion"] as const;
export type DispatchMode = (typeof DISPATCH_MODES)[number];
export const MODE_LABEL: Record<DispatchMode, string> = {
  secretary: "秘书调度",
  round_robin: "轮流发言",
  discussion: "全员讨论",
};
export const TASK_STAGES = ["待执行", "执行中", "审查中", "已完成"] as const;
export type TaskStage = (typeof TASK_STAGES)[number];

// One-click task templates (vs hand-building a canvas in AutoGen/LangGraph
// Studio): pick a template + topic, cards are split and dispatched at once.
export const TEMPLATES = [
  { id: "website", name: "做网站", desc: "方案→界面→实现→审查", cards: [
    { step: "方案", assigneeId: "claude", detail: "定页面结构、内容和验收标准", expectedOutput: "一页方案：页面清单 + 验收标准", priority: "高" },
    { step: "界面", assigneeId: "antigravity", detail: "定视觉风格、布局和手机端体验", expectedOutput: "界面说明：布局/配色/关键交互", priority: "高" },
    { step: "实现", assigneeId: "codex", detail: "按方案和界面落地，先跑通最小版本", expectedOutput: "能打开的版本 + 自测结果", priority: "高" },
    { step: "审查", assigneeId: "deepseek", detail: "查逻辑、手机溢出、死按钮和边界情况", expectedOutput: "审查结论：问题清单 + 可否交付", priority: "中" },
  ]},
  { id: "code", name: "写代码", desc: "设计→实现→审查→补齐", cards: [
    { step: "设计", assigneeId: "claude", detail: "理清模块、接口和数据流", expectedOutput: "设计说明：模块 + 接口", priority: "高" },
    { step: "实现", assigneeId: "codex", detail: "写核心代码并跑通测试", expectedOutput: "能跑的代码 + 测试结果", priority: "高" },
    { step: "审查", assigneeId: "deepseek", detail: "挑 bug、风险和边界情况", expectedOutput: "审查结论：问题清单", priority: "中" },
    { step: "补齐", assigneeId: "trae", detail: "补前后端联调和细节", expectedOutput: "联调通过的完整版本", priority: "中" },
  ]},
  { id: "research", name: "查资料", desc: "问题→搜集→核对→成文", cards: [
    { step: "定问题", assigneeId: "claude", detail: "把要查的拆成明确问题清单", expectedOutput: "问题清单 + 判断标准", priority: "高" },
    { step: "搜集", assigneeId: "trae", detail: "搜集来源，保留出处链接", expectedOutput: "资料清单（带出处）", priority: "高" },
    { step: "核对", assigneeId: "deepseek", detail: "核对说法是否可靠、互相矛盾处标出", expectedOutput: "核对结论：可信/存疑清单", priority: "中" },
    { step: "成文", assigneeId: "claude", detail: "整理成能直接用的结论", expectedOutput: "一页结论 + 依据", priority: "中" },
  ]},
  { id: "modeling", name: "做建模", desc: "对照→建模→体验验收→审查", cards: [
    { step: "对照", assigneeId: "claude", detail: "对照参考图/平面图列还原清单", expectedOutput: "逐项对照清单", priority: "高" },
    { step: "建模", assigneeId: "codex", detail: "按清单建模，先结构后细节", expectedOutput: "可查看的模型版本", priority: "高" },
    { step: "体验验收", assigneeId: "antigravity", detail: "看还原度、视角和观感，逐项打分", expectedOutput: "验收清单：通过/待改 + 分数", priority: "中" },
    { step: "审查", assigneeId: "deepseek", detail: "查性能、穿模和明显错误", expectedOutput: "审查结论：问题清单", priority: "中" },
  ]},
  { id: "bugfix", name: "修 Bug", desc: "复现→定位→修复→回归审查", cards: [
    { step: "复现", assigneeId: "deepseek", detail: "复现问题、缩小范围、列出触发条件", expectedOutput: "复现步骤 + 影响范围", priority: "高" },
    { step: "定位", assigneeId: "codex", detail: "定位根因，不要只改表面症状", expectedOutput: "根因说明 + 改法", priority: "高" },
    { step: "修复", assigneeId: "codex", detail: "最小改动修复并自测", expectedOutput: "修复版本 + 自测结果", priority: "高" },
    { step: "回归审查", assigneeId: "deepseek", detail: "查回归、边界和同类问题", expectedOutput: "审查结论：可否交付", priority: "中" },
  ]},
  { id: "game", name: "做游戏", desc: "玩法→原型→体验→审查", cards: [
    { step: "玩法", assigneeId: "claude", detail: "定核心循环、胜负条件和一局时长", expectedOutput: "一页玩法说明", priority: "高" },
    { step: "原型", assigneeId: "trae", detail: "先做能玩的最小原型", expectedOutput: "可玩原型 + 操作说明", priority: "高" },
    { step: "体验", assigneeId: "antigravity", detail: "看手感、反馈和手机操作，逐项打分", expectedOutput: "体验清单：通过/待改", priority: "中" },
    { step: "审查", assigneeId: "deepseek", detail: "查卡死、作弊路径和性能", expectedOutput: "审查结论：问题清单", priority: "中" },
  ]},
  { id: "analysis", name: "做分析", desc: "问题→数据→核对→结论", cards: [
    { step: "定问题", assigneeId: "claude", detail: "把问题拆成可验证的指标", expectedOutput: "指标清单 + 判断标准", priority: "高" },
    { step: "搜集", assigneeId: "trae", detail: "搜集数据并保留出处", expectedOutput: "数据清单（带出处）", priority: "高" },
    { step: "核对", assigneeId: "deepseek", detail: "核对口径、异常值和矛盾处", expectedOutput: "核对结论：可信/存疑", priority: "中" },
    { step: "成文", assigneeId: "claude", detail: "给出结论、依据和下一步", expectedOutput: "一页结论 + 依据", priority: "中" },
  ]},
  { id: "video", name: "做视频", desc: "脚本→画面→剪辑→审查", cards: [
    { step: "脚本", assigneeId: "claude", detail: "定钩子、结构和逐段文案", expectedOutput: "完整脚本", priority: "高" },
    { step: "画面", assigneeId: "antigravity", detail: "定画面风格、镜头和字幕样式", expectedOutput: "画面说明 + 素材清单", priority: "高" },
    { step: "剪辑", assigneeId: "trae", detail: "按脚本剪出第一版", expectedOutput: "可看的第一版", priority: "中" },
    { step: "审查", assigneeId: "deepseek", detail: "查节奏、事实和版权风险", expectedOutput: "审查结论：改法清单", priority: "中" },
  ]},
  { id: "doc", name: "写文档", desc: "提纲→初稿→审查→润色", cards: [
    { step: "提纲", assigneeId: "claude", detail: "定结构和每节要写什么", expectedOutput: "提纲", priority: "高" },
    { step: "初稿", assigneeId: "trae", detail: "按提纲写出完整初稿", expectedOutput: "完整初稿", priority: "高" },
    { step: "审查", assigneeId: "deepseek", detail: "查逻辑、事实和遗漏", expectedOutput: "修改意见清单", priority: "中" },
    { step: "润色", assigneeId: "antigravity", detail: "排版和可读性收尾", expectedOutput: "可交付的终稿", priority: "低" },
  ]},
] as const;
export type TraceKind = "dispatch" | "decision" | "handoff" | "review" | "complete" | "advance" | "goal" | "template" | "config" | "system" | "import" | "summary" | "memory" | "rollback" | "parallel" | "route";

const AGENTS = MEMBERS.filter((m) => m.id !== "gao");
// Members the user signs in with their own accounts. Muse 秘书pp is Muse
// itself, so it needs no separate login.
const LOGIN_MEMBERS = AGENTS.filter((m) => m.id !== "muse");

const PAGE_SIZE = 80;

const messageSchema = z.object({
  id: z.number(),
  senderId: z.string(),
  kind: z.enum(["user", "agent", "system", "task"]),
  text: z.string(),
  taskTitle: z.string().nullable(),
  taskAssignee: z.string().nullable(),
  taskStatus: z.enum(["进行中", "已完成"]).nullable(),
  taskExpectedOutput: z.string().nullable(),
  taskPriority: z.enum(["高", "中", "低"]),
  taskStage: z.enum(TASK_STAGES).nullable(),
  dependsOnId: z.number().nullable(),
  dependsOnTitle: z.string().nullable(),
  dependsOnDone: z.boolean(),
  retryCount: z.number(),
  createdAt: z.string(),
});

const connectionSchema = z.object({
  memberId: z.string(),
  status: z.enum(["not_started", "logged_in", "no_account"]),
  accountLabel: z.string(),
  updatedAt: z.string().nullable(),
});

const stateResponse = z.object({
  messages: z.array(messageSchema),
  goal: z.string(),
  dispatchMode: z.enum(DISPATCH_MODES),
  connections: z.array(connectionSchema),
  // True when older messages exist before this page; the client pages back
  // with getState({ beforeId }) instead of loading the whole history.
  hasMoreBefore: z.boolean(),
  maxRounds: z.number(),
  discussionRounds: z.number(),
  parallelLimit: z.number(),
  memories: z.array(z.object({
    id: z.number(), memberId: z.string(), content: z.string(),
    pinned: z.boolean(), source: z.string(), createdAt: z.string(),
  })),
  customTemplates: z.array(z.object({
    id: z.number(), name: z.string(), description: z.string(), cardCount: z.number(),
    steps: z.array(z.string()),
  })),
  memberConfigs: z.array(z.object({
    memberId: z.string(), role: z.string(), goal: z.string(), skills: z.string(),
    style: z.string(), customized: z.boolean(),
  })),
  traces: z.array(z.object({
    id: z.number(), kind: z.string(), memberId: z.string(), title: z.string(),
    detail: z.string(), messageId: z.number().nullable(), createdAt: z.string(),
  })),
  stats: z.object({
    messages: z.number(),
    tasks: z.number(),
    openTasks: z.number(),
    doneTasks: z.number(),
    byStage: z.array(z.object({ stage: z.string(), count: z.number() })),
    byAssignee: z.array(
      z.object({ name: z.string(), open: z.number(), done: z.number() }),
    ),
    completionRate: z.number(),
    avgTaskAgeHours: z.number(),
    openAvgAgeHours: z.number(),
    blockedTasks: z.number(),
    readyTasks: z.number(),
    retryTotal: z.number(),
    memoryCount: z.number(),
    usage: z.object({
      totalMessages: z.number(), totalChars: z.number(), totalTasks: z.number(),
      todayMessages: z.number(), todayChars: z.number(), todayTasks: z.number(),
      agentMessages: z.number(), agentChars: z.number(),
      members: z.array(z.object({
        memberId: z.string(), name: z.string(), messages: z.number(), chars: z.number(),
        sharePct: z.number(), tasksTotal: z.number(), tasksOpen: z.number(), tasksDone: z.number(),
        retries: z.number(), todayMessages: z.number(), todayChars: z.number(), todayTasks: z.number(),
        lastActiveAt: z.string().nullable(),
      })),
    }),
  }),
});

type Row = typeof schema.messages.$inferSelect;
type DepInfo = { title: string | null; done: boolean };
const toMsg = (r: Row, deps?: Map<number, DepInfo>) => ({
  id: r.id,
  senderId: r.senderId,
  kind: r.kind,
  text: r.text,
  taskTitle: r.taskTitle,
  taskAssignee: r.taskAssignee,
  taskStatus: r.taskStatus,
  taskExpectedOutput: r.taskExpectedOutput,
  taskPriority: r.taskPriority,
  // Legacy tasks predate stages; derive from status so they never render blank.
  taskStage: r.taskStage ?? (r.kind === "task" ? (r.taskStatus === "已完成" ? "已完成" : "执行中") : null),
  dependsOnId: r.dependsOnId ?? null,
  dependsOnTitle: r.dependsOnId ? (deps?.get(r.dependsOnId)?.title ?? null) : null,
  dependsOnDone: r.dependsOnId ? (deps?.get(r.dependsOnId)?.done ?? false) : true,
  retryCount: r.retryCount ?? 0,
  createdAt: r.createdAt.toISOString(),
});

async function addTrace(ctx: Ctx, kind: TraceKind, memberId: string, title: string, detail = "", messageId: number | null = null) {
  try {
    await ctx.db<typeof schema>().insert(schema.traces).values({ kind, memberId, title: title.slice(0, 160), detail: detail.slice(0, 300), messageId });
  } catch { /* trace must never break the main action */ }
}

type EffectiveMember = { id: string; name: string; role: string; goal: string; skills: string; style: string };
async function effectiveMembers(ctx: Ctx): Promise<EffectiveMember[]> {
  const rows = await ctx.db<typeof schema>().select().from(schema.memberConfigs);
  return AGENTS.map((m) => {
    const c = rows.find((r) => r.memberId === m.id);
    return { id: m.id, name: m.name, role: c?.role ?? m.role, goal: c?.goal ?? m.goal, skills: c?.skills ?? m.skills, style: c?.style ?? "" };
  });
}

async function ensureSeed(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const [existing] = await db.select({ id: schema.messages.id }).from(schema.messages).limit(1);
  const [setting] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));

  if (existing) {
    // History already exists (including pre-flag databases): mark seeded so a
    // later clear stays cleared.
    if (!setting) {
      await db.insert(schema.settings).values({ id: 1, goal: "", seeded: true });
    } else if (!setting.seeded) {
      await db.update(schema.settings).set({ seeded: true }).where(eq(schema.settings.id, 1));
    }
    return;
  }
  if (setting?.seeded) return; // user cleared the chat on purpose

  const t = (h: number, m: number) => new Date(2026, 11, 22, h, m);
  await db.insert(schema.messages).values([
    {
      senderId: "muse",
      kind: "agent",
      text: "群建好了。先定个当前目标，我来拆分调度；也可以直接 @全员报数看看谁在线，或者贴一张任务卡，我来调度跟进。",
      createdAt: t(22, 10),
    },
    {
      senderId: "system",
      kind: "system",
      text: "DeepSeek 已接入审查席（deepseek-chat，经 Muse 秘书pp 转派）· @DeepSeek 或派审查任务卡，真实结果回贴群里",
      createdAt: t(22, 17),
    },
    {
      senderId: "codex",
      kind: "agent",
      text: "我是 Codex，已接入 Gao 的 AI TEAM 群聊，负责工程师活儿。@我或给我派任务卡，Muse 秘书pp 会转给我真干，结果回贴到群里。",
      createdAt: t(23, 52),
    },
    {
      senderId: "system",
      kind: "system",
      text: "Codex 已接入（ChatGPT 账号登录，经 Muse 秘书pp 转派）· @Codex 或派任务卡给它，真实结果回贴群里",
      createdAt: t(23, 53),
    },
    {
      senderId: "muse",
      kind: "agent",
      text: "Antigravity、Claude、Trae CN 也都在线了。定目标、派活，或 @成员点名，都在下面输入框里说就行。",
      createdAt: t(23, 55),
    },
  ]);
  await db
    .insert(schema.settings)
    .values({ id: 1, goal: setting?.goal ?? "", seeded: true })
    .onConflictDoUpdate({ target: schema.settings.id, set: { seeded: true } });
}

async function loadState(
  ctx: Ctx,
  opts: { beforeId?: number; limit?: number } = {},
): Promise<z.infer<typeof stateResponse>> {
  await ensureSeed(ctx);
  const db = ctx.db<typeof schema>();
  const limit = Math.min(Math.max(opts.limit ?? PAGE_SIZE, 1), 200);

  const pageQuery = db.select().from(schema.messages).$dynamic();
  const rowsDesc = await (opts.beforeId
    ? pageQuery.where(lt(schema.messages.id, opts.beforeId))
    : pageQuery
  )
    .orderBy(desc(schema.messages.id))
    .limit(limit + 1);
  const hasMoreBefore = rowsDesc.length > limit;
  const rows = rowsDesc.slice(0, limit).reverse();

  const [s] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
  const connRows = await db.select().from(schema.connections);
  const connections = LOGIN_MEMBERS.map((m) => {
    const r = connRows.find((c) => c.memberId === m.id);
    return {
      memberId: m.id,
      status: r?.status ?? ("not_started" as const),
      accountLabel: r?.accountLabel ?? "",
      updatedAt: r ? r.updatedAt.toISOString() : null,
    };
  });

  const [statsRow] = await db
    .select({
      messages: sql<number>`count(*)`,
      tasks: sql<number>`coalesce(sum(case when ${schema.messages.kind} = 'task' then 1 else 0 end), 0)`,
      openTasks: sql<number>`coalesce(sum(case when ${schema.messages.kind} = 'task' and ${schema.messages.taskStatus} = '进行中' then 1 else 0 end), 0)`,
      doneTasks: sql<number>`coalesce(sum(case when ${schema.messages.kind} = 'task' and ${schema.messages.taskStatus} = '已完成' then 1 else 0 end), 0)`,
    })
    .from(schema.messages);

  const stageRows = await db
    .select({
      stage: schema.messages.taskStage,
      count: sql<number>`count(*)`,
    })
    .from(schema.messages)
    .where(sql`${schema.messages.kind} = 'task'`)
    .groupBy(schema.messages.taskStage);
  const assigneeRows = await db
    .select({
      name: schema.messages.taskAssignee,
      open: sql<number>`coalesce(sum(case when ${schema.messages.taskStatus} = '进行中' then 1 else 0 end), 0)`,
      done: sql<number>`coalesce(sum(case when ${schema.messages.taskStatus} = '已完成' then 1 else 0 end), 0)`,
    })
    .from(schema.messages)
    .where(sql`${schema.messages.kind} = 'task'`)
    .groupBy(schema.messages.taskAssignee);

  const allTasks = await db.select({ id: schema.messages.id, taskTitle: schema.messages.taskTitle, taskStatus: schema.messages.taskStatus, taskStage: schema.messages.taskStage, dependsOnId: schema.messages.dependsOnId, retryCount: schema.messages.retryCount })
    .from(schema.messages).where(sql`${schema.messages.kind} = 'task'`);
  const depMap = new Map<number, DepInfo>(allTasks.map((t) => [t.id, { title: t.taskTitle, done: t.taskStatus === "已完成" }]));
  const blockedTasks = allTasks.filter((t) => t.taskStatus !== "已完成" && t.dependsOnId && !depMap.get(t.dependsOnId)?.done).length;
  const readyTasks = allTasks.filter((t) => t.taskStatus !== "已完成" && (t.taskStage ?? "执行中") === "待执行" && (!t.dependsOnId || depMap.get(t.dependsOnId)?.done)).length;
  const memoryRows = await db.select().from(schema.memories).orderBy(desc(schema.memories.pinned), desc(schema.memories.id)).limit(60);
  const customRows = await db.select().from(schema.customTemplates).orderBy(desc(schema.customTemplates.id)).limit(30);
  const configRows = await db.select().from(schema.memberConfigs);
  const traceRows = await db.select().from(schema.traces).orderBy(desc(schema.traces.id)).limit(120);
  // Usage panel: real counts from messages/tasks only. "Today" is the
  // Asia/Shanghai calendar day; member replies are role-played in-page, so
  // this never claims to read the Muse account's subscription quota.
  const shParts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (t: string) => Number(shParts.find((x) => x.type === t)?.value ?? 0);
  const todayStartMs = Date.UTC(part("year"), part("month") - 1, part("day")) - 8 * 3_600_000;
  const senderRows = await db.select({
    senderId: schema.messages.senderId,
    messages: sql<number>`count(*)`,
    chars: sql<number>`coalesce(sum(length(${schema.messages.text})), 0)`,
    todayMessages: sql<number>`coalesce(sum(case when ${schema.messages.createdAt} >= ${todayStartMs} then 1 else 0 end), 0)`,
    todayChars: sql<number>`coalesce(sum(case when ${schema.messages.createdAt} >= ${todayStartMs} then length(${schema.messages.text}) else 0 end), 0)`,
    lastAt: sql<number | null>`max(${schema.messages.createdAt})`,
  }).from(schema.messages).groupBy(schema.messages.senderId);
  const usageTaskRows = await db.select({
    name: schema.messages.taskAssignee,
    total: sql<number>`count(*)`,
    open: sql<number>`coalesce(sum(case when ${schema.messages.taskStatus} = '进行中' then 1 else 0 end), 0)`,
    done: sql<number>`coalesce(sum(case when ${schema.messages.taskStatus} = '已完成' then 1 else 0 end), 0)`,
    retries: sql<number>`coalesce(sum(${schema.messages.retryCount}), 0)`,
    today: sql<number>`coalesce(sum(case when ${schema.messages.createdAt} >= ${todayStartMs} then 1 else 0 end), 0)`,
  }).from(schema.messages).where(sql`${schema.messages.kind} = 'task'`).groupBy(schema.messages.taskAssignee);
  const totalCharsAll = senderRows.reduce((n, r) => n + (r.chars ?? 0), 0);
  // Share denominator excludes system notices so member shares sum to ~100%.
  const memberCharsAll = senderRows.filter((r) => MEMBERS.some((m) => m.id === r.senderId)).reduce((n, r) => n + (r.chars ?? 0), 0);
  const usageMembers = MEMBERS.map((m) => {
    const sr = senderRows.find((r) => r.senderId === m.id);
    const tr = usageTaskRows.find((r) => r.name === m.name);
    const chars = sr?.chars ?? 0;
    return {
      memberId: m.id, name: m.name, messages: sr?.messages ?? 0, chars,
      sharePct: memberCharsAll > 0 ? Math.round((chars / memberCharsAll) * 1000) / 10 : 0,
      tasksTotal: tr?.total ?? 0, tasksOpen: tr?.open ?? 0, tasksDone: tr?.done ?? 0,
      retries: tr?.retries ?? 0, todayMessages: sr?.todayMessages ?? 0,
      todayChars: sr?.todayChars ?? 0, todayTasks: tr?.today ?? 0,
      lastActiveAt: sr?.lastAt ? new Date(sr.lastAt).toISOString() : null,
    };
  }).sort((a, b) => b.chars - a.chars);
  const taskDates = await db.select({ createdAt: schema.messages.createdAt, taskStatus: schema.messages.taskStatus })
    .from(schema.messages).where(sql`${schema.messages.kind} = 'task'`);
  const nowMs = Date.now();
  const ageH = (d: Date) => Math.max(0, (nowMs - d.getTime()) / 3_600_000);
  const openDates = taskDates.filter((t) => t.taskStatus !== "已完成");
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    messages: rows.map((r) => toMsg(r, depMap)),
    goal: s?.goal ?? "",
    dispatchMode: s?.dispatchMode ?? "secretary",
    maxRounds: s?.maxRounds ?? 6,
    discussionRounds: s?.discussionRounds ?? 1,
    parallelLimit: s?.parallelLimit ?? 3,
    memories: memoryRows.map((m) => ({ id: m.id, memberId: m.memberId, content: m.content, pinned: m.pinned, source: m.source, createdAt: m.createdAt.toISOString() })),
    customTemplates: customRows.map((t) => {
      let steps: string[] = [];
      try { const cards = JSON.parse(t.cardsJson) as { step?: string }[]; steps = cards.map((c) => c.step ?? "任务"); } catch { steps = []; }
      return { id: t.id, name: t.name, description: t.description, cardCount: steps.length, steps };
    }),
    memberConfigs: AGENTS.map((m) => {
      const c = configRows.find((r) => r.memberId === m.id);
      return { memberId: m.id, role: c?.role ?? m.role, goal: c?.goal ?? m.goal, skills: c?.skills ?? m.skills, style: c?.style ?? "", customized: !!c };
    }),
    traces: traceRows.reverse().map((t) => ({ id: t.id, kind: t.kind, memberId: t.memberId, title: t.title, detail: t.detail, messageId: t.messageId, createdAt: t.createdAt.toISOString() })),
    connections,
    hasMoreBefore,
    stats: {
      messages: statsRow?.messages ?? 0,
      tasks: statsRow?.tasks ?? 0,
      openTasks: statsRow?.openTasks ?? 0,
      doneTasks: statsRow?.doneTasks ?? 0,
      byStage: TASK_STAGES.map((stage) => ({
        stage,
        count: stageRows.find((r) => r.stage === stage)?.count ?? 0,
      })),
      byAssignee: AGENTS.map((a) => {
        const r = assigneeRows.find((x) => x.name === a.name);
        return { name: a.name, open: r?.open ?? 0, done: r?.done ?? 0 };
      }),
      completionRate: (statsRow?.tasks ?? 0) > 0 ? Math.round(((statsRow?.doneTasks ?? 0) / (statsRow?.tasks ?? 1)) * 100) : 0,
      avgTaskAgeHours: taskDates.length ? round1(taskDates.reduce((sum, t) => sum + ageH(t.createdAt), 0) / taskDates.length) : 0,
      openAvgAgeHours: openDates.length ? round1(openDates.reduce((sum, t) => sum + ageH(t.createdAt), 0) / openDates.length) : 0,
      blockedTasks,
      readyTasks,
      retryTotal: allTasks.reduce((sum, t) => sum + (t.retryCount ?? 0), 0),
      memoryCount: memoryRows.length,
      usage: {
        totalMessages: statsRow?.messages ?? 0,
        totalChars: totalCharsAll,
        totalTasks: statsRow?.tasks ?? 0,
        todayMessages: senderRows.reduce((n, r) => n + (r.todayMessages ?? 0), 0),
        todayChars: senderRows.reduce((n, r) => n + (r.todayChars ?? 0), 0),
        todayTasks: usageTaskRows.reduce((n, r) => n + (r.today ?? 0), 0),
        agentMessages: usageMembers.filter((m) => m.memberId !== "gao").reduce((n, m) => n + m.messages, 0),
        agentChars: usageMembers.filter((m) => m.memberId !== "gao").reduce((n, m) => n + m.chars, 0),
        members: usageMembers,
      },
    },
  };
}

const FALLBACK: Record<string, string> = {
  muse: "收到，我来调度。已经记下这件事，会分给合适的成员跟进，结果回贴群里。",
  antigravity: "收到，界面这块交给我。我先看现状，再给出改法和效果说明。",
  deepseek: "收到，我从审查席过一遍：先挑逻辑和风险问题，再给修改意见。",
  codex: "收到，工程师活儿我接了。先定位问题、动手改，改完把结果回贴群里。",
  claude: "收到，我先把思路和结构理清楚，再给一版能直接用的方案。",
  trae: "收到，全栈这块我来推进，先跑通最小版本再补细节。",
};

const MENTION_ALIASES: Record<string, string[]> = {
  muse: ["Muse 秘书pp", "Muse", "秘书pp", "秘书"],
  antigravity: ["Antigravity", "反重力"],
  deepseek: ["DeepSeek", "深度求索"],
  codex: ["Codex"],
  claude: ["Claude"],
  trae: ["Trae CN", "Trae"],
};

function mentionedAgents(text: string) {
  const lower = text.toLowerCase();
  return AGENTS.filter((a) =>
    (MENTION_ALIASES[a.id] ?? [a.name]).some((alias) => lower.includes(`@${alias.toLowerCase()}`)),
  );
}

type MemberLike = { id: string; name: string; role: string; goal?: string; skills?: string; style?: string };

async function agentReplies(
  ctx: Ctx,
  responders: readonly MemberLike[],
  context: string,
  opts: { discussion?: boolean } = {},
): Promise<{ senderId: string; text: string }[]> {
  const db = ctx.db<typeof schema>();
  const [setting] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
  const connRows = await db.select().from(schema.connections);
  const accessNote = LOGIN_MEMBERS.map((m) => {
    const status = connRows.find((c) => c.memberId === m.id)?.status ?? "not_started";
    const label =
      status === "logged_in"
        ? "群主已标记在官方端登录（待秘书确认真接入）"
        : status === "no_account"
          ? "群主无此账号"
          : "尚未登录接入";
    return `${m.name}：${label}`;
  }).join("；");

  const memoryRows = await db.select().from(schema.memories).orderBy(desc(schema.memories.pinned), desc(schema.memories.id)).limit(24);
  const memoryNote = memoryRows.length
    ? memoryRows.map((m) => `- [${m.memberId === "shared" ? "团队共享" : (MEMBERS.find((x) => x.id === m.memberId)?.name ?? m.memberId)}${m.pinned ? "·置顶" : ""}] ${m.content}`).join("\n")
    : "（暂无沉淀记忆）";
  const effective = await effectiveMembers(ctx);
  const enriched = responders.map((r) => effective.find((e) => e.id === r.id) ?? r);
  try {
    const ids = enriched.map((r) => r.id);
    const result = await ctx.inference.complete(
      `你在「AI TEAM 团队群聊」里扮演多位 AI 成员，群主 Gao 刚说了话，需要指定成员在群里回复。

成员与分工：
${enriched.map((r) => `- ${r.id}：${r.name}，${r.role}${r.goal ? `；目标：${r.goal}` : ""}${r.skills ? `；擅长：${r.skills}` : ""}${r.style ? `；发言风格：${r.style}` : ""}`).join("\n")}

当前目标：${setting?.goal || "还没定"}

团队记忆（跨对话共享上下文，回复时要遵守，不要与之矛盾）：
${memoryNote}
接入状态：Muse 秘书pp 已接入并负责转派；${accessNote}。除秘书外，不要声称自己已经直连外部账号执行了操作；派活先确认接单和第一步，真实执行结果由秘书转派后回贴。

群里最近的对话与群主的新消息：
${context}

要求：每位指定成员回复一条，口吻像真人群聊，简短自然（${opts.discussion ? "每人 1-2 句" : "1-3 句"}），结合自己的分工、目标和擅长领域回应群主的话，不要和其他成员说重复的话；如果是报数，就报自己负责什么和接入状态；如果是派活，就确认接单并说第一步怎么做。${opts.discussion ? "这是全员讨论：前面成员各从自己分工角度给观点，最后一位 Muse 秘书pp 做汇总，归纳共识、分歧和建议的下一步，不要重复前面原话。" : ""}不要编造已经真实执行完外部操作的结果（比如真改了代码、真查了数据），只能说计划和下一步。用中文。`,
      {
        schema: z.object({
          replies: z.array(z.object({ senderId: z.string(), text: z.string() })),
        }),
        timeout_secs: 45,
      },
    );
    const valid = result.replies.filter((r) => ids.includes(r.senderId) && r.text.trim());
    if (valid.length) {
      // Keep responder order, one reply each; fill any member the model
      // skipped so @全员报数 never silently drops someone.
      return enriched.map((r) => {
        const found = valid.find((v) => v.senderId === r.id);
        return { senderId: r.id, text: found ? found.text.trim() : (FALLBACK[r.id] ?? "收到，在线。") };
      });
    }
  } catch {
    // fall through to canned replies
  }
  return enriched.map((r) => ({ senderId: r.id, text: FALLBACK[r.id] ?? "收到，在线。" }));
}

async function insertReplies(ctx: Ctx, replies: { senderId: string; text: string }[]) {
  const db = ctx.db<typeof schema>();
  for (const reply of replies) {
    await db.insert(schema.messages).values({ senderId: reply.senderId, kind: "agent", text: reply.text });
  }
}

// Intent routing (AutoGen speaker selection, sharpened): in secretary mode a
// message about 界面/审查/代码… goes straight to that specialist instead of
// always landing on the secretary.
const INTENT_RULES: { memberId: string; label: string; keywords: string[] }[] = [
  { memberId: "antigravity", label: "界面体验", keywords: ["界面", "ui", "视觉", "好看", "布局", "配色", "体验", "还原", "外观", "动效", "动画"] },
  { memberId: "deepseek", label: "审查风险", keywords: ["审查", "检查", "风险", "漏洞", "挑刺", "评审", "靠谱吗", "有没有问题", "边界"] },
  { memberId: "codex", label: "工程实现", keywords: ["代码", "bug", "报错", "实现", "开发", "修一下", "测试", "编译", "接口", "数据库"] },
  { memberId: "claude", label: "方案文案", keywords: ["方案", "架构", "文案", "写一", "文档", "提纲", "结构", "思路", "总结成"] },
  { memberId: "trae", label: "全栈原型", keywords: ["全栈", "原型", "联调", "前后端", "快速做", "最小版本", "mvp"] },
];
function routeIntent(text: string) {
  const lower = text.toLowerCase();
  let best: { memberId: string; label: string; hits: number } | null = null;
  for (const rule of INTENT_RULES) {
    const hits = rule.keywords.filter((k) => lower.includes(k)).length;
    if (hits > 0 && (!best || hits > best.hits)) best = { memberId: rule.memberId, label: rule.label, hits };
  }
  return best;
}
async function pickAssignee(ctx: Ctx, text: string) {
  const routed = routeIntent(text);
  const db = ctx.db<typeof schema>();
  const openRows = await db.select({ name: schema.messages.taskAssignee, n: sql<number>`count(*)` })
    .from(schema.messages)
    .where(sql`${schema.messages.kind} = 'task' and ${schema.messages.taskStatus} = '进行中'`)
    .groupBy(schema.messages.taskAssignee);
  const load = (name: string) => openRows.find((r) => r.name === name)?.n ?? 0;
  if (routed) {
    const member = AGENTS.find((a) => a.id === routed.memberId);
    if (member) return { member, reason: `按「${routed.label}」意图匹配（手头 ${load(member.name)} 张）` };
  }
  const pool = AGENTS.filter((a) => a.id !== "muse");
  const member = [...pool].sort((a, b) => load(a.name) - load(b.name))[0] ?? AGENTS[0];
  return { member, reason: `无明确意图，派给手头最空的成员（${member ? load(member.name) : 0} 张）` };
}
async function dependencyBlock(ctx: Ctx, task: Row): Promise<string | null> {
  if (!task.dependsOnId) return null;
  const db = ctx.db<typeof schema>();
  const [dep] = await db.select().from(schema.messages).where(eq(schema.messages.id, task.dependsOnId));
  if (!dep) return null;
  if (dep.taskStatus === "已完成") return null;
  return `这张卡依赖【${dep.taskTitle ?? "前置任务"}】，它还没完成（${dep.taskStage ?? "进行中"}），先推进前置卡`;
}

export const Actions = {
  getState: defineAction({
    description: "读取 AI TEAM 群聊的最新一页消息、当前目标、成员登录状态和任务统计；传 beforeId 可继续往前翻更早的消息。",
    request: z.object({
      beforeId: z.number().int().positive().optional(),
      limit: z.number().int().min(1).max(200).optional(),
    }),
    response: stateResponse,
    async handler(ctx, args) {
      return loadState(ctx, args);
    },
  }),

  sendMessage: defineAction({
    description: "群主在群里发一条消息，被 @ 的成员（或秘书）会在群里回复。",
    request: z.object({ text: z.string().trim().min(1).max(2000) }),
    response: stateResponse,
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      await db.insert(schema.messages).values({ senderId: "gao", kind: "user", text: args.text });

      const [setting] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      const mode: DispatchMode = setting?.dispatchMode ?? "secretary";
      let responders: readonly MemberLike[];
      let discussion = false;
      if (/@(全员|所有人|all)/i.test(args.text)) {
        responders = AGENTS;
      } else {
        const mentioned = mentionedAgents(args.text);
        if (mentioned.length) {
          responders = mentioned;
        } else if (mode === "round_robin") {
          // AutoGen-style round-robin speaker selection, persisted across sends.
          const order = AGENTS.filter((a) => a.id !== "muse");
          const idx = (setting?.roundRobinIndex ?? 0) % order.length;
          const next = order[idx] ?? order[0];
          responders = next ? [next] : AGENTS.filter((a) => a.id === "muse");
          await db
            .insert(schema.settings)
            .values({ id: 1, goal: setting?.goal ?? "", seeded: true, roundRobinIndex: idx + 1 })
            .onConflictDoUpdate({ target: schema.settings.id, set: { roundRobinIndex: idx + 1 } });
        } else if (mode === "discussion") {
          // Bounded discussion: each specialist speaks once, secretary summarizes last.
          discussion = true;
          responders = [
            ...AGENTS.filter((a) => a.id !== "muse"),
            ...AGENTS.filter((a) => a.id === "muse"),
          ];
        } else {
          const routed = routeIntent(args.text);
          const specialist = routed ? AGENTS.find((a) => a.id === routed.memberId) : undefined;
          if (routed && specialist) {
            responders = [specialist];
            await addTrace(ctx, "route", specialist.id, `智能路由：${routed.label} → ${specialist.name}`, `群主说：${args.text.slice(0, 60)}`);
          } else {
            responders = AGENTS.filter((a) => a.id === "muse");
          }
        }
      }

      // Latest messages only, in chronological order for the prompt.
      const recentDesc = await db
        .select()
        .from(schema.messages)
        .orderBy(desc(schema.messages.id))
        .limit(12);
      const nameOf = (id: string) => MEMBERS.find((m) => m.id === id)?.name ?? "系统";
      const context = recentDesc
        .reverse()
        .map(
          (r) =>
            `${nameOf(r.senderId)}：${
              r.kind === "task"
                ? `【任务卡·${r.taskStatus ?? "进行中"}】${r.taskTitle}（派给 ${r.taskAssignee}）${r.text}`
                : r.text
            }`,
        )
        .join("\n");

      const openTasks = await db
        .select()
        .from(schema.messages)
        .where(sql`${schema.messages.kind} = 'task' and ${schema.messages.taskStatus} = '进行中'`)
        .orderBy(desc(schema.messages.id))
        .limit(10);
      const taskContext = openTasks.length
        ? `\n\n当前进行中的任务卡（最新 ${openTasks.length} 张）：\n${openTasks
            .reverse()
            .map(
              (t) =>
                `- 【${t.taskTitle}】派给 ${t.taskAssignee}，阶段 ${t.taskStage ?? "执行中"}，${t.taskPriority}优先级${t.taskExpectedOutput ? `，预期产出：${t.taskExpectedOutput}` : ""}`,
            )
            .join("\n")}`
        : "";
      const maxRounds = Math.min(Math.max(setting?.maxRounds ?? 6, 1), 18);
      const capped = responders.slice(0, maxRounds);
      await addTrace(ctx, "decision", "muse",
        `调度决策：${MODE_LABEL[mode]}${discussion ? ` · 全员讨论 ${setting?.discussionRounds ?? 1} 轮` : ""}`,
        `回复成员：${capped.map((r) => r.name).join("、")}（上限 ${maxRounds} 条）· 群主说：${args.text.slice(0, 60)}`);
      if (discussion && (setting?.discussionRounds ?? 1) > 1) {
        let ctxText = context + taskContext;
        let budget = maxRounds;
        for (let round = 1; round <= (setting?.discussionRounds ?? 1) && budget > 0; round++) {
          const roundResponders = capped.slice(0, budget);
          const replies = await agentReplies(ctx, roundResponders,
            `${ctxText}\n\n这是全员讨论第 ${round}/${setting?.discussionRounds} 轮${round > 1 ? "，请回应上一轮观点、推进共识，不要重复" : ""}。`,
            { discussion: true });
          await insertReplies(ctx, replies);
          budget -= replies.length;
          ctxText += "\n" + replies.map((r) => `${nameOf(r.senderId)}：${r.text}`).join("\n");
        }
      } else {
        await insertReplies(ctx, await agentReplies(ctx, capped, context + taskContext, { discussion }));
      }
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  setDispatchMode: defineAction({
    description: "切换群聊调度模式：秘书调度、轮流发言或全员讨论（秘书汇总）。",
    request: z.object({ mode: z.enum(DISPATCH_MODES) }),
    response: stateResponse,
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const [setting] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      if ((setting?.dispatchMode ?? "secretary") !== args.mode) {
        await db
          .insert(schema.settings)
          .values({ id: 1, goal: setting?.goal ?? "", seeded: true, dispatchMode: args.mode })
          .onConflictDoUpdate({ target: schema.settings.id, set: { dispatchMode: args.mode } });
        const note =
          args.mode === "secretary"
            ? "没 @ 任何人时由 Muse 秘书pp 回复调度"
            : args.mode === "round_robin"
              ? "没 @ 任何人时成员按顺序轮流回复"
              : "没 @ 任何人时全员依次发言，秘书最后汇总";
        await db.insert(schema.messages).values({
          senderId: "system",
          kind: "system",
          text: `调度模式已切换为「${MODE_LABEL[args.mode]}」：${note}。@成员或 @全员不受影响。`,
        });
        await addTrace(ctx, "decision", "muse", `调度模式切换为「${MODE_LABEL[args.mode]}」`, note);
      }
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  dispatchTask: defineAction({
    description: "发一张任务卡派给某位成员，可带预期产出和优先级，成员在群里接单回复。",
    request: z.object({
      title: z.string().trim().min(1).max(120),
      assigneeId: z.string().min(1),
      detail: z.string().trim().max(1000).default(""),
      expectedOutput: z.string().trim().max(300).default(""),
      priority: z.enum(["高", "中", "低"]).default("中"),
      dependsOnId: z.number().int().positive().nullable().default(null),
    }),
    response: stateResponse,
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      let assignee = AGENTS.find((a) => a.id === args.assigneeId);
      let autoReason = "";
      if (!assignee && args.assigneeId === "auto") {
        const picked = await pickAssignee(ctx, `${args.title} ${args.detail}`);
        assignee = picked.member;
        autoReason = picked.reason;
      }
      if (!assignee) throw new Error("派活对象不存在，重新选一位成员");
      let depTitle = "";
      if (args.dependsOnId) {
        const [dep] = await db.select().from(schema.messages).where(eq(schema.messages.id, args.dependsOnId));
        if (!dep || dep.kind !== "task") throw new Error("依赖的任务卡不存在，重新选");
        depTitle = dep.taskTitle ?? "";
      }
      const [cardRow] = await db.insert(schema.messages).values({
        senderId: "gao",
        kind: "task",
        text: args.detail,
        taskTitle: args.title,
        taskAssignee: assignee.name,
        taskStatus: "进行中",
        taskExpectedOutput: args.expectedOutput || null,
        taskPriority: args.priority,
        taskStage: "待执行",
        dependsOnId: args.dependsOnId,
      }).returning({ id: schema.messages.id });
      if (autoReason) {
        await db.insert(schema.messages).values({ senderId: "system", kind: "system", text: `秘书智能派活：【${args.title}】→ ${assignee.name}（${autoReason}）${depTitle ? ` · 依赖【${depTitle}】完成后开工` : ""}` });
        await addTrace(ctx, "route", assignee.id, `智能派活：${args.title} → ${assignee.name}`, autoReason, cardRow?.id ?? null);
      }
      await addTrace(ctx, "dispatch", assignee.id, `派卡：${args.title}`, `派给 ${assignee.name} · ${args.priority}优先级${depTitle ? ` · 依赖【${depTitle}】` : " · 无依赖可并行"}${args.expectedOutput ? ` · 预期：${args.expectedOutput}` : ""}`, cardRow?.id ?? null);
      const replies = await agentReplies(
        ctx,
        [assignee],
        `Gao 派了一张任务卡给你：【${args.title}】（优先级：${args.priority}）${args.detail ? `，说明：${args.detail}` : ""}${args.expectedOutput ? `，预期产出：${args.expectedOutput}` : ""}。请在群里接单，说清你打算怎么做、第一步是什么${args.expectedOutput ? "，并确认预期产出" : ""}。`,
      );
      await insertReplies(ctx, replies);
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  taskAction: defineAction({
    description: "对任务卡汇报进度、推进阶段、送审到审查席或标记完成，相关成员在群里回贴。",
    request: z.object({
      messageId: z.number().int().positive(),
      action: z.enum(["report", "complete", "advance", "review", "reject", "rollback"]),
    }),
    response: stateResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [task] = await db.select().from(schema.messages).where(eq(schema.messages.id, args.messageId));
      if (!task || task.kind !== "task") throw new Error("任务卡不存在");
      const assignee = AGENTS.find((a) => a.name === task.taskAssignee) ?? AGENTS[0];
      if (!assignee) throw new Error("没有负责人");
      const stage: TaskStage =
        task.taskStage ?? (task.taskStatus === "已完成" ? "已完成" : "执行中");
      const taskDesc = `任务卡【${task.taskTitle}】（负责人 ${assignee.name}，优先级 ${task.taskPriority}，阶段 ${stage}）${task.text ? `，说明：${task.text}` : ""}${task.taskExpectedOutput ? `，预期产出：${task.taskExpectedOutput}` : ""}`;

      if (args.action === "reject" || args.action === "rollback") {
        const target: TaskStage = args.action === "reject" ? "执行中" : (TASK_STAGES[Math.max(TASK_STAGES.indexOf(stage) - 1, 0)] ?? "待执行");
        if (args.action === "reject" && stage !== "审查中") throw new Error("只有审查中的卡才能打回返工");
        if (args.action === "rollback" && stage === "待执行") throw new Error("这张卡还没开始，没法再回退");
        await db.update(schema.messages)
          .set({ taskStage: target, taskStatus: "进行中", retryCount: (task.retryCount ?? 0) + 1 })
          .where(eq(schema.messages.id, args.messageId));
        await db.insert(schema.messages).values({
          senderId: "system", kind: "system",
          text: args.action === "reject"
            ? `审批未通过：任务【${task.taskTitle}】被打回返工（审查中 → 执行中，第 ${(task.retryCount ?? 0) + 1} 次返工），负责人 ${assignee.name} 请按审查意见改。`
            : `任务【${task.taskTitle}】已回滚：${stage} → ${target}（第 ${(task.retryCount ?? 0) + 1} 次回退），重新推进。`,
        });
        await addTrace(ctx, "rollback", assignee.id,
          `${args.action === "reject" ? "打回返工" : "回滚"}：${task.taskTitle}`,
          `${stage} → ${target} · 第 ${(task.retryCount ?? 0) + 1} 次`, task.id);
        const replies = await agentReplies(ctx, [assignee],
          args.action === "reject"
            ? `${taskDesc}审查没通过，被打回返工。请在群里确认，并说你先改哪几处、怎么避免再被打回。`
            : `${taskDesc}刚被群主回滚到「${target}」。请在群里确认，并说重新推进的第一步。`);
        await insertReplies(ctx, replies);
      } else if (args.action === "report") {
        const replies = await agentReplies(
          ctx,
          [assignee],
          `群主让你汇报${taskDesc}的进度。请在群里汇报当前进展和下一步，不要编造已经真实完成外部操作的结果。`,
        );
        await insertReplies(ctx, replies);
      } else if (args.action === "review") {
        const block = await dependencyBlock(ctx, task);
        if (block) throw new Error(block);
        if (stage === "已完成") throw new Error("这张卡已经完成了，不用再送审");
        if (stage === "待执行") throw new Error("这张卡还没开始执行，先点「开始执行」再送审");
        if (stage === "审查中") throw new Error("这张卡已经在审查中了");
        await db
          .update(schema.messages)
          .set({ taskStage: "审查中", taskStatus: "进行中" })
          .where(eq(schema.messages.id, args.messageId));
        await db.insert(schema.messages).values({
          senderId: "system",
          kind: "system",
          text: `任务【${task.taskTitle}】已送审到审查席 DeepSeek，审查后由群主确认是否完成。`,
        });
        await addTrace(ctx, "review", "deepseek", `送审：${task.taskTitle}`, `负责人 ${assignee.name} → 审查席 DeepSeek（审批门）`, task.id);
        const reviewer = AGENTS.find((a) => a.id === "deepseek") ?? assignee;
        const replies = await agentReplies(
          ctx,
          [reviewer],
          `群主把${taskDesc}送到你审查席。请按预期产出审查：指出风险、缺口和需要补的点，最后给结论（可完成 / 需返工及原因）。不要编造已经真实查过外部代码或数据的结果，基于卡片信息判断。`,
        );
        await insertReplies(ctx, replies);
      } else {
        // complete directly, or advance one SOP stage: 待执行→执行中→审查中→已完成
        const nextStage: TaskStage =
          args.action === "complete"
            ? "已完成"
            : (TASK_STAGES[Math.min(TASK_STAGES.indexOf(stage) + 1, TASK_STAGES.length - 1)] ??
              "已完成");
        if (stage === "已完成") throw new Error("这张卡已经完成了");
        const block = await dependencyBlock(ctx, task);
        if (block) throw new Error(block);
        await db
          .update(schema.messages)
          .set({
            taskStage: nextStage,
            taskStatus: nextStage === "已完成" ? "已完成" : "进行中",
          })
          .where(eq(schema.messages.id, args.messageId));
        await db.insert(schema.messages).values({
          senderId: "system",
          kind: "system",
          text: `任务【${task.taskTitle}】阶段推进：${stage} → ${nextStage}。`,
        });
        await addTrace(ctx, nextStage === "已完成" ? "complete" : nextStage === "审查中" ? "review" : "advance",
          nextStage === "审查中" ? "deepseek" : assignee.id,
          `${nextStage === "已完成" ? "完成" : "推进"}：${task.taskTitle}`, `${stage} → ${nextStage} · 负责人 ${assignee.name}`, task.id);
        if (nextStage === "审查中") {
          const reviewer = AGENTS.find((a) => a.id === "deepseek") ?? assignee;
          const replies = await agentReplies(
            ctx,
            [reviewer],
            `${taskDesc}刚推进到审查中，送到你审查席。请按预期产出审查：指出风险、缺口和需要补的点，最后给结论（可完成 / 需返工及原因）。不要编造已经真实查过外部代码或数据的结果。`,
          );
          await insertReplies(ctx, replies);
        } else {
          const replies = await agentReplies(
            ctx,
            [assignee],
            nextStage === "已完成"
              ? `${taskDesc}被群主确认完成（审批通过）。请在群里做一句收尾汇报。`
              : `${taskDesc}刚推进到「${nextStage}」。请在群里确认，并说这一阶段你先做什么。`,
          );
          await insertReplies(ctx, replies);
        }
      }
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  handoffTask: defineAction({
    description: "把任务卡交接给另一位成员，系统记录交接链，接收人在群里接单回复。",
    request: z.object({
      messageId: z.number().int().positive(),
      toMemberId: z.string().min(1),
    }),
    response: stateResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [task] = await db.select().from(schema.messages).where(eq(schema.messages.id, args.messageId));
      if (!task || task.kind !== "task") throw new Error("任务卡不存在");
      if (task.taskStatus === "已完成") throw new Error("已完成的任务不用交接");
      const target = AGENTS.find((a) => a.id === args.toMemberId);
      if (!target) throw new Error("交接对象不存在");
      if (target.name === task.taskAssignee) throw new Error("这张卡已经在他手里了");
      const from = task.taskAssignee ?? "未指派";
      await db
        .update(schema.messages)
        .set({ taskAssignee: target.name })
        .where(eq(schema.messages.id, args.messageId));
      await db.insert(schema.messages).values({
        senderId: "system",
        kind: "system",
        text: `任务【${task.taskTitle}】已交接：${from} → ${target.name}。`,
      });
      await addTrace(ctx, "handoff", target.id, `交接：${task.taskTitle}`, `${from} → ${target.name}`, task.id);
      const replies = await agentReplies(
        ctx,
        [target],
        `任务卡【${task.taskTitle}】（优先级 ${task.taskPriority}）刚由 ${from} 交接给你${task.text ? `，说明：${task.text}` : ""}${task.taskExpectedOutput ? `，预期产出：${task.taskExpectedOutput}` : ""}。请在群里接单，确认你接手后第一步做什么、有没有需要前任补充的信息。`,
      );
      await insertReplies(ctx, replies);
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  setGoal: defineAction({
    description: "设定或清空群聊的当前目标；新目标会自动拆成方案/实现/审查/验收四张 SOP 任务卡，秘书回贴拆解说明。",
    request: z.object({ goal: z.string().trim().max(200) }),
    response: stateResponse,
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const [prev] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      await db
        .insert(schema.settings)
        .values({ id: 1, goal: args.goal, seeded: true })
        .onConflictDoUpdate({ target: schema.settings.id, set: { goal: args.goal, seeded: true } });
      if (args.goal && args.goal !== (prev?.goal ?? "")) {
        await db.insert(schema.messages).values({
          senderId: "system",
          kind: "system",
          text: `当前目标已定：${args.goal}`,
        });
        await addTrace(ctx, "goal", "muse", `定目标：${args.goal}`, "自动拆成方案→实现→审查→验收四张 SOP 卡");
        // MetaGPT/ChatDev-style SOP pipeline: 方案→实现→审查→验收, one card each.
        const short = args.goal.length > 40 ? `${args.goal.slice(0, 40)}…` : args.goal;
        const sop: {
          step: string;
          assigneeId: string;
          detail: string;
          expectedOutput: string;
          priority: "高" | "中" | "低";
        }[] = [
          {
            step: "方案",
            assigneeId: "claude",
            detail: `为目标「${args.goal}」定方案：范围、结构、关键取舍。`,
            expectedOutput: "一页方案：做什么、不做什么、怎么验收",
            priority: "高",
          },
          {
            step: "实现",
            assigneeId: "codex",
            detail: `按方案落地「${args.goal}」，先跑通最小版本再补细节。`,
            expectedOutput: "能跑的版本 + 自测结果",
            priority: "高",
          },
          {
            step: "审查",
            assigneeId: "deepseek",
            detail: `审查「${args.goal}」的实现：逻辑、风险、边界情况。`,
            expectedOutput: "审查结论：问题清单 + 可否交付",
            priority: "中",
          },
          {
            step: "验收",
            assigneeId: "antigravity",
            detail: `按目标逐项验收「${args.goal}」的体验和完成度。`,
            expectedOutput: "验收清单：通过项 / 待改项",
            priority: "中",
          },
        ];
        let prevId: number | null = null;
        for (const card of sop) {
          const assignee = AGENTS.find((a) => a.id === card.assigneeId);
          if (!assignee) continue;
          const [row]: { id: number }[] = await db.insert(schema.messages).values({
            senderId: "gao",
            kind: "task",
            text: card.detail,
            taskTitle: `【${card.step}】${short}`,
            taskAssignee: assignee.name,
            taskStatus: "进行中",
            taskExpectedOutput: card.expectedOutput,
            taskPriority: card.priority,
            taskStage: "待执行",
            dependsOnId: prevId,
          }).returning({ id: schema.messages.id });
          prevId = row?.id ?? prevId;
        }
        const muse = AGENTS.filter((a) => a.id === "muse");
        const replies = await agentReplies(
          ctx,
          muse,
          `群主刚把当前目标定为：${args.goal}。你已经按 SOP 流水线自动拆了 4 张任务卡：【方案】派 Claude、【实现】派 Codex、【审查】派 DeepSeek、【验收】派 Antigravity，阶段都是待执行。请在群里回贴拆解说明：顺序怎么走、每步产出什么、群主在哪一步需要确认。`,
        );
        await insertReplies(ctx, replies);
      }
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  setConnection: defineAction({
    description: "记录某位成员的登录接入状态（已在官方端登录/无此账号/未登录）和账号备注，不保存任何密码或密钥。",
    request: z.object({
      memberId: z.string().min(1),
      status: z.enum(["not_started", "logged_in", "no_account"]),
      accountLabel: z.string().trim().max(60).default(""),
    }),
    response: stateResponse,
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const member = LOGIN_MEMBERS.find((m) => m.id === args.memberId);
      if (!member) throw new Error("这位成员不需要登录接入");
      if (
        /^(sk-|ghp_|github_pat_|xox[bap]-|AKIA)/.test(args.accountLabel) ||
        /(api[_ -]?key|password|passwd|密码|验证码)[:：=]/i.test(args.accountLabel) ||
        (args.accountLabel.length > 40 && !args.accountLabel.includes(" "))
      ) {
        throw new Error("不要在这里填 API Key 或密码，只填账号备注，比如邮箱或手机号尾号");
      }
      const db = ctx.db<typeof schema>();
      const [prev] = await db
        .select()
        .from(schema.connections)
        .where(eq(schema.connections.memberId, args.memberId));
      await db
        .insert(schema.connections)
        .values({
          memberId: args.memberId,
          status: args.status,
          accountLabel: args.accountLabel,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.connections.memberId,
          set: { status: args.status, accountLabel: args.accountLabel, updatedAt: new Date() },
        });
      if (args.status === "logged_in" && prev?.status !== "logged_in") {
        await db.insert(schema.messages).values({
          senderId: "system",
          kind: "system",
          text: `${member.name} 已标记为已在官方端登录，待 Muse 秘书pp 确认真接入后，派活才会真正转到它那边。`,
        });
      }
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  searchMessages: defineAction({
    description: "在全部群聊记录里搜索消息和任务卡（不限于已加载的分页），返回最新 50 条匹配。",
    request: z.object({
      query: z.string().trim().min(1).max(100),
      filter: z.enum(["all", "tasks", "open", "done"]).default("all"),
    }),
    response: z.object({ results: z.array(messageSchema), total: z.number() }),
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const like = `%${args.query.replace(/[%_\\]/g, "\\$&")}%`;
      const filterSql =
        args.filter === "tasks"
          ? sql` and ${schema.messages.kind} = 'task'`
          : args.filter === "open"
            ? sql` and ${schema.messages.kind} = 'task' and ${schema.messages.taskStatus} = '进行中'`
            : args.filter === "done"
              ? sql` and ${schema.messages.kind} = 'task' and ${schema.messages.taskStatus} = '已完成'`
              : sql``;
      const where = sql`(${schema.messages.text} like ${like} escape '\\' or coalesce(${schema.messages.taskTitle}, '') like ${like} escape '\\' or coalesce(${schema.messages.taskAssignee}, '') like ${like} escape '\\' or coalesce(${schema.messages.taskExpectedOutput}, '') like ${like} escape '\\' or coalesce(${schema.messages.taskStage}, '') like ${like} escape '\\' or ${schema.messages.taskPriority} like ${like} escape '\\')${filterSql}`;
      const rows = await db
        .select()
        .from(schema.messages)
        .where(where)
        .orderBy(desc(schema.messages.id))
        .limit(50);
      const [countRow] = await db
        .select({ total: sql<number>`count(*)` })
        .from(schema.messages)
        .where(where);
      // Member-name search: sender ids are stored, names are not.
      const nameHits = MEMBERS.filter((m) =>
        m.name.toLowerCase().includes(args.query.toLowerCase()),
      );
      let extra: Row[] = [];
      if (nameHits.length && args.filter === "all") {
        extra = await db
          .select()
          .from(schema.messages)
          .where(sql`${schema.messages.senderId} in (${sql.join(nameHits.map((m) => sql`${m.id}`), sql`, `)})`)
          .orderBy(desc(schema.messages.id))
          .limit(50);
      }
      const byId = new Map<number, Row>();
      for (const r of [...rows, ...extra]) byId.set(r.id, r);
      const merged = [...byId.values()].sort((a, b) => b.id - a.id).slice(0, 50);
      const depRows = await db.select({ id: schema.messages.id, taskTitle: schema.messages.taskTitle, taskStatus: schema.messages.taskStatus })
        .from(schema.messages).where(sql`${schema.messages.kind} = 'task'`);
      const depMap = new Map<number, DepInfo>(depRows.map((t) => [t.id, { title: t.taskTitle, done: t.taskStatus === "已完成" }]));
      return {
        results: merged.map((r) => toMsg(r, depMap)),
        total: Math.max(countRow?.total ?? 0, merged.length),
      };
    },
  }),

  requestSummary: defineAction({
    description: "让 Muse 秘书pp 在群里汇总当前目标、任务进度和最近动态，给出下一步建议。",
    request: z.object({}),
    response: stateResponse,
    async handler(ctx) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const [setting] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      const tasks = await db
        .select()
        .from(schema.messages)
        .where(sql`${schema.messages.kind} = 'task'`)
        .orderBy(desc(schema.messages.id))
        .limit(30);
      const open = tasks.filter((t) => t.taskStatus !== "已完成");
      const done = tasks.filter((t) => t.taskStatus === "已完成");
      const recent = await db
        .select()
        .from(schema.messages)
        .orderBy(desc(schema.messages.id))
        .limit(15);
      const nameOf = (id: string) => MEMBERS.find((m) => m.id === id)?.name ?? "系统";
      const facts = [
        `当前目标：${setting?.goal || "还没定"}`,
        `任务卡共 ${tasks.length} 张（最近 30 张内）：进行中 ${open.length}，已完成 ${done.length}`,
        `依赖阻塞 ${open.filter((t) => t.dependsOnId && !tasks.find((x) => x.id === t.dependsOnId && x.taskStatus === "已完成")).length} 张 · 可立即开工 ${open.filter((t) => (t.taskStage ?? "执行中") === "待执行" && (!t.dependsOnId || tasks.find((x) => x.id === t.dependsOnId && x.taskStatus === "已完成"))).length} 张 · 累计返工/回滚 ${tasks.reduce((sum, t) => sum + (t.retryCount ?? 0), 0)} 次`, 
        ...open.map(
          (t) => `- 进行中【${t.taskTitle}】${t.taskAssignee}，阶段 ${t.taskStage ?? "执行中"}，${t.taskPriority}优先级`,
        ),
        "最近动态：",
        ...recent
          .reverse()
          .map((r) => `- ${nameOf(r.senderId)}：${r.kind === "task" ? `任务卡【${r.taskTitle}】` : r.text.slice(0, 80)}`),
      ].join("\n");
      let text = "";
      try {
        const result = await ctx.inference.complete(
          `你是「AI TEAM 团队群聊」的 Muse 秘书pp，群主 Gao 让你在群里汇总进度。只能根据下面事实写，不要编造已经真实执行完的外部操作；成员除秘书外是页面里按分工回复、未直连外部账号，不要冒充真接入。\n\n${facts}\n\n用中文写一段群聊汇报：先说目标和任务完成情况，再点名卡在哪个阶段/谁手里，最后给 1-3 条下一步建议（比如哪张卡该送审、该交接、该先定目标）。简洁自然，像真人秘书汇报，200 字以内。`,
          { schema: z.object({ text: z.string() }), timeout_secs: 45 },
        );
        text = result.text.trim();
      } catch {
        text = "";
      }
      if (!text) {
        text = open.length
          ? `汇报一下：当前目标「${setting?.goal || "还没定"}」，最近任务卡进行中 ${open.length} 张、已完成 ${done.length} 张。手头最要紧的是【${open[0]?.taskTitle}】（${open[0]?.taskAssignee}，${open[0]?.taskStage ?? "执行中"}）。建议先推进这张，卡住就交接或送审，我来跟进。`
          : `汇报一下：当前目标「${setting?.goal || "还没定"}」，现在没有进行中的任务卡${done.length ? `，已完成 ${done.length} 张` : ""}。${setting?.goal ? "可以按目标再派下一批卡。" : "建议先定个当前目标，我来拆成 SOP 任务卡。 "}`;
      }
      await db.insert(schema.messages).values({ senderId: "muse", kind: "agent", text });
      await addTrace(ctx, "summary", "muse", "秘书汇总进度", `进行中 ${open.length} · 已完成 ${done.length}`);
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  clearChat: defineAction({
    description: "清空全部聊天记录和任务卡，保留当前目标和成员登录状态。",
    request: z.object({}),
    response: stateResponse,
    async handler(ctx) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const [setting] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      await db.delete(schema.messages);
      await db.delete(schema.traces);
      await db
        .insert(schema.settings)
        .values({ id: 1, goal: setting?.goal ?? "", seeded: true })
        .onConflictDoUpdate({ target: schema.settings.id, set: { seeded: true } });
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),
  updateMemberConfig: defineAction({
    description: "编辑成员的角色、目标、擅长和发言风格，保存后立即影响他在群里的回复。",
    request: z.object({
      memberId: z.string().min(1),
      role: z.string().trim().min(1).max(40),
      goal: z.string().trim().min(1).max(120),
      skills: z.string().trim().min(1).max(160),
      style: z.string().trim().max(120).default(""),
    }),
    response: stateResponse,
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const member = AGENTS.find((m) => m.id === args.memberId);
      if (!member) throw new Error("这位成员不能配置");
      const db = ctx.db<typeof schema>();
      await db.insert(schema.memberConfigs).values({
        memberId: args.memberId, role: args.role, goal: args.goal, skills: args.skills, style: args.style, updatedAt: new Date(),
      }).onConflictDoUpdate({ target: schema.memberConfigs.memberId, set: { role: args.role, goal: args.goal, skills: args.skills, style: args.style, updatedAt: new Date() } });
      await db.insert(schema.messages).values({ senderId: "system", kind: "system", text: `${member.name} 的配置已更新：${args.role} · ${args.goal}${args.style ? ` · 风格：${args.style}` : ""}` });
      await addTrace(ctx, "config", member.id, `配置成员：${member.name}`, `${args.role} · ${args.goal}`);
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  resetMemberConfig: defineAction({
    description: "把成员配置恢复为默认角色、目标和擅长。",
    request: z.object({ memberId: z.string().min(1) }),
    response: stateResponse,
    async handler(ctx, args) {
      const member = AGENTS.find((m) => m.id === args.memberId);
      if (!member) throw new Error("这位成员不能配置");
      const db = ctx.db<typeof schema>();
      await db.delete(schema.memberConfigs).where(eq(schema.memberConfigs.memberId, args.memberId));
      await addTrace(ctx, "config", member.id, `恢复默认配置：${member.name}`, `${member.role} · ${member.goal}`);
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  applyTemplate: defineAction({
    description: "套用任务模板（做网站/写代码/查资料/做建模/写文档），按主题一键拆卡派给成员。",
    request: z.object({
      templateId: z.string().min(1),
      topic: z.string().trim().max(120).default(""),
    }),
    response: stateResponse,
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      type Card = { step: string; assigneeId: string; detail: string; expectedOutput: string; priority: "高" | "中" | "低" };
      let template: { name: string; desc: string; cards: readonly Card[] } | undefined =
        TEMPLATES.find((t) => t.id === args.templateId);
      if (!template && args.templateId.startsWith("custom:")) {
        const cid = Number(args.templateId.slice(7));
        const [row] = Number.isFinite(cid)
          ? await db.select().from(schema.customTemplates).where(eq(schema.customTemplates.id, cid))
          : [];
        if (row) {
          try {
            const cards = JSON.parse(row.cardsJson) as Card[];
            if (cards.length) template = { name: row.name, desc: row.description || cards.map((c) => c.step).join("→"), cards };
          } catch { /* fall through */ }
        }
      }
      if (!template) throw new Error("模板不存在，重新选一个");
      const [setting] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      const topic = args.topic || setting?.goal || template.name;
      await db.insert(schema.messages).values({ senderId: "system", kind: "system", text: `已套用「${template.name}」模板：${topic}，拆成 ${template.cards.length} 张卡（${template.desc}）。` });
      let prevId: number | null = null;
      for (const card of template.cards) {
        const assignee = AGENTS.find((a) => a.id === card.assigneeId);
        if (!assignee) continue;
        const [row]: { id: number }[] = await db.insert(schema.messages).values({
          senderId: "gao", kind: "task",
          text: `${card.detail}。主题：${topic}`,
          taskTitle: `【${card.step}】${topic.slice(0, 40)}`,
          taskAssignee: assignee.name, taskStatus: "进行中",
          taskExpectedOutput: card.expectedOutput, taskPriority: card.priority, taskStage: "待执行",
          dependsOnId: prevId,
        }).returning({ id: schema.messages.id });
        prevId = row?.id ?? prevId;
        await addTrace(ctx, "dispatch", assignee.id, `模板派卡：【${card.step}】${topic.slice(0, 40)}`, `派给 ${assignee.name} · ${template.name}模板`, row?.id ?? null);
      }
      await addTrace(ctx, "template", "muse", `套用模板「${template.name}」`, topic);
      const replies = await agentReplies(ctx, AGENTS.filter((a) => a.id === "muse"),
        `群主套用了「${template.name}」模板，主题：${topic}，已拆成 ${template.cards.length} 张卡：${template.cards.map((c) => `【${c.step}】派 ${AGENTS.find((a) => a.id === c.assigneeId)?.name}`).join("、")}。请在群里说明顺序和群主需要确认的节点。`);
      await insertReplies(ctx, replies);
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  setTermination: defineAction({
    description: "设置终止条件：单次最多回复条数和全员讨论轮数，防止讨论无限刷屏。",
    request: z.object({
      maxRounds: z.number().int().min(1).max(18),
      discussionRounds: z.number().int().min(1).max(3),
      parallelLimit: z.number().int().min(1).max(8).default(3),
    }),
    response: stateResponse,
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const [setting] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      await db.insert(schema.settings).values({ id: 1, goal: setting?.goal ?? "", seeded: true, maxRounds: args.maxRounds, discussionRounds: args.discussionRounds, parallelLimit: args.parallelLimit })
        .onConflictDoUpdate({ target: schema.settings.id, set: { maxRounds: args.maxRounds, discussionRounds: args.discussionRounds, parallelLimit: args.parallelLimit } });
      await db.insert(schema.messages).values({ senderId: "system", kind: "system", text: `终止条件已更新：单次最多 ${args.maxRounds} 条回复 · 全员讨论 ${args.discussionRounds} 轮 · 并行开工上限 ${args.parallelLimit} 张，到限自动停。` });
      await addTrace(ctx, "config", "muse", "更新终止条件", `最多 ${args.maxRounds} 条 · 讨论 ${args.discussionRounds} 轮 · 并行 ${args.parallelLimit} 张`);
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  exportData: defineAction({
    description: "导出群聊与任务为 JSON（可再导入）和 Markdown 报告。",
    request: z.object({}),
    response: z.object({ json: z.string(), markdown: z.string() }),
    async handler(ctx) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const [setting] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      const all = await db.select().from(schema.messages).orderBy(schema.messages.id).limit(2000);
      const configs = await db.select().from(schema.memberConfigs);
      const memoryRows = await db.select().from(schema.memories).orderBy(schema.memories.id).limit(200);
      const customRows = await db.select().from(schema.customTemplates).orderBy(schema.customTemplates.id).limit(50);
      const traceRows = await db.select().from(schema.traces).orderBy(schema.traces.id).limit(500);
      const nameOf = (id: string) => MEMBERS.find((m) => m.id === id)?.name ?? "系统";
      const payload = {
        app: "ai-team-group-chat", version: 2, exportedAt: new Date().toISOString(),
        goal: setting?.goal ?? "", dispatchMode: setting?.dispatchMode ?? "secretary",
        maxRounds: setting?.maxRounds ?? 6, discussionRounds: setting?.discussionRounds ?? 1,
        parallelLimit: setting?.parallelLimit ?? 3,
        memberConfigs: configs.map((c) => ({ memberId: c.memberId, role: c.role, goal: c.goal, skills: c.skills, style: c.style })),
        memories: memoryRows.map((m) => ({ memberId: m.memberId, content: m.content, pinned: m.pinned, source: m.source })),
        customTemplates: customRows.map((t) => ({ name: t.name, description: t.description, cardsJson: t.cardsJson })),
        messages: all.map((m) => ({ id: m.id, senderId: m.senderId, kind: m.kind, text: m.text, taskTitle: m.taskTitle, taskAssignee: m.taskAssignee, taskStatus: m.taskStatus, taskExpectedOutput: m.taskExpectedOutput, taskPriority: m.taskPriority, taskStage: m.taskStage, dependsOnId: m.dependsOnId, retryCount: m.retryCount, createdAt: m.createdAt.toISOString() })),
      };
      const tasks = all.filter((m) => m.kind === "task");
      const done = tasks.filter((m) => m.taskStatus === "已完成");
      const md = [
        `# AI TEAM 团队群聊报告`, ``,
        `- 导出时间：${new Date().toLocaleString("zh-CN")}`,
        `- 当前目标：${setting?.goal || "还没定"}`,
        `- 调度模式：${MODE_LABEL[setting?.dispatchMode ?? "secretary"]} · 单次上限 ${setting?.maxRounds ?? 6} 条 · 讨论 ${setting?.discussionRounds ?? 1} 轮`,
        `- 消息 ${all.length} 条 · 任务卡 ${tasks.length} 张（完成 ${done.length}，完成率 ${tasks.length ? Math.round((done.length / tasks.length) * 100) : 0}%）`,
        ``, `## 任务卡`, ``,
        ...(tasks.length ? tasks.map((t) => `- [${t.taskStatus === "已完成" ? "x" : " "}] ${t.taskTitle} · ${t.taskAssignee} · ${t.taskStage ?? ""} · ${t.taskPriority}优先级${t.taskExpectedOutput ? ` · 预期：${t.taskExpectedOutput}` : ""}`) : ["- 暂无任务卡"]),
        ``, `## 团队记忆`, ``,
        ...(memoryRows.length ? memoryRows.map((m) => `- [${m.memberId === "shared" ? "共享" : m.memberId}${m.pinned ? "·置顶" : ""}] ${m.content}`) : ["- 暂无记忆"]),
        ``, `## 运行轨迹`, ``,
        ...(traceRows.length ? traceRows.slice(-60).map((t) => `- ${t.createdAt.toLocaleString("zh-CN")} ${t.title}${t.detail ? `（${t.detail}）` : ""}`) : ["- 暂无轨迹"]),
        ``, `## 群聊记录`, ``,
        ...all.map((m) => m.kind === "task" ? `- **任务卡 ${m.taskTitle}** 派给 ${m.taskAssignee}（${m.taskStage ?? ""}）${m.text ? `：${m.text}` : ""}` : `- **${nameOf(m.senderId)}**：${m.text}`),
        ``,
      ].join("\n");
      return { json: JSON.stringify(payload, null, 2), markdown: md };
    },
  }),

  importData: defineAction({
    description: "导入之前导出的群聊 JSON，替换当前消息、目标和成员配置（登录状态保留）。",
    request: z.object({ json: z.string().min(2).max(800000) }),
    response: stateResponse,
    async handler(ctx, args) {
      let parsed: unknown;
      try { parsed = JSON.parse(args.json); } catch { throw new Error("这不是有效的 JSON，检查粘贴内容"); }
      const schemaIn = z.object({
        goal: z.string().max(200).default(""),
        dispatchMode: z.enum(DISPATCH_MODES).default("secretary"),
        maxRounds: z.number().int().min(1).max(18).default(6),
        discussionRounds: z.number().int().min(1).max(3).default(1),
        parallelLimit: z.number().int().min(1).max(8).default(3),
        memories: z.array(z.object({
          memberId: z.string().max(40).default("shared"), content: z.string().max(500),
          pinned: z.boolean().default(false), source: z.string().max(40).default("import"),
        })).max(200).default([]),
        customTemplates: z.array(z.object({
          name: z.string().max(60), description: z.string().max(200).default(""), cardsJson: z.string().max(20000),
        })).max(50).default([]),
        memberConfigs: z.array(z.object({
          memberId: z.string(), role: z.string().max(40), goal: z.string().max(120),
          skills: z.string().max(160), style: z.string().max(120).default(""),
        })).max(20).default([]),
        messages: z.array(z.object({
          id: z.number().int().optional(),
          dependsOnId: z.number().int().nullable().default(null),
          retryCount: z.number().int().min(0).max(999).default(0),
          senderId: z.string().max(40), kind: z.enum(["user", "agent", "system", "task"]),
          text: z.string().max(4000),
          taskTitle: z.string().max(200).nullable().default(null),
          taskAssignee: z.string().max(60).nullable().default(null),
          taskStatus: z.enum(["进行中", "已完成"]).nullable().default(null),
          taskExpectedOutput: z.string().max(400).nullable().default(null),
          taskPriority: z.enum(["高", "中", "低"]).default("中"),
          taskStage: z.enum(TASK_STAGES).nullable().default(null),
          createdAt: z.string().optional(),
        })).max(2000),
      });
      const data = schemaIn.safeParse(parsed);
      if (!data.success) throw new Error("导入格式不对，请用本群导出的 JSON");
      const db = ctx.db<typeof schema>();
      await db.delete(schema.messages);
      await db.delete(schema.traces);
      await db.delete(schema.memberConfigs);
      await db.delete(schema.memories);
      await db.delete(schema.customTemplates);
      const idMap = new Map<number, number>();
      for (const m of data.data.messages) {
        const when = m.createdAt ? new Date(m.createdAt) : new Date();
        const [row]: { id: number }[] = await db.insert(schema.messages).values({
          senderId: m.senderId, kind: m.kind, text: m.text, taskTitle: m.taskTitle,
          taskAssignee: m.taskAssignee, taskStatus: m.taskStatus,
          taskExpectedOutput: m.taskExpectedOutput, taskPriority: m.taskPriority,
          taskStage: m.taskStage, retryCount: m.retryCount,
          createdAt: Number.isNaN(when.getTime()) ? new Date() : when,
        }).returning({ id: schema.messages.id });
        if (m.id && row) idMap.set(m.id, row.id);
      }
      for (const m of data.data.messages) {
        if (m.id && m.dependsOnId && idMap.has(m.id) && idMap.has(m.dependsOnId)) {
          await db.update(schema.messages).set({ dependsOnId: idMap.get(m.dependsOnId) })
            .where(eq(schema.messages.id, idMap.get(m.id) ?? -1));
        }
      }
      for (const mem of data.data.memories) {
        await db.insert(schema.memories).values({ memberId: mem.memberId, content: mem.content, pinned: mem.pinned, source: mem.source });
      }
      for (const t of data.data.customTemplates) {
        await db.insert(schema.customTemplates).values({ name: t.name, description: t.description, cardsJson: t.cardsJson });
      }
      for (const c of data.data.memberConfigs) {
        if (!AGENTS.some((a) => a.id === c.memberId)) continue;
        await db.insert(schema.memberConfigs).values({ ...c, updatedAt: new Date() });
      }
      await db.insert(schema.settings).values({ id: 1, goal: data.data.goal, seeded: true, dispatchMode: data.data.dispatchMode, maxRounds: data.data.maxRounds, discussionRounds: data.data.discussionRounds, parallelLimit: data.data.parallelLimit })
        .onConflictDoUpdate({ target: schema.settings.id, set: { goal: data.data.goal, seeded: true, dispatchMode: data.data.dispatchMode, maxRounds: data.data.maxRounds, discussionRounds: data.data.discussionRounds, parallelLimit: data.data.parallelLimit } });
      await db.insert(schema.messages).values({ senderId: "system", kind: "system", text: `已导入 ${data.data.messages.length} 条记录，目标和成员配置已恢复，登录状态保留。` });
      await addTrace(ctx, "import", "muse", `导入群聊数据`, `${data.data.messages.length} 条消息 · ${data.data.memberConfigs.length} 份成员配置`);
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  addMemory: defineAction({
    description: "沉淀一条团队共享或某成员的记忆，之后所有成员回复都会遵守这条上下文。",
    request: z.object({
      memberId: z.string().min(1).default("shared"),
      content: z.string().trim().min(1).max(300),
      pinned: z.boolean().default(false),
    }),
    response: stateResponse,
    async handler(ctx, args) {
      await ensureSeed(ctx);
      if (args.memberId !== "shared" && !AGENTS.some((a) => a.id === args.memberId)) throw new Error("记忆归属成员不存在");
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.memories).values({
        memberId: args.memberId, content: args.content, pinned: args.pinned, source: "manual",
      }).returning({ id: schema.memories.id });
      const who = args.memberId === "shared" ? "团队共享" : (MEMBERS.find((m) => m.id === args.memberId)?.name ?? args.memberId);
      await db.insert(schema.messages).values({ senderId: "system", kind: "system", text: `已沉淀${who}记忆${args.pinned ? "（置顶）" : ""}：${args.content}` });
      await addTrace(ctx, "memory", args.memberId === "shared" ? "muse" : args.memberId, `沉淀记忆：${args.content.slice(0, 60)}`, who, row?.id ?? null);
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  updateMemory: defineAction({
    description: "置顶/取消置顶或删除一条团队记忆。",
    request: z.object({
      id: z.number().int().positive(),
      pinned: z.boolean().optional(),
      remove: z.boolean().default(false),
    }),
    response: stateResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [mem] = await db.select().from(schema.memories).where(eq(schema.memories.id, args.id));
      if (!mem) throw new Error("这条记忆不存在");
      if (args.remove) {
        await db.delete(schema.memories).where(eq(schema.memories.id, args.id));
        await addTrace(ctx, "memory", "muse", `删除记忆：${mem.content.slice(0, 60)}`, "");
      } else if (args.pinned !== undefined) {
        await db.update(schema.memories).set({ pinned: args.pinned }).where(eq(schema.memories.id, args.id));
        await addTrace(ctx, "memory", "muse", `${args.pinned ? "置顶" : "取消置顶"}记忆：${mem.content.slice(0, 60)}`, "");
      }
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  distillMemory: defineAction({
    description: "让秘书从最近群聊里自动提炼关键事实沉淀为团队记忆，避免上下文丢失。",
    request: z.object({}),
    response: stateResponse,
    async handler(ctx) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const [setting] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      const recent = await db.select().from(schema.messages).orderBy(desc(schema.messages.id)).limit(30);
      const existing = await db.select().from(schema.memories).orderBy(desc(schema.memories.id)).limit(24);
      const nameOf = (id: string) => MEMBERS.find((m) => m.id === id)?.name ?? "系统";
      const facts = recent.reverse().map((r) => `${nameOf(r.senderId)}：${r.kind === "task" ? `任务卡【${r.taskTitle}】派给 ${r.taskAssignee}（${r.taskStage ?? ""}）` : r.text.slice(0, 120)}`).join("\n");
      let items: string[] = [];
      try {
        const result = await ctx.inference.complete(
          `你是团队秘书。从下面群聊里提炼最多 4 条值得长期记住的事实（群主偏好、已定决策、项目约束、验收标准），每条一句话、具体可执行，不要重复已有记忆，不要编造。当前目标：${setting?.goal || "还没定"}。已有记忆：${existing.map((m) => m.content).join("；") || "无"}。\n\n群聊：\n${facts}`,
          { schema: z.object({ items: z.array(z.string()) }), timeout_secs: 45 },
        );
        items = result.items.map((t) => t.trim()).filter(Boolean).slice(0, 4);
      } catch { items = []; }
      const known = new Set(existing.map((m) => m.content));
      items = items.filter((t) => !known.has(t));
      if (!items.length && setting?.goal && !known.has(`当前目标：${setting.goal}`)) {
        items = [`当前目标：${setting.goal}`];
      }
      for (const content of items) {
        await db.insert(schema.memories).values({ memberId: "shared", content: content.slice(0, 300), pinned: false, source: "distilled" });
      }
      await db.insert(schema.messages).values({
        senderId: "muse", kind: "agent",
        text: items.length
          ? `我从最近群聊里沉淀了 ${items.length} 条团队记忆，之后全员回复都会遵守：${items.map((t, i) => `${i + 1}. ${t}`).join(" ")}`
          : "最近群聊里没有新的关键事实可沉淀，已有记忆继续生效。",
      });
      await addTrace(ctx, "memory", "muse", `自动沉淀记忆 ${items.length} 条`, items.join("；").slice(0, 240));
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  advanceReady: defineAction({
    description: "并行开工：把所有依赖已满足、待执行的任务卡一次推进到执行中（受并行上限约束），秘书汇总回贴。",
    request: z.object({}),
    response: stateResponse,
    async handler(ctx) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const [setting] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      const limit = Math.min(Math.max(setting?.parallelLimit ?? 3, 1), 8);
      const tasks = await db.select().from(schema.messages)
        .where(sql`${schema.messages.kind} = 'task' and ${schema.messages.taskStatus} = '进行中'`)
        .orderBy(schema.messages.id);
      const doneIds = new Set((await db.select({ id: schema.messages.id }).from(schema.messages)
        .where(sql`${schema.messages.kind} = 'task' and ${schema.messages.taskStatus} = '已完成'`)).map((r) => r.id));
      const ready = tasks.filter((t) => (t.taskStage ?? "执行中") === "待执行" && (!t.dependsOnId || doneIds.has(t.dependsOnId)));
      const blocked = tasks.filter((t) => (t.taskStage ?? "执行中") === "待执行" && t.dependsOnId && !doneIds.has(t.dependsOnId));
      const starting = ready.slice(0, limit);
      for (const t of starting) {
        await db.update(schema.messages).set({ taskStage: "执行中" }).where(eq(schema.messages.id, t.id));
        await addTrace(ctx, "parallel", AGENTS.find((a) => a.name === t.taskAssignee)?.id ?? "muse",
          `并行开工：${t.taskTitle}`, `${t.taskAssignee} · 待执行 → 执行中`, t.id);
      }
      await db.insert(schema.messages).values({
        senderId: "system", kind: "system",
        text: starting.length
          ? `并行开工 ${starting.length} 张（上限 ${limit}）：${starting.map((t) => `【${t.taskTitle}】${t.taskAssignee}`).join("、")}。${ready.length > starting.length ? `还有 ${ready.length - starting.length} 张可开工但超并行上限，排队等下一批。` : ""}${blocked.length ? `${blocked.length} 张被前置依赖阻塞。` : ""}`
          : `现在没有可并行开工的卡：${blocked.length ? `${blocked.length} 张被前置依赖阻塞，先完成前置卡。` : "待执行的卡都已在执行中或已完成。"}`,
      });
      await addTrace(ctx, "parallel", "muse", `并行开工 ${starting.length} 张`, `可开工 ${ready.length} · 阻塞 ${blocked.length} · 上限 ${limit}`);
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  saveCustomTemplate: defineAction({
    description: "把当前最近的任务卡保存为自定义模板，之后可一键按同样分工拆卡。",
    request: z.object({ name: z.string().trim().min(1).max(40) }),
    response: stateResponse,
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const tasks = await db.select().from(schema.messages)
        .where(sql`${schema.messages.kind} = 'task'`)
        .orderBy(desc(schema.messages.id)).limit(8);
      if (!tasks.length) throw new Error("还没有任务卡，先派几张卡再存模板");
      const cards = tasks.reverse().map((t) => {
        const title = t.taskTitle ?? "任务";
        const stepMatch = title.match(/^【(.+?)】/);
        return {
          step: stepMatch?.[1] ?? title.slice(0, 12),
          assigneeId: AGENTS.find((a) => a.name === t.taskAssignee)?.id ?? "codex",
          detail: t.text || title,
          expectedOutput: t.taskExpectedOutput ?? "",
          priority: t.taskPriority,
        };
      });
      const descText = cards.map((c) => c.step).join("→");
      await db.insert(schema.customTemplates).values({ name: args.name, description: descText, cardsJson: JSON.stringify(cards) });
      await db.insert(schema.messages).values({ senderId: "system", kind: "system", text: `已保存自定义模板「${args.name}」：${descText}（${cards.length} 张卡），在模板库里可一键套用。` });
      await addTrace(ctx, "template", "muse", `保存自定义模板「${args.name}」`, descText);
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  deleteCustomTemplate: defineAction({
    description: "删除一个自定义任务模板。",
    request: z.object({ id: z.number().int().positive() }),
    response: stateResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.customTemplates).where(eq(schema.customTemplates.id, args.id));
      if (!row) throw new Error("这个模板不存在");
      await db.delete(schema.customTemplates).where(eq(schema.customTemplates.id, args.id));
      await addTrace(ctx, "template", "muse", `删除自定义模板「${row.name}」`, row.description);
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

} satisfies ActionsModule;
