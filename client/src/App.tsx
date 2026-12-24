import { memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type Msg = State["messages"][number];
type Conn = State["connections"][number];
type ConnStatus = Conn["status"];
type Filter = "all" | "tasks" | "open" | "done";
type Sheet = null | "members" | "task" | "menu" | "goal" | "login";
type Presence = "online" | "pending" | "offline";

type Pending = {
  key: number;
  kind: "user" | "task";
  text: string;
  title?: string;
  assigneeName?: string;
};

const MEMBERS = [
  { id: "gao", name: "Gao", role: "群主", glyph: "G", bg: "linear-gradient(135deg,#3a3f4a,#14161c)", fg: "#fff" },
  { id: "muse", name: "Muse 秘书pp", role: "调度秘书", glyph: "🐱", bg: "#f3e9dc", fg: "#7a5c3e" },
  { id: "antigravity", name: "Antigravity", role: "界面与体验", glyph: "▲", bg: "linear-gradient(135deg,#4285f4,#9b72cb,#d96570)", fg: "#fff" },
  { id: "deepseek", name: "DeepSeek", role: "审查席", glyph: "🐳", bg: "#e8eefc", fg: "#4d6bfe" },
  { id: "codex", name: "Codex", role: "工程师", glyph: ">_", bg: "#111", fg: "#fff" },
  { id: "claude", name: "Claude", role: "架构与文案", glyph: "✳", bg: "#d97757", fg: "#fff" },
  { id: "trae", name: "Trae CN", role: "全栈助手", glyph: ">", bg: "#0c2b1e", fg: "#32f08c" },
] as const;

const memberOf = (id: string) => MEMBERS.find((m) => m.id === id);

// Official sign-in entries. Passwords, codes and API keys are only ever
// entered on these official pages/apps, never in this group page.
const LOGIN_INFO: Record<string, { url: string; hint: string }> = {
  antigravity: {
    url: "https://antigravity.google/docs/getting-started/",
    hint: "按官方入门页装 Antigravity 应用，打开后用个人 Google 账号在浏览器里授权登录。",
  },
  deepseek: {
    url: "https://platform.deepseek.com/api_keys",
    hint: "登录 DeepSeek 开放平台（API 平台，和聊天版分开）。登好回来标记即可，API Key 不要填在这里。",
  },
  codex: {
    url: "https://openai.com/codex",
    hint: "用你的 ChatGPT 账号登录 Codex，网页版、桌面版、CLI 都是同一个账号。",
  },
  claude: {
    url: "https://claude.ai/login",
    hint: "用 Google、Apple 或邮箱登录链接登录 Claude。",
  },
  trae: {
    url: "https://www.trae.cn",
    hint: "Trae CN 国内版：官网右上角点登录，手机号验证码或抖音授权都可以。",
  },
};

const STATUS_LABEL: Record<ConnStatus, string> = {
  not_started: "未登录",
  logged_in: "已标记登录 · 待确认",
  no_account: "无此账号",
};

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "tasks", label: "任务卡" },
  { id: "open", label: "进行中" },
  { id: "done", label: "已完成" },
];

function Avatar({
  id,
  size = 40,
  presence = "offline",
  showDot = true,
}: {
  id: string;
  size?: number;
  presence?: Presence;
  showDot?: boolean;
}) {
  const m = memberOf(id);
  const dot =
    presence === "online" ? "#22c55e" : presence === "pending" ? "#f59e0b" : "#b9b9c0";
  return (
    <span
      aria-hidden
      className="relative inline-flex shrink-0 items-center justify-center rounded-full font-semibold select-none"
      style={{
        width: size,
        height: size,
        background: m?.bg ?? "#ddd",
        color: m?.fg ?? "#333",
        fontSize: size * (m && m.glyph.length > 1 ? 0.34 : 0.44),
        boxShadow: "0 0 0 2px var(--bg)",
      }}
    >
      {m?.glyph ?? "?"}
      {showDot && (
        <span
          className="absolute right-0 bottom-0 rounded-full"
          style={{
            width: Math.max(9, size * 0.28),
            height: Math.max(9, size * 0.28),
            background: dot,
            boxShadow: "0 0 0 2px var(--bg)",
          }}
        />
      )}
    </span>
  );
}

function fmtTime(iso: string) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (dayKey(iso) === dayKey(today.toISOString())) return "今天";
  if (dayKey(iso) === dayKey(yesterday.toISOString())) return "昨天";
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

function responderLabel(text: string) {
  if (/@(全员|所有人|all)/i.test(text)) return "全员正在回复…";
  const lower = text.toLowerCase();
  const hit = MEMBERS.filter(
    (m) =>
      m.id !== "gao" &&
      (lower.includes(`@${m.name.toLowerCase()}`) ||
        (m.id === "muse" && (lower.includes("@muse") || text.includes("@秘书"))) ||
        (m.id === "trae" && lower.includes("@trae"))),
  );
  if (hit.length) return `${hit.map((m) => m.name).join("、")} 正在回复…`;
  return "Muse 秘书pp 正在回复…";
}

