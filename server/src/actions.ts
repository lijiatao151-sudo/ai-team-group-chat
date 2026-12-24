import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { desc, eq, lt, sql } from "drizzle-orm";
import * as schema from "./schema";

export const MEMBERS = [
  { id: "gao", name: "Gao", role: "群主" },
  { id: "muse", name: "Muse 秘书pp", role: "调度秘书" },
  { id: "antigravity", name: "Antigravity", role: "界面与体验" },
  { id: "deepseek", name: "DeepSeek", role: "审查席" },
  { id: "codex", name: "Codex", role: "工程师" },
  { id: "claude", name: "Claude", role: "架构与文案" },
  { id: "trae", name: "Trae CN", role: "全栈助手" },
] as const;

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
  connections: z.array(connectionSchema),
  // True when older messages exist before this page; the client pages back
  // with getState({ beforeId }) instead of loading the whole history.
  hasMoreBefore: z.boolean(),
  stats: z.object({
    messages: z.number(),
    tasks: z.number(),
    openTasks: z.number(),
    doneTasks: z.number(),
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

  return {
    messages: rows.map(toMsg),
    goal: s?.goal ?? "",
    connections,
    hasMoreBefore,
    stats: {
      messages: statsRow?.messages ?? 0,
      tasks: statsRow?.tasks ?? 0,
      openTasks: statsRow?.openTasks ?? 0,
      doneTasks: statsRow?.doneTasks ?? 0,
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

async function agentReplies(
  ctx: Ctx,
  responders: readonly { id: string; name: string; role: string }[],
  context: string,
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
${responders.map((r) => `- ${r.id}：${r.name}，${r.role}`).join("\n")}

当前目标：${setting?.goal || "还没定"}
接入状态：Muse 秘书pp 已接入并负责转派；${accessNote}。除秘书外，不要声称自己已经直连外部账号执行了操作；派活先确认接单和第一步，真实执行结果由秘书转派后回贴。

群里最近的对话与群主的新消息：
${context}

要求：每位指定成员回复一条，口吻像真人群聊，简短自然（1-3 句），结合自己的分工和当前目标回应群主的话；如果是报数，就报自己负责什么和接入状态；如果是派活，就确认接单并说第一步怎么做。不要编造已经真实执行完外部操作的结果（比如真改了代码、真查了数据），只能说计划和下一步。用中文。`,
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

      let responders: readonly { id: string; name: string; role: string }[];
      if (/@(全员|所有人|all)/i.test(args.text)) {
        responders = AGENTS;
      } else {
        const mentioned = mentionedAgents(args.text);
        responders = mentioned.length ? mentioned : AGENTS.filter((a) => a.id === "muse");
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

      await insertReplies(ctx, await agentReplies(ctx, responders, context));
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  dispatchTask: defineAction({
    description: "发一张任务卡派给某位成员，成员在群里接单回复。",
    request: z.object({
      title: z.string().trim().min(1).max(120),
      assigneeId: z.string().min(1),
      detail: z.string().trim().max(1000).default(""),
    }),
    response: stateResponse,
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const assignee = AGENTS.find((a) => a.id === args.assigneeId) ?? AGENTS[0];
      if (!assignee) throw new Error("没有可派的成员");
      await db.insert(schema.messages).values({
        senderId: "gao",
        kind: "task",
        text: args.detail,
        taskTitle: args.title,
        taskAssignee: assignee.name,
        taskStatus: "进行中",
      });
      const replies = await agentReplies(
        ctx,
        [assignee],
        `Gao 派了一张任务卡给你：【${args.title}】${args.detail ? `，说明：${args.detail}` : ""}。请在群里接单，说清你打算怎么做、第一步是什么。`,
      );
      await insertReplies(ctx, replies);
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  taskAction: defineAction({
    description: "对任务卡汇报进度或标记完成，负责人在群里回贴。",
    request: z.object({
      messageId: z.number().int().positive(),
      action: z.enum(["report", "complete"]),
    }),
    response: stateResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [task] = await db.select().from(schema.messages).where(eq(schema.messages.id, args.messageId));
      if (!task || task.kind !== "task") throw new Error("任务卡不存在");
      const assignee = AGENTS.find((a) => a.name === task.taskAssignee) ?? AGENTS[0];
      if (!assignee) throw new Error("没有负责人");
      if (args.action === "complete") {
        await db
          .update(schema.messages)
          .set({ taskStatus: "已完成" })
          .where(eq(schema.messages.id, args.messageId));
      }
      const replies = await agentReplies(
        ctx,
        [assignee],
        args.action === "complete"
          ? `任务卡【${task.taskTitle}】${task.text ? `（${task.text}）` : ""}被群主标记为已完成。请在群里做一句收尾汇报。`
          : `群主让你汇报任务卡【${task.taskTitle}】${task.text ? `（${task.text}）` : ""}的进度。请在群里汇报当前进展和下一步，不要编造已经真实完成外部操作的结果。`,
      );
      await insertReplies(ctx, replies);
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  setGoal: defineAction({
    description: "设定或清空群聊的当前目标，秘书在群里确认。",
    request: z.object({ goal: z.string().trim().max(200) }),
    response: stateResponse,
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .insert(schema.settings)
        .values({ id: 1, goal: args.goal, seeded: true })
        .onConflictDoUpdate({ target: schema.settings.id, set: { goal: args.goal, seeded: true } });
      if (args.goal) {
        await db.insert(schema.messages).values({
          senderId: "system",
          kind: "system",
          text: `当前目标已定：${args.goal}`,
        });
        const muse = AGENTS.filter((a) => a.id === "muse");
        const replies = await agentReplies(
          ctx,
          muse,
          `群主刚把当前目标定为：${args.goal}。请在群里确认，并说你打算怎么拆分调度给成员。`,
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
      if (/^sk-[A-Za-z0-9]/.test(args.accountLabel) || (args.accountLabel.length > 40 && !args.accountLabel.includes(" "))) {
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
