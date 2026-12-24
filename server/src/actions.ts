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
  stats: z.object({
    messages: z.number(),
    tasks: z.number(),
    openTasks: z.number(),
    doneTasks: z.number(),
    byStage: z.array(z.object({ stage: z.string(), count: z.number() })),
    byAssignee: z.array(
      z.object({ name: z.string(), open: z.number(), done: z.number() }),
    ),
  }),
});

type Row = typeof schema.messages.$inferSelect;
const toMsg = (r: Row) => ({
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
  createdAt: r.createdAt.toISOString(),
});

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

  return {
    messages: rows.map(toMsg),
    goal: s?.goal ?? "",
    dispatchMode: s?.dispatchMode ?? "secretary",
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

type MemberLike = { id: string; name: string; role: string; goal?: string; skills?: string };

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

  try {
    const ids = responders.map((r) => r.id);
    const result = await ctx.inference.complete(
      `你在「AI TEAM 团队群聊」里扮演多位 AI 成员，群主 Gao 刚说了话，需要指定成员在群里回复。

成员与分工：
${responders.map((r) => `- ${r.id}：${r.name}，${r.role}${r.goal ? `；目标：${r.goal}` : ""}${r.skills ? `；擅长：${r.skills}` : ""}`).join("\n")}

当前目标：${setting?.goal || "还没定"}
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
      return responders.map((r) => {
        const found = valid.find((v) => v.senderId === r.id);
        return { senderId: r.id, text: found ? found.text.trim() : (FALLBACK[r.id] ?? "收到，在线。") };
      });
    }
  } catch {
    // fall through to canned replies
  }
  return responders.map((r) => ({ senderId: r.id, text: FALLBACK[r.id] ?? "收到，在线。" }));
}

async function insertReplies(ctx: Ctx, replies: { senderId: string; text: string }[]) {
  const db = ctx.db<typeof schema>();
  for (const reply of replies) {
    await db.insert(schema.messages).values({ senderId: reply.senderId, kind: "agent", text: reply.text });
  }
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
          responders = AGENTS.filter((a) => a.id === "muse");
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
      await insertReplies(
        ctx,
        await agentReplies(ctx, responders, context + taskContext, { discussion }),
      );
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
    }),
    response: stateResponse,
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const assignee = AGENTS.find((a) => a.id === args.assigneeId);
      if (!assignee) throw new Error("派活对象不存在，重新选一位成员");
      await db.insert(schema.messages).values({
        senderId: "gao",
        kind: "task",
        text: args.detail,
        taskTitle: args.title,
        taskAssignee: assignee.name,
        taskStatus: "进行中",
        taskExpectedOutput: args.expectedOutput || null,
        taskPriority: args.priority,
        taskStage: "待执行",
      });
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
      action: z.enum(["report", "complete", "advance", "review"]),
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

      if (args.action === "report") {
        const replies = await agentReplies(
          ctx,
          [assignee],
          `群主让你汇报${taskDesc}的进度。请在群里汇报当前进展和下一步，不要编造已经真实完成外部操作的结果。`,
        );
        await insertReplies(ctx, replies);
      } else if (args.action === "review") {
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
        for (const card of sop) {
          const assignee = AGENTS.find((a) => a.id === card.assigneeId);
          if (!assignee) continue;
          await db.insert(schema.messages).values({
            senderId: "gao",
            kind: "task",
            text: card.detail,
            taskTitle: `【${card.step}】${short}`,
            taskAssignee: assignee.name,
            taskStatus: "进行中",
            taskExpectedOutput: card.expectedOutput,
            taskPriority: card.priority,
            taskStage: "待执行",
          });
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
      return {
        results: merged.map(toMsg),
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
      await db
        .insert(schema.settings)
        .values({ id: 1, goal: setting?.goal ?? "", seeded: true })
        .onConflictDoUpdate({ target: schema.settings.id, set: { seeded: true } });
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),
} satisfies ActionsModule;