export function App() {
  const queryClient = useQueryClient();
  const state = useInfiniteQuery({
    queryKey: ["state"],
    queryFn: ({ pageParam }) =>
      api.getState(pageParam ? { beforeId: pageParam, limit: 80 } : { limit: 80 }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => (last.hasMoreBefore ? last.messages[0]?.id : undefined),
    staleTime: 5_000,
    refetchInterval: () => (document.hidden ? false : 30_000),
  });

  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [failedText, setFailedText] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [sheet, setSheetState] = useState<Sheet>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [goalDraft, setGoalDraft] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDetail, setTaskDetail] = useState("");
  const [taskAssignee, setTaskAssignee] = useState<string>("codex");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [showJump, setShowJump] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const pendingKey = useRef(0);
  const nearBottomRef = useRef(true);
  const initialScrolledRef = useRef(false);
  const prevLastIdRef = useRef<number | null>(null);

  const pages = state.data?.pages ?? [];
  const latest = pages[0];
  const messages = useMemo(() => {
    const byId = new Map<number, Msg>();
    for (const page of [...pages].reverse()) {
      for (const msg of page.messages) byId.set(msg.id, msg);
    }
    return [...byId.values()].sort((a, b) => a.id - b.id);
  }, [pages]);
  const goal = latest?.goal ?? "";
  const connections = latest?.connections ?? [];
  const stats = latest?.stats ?? { messages: 0, tasks: 0, openTasks: 0, doneTasks: 0 };
  const connOf = useCallback(
    (id: string) => connections.find((c) => c.memberId === id),
    [connections],
  );
  const loggedCount = connections.filter((c) => c.status === "logged_in").length;
  const presenceOf = useCallback(
    (id: string): Presence => {
      if (id === "gao" || id === "muse") return "online";
      return connOf(id)?.status === "logged_in" ? "pending" : "offline";
    },
    [connOf],
  );

  const setSheet = (next: Sheet) => {
    setConfirmClear(false);
    setSheetState(next);
  };

  const apply = useCallback(
    (data: State) => {
      queryClient.setQueryData<InfiniteData<State, number | undefined>>(["state"], (old) =>
        old
          ? { ...old, pages: [data, ...old.pages.slice(1)] }
          : { pages: [data], pageParams: [undefined] },
      );
    },
    [queryClient],
  );
  const applyFresh = useCallback(
    (data: State) => {
      queryClient.setQueryData<InfiniteData<State, number | undefined>>(["state"], {
        pages: [data],
        pageParams: [undefined],
      });
    },
    [queryClient],
  );
  const onError = (e: unknown) => setError(e instanceof Error ? e.message : "发送失败，再试一次");

  const addPending = (item: Omit<Pending, "key">) => {
    const key = ++pendingKey.current;
    setPending((list) => [...list, { ...item, key }]);
    return key;
  };
  const removePending = (key: number | undefined) => {
    if (key !== undefined) setPending((list) => list.filter((p) => p.key !== key));
  };

  const send = useMutation({
    mutationFn: (text: string) => api.sendMessage({ text }),
    onMutate: (text) => ({ key: addPending({ kind: "user", text }) }),
    onSuccess: (data, _text, ctx) => {
      removePending(ctx?.key);
      setFailedText(null);
      apply(data);
    },
    onError: (e, text, ctx) => {
      removePending(ctx?.key);
      setFailedText(text);
      onError(e);
    },
  });

  const dispatch = useMutation({
    mutationFn: (vars: { title: string; assigneeId: string; detail: string }) =>
      api.dispatchTask(vars),
    onMutate: (vars) => {
      const key = addPending({
        kind: "task",
        text: vars.detail,
        title: vars.title,
        assigneeName: memberOf(vars.assigneeId)?.name ?? vars.assigneeId,
      });
      setSheet(null);
      return { key };
    },
    onSuccess: (data, _vars, ctx) => {
      removePending(ctx?.key);
      apply(data);
      setTaskTitle("");
      setTaskDetail("");
    },
    onError: (e, _vars, ctx) => {
      removePending(ctx?.key);
      onError(e);
      setSheet("task");
    },
  });

  const taskAction = useMutation({
    mutationFn: (v: { messageId: number; action: "report" | "complete" }) => api.taskAction(v),
    onSuccess: apply,
    onError,
  });
  const { mutate: taskMutate } = taskAction;
  const onTaskReport = useCallback(
    (messageId: number) => taskMutate({ messageId, action: "report" }),
    [taskMutate],
  );
  const onTaskComplete = useCallback(
    (messageId: number) => taskMutate({ messageId, action: "complete" }),
    [taskMutate],
  );

  const setGoal = useMutation({
    mutationFn: (goalText: string) => api.setGoal({ goal: goalText }),
    onSuccess: (data) => {
      apply(data);
      setSheet(null);
    },
    onError,
  });
  const clear = useMutation({
    mutationFn: () => api.clearChat({}),
    onSuccess: (data) => {
      applyFresh(data);
      setPending([]);
      setQuery("");
      setFilter("all");
      setSheet(null);
    },
    onError,
  });
  const setConnection = useMutation({
    mutationFn: (v: { memberId: string; status: ConnStatus; accountLabel: string }) =>
      api.setConnection(v),
    onSuccess: apply,
    onError,
  });

  const busy = send.isPending || dispatch.isPending || taskAction.isPending || setGoal.isPending;
  const typingLabel = send.isPending
    ? responderLabel(send.variables ?? "")
    : dispatch.isPending
      ? `${memberOf(dispatch.variables?.assigneeId ?? "")?.name ?? "成员"} 正在接单…`
      : taskAction.isPending
        ? "负责人正在回贴…"
        : setGoal.isPending
          ? "Muse 秘书pp 正在拆分目标…"
          : "";

  const scrollToBottom = useCallback((smooth = true) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    nearBottomRef.current = true;
    setShowJump(false);
  }, []);

  // Land at the newest message on first load; afterwards only auto-scroll
  // when the reader is already near the bottom, otherwise offer a jump pill.
  useEffect(() => {
    if (!messages.length) return;
    const lastId = messages[messages.length - 1]?.id ?? null;
    if (!initialScrolledRef.current) {
      initialScrolledRef.current = true;
      prevLastIdRef.current = lastId;
      requestAnimationFrame(() => scrollToBottom(false));
      return;
    }
    if (lastId !== prevLastIdRef.current) {
      const isNewer = (lastId ?? 0) > (prevLastIdRef.current ?? 0);
      prevLastIdRef.current = lastId;
      if (isNewer) {
        if (nearBottomRef.current) requestAnimationFrame(() => scrollToBottom());
        else setShowJump(true);
      }
    }
  }, [messages, scrollToBottom]);

  useEffect(() => {
    if (pending.length) requestAnimationFrame(() => scrollToBottom());
  }, [pending.length, scrollToBottom]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    nearBottomRef.current = distance < 160;
    if (distance < 160) setShowJump(false);
    else if (distance > 700) setShowJump(true);
  };

  const loadOlder = async () => {
    const el = scrollRef.current;
    const prevHeight = el?.scrollHeight ?? 0;
    const prevTop = el?.scrollTop ?? 0;
    await state.fetchNextPage();
    requestAnimationFrame(() => {
      const node = scrollRef.current;
      if (node) node.scrollTop = prevTop + (node.scrollHeight - prevHeight);
    });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) {
      setError("先写点什么再发送");
      return;
    }
    setError("");
    setDraft("");
    send.mutate(text);
  };

  const mention = (name: string) => {
    setSheet(null);
    setDraft((d) => `${d}${d && !d.endsWith(" ") ? " " : ""}@${name} `);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const openSearch = (nextFilter: Filter = "all") => {
    setFilter(nextFilter);
    setSearchOpen(true);
    requestAnimationFrame(() => searchRef.current?.focus());
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return messages.filter((msg) => {
      if (filter === "tasks" && msg.kind !== "task") return false;
      if (filter === "open" && !(msg.kind === "task" && msg.taskStatus !== "已完成")) return false;
      if (filter === "done" && !(msg.kind === "task" && msg.taskStatus === "已完成")) return false;
      if (!q) return true;
      const haystack = [
        msg.text,
        msg.taskTitle ?? "",
        msg.taskAssignee ?? "",
        memberOf(msg.senderId)?.name ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [messages, query, filter]);
  const searchActive = searchOpen && (query.trim() !== "" || filter !== "all");

  const nextLogin = MEMBERS.find(
    (m) => LOGIN_INFO[m.id] && (connOf(m.id)?.status ?? "not_started") === "not_started",
  );
  const sortedLoginMembers = MEMBERS.filter((m) => LOGIN_INFO[m.id])
    .map((m, index) => ({ m, index }))
    .sort((a, b) => {
      const rank = (id: string) => {
        const s = connOf(id)?.status ?? "not_started";
        return s === "not_started" ? 0 : s === "no_account" ? 1 : 2;
      };
      return rank(a.m.id) - rank(b.m.id) || a.index - b.index;
    })
    .map(({ m }) => m);

  const assigneeConn = connOf(taskAssignee);
  const assigneeNote =
    taskAssignee === "muse"
      ? "秘书已接入，可以直接调度跟进。"
      : assigneeConn?.status === "logged_in"
        ? "已标记在官方端登录，待秘书确认真接入后直达；现在先由秘书转派记录。"
        : assigneeConn?.status === "no_account"
          ? "你标记了无此账号，这张卡会先由秘书记录，换个成员或先去登录接入。"
          : "还没标记官方登录，这张卡会先由秘书记录并转派；去「登录接入」登好后更容易真接上。";

  return (
    <div className="mx-auto flex h-dvh w-full max-w-2xl flex-col bg-[var(--bg)] text-[var(--text)]">
      {/* Compact header: members, goal, task and login status in two rows */}
      <header className="pt-safe shrink-0 border-b border-[var(--border)] bg-[var(--bg)]">
        <div className="flex items-center gap-3 px-4 pt-2.5">
          <button
            type="button"
            aria-label="查看群成员"
            onClick={() => setSheet("members")}
            className="flex shrink-0 -space-x-3"
          >
            {MEMBERS.map((m) => (
              <Avatar key={m.id} id={m.id} size={26} presence={presenceOf(m.id)} />
            ))}
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-bold">7人 · 秘书已接入</p>
            <p className="truncate text-[12.5px] text-[var(--faint)]">
              登录 {loggedCount}/5 · {stats.messages} 条
            </p>
          </div>
          <button
            type="button"
            aria-label="搜索和筛选消息"
            aria-pressed={searchOpen}
            onClick={() => (searchOpen ? setSearchOpen(false) : openSearch())}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-[14px] font-medium ${
              searchOpen
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "bg-[var(--surface)] shadow-sm ring-1 ring-[var(--border)]"
            }`}
          >
            搜索
          </button>
          <button
            type="button"
            aria-label="群聊更多操作"
            onClick={() => setSheet("menu")}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-lg font-bold shadow-sm ring-1 ring-[var(--border)]"
          >
            ···
          </button>
        </div>

        <div className="flex items-center gap-2 px-4 pt-2.5 pb-3">
          <button
            type="button"
            aria-label="设定当前目标"
            onClick={() => {
              setGoalDraft(goal);
              setSheet("goal");
            }}
            className="min-w-0 flex-1 truncate rounded-full bg-[var(--surface)] px-3.5 py-2 text-left text-[13.5px] shadow-sm ring-1 ring-[var(--border)]"
          >
            <span className="font-semibold text-[var(--accent)]">目标</span>{" "}
            {goal || "还没定"}
          </button>
          <button
            type="button"
            aria-label="查看进行中的任务卡"
            onClick={() => openSearch("open")}
            className="shrink-0 rounded-full bg-[var(--surface)] px-3.5 py-2 text-[13.5px] font-medium shadow-sm ring-1 ring-[var(--border)]"
          >
            任务 {stats.openTasks} 进行
          </button>
          <button
            type="button"
            aria-label="打开登录接入"
            onClick={() => setSheet("login")}
            className="shrink-0 rounded-full bg-[var(--surface)] px-3.5 py-2 text-[13.5px] font-medium shadow-sm ring-1 ring-[var(--border)]"
          >
            登录 {loggedCount}/5
          </button>
        </div>

        {searchOpen && (
          <div className="border-t border-[var(--border)] px-4 py-3">
            <div className="flex items-center gap-2">
              <input
                ref={searchRef}
                aria-label="搜索消息"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜消息、任务标题、成员名…"
                className="h-11 min-w-0 flex-1 rounded-full bg-[var(--surface)] px-4 text-[15px] shadow-sm ring-1 ring-[var(--border)] outline-none placeholder:text-[var(--faint)]"
              />
              {(query || filter !== "all") && (
                <button
                  type="button"
                  aria-label="清除搜索和筛选"
                  onClick={() => {
                    setQuery("");
                    setFilter("all");
                  }}
                  className="shrink-0 rounded-full bg-[var(--surface-3)] px-3.5 py-2 text-sm font-medium"
                >
                  清除
                </button>
              )}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {FILTERS.map((f) => {
                const count =
                  f.id === "all"
                    ? stats.messages
                    : f.id === "tasks"
                      ? stats.tasks
                      : f.id === "open"
                        ? stats.openTasks
                        : stats.doneTasks;
                return (
                  <button
                    key={f.id}
                    type="button"
                    aria-label={`筛选：${f.label}`}
                    aria-pressed={filter === f.id}
                    onClick={() => setFilter(f.id)}
                    className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${
                      filter === f.id
                        ? "bg-[var(--accent)] text-[var(--on-accent)]"
                        : "bg-[var(--surface)] ring-1 ring-[var(--border)]"
                    }`}
                  >
                    {f.label} {count}
                  </button>
                );
              })}
              {searchActive && (
                <span className="text-[13px] text-[var(--faint)]">
                  已加载里找到 {filtered.length} 条
                  {state.hasNextPage ? "，更早的还没加载" : ""}
                </span>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Messages */}
      <div className="relative min-h-0 flex-1">
        <div ref={scrollRef} onScroll={onScroll} className="h-full overflow-y-auto px-4 py-4">
          {state.isPending && (
            <p className="py-10 text-center text-sm text-[var(--faint)]">正在进群…</p>
          )}
          {state.error && (
            <p className="py-10 text-center text-sm text-[var(--danger)]">
              群聊没加载出来，
              <button type="button" className="underline" onClick={() => state.refetch()}>
                点这里重试
              </button>
            </p>
          )}

          {state.hasNextPage && (
            <div className="pb-4 text-center">
              <button
                type="button"
                aria-label="加载更早的消息"
                disabled={state.isFetchingNextPage}
                onClick={loadOlder}
                className="rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-medium shadow-sm ring-1 ring-[var(--border)] disabled:opacity-50"
              >
                {state.isFetchingNextPage ? "加载中…" : "加载更早的消息"}
              </button>
            </div>
          )}

          {!state.isPending && messages.length === 0 && (
            <div className="mx-auto max-w-sm py-12 text-center">
              <div className="flex justify-center -space-x-2">
                {MEMBERS.map((m) => (
                  <Avatar key={m.id} id={m.id} size={38} presence={presenceOf(m.id)} />
                ))}
              </div>
              <p className="mt-4 text-[17px] font-bold">群里还空着</p>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
                先定个当前目标让秘书拆分，或直接派第一张任务卡。
              </p>
              <div className="mt-5 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setGoalDraft(goal);
                    setSheet("goal");
                  }}
                  className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]"
                >
                  定当前目标
                </button>
                <button
                  type="button"
                  onClick={() => setSheet("task")}
                  className="rounded-full bg-[var(--surface)] px-5 py-2.5 font-semibold shadow-sm ring-1 ring-[var(--border)]"
                >
                  发任务卡
                </button>
              </div>
            </div>
          )}

          {searchActive && filtered.length === 0 && messages.length > 0 && (
            <div className="py-12 text-center">
              <p className="font-semibold">没找到匹配的内容</p>
              <p className="mt-1 text-sm text-[var(--dim)]">
                {state.hasNextPage
                  ? "可能在更早的消息里，先加载更早的再搜。"
                  : "换个关键词，或清除筛选看看全部。"}
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                }}
                className="mt-4 rounded-full bg-[var(--surface)] px-5 py-2.5 font-medium shadow-sm ring-1 ring-[var(--border)]"
              >
                清除搜索
              </button>
            </div>
          )}

          <div className="flex flex-col gap-4">
            {filtered.map((msg, index) => {
              const prev = filtered[index - 1];
              const showDay = !prev || dayKey(prev.createdAt) !== dayKey(msg.createdAt);
              const grouped =
                !!prev &&
                !showDay &&
                prev.senderId === msg.senderId &&
                prev.kind === msg.kind &&
                (msg.kind === "agent" || msg.kind === "user") &&
                new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000;
              return (
                <div key={msg.id} className="flex flex-col gap-4">
                  {showDay && (
                    <p className="text-center text-[12.5px] font-medium text-[var(--faint)]">
                      {dayLabel(msg.createdAt)}
                    </p>
                  )}
                  <MessageRow
                    msg={msg}
                    grouped={grouped}
                    presence={presenceOf(msg.senderId)}
                    busy={busy}
                    busyTaskId={taskAction.isPending ? taskAction.variables?.messageId : undefined}
                    onReport={onTaskReport}
                    onComplete={onTaskComplete}
                  />
                </div>
              );
            })}

            {!searchActive &&
              pending.map((item) => <PendingRow key={item.key} item={item} />)}

            {busy && typingLabel && (
              <div className="flex items-center gap-2.5 pl-1 text-[14px] text-[var(--faint)]">
                <span className="flex gap-1" aria-hidden>
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--faint)]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--faint)] [animation-delay:120ms]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--faint)] [animation-delay:240ms]" />
                </span>
                {typingLabel}
              </div>
            )}
          </div>
        </div>

        {showJump && (
          <button
            type="button"
            aria-label="回到底部看最新消息"
            onClick={() => scrollToBottom()}
            className="absolute right-4 bottom-4 rounded-full bg-[var(--text)] px-4 py-2.5 text-sm font-semibold text-[var(--bg)] shadow-lg"
          >
            ↓ 最新消息
          </button>
        )}
      </div>

      {/* Composer */}
      <footer className="pb-safe shrink-0 border-t border-[var(--border)] bg-[var(--bg)] px-3 pt-2">
        <div className="grid grid-cols-4 gap-2 pb-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setError("");
              send.mutate("@全员报数");
            }}
            className="truncate rounded-full bg-[var(--surface)] px-2 py-2 text-[13.5px] font-medium shadow-sm ring-1 ring-[var(--border)] disabled:opacity-50"
          >
            @全员报数
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setSheet("task")}
            className="truncate rounded-full bg-[var(--surface)] px-2 py-2 text-[13.5px] font-medium shadow-sm ring-1 ring-[var(--border)] disabled:opacity-50"
          >
            发任务卡
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setSheet("members")}
            className="truncate rounded-full bg-[var(--surface)] px-2 py-2 text-[13.5px] font-medium shadow-sm ring-1 ring-[var(--border)] disabled:opacity-50"
          >
            @成员
          </button>
          <button
            type="button"
            aria-label={`登录接入，已标记 ${loggedCount}/5`}
            onClick={() => setSheet("login")}
            className={`truncate rounded-full px-2 py-2 text-[13.5px] font-semibold shadow-sm ${
              loggedCount < 5
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "bg-[var(--surface)] ring-1 ring-[var(--border)]"
            }`}
          >
            登录 {loggedCount}/5
          </button>
        </div>
        {error && (
          <div role="alert" className="flex items-center gap-3 pb-1.5 text-[13px] text-[var(--danger)]">
            <span className="min-w-0 flex-1">{error}</span>
            {failedText && (
              <button
                type="button"
                aria-label="重试发送失败的消息"
                disabled={busy}
                onClick={() => {
                  setError("");
                  send.mutate(failedText);
                }}
                className="shrink-0 rounded-full bg-[var(--surface)] px-3 py-1 font-semibold text-[var(--accent)] ring-1 ring-[var(--border)] disabled:opacity-50"
              >
                重试发送
              </button>
            )}
          </div>
        )}
        <form onSubmit={submit} className="flex items-center gap-2 pb-2">
          <input
            ref={inputRef}
            aria-label="群聊输入框"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={busy ? "成员回复中，可先打下一句…" : "定目标、派活，或 @成员点名…"}
            {...FIELDS.sendMessage.text}
            className="h-12 min-w-0 flex-1 rounded-full bg-[var(--surface)] px-4 text-[16px] shadow-sm ring-1 ring-[var(--border)] outline-none placeholder:text-[var(--faint)]"
          />
          {draft.length > 1800 && (
            <span className="shrink-0 text-[12px] text-[var(--faint)]">{draft.length}/2000</span>
          )}
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            className="h-12 shrink-0 rounded-full bg-[var(--accent)] px-6 text-[16px] font-semibold text-[var(--on-accent)] shadow-sm disabled:opacity-40"
          >
            发送
          </button>
        </form>
      </footer>

      {/* Sheets */}
      {sheet && (
        <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/35" role="dialog" aria-modal="true">
          <button type="button" aria-label="关闭面板" className="absolute inset-0" onClick={() => setSheet(null)} />
          <div className="pb-safe relative max-h-[86dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-[var(--surface)] px-5 pt-4 pb-5 text-[var(--text)] shadow-xl">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--surface-3)]" aria-hidden />
            <button
              type="button"
              aria-label="关闭面板"
              onClick={() => setSheet(null)}
              className="absolute top-3 right-4 flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-2)] text-lg"
            >
              ✕
            </button>

            {sheet === "members" && (
              <>
                <h2 className="pr-10 text-lg font-bold">群成员 · 7人</h2>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  绿点是已接入，橙点是已标记官方登录、待秘书确认真接入。
                </p>
                <ul className="mt-2 divide-y divide-[var(--border)]">
                  {MEMBERS.map((m) => (
                    <li key={m.id} className="flex items-center gap-3 py-3">
                      <Avatar id={m.id} size={44} presence={presenceOf(m.id)} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{m.name}</p>
                        <p className="text-sm text-[var(--faint)]">
                          {m.role} ·{" "}
                          {m.id === "gao"
                            ? "群主"
                            : m.id === "muse"
                              ? "已接入"
                              : STATUS_LABEL[connOf(m.id)?.status ?? "not_started"]}
                        </p>
                      </div>
                      {LOGIN_INFO[m.id] && (connOf(m.id)?.status ?? "not_started") === "not_started" && (
                        <button
                          type="button"
                          aria-label={`去登录 ${m.name}`}
                          onClick={() => setSheet("login")}
                          className="shrink-0 rounded-full bg-[var(--accent-soft)] px-3.5 py-1.5 text-sm font-semibold text-[var(--accent)]"
                        >
                          去登录
                        </button>
                      )}
                      {m.id !== "gao" && (
                        <button
                          type="button"
                          aria-label={`点名 ${m.name}`}
                          onClick={() => mention(m.name)}
                          className="shrink-0 rounded-full bg-[var(--surface-3)] px-4 py-1.5 text-sm font-medium text-[var(--accent)]"
                        >
                          @他
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}

            {sheet === "task" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!taskTitle.trim()) {
                    setError("任务卡先写个标题");
                    return;
                  }
                  setError("");
                  dispatch.mutate({
                    title: taskTitle.trim(),
                    assigneeId: taskAssignee,
                    detail: taskDetail.trim(),
                  });
                }}
              >
                <h2 className="pr-10 text-lg font-bold">发任务卡</h2>
                {error && (
                  <p role="alert" className="mt-2 text-[13px] text-[var(--danger)]">
                    {error}
                  </p>
                )}
                <label className="mt-4 block text-sm font-medium" htmlFor="task-title">
                  任务标题
                </label>
                <input
                  id="task-title"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="比如：把学校建模的外立面再还原一轮"
                  {...FIELDS.dispatchTask.title}
                  className="mt-1.5 h-12 w-full rounded-2xl bg-[var(--surface-2)] px-4 text-[16px] outline-none placeholder:text-[var(--faint)]"
                />
                <p className="mt-4 text-sm font-medium">派给谁</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {MEMBERS.filter((m) => m.id !== "gao").map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      aria-label={`派给 ${m.name}`}
                      aria-pressed={taskAssignee === m.id}
                      onClick={() => setTaskAssignee(m.id)}
                      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ${
                        taskAssignee === m.id
                          ? "bg-[var(--accent)] text-[var(--on-accent)]"
                          : "bg-[var(--surface-3)]"
                      }`}
                    >
                      <Avatar id={m.id} size={22} presence={presenceOf(m.id)} />
                      {m.name}
                    </button>
                  ))}
                </div>
                <p className="mt-2.5 rounded-2xl bg-[var(--surface-2)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--dim)]">
                  {assigneeNote}
                </p>
                <label className="mt-4 block text-sm font-medium" htmlFor="task-detail">
                  说明（可不填）
                </label>
                <textarea
                  id="task-detail"
                  value={taskDetail}
                  onChange={(e) => setTaskDetail(e.target.value)}
                  placeholder="背景、要求、做到什么程度算完…"
                  {...FIELDS.dispatchTask.detail}
                  rows={3}
                  className="mt-1.5 w-full rounded-2xl bg-[var(--surface-2)] px-4 py-3 text-[16px] outline-none placeholder:text-[var(--faint)]"
                />
                <button
                  type="submit"
                  disabled={dispatch.isPending || !taskTitle.trim()}
                  className="mt-4 h-12 w-full rounded-full bg-[var(--accent)] text-[16px] font-semibold text-[var(--on-accent)] disabled:opacity-40"
                >
                  {dispatch.isPending ? "派发中…" : "派发到群里"}
                </button>
              </form>
            )}

            {sheet === "goal" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setGoal.mutate(goalDraft.trim());
                }}
              >
                <h2 className="pr-10 text-lg font-bold">当前目标</h2>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  定下来之后，Muse 秘书pp 会拆分调度给成员，后面的派活也会围绕它。
                </p>
                <input
                  aria-label="当前目标内容"
                  value={goalDraft}
                  onChange={(e) => setGoalDraft(e.target.value)}
                  placeholder="比如：这周把学校建模还原到 7 分"
                  {...FIELDS.setGoal.goal}
                  className="mt-3 h-12 w-full rounded-2xl bg-[var(--surface-2)] px-4 text-[16px] outline-none placeholder:text-[var(--faint)]"
                />
                <div className="mt-3 flex flex-wrap gap-2">
                  {["本周做出一个能验收的版本", "把当前项目推进到可交付", "清掉积压的进行中任务"].map(
                    (example) => (
                      <button
                        key={example}
                        type="button"
                        aria-label={`填入目标示例：${example}`}
                        onClick={() => setGoalDraft(example)}
                        className="rounded-full bg-[var(--surface-3)] px-3.5 py-1.5 text-sm"
                      >
                        {example}
                      </button>
                    ),
                  )}
                </div>
                <button
                  type="submit"
                  disabled={setGoal.isPending}
                  className="mt-4 h-12 w-full rounded-full bg-[var(--accent)] text-[16px] font-semibold text-[var(--on-accent)] disabled:opacity-50"
                >
                  {setGoal.isPending ? "秘书拆分中…" : goalDraft.trim() ? "定这个目标" : "清空目标"}
                </button>
              </form>
            )}

            {sheet === "login" && (
              <>
                <h2 className="pr-10 text-lg font-bold">成员登录接入 · 已标记 {loggedCount}/5</h2>
                <div
                  className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--surface-3)]"
                  role="progressbar"
                  aria-label="登录接入进度"
                  aria-valuemin={0}
                  aria-valuemax={5}
                  aria-valuenow={loggedCount}
                >
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-all"
                    style={{ width: `${(loggedCount / 5) * 100}%` }}
                  />
                </div>
                <p className="mt-2.5 text-[14px] leading-relaxed text-[var(--dim)]">
                  {nextLogin
                    ? `下一步先登 ${nextLogin.name}：点「去官方登录」，在官方页面或应用里用你自己的账号登录，回来点「我已登录」。`
                    : "五家都处理完了。标记只是告诉 Muse 秘书pp 你登好了，真接入由秘书确认后生效，确认前派活仍是秘书转派。"}
                  密码、验证码、API Key 不要填在这个页面里。
                </p>
                {error && (
                  <p role="alert" className="mt-2 text-[13px] text-[var(--danger)]">
                    {error}
                  </p>
                )}
                <div className="mt-3 flex items-center gap-3 rounded-2xl bg-[var(--surface-2)] px-4 py-3">
                  <Avatar id="muse" size={36} presence="online" />
                  <p className="text-[14.5px]">
                    <span className="font-semibold">Muse 秘书pp</span>
                    <span className="text-[var(--faint)]"> · 已接入，不用登录</span>
                  </p>
                </div>
                <div className="mt-1 flex flex-col divide-y divide-[var(--border)]">
                  {sortedLoginMembers.map((m) => {
                    const conn = connOf(m.id) ?? {
                      memberId: m.id,
                      status: "not_started" as ConnStatus,
                      accountLabel: "",
                      updatedAt: null,
                    };
                    return (
                      <LoginRow
                        key={`${m.id}-${conn.status}-${conn.accountLabel}-${conn.updatedAt ?? ""}`}
                        memberId={m.id}
                        name={m.name}
                        role={m.role}
                        conn={conn}
                        saving={setConnection.isPending}
                        onSave={(status, accountLabel) => {
                          setError("");
                          setConnection.mutate({ memberId: m.id, status, accountLabel });
                        }}
                      />
                    );
                  })}
                </div>
              </>
            )}

            {sheet === "menu" && !confirmClear && (
              <>
                <h2 className="pr-10 text-lg font-bold">群聊操作</h2>
                <div className="mt-2 flex flex-col divide-y divide-[var(--border)]">
                  <button
                    type="button"
                    className="py-3.5 text-left text-[16px]"
                    onClick={() => {
                      setGoalDraft(goal);
                      setSheet("goal");
                    }}
                  >
                    设定当前目标
                  </button>
                  <button type="button" className="py-3.5 text-left text-[16px]" onClick={() => setSheet("login")}>
                    登录接入（已标记 {loggedCount}/5）
                  </button>
                  <button type="button" className="py-3.5 text-left text-[16px]" onClick={() => setSheet("members")}>
                    查看群成员
                  </button>
                  <button type="button" className="py-3.5 text-left text-[16px]" onClick={() => setSheet("task")}>
                    发任务卡
                  </button>
                  <button
                    type="button"
                    className="py-3.5 text-left text-[16px]"
                    onClick={() => {
                      setSheet(null);
                      openSearch();
                    }}
                  >
                    搜索和筛选消息
                  </button>
                  <button
                    type="button"
                    className="py-3.5 text-left text-[16px] text-[var(--danger)]"
                    onClick={() => setConfirmClear(true)}
                  >
                    清空聊天记录
                  </button>
                </div>
              </>
            )}

            {sheet === "menu" && confirmClear && (
              <>
                <h2 className="pr-10 text-lg font-bold">清空聊天记录？</h2>
                <p className="mt-2 text-[15px] leading-relaxed text-[var(--dim)]">
                  全部消息和任务卡都会删掉，不能恢复。当前目标和成员登录状态会保留。
                </p>
                <div className="mt-5 flex gap-2">
                  <button
                    type="button"
                    aria-label="取消清空"
                    onClick={() => setConfirmClear(false)}
                    className="h-12 flex-1 rounded-full bg-[var(--surface-3)] font-semibold"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    aria-label="确认清空聊天记录"
                    disabled={clear.isPending}
                    onClick={() => clear.mutate()}
                    className="h-12 flex-1 rounded-full bg-[var(--danger)] font-semibold text-white disabled:opacity-50"
                  >
                    {clear.isPending ? "清空中…" : "确认清空"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function LoginRow({
  memberId,
  name,
  role,
  conn,
  saving,
  onSave,
}: {
  memberId: string;
  name: string;
  role: string;
  conn: Conn;
  saving: boolean;
  onSave: (status: ConnStatus, accountLabel: string) => void;
}) {
  const info = LOGIN_INFO[memberId];
  const [label, setLabel] = useState(conn.accountLabel);
  const [copied, setCopied] = useState(false);
  if (!info) return null;
  const badge =
    conn.status === "logged_in"
      ? "bg-[var(--success-soft)] text-[var(--success)]"
      : conn.status === "no_account"
        ? "bg-[var(--surface-3)] text-[var(--faint)]"
        : "bg-[var(--warn-soft)] text-[var(--warn)]";
  return (
    <section aria-label={`${name} 登录`} className="py-4">
      <div className="flex items-center gap-3">
        <Avatar
          id={memberId}
          size={44}
          presence={conn.status === "logged_in" ? "pending" : "offline"}
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{name}</p>
          <p className="text-sm text-[var(--faint)]">{role}</p>
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${badge}`}>
          {STATUS_LABEL[conn.status]}
        </span>
      </div>
      <p className="mt-2.5 text-[14px] leading-relaxed text-[var(--dim)]">{info.hint}</p>
      <div className="mt-1.5 flex items-center gap-2">
        <p className="min-w-0 flex-1 text-[13px] break-all text-[var(--faint)] select-all">{info.url}</p>
        <button
          type="button"
          aria-label={`复制 ${name} 官方登录链接`}
          onClick={async () => {
            if (await copyText(info.url)) {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            }
          }}
          className="shrink-0 rounded-full bg-[var(--surface-3)] px-3 py-1 text-[13px] font-medium"
        >
          {copied ? "已复制" : "复制链接"}
        </button>
      </div>
      <input
        aria-label={`${name} 账号备注`}
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="账号备注（选填）：邮箱或手机号尾号，别填密码"
        {...FIELDS.setConnection.accountLabel}
        className="mt-2.5 h-11 w-full rounded-2xl bg-[var(--surface-2)] px-4 text-[15px] outline-none placeholder:text-[var(--faint)]"
      />
      <div className="mt-2.5 flex flex-wrap gap-2">
        <a
          href={info.url}
          target="_blank"
          rel="noreferrer"
          aria-label={`去官方登录 ${name}`}
          className="flex min-h-10 items-center rounded-full bg-[var(--text)] px-4 text-sm font-semibold text-[var(--bg)]"
        >
          去官方登录
        </a>
        <button
          type="button"
          disabled={saving}
          aria-label={`标记 ${name} 已登录`}
          onClick={() => onSave("logged_in", label.trim())}
          className="min-h-10 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50"
        >
          {conn.status === "logged_in" ? "保存备注" : "我已登录"}
        </button>
        {conn.status === "not_started" ? (
          <button
            type="button"
            disabled={saving}
            aria-label={`标记 ${name} 无此账号`}
            onClick={() => onSave("no_account", label.trim())}
            className="min-h-10 rounded-full bg-[var(--surface-3)] px-4 text-sm font-medium disabled:opacity-50"
          >
            无此账号
          </button>
        ) : (
          <button
            type="button"
            disabled={saving}
            aria-label={`重置 ${name} 登录状态`}
            onClick={() => onSave("not_started", label.trim())}
            className="min-h-10 rounded-full bg-[var(--surface-3)] px-4 text-sm font-medium disabled:opacity-50"
          >
            重置为未登录
          </button>
        )}
      </div>
      {conn.updatedAt && (
        <p className="mt-2 text-[12.5px] text-[var(--faint)]">
          上次更新 {dayLabel(conn.updatedAt)} {fmtTime(conn.updatedAt)}
        </p>
      )}
    </section>
  );
}

function PendingRow({ item }: { item: Pending }) {
  if (item.kind === "task") {
    return (
      <div className="flex justify-end gap-2.5 opacity-70">
        <div className="w-[85%] max-w-md rounded-3xl rounded-br-lg bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--border)]">
          <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--accent)]">
            任务卡 · 派发中
          </span>
          <p className="mt-2.5 text-[17px] leading-snug font-bold">{item.title}</p>
          {item.text && (
            <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--dim)]">{item.text}</p>
          )}
          <p className="mt-3 text-[13.5px] text-[var(--faint)]">派给 {item.assigneeName}</p>
        </div>
        <Avatar id="gao" size={40} presence="online" />
      </div>
    );
  }
  return (
    <div className="flex justify-end gap-2.5 opacity-70">
      <div className="max-w-[78%]">
        <div className="rounded-3xl rounded-br-lg bg-[var(--user-bubble)] px-4 py-3 text-[16.5px] leading-relaxed break-words whitespace-pre-wrap">
          {item.text}
        </div>
        <p className="mt-1 text-right text-[12px] text-[var(--faint)]">发送中…</p>
      </div>
      <Avatar id="gao" size={40} presence="online" />
    </div>
  );
}

const MessageRow = memo(function MessageRow({
  msg,
  grouped,
  presence,
  busy,
  busyTaskId,
  onReport,
  onComplete,
}: {
  msg: Msg;
  grouped: boolean;
  presence: Presence;
  busy: boolean;
  busyTaskId: number | undefined;
  onReport: (messageId: number) => void;
  onComplete: (messageId: number) => void;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async (text: string) => {
    if (await copyText(text)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  };

  if (msg.kind === "system") {
    return (
      <p className="mx-auto max-w-[92%] text-center text-[13.5px] leading-relaxed text-[var(--faint)]">
        {msg.text}　{fmtTime(msg.createdAt)}
      </p>
    );
  }

  if (msg.kind === "task") {
    const assignee = MEMBERS.find((m) => m.name === msg.taskAssignee);
    const thisBusy = busyTaskId === msg.id;
    return (
      <div className="flex justify-end gap-2.5">
        <div className="w-[85%] max-w-md rounded-3xl rounded-br-lg bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--border)]">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--accent)]">
              任务卡
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                msg.taskStatus === "已完成"
                  ? "bg-[var(--success-soft)] text-[var(--success)]"
                  : "bg-[var(--warn-soft)] text-[var(--warn)]"
              }`}
            >
              {msg.taskStatus ?? "进行中"}
            </span>
          </div>
          <p className="mt-2.5 text-[17px] leading-snug font-bold break-words">{msg.taskTitle}</p>
          {msg.text && (
            <p className="mt-1.5 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-[var(--dim)]">
              {msg.text}
            </p>
          )}
          <p className="mt-3 flex items-center gap-1.5 text-[13.5px] text-[var(--faint)]">
            派给
            {assignee && <Avatar id={assignee.id} size={20} showDot={false} />}
            <span className="font-medium text-[var(--text)]">{msg.taskAssignee}</span>·{" "}
            {fmtTime(msg.createdAt)}
            <button
              type="button"
              aria-label={`复制任务卡：${msg.taskTitle ?? ""}`}
              onClick={() => copy(`【任务卡】${msg.taskTitle ?? ""}${msg.text ? `\n${msg.text}` : ""}\n派给：${msg.taskAssignee ?? ""}`)}
              className="ml-auto text-[12.5px] font-medium text-[var(--faint)]"
            >
              {copied ? "已复制" : "复制"}
            </button>
          </p>
          {msg.taskStatus !== "已完成" && (
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={busy}
                aria-label={`让负责人汇报任务进度：${msg.taskTitle ?? ""}`}
                onClick={() => onReport(msg.id)}
                className="flex-1 rounded-full bg-[var(--surface-3)] py-2 text-sm font-medium disabled:opacity-50"
              >
                {thisBusy ? "回贴中…" : "让他汇报进度"}
              </button>
              <button
                type="button"
                disabled={busy}
                aria-label={`标记任务完成：${msg.taskTitle ?? ""}`}
                onClick={() => onComplete(msg.id)}
                className="flex-1 rounded-full bg-[var(--accent)] py-2 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50"
              >
                标记完成
              </button>
            </div>
          )}
        </div>
        <Avatar id="gao" size={40} presence="online" />
      </div>
    );
  }

  if (msg.kind === "user") {
    return (
      <div className="flex justify-end gap-2.5">
        <div className="max-w-[78%]">
          <div className="rounded-3xl rounded-br-lg bg-[var(--user-bubble)] px-4 py-3 text-[16.5px] leading-relaxed break-words whitespace-pre-wrap">
            {msg.text}
          </div>
          {!grouped && (
            <p className="mt-1 flex items-center justify-end gap-2 text-[12px] text-[var(--faint)]">
              {fmtTime(msg.createdAt)}
              <button
                type="button"
                aria-label="复制这条消息"
                onClick={() => copy(msg.text)}
                className="font-medium"
              >
                {copied ? "已复制" : "复制"}
              </button>
            </p>
          )}
        </div>
        {grouped ? <span className="w-10 shrink-0" aria-hidden /> : <Avatar id="gao" size={40} presence="online" />}
      </div>
    );
  }

  const m = memberOf(msg.senderId);
  return (
    <div className="flex gap-2.5">
      {grouped ? (
        <span className="w-10 shrink-0" aria-hidden />
      ) : (
        <Avatar id={msg.senderId} size={40} presence={presence} />
      )}
      <div className="min-w-0 max-w-[82%]">
        {!grouped && (
          <p className="flex items-center gap-2 text-[13.5px] text-[var(--faint)]">
            <span>
              {m?.name ?? msg.senderId}
              {m ? ` · ${m.role}` : ""}　{fmtTime(msg.createdAt)}
            </span>
            <button
              type="button"
              aria-label={`复制 ${m?.name ?? "成员"} 的这条消息`}
              onClick={() => copy(msg.text)}
              className="text-[12px] font-medium"
            >
              {copied ? "已复制" : "复制"}
            </button>
          </p>
        )}
        <div
          className={`rounded-3xl rounded-tl-lg bg-[var(--surface-2)] px-4 py-3 text-[16.5px] leading-relaxed break-words whitespace-pre-wrap ${
            grouped ? "" : "mt-1"
          }`}
        >
          {msg.text}
        </div>
      </div>
    </div>
  );
});
