import { memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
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
type Sheet = null | "members" | "task" | "menu" | "goal" | "login" | "mode" | "member" | "handoff" | "board" | "templates" | "termination" | "export" | "editMember" | "memory";
type View = "chat" | "workflow" | "board" | "trace" | "overview";
const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: "chat", label: "群聊", icon: "◉" }, { id: "workflow", label: "工作流", icon: "⬢" },
  { id: "board", label: "看板", icon: "▦" }, { id: "trace", label: "轨迹", icon: "⌁" }, { id: "overview", label: "概览", icon: "◎" },
];
const TEMPLATES_UI = [
  { id: "website", name: "做网站", desc: "方案→界面→实现→审查", icon: "◐" },
  { id: "code", name: "写代码", desc: "设计→实现→审查→补齐", icon: "</>" },
  { id: "research", name: "查资料", desc: "定问题→搜集→核对→成文", icon: "⌕" },
  { id: "modeling", name: "做建模", desc: "对照→建模→体验验收→审查", icon: "⬡" },
  { id: "bugfix", name: "修 Bug", desc: "复现→定位→修复→回归审查", icon: "⚒" },
  { id: "game", name: "做游戏", desc: "玩法→原型→体验→审查", icon: "♞" },
  { id: "analysis", name: "做分析", desc: "定问题→搜集→核对→成文", icon: "∿" },
  { id: "video", name: "做视频", desc: "脚本→画面→剪辑→审查", icon: "▶" },
  { id: "doc", name: "写文档", desc: "提纲→初稿→审查→润色", icon: "☰" },
];
const TRACE_LABEL: Record<string, string> = {
  dispatch: "派卡", decision: "调度", handoff: "交接", review: "送审/审批门",
  complete: "完成", advance: "推进", goal: "定目标", template: "模板",
  config: "配置", system: "系统", import: "导入", summary: "汇总",
  memory: "记忆", rollback: "返工/回滚", parallel: "并行", route: "智能路由",
};
function downloadText(filename: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
type DispatchMode = State["dispatchMode"];
type Priority = Msg["taskPriority"];
type Presence = "online" | "pending" | "offline";

type Pending = {
  key: number;
  kind: "user" | "task";
  text: string;
  title?: string;
  assigneeName?: string;
};

const MEMBERS = [
  { id: "gao", name: "Gao", role: "群主", glyph: "G", bg: "linear-gradient(135deg,#3a3f4a,#14161c)", fg: "#fff", goal: "定目标、拍板验收", skills: "决策、验收、提需求" },
  { id: "muse", name: "Muse 秘书pp", role: "调度秘书", glyph: "🐱", bg: "#f3e9dc", fg: "#7a5c3e", goal: "拆解目标、调度成员、汇总进度", skills: "任务拆分、排期、汇总汇报、跟进催办" },
  { id: "antigravity", name: "Antigravity", role: "界面与体验", glyph: "▲", bg: "linear-gradient(135deg,#4285f4,#9b72cb,#d96570)", fg: "#fff", goal: "让界面好看好用、验收体验细节", skills: "UI 设计、交互体验、视觉还原、可用性检查" },
  { id: "deepseek", name: "DeepSeek", role: "审查席", glyph: "🐳", bg: "#e8eefc", fg: "#4d6bfe", goal: "挑出逻辑漏洞和风险，把住质量关", skills: "代码审查、方案评审、风险分析、找边界情况" },
  { id: "codex", name: "Codex", role: "工程师", glyph: ">_", bg: "#111", fg: "#fff", goal: "把方案落地成能跑的代码", skills: "写代码、修 bug、跑测试、工程实现" },
  { id: "claude", name: "Claude", role: "架构与文案", glyph: "✳", bg: "#d97757", fg: "#fff", goal: "理清结构、写清方案和文案", skills: "架构设计、方案撰写、文档、长文表达" },
  { id: "trae", name: "Trae CN", role: "全栈助手", glyph: ">", bg: "#0c2b1e", fg: "#32f08c", goal: "快速补齐前后端、跑通最小版本", skills: "全栈开发、快速原型、联调、补细节" },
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

const MODES: { id: DispatchMode; label: string; desc: string }[] = [
  { id: "secretary", label: "秘书调度", desc: "没 @ 任何人时，Muse 秘书pp 回复并调度（默认）" },
  { id: "round_robin", label: "轮流发言", desc: "没 @ 任何人时，成员按顺序轮流回复，一人一条" },
  { id: "discussion", label: "全员讨论", desc: "没 @ 任何人时，全员依次发言，秘书最后汇总（轮次有上限）" },
];
const MODE_LABEL: Record<DispatchMode, string> = {
  secretary: "秘书调度",
  round_robin: "轮流发言",
  discussion: "全员讨论",
};
const STAGES = ["待执行", "执行中", "审查中", "已完成"] as const;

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

function responderLabel(text: string, mode: DispatchMode = "secretary") {
  if (/@(全员|所有人|all)/i.test(text)) return "全员正在回复…";
  const lower = text.toLowerCase();
  const hit = MEMBERS.filter(
    (m) =>
      m.id !== "gao" &&
      (lower.includes(`@${m.name.toLowerCase()}`) ||
        (m.id === "muse" && (lower.includes("@muse") || text.includes("@秘书"))) ||
        (m.id === "antigravity" && text.includes("@反重力")) ||
        (m.id === "deepseek" && text.includes("@深度求索")) ||
        (m.id === "trae" && lower.includes("@trae"))),
  );
  if (hit.length) return `${hit.map((m) => m.name).join("、")} 正在回复…`;
  if (mode === "discussion") return "全员讨论中，秘书最后汇总…";
  if (mode === "round_robin") return "轮到下一位成员回复…";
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

  const [draft, setDraft] = useState(() => { try { return localStorage.getItem("ai-team-draft") ?? ""; } catch { return ""; } });
  const [error, setError] = useState("");
  const [failedText, setFailedText] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [sheet, setSheetState] = useState<Sheet>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [goalDraft, setGoalDraft] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDetail, setTaskDetail] = useState("");
  const [taskAssignee, setTaskAssignee] = useState<string>("codex");
  const [taskExpected, setTaskExpected] = useState("");
  const [taskPriority, setTaskPriority] = useState<Priority>("中");
  const [selectedMember, setSelectedMember] = useState<string>("muse");
  const [handoffTaskId, setHandoffTaskId] = useState<number | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [showJump, setShowJump] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const [copiedExport, setCopiedExport] = useState(false);
  const [view, setView] = useState<View>("chat");
  const [traceFilter, setTraceFilter] = useState<string>("all");
  const [templateTopic, setTemplateTopic] = useState("");
  const [editRole, setEditRole] = useState("");
  const [editGoal, setEditGoal] = useState("");
  const [editSkills, setEditSkills] = useState("");
  const [editStyle, setEditStyle] = useState("");
  const [termMax, setTermMax] = useState(6);
  const [termRounds, setTermRounds] = useState(1);
  const [exported, setExported] = useState<{ json: string; markdown: string } | null>(null);
  const [importText, setImportText] = useState("");
  const [confirmImport, setConfirmImport] = useState(false);
  const [taskDependsOn, setTaskDependsOn] = useState<string>("");
  const [memContent, setMemContent] = useState("");
  const [memMember, setMemMember] = useState<string>("shared");
  const [memPinned, setMemPinned] = useState(false);
  const [customTplName, setCustomTplName] = useState("");
  const [termParallel, setTermParallel] = useState(3);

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
  const dispatchMode: DispatchMode = latest?.dispatchMode ?? "secretary";
  const connections = latest?.connections ?? [];
  const stats = latest?.stats ?? { messages: 0, tasks: 0, openTasks: 0, doneTasks: 0, byStage: [], byAssignee: [], completionRate: 0, avgTaskAgeHours: 0, openAvgAgeHours: 0, blockedTasks: 0, readyTasks: 0, retryTotal: 0, memoryCount: 0, usage: { totalMessages: 0, totalChars: 0, totalTasks: 0, todayMessages: 0, todayChars: 0, todayTasks: 0, agentMessages: 0, agentChars: 0, members: [] } };
  const memories = latest?.memories ?? [];
  const customTemplates = latest?.customTemplates ?? [];
  const memberConfigs = latest?.memberConfigs ?? [];
  const traces = latest?.traces ?? [];
  const configOf = useCallback((id: string) => memberConfigs.find((c) => c.memberId === id), [memberConfigs]);
  const roleOf = useCallback((id: string) => configOf(id)?.role ?? memberOf(id)?.role ?? "", [configOf]);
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
    mutationFn: (vars: {
      title: string;
      assigneeId: string;
      detail: string;
      expectedOutput: string;
      priority: Priority;
      dependsOnId: number | null;
    }) => api.dispatchTask(vars),
    onMutate: (vars) => {
      const key = addPending({
        kind: "task",
        text: vars.detail,
        title: vars.title,
        assigneeName: vars.assigneeId === "auto" ? "秘书智能派活" : (memberOf(vars.assigneeId)?.name ?? vars.assigneeId),
      });
      setSheet(null);
      return { key };
    },
    onSuccess: (data, _vars, ctx) => {
      removePending(ctx?.key);
      apply(data);
      setTaskTitle("");
      setTaskDetail("");
      setTaskExpected("");
      setTaskPriority("中");
      setTaskDependsOn("");
    },
    onError: (e, _vars, ctx) => {
      removePending(ctx?.key);
      onError(e);
      setSheet("task");
    },
  });

  const taskAction = useMutation({
    mutationFn: (v: {
      messageId: number;
      action: "report" | "complete" | "advance" | "review" | "reject" | "rollback";
    }) => api.taskAction(v),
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
  const onTaskAdvance = useCallback(
    (messageId: number) => taskMutate({ messageId, action: "advance" }),
    [taskMutate],
  );
  const onTaskReview = useCallback(
    (messageId: number) => taskMutate({ messageId, action: "review" }),
    [taskMutate],
  );
  const onTaskReject = useCallback(
    (messageId: number) => taskMutate({ messageId, action: "reject" }),
    [taskMutate],
  );
  const onTaskRollback = useCallback(
    (messageId: number) => taskMutate({ messageId, action: "rollback" }),
    [taskMutate],
  );
  const onMemberCard = useCallback((memberId: string) => {
    setSelectedMember(memberId);
    setSheetState("member");
  }, []);
  const onTaskHandoff = useCallback((messageId: number) => {
    setHandoffTaskId(messageId);
    setSheetState("handoff");
  }, []);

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

  const setMode = useMutation({
    mutationFn: (mode: DispatchMode) => api.setDispatchMode({ mode }),
    onSuccess: (data) => {
      apply(data);
      setSheet(null);
    },
    onError,
  });
  const handoff = useMutation({
    mutationFn: (v: { messageId: number; toMemberId: string }) => api.handoffTask(v),
    onSuccess: (data) => {
      apply(data);
      setSheet(null);
      setHandoffTaskId(null);
    },
    onError,
  });

  const summary = useMutation({
    mutationFn: () => api.requestSummary({}),
    onSuccess: (data) => { apply(data); setSheet(null); },
    onError,
  });
  const updateConfig = useMutation({
    mutationFn: (v: { memberId: string; role: string; goal: string; skills: string; style: string }) => api.updateMemberConfig(v),
    onSuccess: (data) => { apply(data); setSheet("member"); },
    onError,
  });
  const resetConfig = useMutation({
    mutationFn: (memberId: string) => api.resetMemberConfig({ memberId }),
    onSuccess: apply, onError,
  });
  const applyTemplate = useMutation({
    mutationFn: (v: { templateId: string; topic: string }) => api.applyTemplate(v),
    onSuccess: (data) => { apply(data); setSheet(null); setView("workflow"); },
    onError,
  });
  const setTermination = useMutation({
    mutationFn: (v: { maxRounds: number; discussionRounds: number; parallelLimit: number }) => api.setTermination(v),
    onSuccess: (data) => { apply(data); setSheet(null); },
    onError,
  });
  const exportMut = useMutation({
    mutationFn: () => api.exportData({}),
    onSuccess: (data) => setExported(data),
    onError,
  });
  const addMemory = useMutation({
    mutationFn: (v: { memberId: string; content: string; pinned: boolean }) => api.addMemory(v),
    onSuccess: (data) => { apply(data); setMemContent(""); setMemPinned(false); },
    onError,
  });
  const updateMemory = useMutation({
    mutationFn: (v: { id: number; pinned?: boolean; remove?: boolean }) => api.updateMemory(v),
    onSuccess: apply, onError,
  });
  const distill = useMutation({
    mutationFn: () => api.distillMemory({}),
    onSuccess: apply, onError,
  });
  const parallel = useMutation({
    mutationFn: () => api.advanceReady({}),
    onSuccess: (data) => { apply(data); setView("workflow"); },
    onError,
  });
  const saveTpl = useMutation({
    mutationFn: (name: string) => api.saveCustomTemplate({ name }),
    onSuccess: (data) => { apply(data); setCustomTplName(""); },
    onError,
  });
  const deleteTpl = useMutation({
    mutationFn: (id: number) => api.deleteCustomTemplate({ id }),
    onSuccess: apply, onError,
  });
  const importMut = useMutation({
    mutationFn: (json: string) => api.importData({ json }),
    onSuccess: (data) => { applyFresh(data); setSheet(null); setImportText(""); setConfirmImport(false); setView("chat"); },
    onError,
  });

  const busy =
    parallel.isPending ||
    distill.isPending ||
    applyTemplate.isPending ||
    send.isPending ||
    summary.isPending ||
    dispatch.isPending ||
    taskAction.isPending ||
    setGoal.isPending ||
    handoff.isPending;
  const typingLabel = send.isPending
    ? responderLabel(send.variables ?? "", dispatchMode)
    : dispatch.isPending
      ? `${memberOf(dispatch.variables?.assigneeId ?? "")?.name ?? "成员"} 正在接单…`
      : taskAction.isPending
        ? "负责人正在回贴…"
        : setGoal.isPending
          ? "Muse 秘书pp 正在拆分目标…"
          : handoff.isPending
            ? "接收人正在接单…"
            : summary.isPending
              ? "Muse 秘书pp 正在汇总进度…"
              : applyTemplate.isPending
                ? "秘书正在按模板拆卡…"
                : parallel.isPending
                  ? "秘书正在并行开工…"
                  : distill.isPending
                    ? "秘书正在沉淀团队记忆…"
                    : "";

  const scrollToBottom = useCallback((smooth = true) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    nearBottomRef.current = true;
    setShowJump(false);
    setNewCount(0);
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
        else { setShowJump(true); setNewCount((n) => n + 1); }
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
    if (distance < 160) { setShowJump(false); setNewCount(0); }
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

  useEffect(() => {
    try {
      if (draft) localStorage.setItem("ai-team-draft", draft);
      else localStorage.removeItem("ai-team-draft");
    } catch { /* private mode */ }
  }, [draft]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (sheet) setSheet(null);
        else if (searchOpen) setSearchOpen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA");
      if (e.key === "/" && !typing && !sheet) {
        e.preventDefault();
        openSearch();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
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
        msg.taskExpectedOutput ?? "",
        msg.taskPriority,
        msg.taskStage ?? "",
        memberOf(msg.senderId)?.name ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [messages, query, filter]);
  const searchActive = searchOpen && (query.trim() !== "" || filter !== "all");
  const serverSearch = useQuery({
    queryKey: ["search", query.trim(), filter],
    queryFn: () => api.searchMessages({ query: query.trim(), filter }),
    enabled: searchOpen && query.trim().length >= 1,
    staleTime: 10_000,
  });
  const jumpToMessage = async (id: number) => {
    setView("chat");
    setQuery("");
    setFilter("all");
    setSearchOpen(false);
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      const el = document.getElementById(`msg-${id}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.animate(
          [{ outline: "2px solid var(--accent)", outlineOffset: "4px" }, { outline: "2px solid transparent", outlineOffset: "4px" }],
          { duration: 1600 },
        );
        return;
      }
      if (!state.hasNextPage) break;
      await state.fetchNextPage();
    }
    setError("这条在更早的记录里，没定位到，试试加载更早的消息");
  };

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
    taskAssignee === "auto"
      ? "秘书按任务意图和成员手头负载自动选人：界面→Antigravity、审查→DeepSeek、代码→Codex、方案→Claude、全栈→Trae CN。"
      : taskAssignee === "muse"
      ? "秘书已接入，可以直接调度跟进。"
      : assigneeConn?.status === "logged_in"
        ? "已标记在官方端登录，待秘书确认真接入后直达；现在先由秘书转派记录。"
        : assigneeConn?.status === "no_account"
          ? "你标记了无此账号，这张卡会先由秘书记录，换个成员或先去登录接入。"
          : "还没标记官方登录，这张卡会先由秘书记录并转派；去「登录接入」登好后更容易真接上。";

  const mentionMatch = draft.match(/@([^@\s]*)$/);
  const mentionOptions = mentionMatch
    ? MEMBERS.filter(
        (m) =>
          m.id !== "gao" &&
          (m.name.toLowerCase().includes((mentionMatch[1] ?? "").toLowerCase()) ||
            (mentionMatch[1] ?? "") === ""),
      )
    : [];
  const pickMention = (name: string) => {
    setDraft((d) => d.replace(/@[^@\s]*$/, `@${name} `));
    requestAnimationFrame(() => inputRef.current?.focus());
  };
  const exportChat = async () => {
    const lines = messages.map((msg) => {
      const who = memberOf(msg.senderId)?.name ?? "系统";
      const when = `${dayLabel(msg.createdAt)} ${fmtTime(msg.createdAt)}`;
      if (msg.kind === "task")
        return `[${when}] 任务卡【${msg.taskTitle}】派给 ${msg.taskAssignee}（${msg.taskStage ?? ""}，${msg.taskPriority}优先级）${msg.text ? `\n${msg.text}` : ""}${msg.taskExpectedOutput ? `\n预期产出：${msg.taskExpectedOutput}` : ""}`;
      return `[${when}] ${who}：${msg.text}`;
    });
    if (await copyText(`AI TEAM 团队群聊记录\n当前目标：${goal || "还没定"}\n\n${lines.join("\n")}`)) {
      setCopiedExport(true);
      window.setTimeout(() => setCopiedExport(false), 1800);
    }
  };

  return (
    <div className="mx-auto flex h-dvh w-full max-w-2xl flex-col bg-[var(--bg)] text-[var(--text)]">
      {/* Compact header: members, goal, task and login status in two rows */}
      <header className="pt-safe shrink-0 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--bg)_82%,transparent)] backdrop-blur-xl">
        <div className="flex items-center gap-3 px-4 pt-2.5">
          <button
            type="button"
            aria-label="查看群成员"
            onClick={() => setSheet("members")}
            className="flex shrink-0 -space-x-2.5"
          >
            {MEMBERS.map((m) => (
              <Avatar key={m.id} id={m.id} size={22} presence={presenceOf(m.id)} />
            ))}
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-bold whitespace-nowrap">7人 · <span className="grad-text">秘书在线</span></p>
            <p className="truncate text-[12px] whitespace-nowrap text-[var(--faint)]">
              登录{loggedCount}/5 · 记忆{stats.memoryCount}条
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
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-base font-bold shadow-sm ring-1 ring-[var(--border)]"
          >
            ⋯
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
            aria-label="打开任务看板"
            onClick={() => setSheet("board")}
            className="shrink-0 rounded-full bg-[var(--surface)] px-3.5 py-2 text-[13.5px] font-medium shadow-sm ring-1 ring-[var(--border)]"
          >
            任务 {stats.openTasks} 进行{stats.blockedTasks > 0 ? ` · 阻塞 ${stats.blockedTasks}` : ""}
          </button>
          <button
            type="button"
            aria-label={`切换调度模式，当前${MODE_LABEL[dispatchMode]}`}
            onClick={() => setSheet("mode")}
            className="shrink-0 rounded-full bg-[var(--surface)] px-3.5 py-2 text-[13.5px] font-medium shadow-sm ring-1 ring-[var(--border)]"
          >
            {MODE_LABEL[dispatchMode]}
          </button>
        </div>

        <nav aria-label="工作台视图" className="px-4 pb-3">
          <div className="flex gap-1 rounded-full bg-[var(--surface-2)] p-1 ring-1 ring-[var(--border)]">
            {VIEWS.map((v) => (
              <button key={v.id} type="button" aria-label={`切换到${v.label}视图`} aria-pressed={view === v.id}
                onClick={() => setView(v.id)}
                className={`flex-1 rounded-full py-2 text-[13.5px] font-semibold whitespace-nowrap ${view === v.id ? "grad-bg pop-shadow text-white" : "text-[var(--dim)]"}`}>
                <span aria-hidden className="mr-0.5">{v.icon}</span>{v.label}{v.id === "trace" && traces.length ? ` ${traces.length}` : ""}
              </button>
            ))}
          </div>
        </nav>

        {searchOpen && view === "chat" && (
          <div className="border-t border-[var(--border)] px-4 py-3">
            <div className="flex items-center gap-2">
              <input
                ref={searchRef}
                aria-label="搜索消息"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜消息、任务标题、成员名…"
                {...FIELDS.searchMessages.query}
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
            {query.trim() && (
              <div className="mt-3 max-h-56 overflow-y-auto rounded-2xl bg-[var(--surface)] ring-1 ring-[var(--border)]">
                {serverSearch.isPending && (
                  <p className="px-4 py-3 text-sm text-[var(--faint)]">在全部记录里搜索中…</p>
                )}
                {serverSearch.error && (
                  <p className="px-4 py-3 text-sm text-[var(--danger)]">全库搜索失败，下面的已加载结果仍可用。</p>
                )}
                {serverSearch.data && serverSearch.data.results.length === 0 && (
                  <p className="px-4 py-3 text-sm text-[var(--faint)]">全部记录里也没找到「{query.trim()}」。</p>
                )}
                {serverSearch.data && serverSearch.data.results.length > 0 && (
                  <>
                    <p className="px-4 pt-3 text-[12.5px] font-semibold text-[var(--faint)]">
                      全部记录找到 {serverSearch.data.total} 条，点一条定位到群里
                    </p>
                    <ul className="divide-y divide-[var(--border)]">
                      {serverSearch.data.results.map((r) => (
                        <li key={r.id}>
                          <button
                            type="button"
                            aria-label={`定位到消息：${(r.taskTitle ?? r.text).slice(0, 30)}`}
                            onClick={() => jumpToMessage(r.id)}
                            className="w-full px-4 py-2.5 text-left"
                          >
                            <span className="block text-[12.5px] text-[var(--faint)]">
                              {memberOf(r.senderId)?.name ?? "系统"} · {dayLabel(r.createdAt)} {fmtTime(r.createdAt)}
                              {r.kind === "task" ? ` · 任务卡 ${r.taskStage ?? ""}` : ""}
                            </span>
                            <span className="mt-0.5 line-clamp-2 text-[14.5px] leading-snug">
                              {r.kind === "task" ? `【${r.taskTitle}】${r.text}` : r.text}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </header>

      {view !== "chat" && (
        <WorkbenchPanel
          view={view} goal={goal} messages={messages} stats={stats} traces={traces}
          traceFilter={traceFilter} setTraceFilter={setTraceFilter}
          presenceOf={presenceOf} roleOf={roleOf} loggedCount={loggedCount}
          hasMore={!!state.hasNextPage}
          onJump={jumpToMessage}
          onGoal={() => { setGoalDraft(goal); setSheet("goal"); }}
          onTemplates={() => { setTemplateTopic(goal); setSheet("templates"); }}
          onTask={() => setSheet("task")}
          onLogin={() => setSheet("login")}
          onSummary={() => summary.mutate()} summaryBusy={summary.isPending}
          onMember={onMemberCard}
          memories={memories}
          onMemory={() => setSheet("memory")}
          onParallel={() => parallel.mutate()} parallelBusy={parallel.isPending}
        />
      )}

      {/* Messages */}
      <div className={`relative min-h-0 flex-1 ${view === "chat" ? "" : "hidden"}`}>
        <div ref={scrollRef} onScroll={onScroll} role="log" aria-label="群聊消息" className="h-full overflow-y-auto px-4 py-4">
          {state.isPending && (
            <div aria-label="正在进群" className="flex flex-col gap-4 py-4">
              {[0, 1, 2].map((i) => (
                <div key={i} className={`flex gap-2.5 ${i === 1 ? "flex-row-reverse" : ""}`}>
                  <span className="skeleton h-10 w-10 shrink-0 rounded-full" aria-hidden />
                  <span className={`skeleton h-16 rounded-3xl ${i === 1 ? "w-1/2" : "w-2/3"}`} aria-hidden />
                </div>
              ))}
              <p className="text-center text-sm text-[var(--faint)]">正在进群…</p>
            </div>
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
              <p className="mt-4 text-[17px] font-bold">三步上手这个工作台</p>
              <ol className="mx-auto mt-3 flex max-w-xs flex-col gap-2 text-left text-sm leading-relaxed text-[var(--dim)]">
                <li className="rounded-2xl bg-[var(--surface)] px-4 py-2.5 ring-1 ring-[var(--border)]"><b className="text-[var(--text)]">1 定目标</b>　秘书自动拆成方案→实现→审查→验收四张卡</li>
                <li className="rounded-2xl bg-[var(--surface)] px-4 py-2.5 ring-1 ring-[var(--border)]"><b className="text-[var(--text)]">2 套模板或派卡</b>　做网站/写代码/做建模一键拆卡，不用手搭画布</li>
                <li className="rounded-2xl bg-[var(--surface)] px-4 py-2.5 ring-1 ring-[var(--border)]"><b className="text-[var(--text)]">3 看工作流推进</b>　点节点定位任务，送审过审批门再完成</li>
              </ol>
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
                  onClick={() => { setTemplateTopic(goal); setSheet("templates"); }}
                  className="rounded-full bg-[var(--surface)] px-5 py-2.5 font-semibold shadow-sm ring-1 ring-[var(--border)]"
                >
                  套模板拆卡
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
                <div key={msg.id} id={`msg-${msg.id}`} className="msg-in flex scroll-mt-4 flex-col gap-4 rounded-3xl">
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
                    onAdvance={onTaskAdvance}
                    onReview={onTaskReview}
                    onReject={onTaskReject}
                    onRollback={onTaskRollback}
                    onHandoff={onTaskHandoff}
                    onMember={onMemberCard}
                    roleLabel={roleOf(msg.senderId)}
                  />
                </div>
              );
            })}

            {!searchActive &&
              pending.map((item) => <PendingRow key={item.key} item={item} />)}

            {busy && typingLabel && (
              <div aria-live="polite" className="flex items-center gap-2.5 pl-1 text-[14px] text-[var(--faint)]">
                <span className="flex gap-1" aria-hidden>
                  <span className="h-1.5 w-1.5 motion-safe:animate-bounce rounded-full bg-[var(--faint)]" />
                  <span className="h-1.5 w-1.5 motion-safe:animate-bounce rounded-full bg-[var(--faint)] [animation-delay:120ms]" />
                  <span className="h-1.5 w-1.5 motion-safe:animate-bounce rounded-full bg-[var(--faint)] [animation-delay:240ms]" />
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
            ↓ {newCount > 0 ? `${newCount} 条新消息` : "最新消息"}
          </button>
        )}
      </div>

      {/* Composer */}
      <footer className={`pb-safe shrink-0 border-t border-[var(--border)] bg-[color-mix(in_srgb,var(--bg)_85%,transparent)] px-3 pt-2 backdrop-blur-xl ${view === "chat" ? "" : "hidden"}`}>
        <div className="grid grid-cols-6 gap-1.5 pb-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setError("");
              send.mutate("@全员报数");
            }}
            aria-label="@全员报数"
            className="truncate rounded-full bg-[var(--surface)] px-1 py-2 text-[12.5px] font-medium shadow-sm ring-1 ring-[var(--border)] disabled:opacity-50"
          >
            报数
          </button>
          <button
            type="button"
            disabled={busy}
            aria-label="发任务卡"
            onClick={() => setSheet("task")}
            className="truncate rounded-full bg-[var(--surface)] px-1 py-2 text-[12.5px] font-medium shadow-sm ring-1 ring-[var(--border)] disabled:opacity-50"
          >
            任务卡
          </button>
          <button
            type="button"
            disabled={busy}
            aria-label="打开任务模板库"
            onClick={() => { setTemplateTopic(goal); setSheet("templates"); }}
            className="truncate rounded-full bg-[var(--surface)] px-1 py-2 text-[12.5px] font-medium shadow-sm ring-1 ring-[var(--border)] disabled:opacity-50"
          >
            模板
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
            disabled={busy}
            aria-label={`团队记忆，共 ${stats.memoryCount} 条`}
            onClick={() => setSheet("memory")}
            className="truncate rounded-full bg-[var(--surface)] px-1 py-2 text-[12.5px] font-medium shadow-sm ring-1 ring-[var(--border)] disabled:opacity-50"
          >
            记忆 {stats.memoryCount}
          </button>
          <button
            type="button"
            aria-label={`登录接入，已标记 ${loggedCount}/5`}
            onClick={() => setSheet("login")}
            className={`truncate rounded-full px-0.5 py-2 text-[12px] font-semibold whitespace-nowrap shadow-sm ${
              loggedCount < 5
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "bg-[var(--surface)] ring-1 ring-[var(--border)]"
            }`}
          >
            登录{loggedCount}/5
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
        {mentionOptions.length > 0 && (
          <div aria-label="选择要 @ 的成员" className="mb-2 flex flex-wrap gap-2">
            <button
              type="button"
              aria-label="点名全员"
              onClick={() => pickMention("全员")}
              className="rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-sm font-semibold text-[var(--on-accent)]"
            >
              @全员
            </button>
            {mentionOptions.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-label={`点名 ${m.name}`}
                onClick={() => pickMention(m.name)}
                className="flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3 py-1.5 text-sm font-medium shadow-sm ring-1 ring-[var(--border)]"
              >
                <Avatar id={m.id} size={20} presence={presenceOf(m.id)} showDot={false} />
                @{m.name}
              </button>
            ))}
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
            className="grad-bg pop-shadow h-12 shrink-0 rounded-full px-6 text-[16px] font-semibold text-white disabled:opacity-40 disabled:shadow-none"
          >
            发送
          </button>
        </form>
      </footer>

      {view !== "chat" && (
        <div className="pb-safe flex shrink-0 gap-2 border-t border-[var(--border)] bg-[var(--bg)] px-3 pt-2 pb-2">
          <button type="button" onClick={() => setView("chat")} className="flex-1 rounded-full bg-[var(--accent)] py-2.5 font-semibold text-[var(--on-accent)]">回群聊派活</button>
          <button type="button" onClick={() => { setTemplateTopic(goal); setSheet("templates"); }} className="flex-1 rounded-full bg-[var(--surface)] py-2.5 font-semibold shadow-sm ring-1 ring-[var(--border)]">一键模板拆卡</button>
          <button type="button" aria-label={`登录接入，已标记 ${loggedCount}/5`} onClick={() => setSheet("login")} className="flex-1 rounded-full bg-[var(--surface)] py-2.5 font-semibold shadow-sm ring-1 ring-[var(--border)]">登录 {loggedCount}/5</button>
        </div>
      )}

      {/* Sheets */}
      {sheet && (
        <div className="fade-in fixed inset-0 z-20 flex items-end justify-center bg-black/45 backdrop-blur-[2px]" role="dialog" aria-modal="true">
          <button type="button" aria-label="关闭面板" className="absolute inset-0" onClick={() => setSheet(null)} />
          <div className="sheet-in pb-safe relative max-h-[88dvh] w-full max-w-2xl overflow-y-auto rounded-t-[28px] bg-[var(--surface)] px-5 pt-4 pb-5 text-[var(--text)] shadow-xl ring-1 ring-[var(--border)]">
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
                      <button
                        type="button"
                        aria-label={`查看 ${m.name} 的成员卡片`}
                        onClick={() => onMemberCard(m.id)}
                        className="shrink-0"
                      >
                        <Avatar id={m.id} size={44} presence={presenceOf(m.id)} />
                      </button>
                      <button
                        type="button"
                        aria-label={`查看 ${m.name} 资料`}
                        onClick={() => onMemberCard(m.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="font-semibold">{m.name}</p>
                        <p className="text-sm text-[var(--faint)]">
                          {roleOf(m.id)}{configOf(m.id)?.customized ? "（已自定义）" : ""} ·{" "}
                          {m.id === "gao"
                            ? "群主"
                            : m.id === "muse"
                              ? "已接入"
                              : STATUS_LABEL[connOf(m.id)?.status ?? "not_started"]}
                        </p>
                      </button>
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
                    expectedOutput: taskExpected.trim(),
                    priority: taskPriority,
                    dependsOnId: taskDependsOn ? Number(taskDependsOn) : null,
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
                  <button
                    type="button"
                    aria-label="秘书智能派活，自动选人"
                    aria-pressed={taskAssignee === "auto"}
                    onClick={() => setTaskAssignee("auto")}
                    className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${taskAssignee === "auto" ? "grad-bg pop-shadow text-white" : "bg-[var(--accent-soft)] text-[var(--accent)]"}`}
                  >
                    ✦ 智能派活
                  </button>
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
                  rows={2}
                  className="mt-1.5 w-full rounded-2xl bg-[var(--surface-2)] px-4 py-3 text-[16px] outline-none placeholder:text-[var(--faint)]"
                />
                <label className="mt-4 block text-sm font-medium" htmlFor="task-expected">
                  预期产出（可不填）
                </label>
                <input
                  id="task-expected"
                  value={taskExpected}
                  onChange={(e) => setTaskExpected(e.target.value)}
                  placeholder="做到什么样算交差，比如：一页方案 + 验收清单"
                  {...FIELDS.dispatchTask.expectedOutput}
                  className="mt-1.5 h-12 w-full rounded-2xl bg-[var(--surface-2)] px-4 text-[16px] outline-none placeholder:text-[var(--faint)]"
                />
                <p className="mt-4 text-sm font-medium">优先级</p>
                <div className="mt-2 flex gap-2">
                  {(["高", "中", "低"] as Priority[]).map((pr) => (
                    <button
                      key={pr}
                      type="button"
                      aria-label={`优先级${pr}`}
                      aria-pressed={taskPriority === pr}
                      onClick={() => setTaskPriority(pr)}
                      className={`flex-1 rounded-full py-2 text-sm font-semibold ${
                        taskPriority === pr
                          ? pr === "高"
                            ? "bg-[var(--danger)] text-white"
                            : "bg-[var(--accent)] text-[var(--on-accent)]"
                          : "bg-[var(--surface-3)]"
                      }`}
                    >
                      {pr}优先级
                    </button>
                  ))}
                </div>
                <label className="mt-4 block text-sm font-medium" htmlFor="task-depends">依赖前置任务（可不选，不选就能并行开工）</label>
                <select
                  id="task-depends"
                  aria-label="依赖前置任务"
                  value={taskDependsOn}
                  onChange={(e) => setTaskDependsOn(e.target.value)}
                  className="mt-1.5 h-12 w-full rounded-2xl bg-[var(--surface-2)] px-4 text-[15px] outline-none"
                >
                  <option value="">无依赖 · 可立即并行开工</option>
                  {messages.filter((m) => m.kind === "task" && m.taskStatus !== "已完成").slice(-20).reverse().map((m) => (
                    <option key={m.id} value={m.id}>等【{m.taskTitle}】完成后再开工（{m.taskStage ?? ""}）</option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={dispatch.isPending || !taskTitle.trim()}
                  className="grad-bg pop-shadow mt-4 h-12 w-full rounded-full text-[16px] font-semibold text-white disabled:opacity-40 disabled:shadow-none"
                >
                  {dispatch.isPending ? "派发中…" : taskAssignee === "auto" ? "✦ 智能派发到群里" : "派发到群里"}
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
                  定下来之后，秘书会自动拆成方案→实现→审查→验收四张 SOP 任务卡分别派给成员，后面的派活也会围绕它。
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

            {sheet === "mode" && (
              <>
                <h2 className="pr-10 text-lg font-bold">调度模式</h2>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  决定没 @ 任何人时谁来回复。@成员、@全员报数不受影响。
                </p>
                <div className="mt-3 flex flex-col gap-2">
                  {MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      aria-label={`调度模式：${m.label}`}
                      aria-pressed={dispatchMode === m.id}
                      disabled={setMode.isPending}
                      onClick={() => setMode.mutate(m.id)}
                      className={`rounded-2xl px-4 py-3.5 text-left ring-1 disabled:opacity-50 ${
                        dispatchMode === m.id
                          ? "bg-[var(--accent-soft)] ring-[var(--accent)]"
                          : "bg-[var(--surface-2)] ring-[var(--border)]"
                      }`}
                    >
                      <span className="flex items-center justify-between font-semibold">
                        {m.label}
                        {dispatchMode === m.id && (
                          <span className="text-sm text-[var(--accent)]">当前</span>
                        )}
                      </span>
                      <span className="mt-0.5 block text-sm text-[var(--dim)]">{m.desc}</span>
                    </button>
                  ))}
                </div>
                <button type="button" onClick={() => { setTermMax(latest?.maxRounds ?? 6); setTermRounds(latest?.discussionRounds ?? 1); setTermParallel(latest?.parallelLimit ?? 3); setSheet("termination"); }}
                  className="mt-3 w-full rounded-2xl bg-[var(--surface-2)] px-4 py-3.5 text-left ring-1 ring-[var(--border)]">
                  <span className="font-semibold">终止条件</span>
                  <span className="mt-0.5 block text-sm text-[var(--dim)]">单次最多 {latest?.maxRounds ?? 6} 条回复 · 全员讨论 {latest?.discussionRounds ?? 1} 轮，点这里调整</span>
                </button>
                {error && (
                  <p role="alert" className="mt-2 text-[13px] text-[var(--danger)]">
                    {error}
                  </p>
                )}
              </>
            )}

            {sheet === "member" &&
              (() => {
                const m = memberOf(selectedMember);
                if (!m) return null;
                const conn = connOf(m.id);
                return (
                  <>
                    <div className="flex items-center gap-3 pr-10">
                      <Avatar id={m.id} size={56} presence={presenceOf(m.id)} />
                      <div className="min-w-0">
                        <h2 className="text-lg font-bold">{m.name}</h2>
                        <p className="text-sm text-[var(--faint)]">
                          {roleOf(m.id)} ·{" "}
                          {m.id === "gao"
                            ? "群主"
                            : m.id === "muse"
                              ? "已接入"
                              : STATUS_LABEL[conn?.status ?? "not_started"]}
                        </p>
                      </div>
                    </div>
                    <dl className="mt-4 flex flex-col gap-3 text-[15px] leading-relaxed">
                      <div className="rounded-2xl bg-[var(--surface-2)] px-4 py-3">
                        <dt className="text-[13px] font-semibold text-[var(--faint)]">目标</dt>
                        <dd className="mt-0.5">{configOf(m.id)?.goal ?? m.goal}</dd>
                      </div>
                      <div className="rounded-2xl bg-[var(--surface-2)] px-4 py-3">
                        <dt className="text-[13px] font-semibold text-[var(--faint)]">擅长领域</dt>
                        <dd className="mt-0.5">{configOf(m.id)?.skills ?? m.skills}</dd>
                      </div>
                      {m.id !== "gao" && (() => {
                        const row = stats.byAssignee.find((r) => r.name === m.name);
                        return row ? (
                          <div className="rounded-2xl bg-[var(--surface-2)] px-4 py-3">
                            <dt className="text-[13px] font-semibold text-[var(--faint)]">任务情况</dt>
                            <dd className="mt-0.5">进行中 {row.open} 张 · 已完成 {row.done} 张</dd>
                          </div>
                        ) : null;
                      })()}
                      {configOf(m.id)?.style && (
                        <div className="rounded-2xl bg-[var(--surface-2)] px-4 py-3">
                          <dt className="text-[13px] font-semibold text-[var(--faint)]">发言风格</dt>
                          <dd className="mt-0.5">{configOf(m.id)?.style}</dd>
                        </div>
                      )}
                      {conn?.accountLabel && (
                        <div className="rounded-2xl bg-[var(--surface-2)] px-4 py-3">
                          <dt className="text-[13px] font-semibold text-[var(--faint)]">账号备注</dt>
                          <dd className="mt-0.5 break-all">{conn.accountLabel}</dd>
                        </div>
                      )}
                    </dl>
                    {m.id !== "gao" && memories.filter((mem) => mem.memberId === m.id || mem.memberId === "shared").length > 0 && (
                      <div className="mt-3 rounded-2xl bg-[var(--surface-2)] px-4 py-3">
                        <p className="text-[13px] font-semibold text-[var(--faint)]">他遵守的记忆（共享 + 个人）</p>
                        <ul className="mt-1.5 flex flex-col gap-1 text-[14px] leading-relaxed">
                          {memories.filter((mem) => mem.memberId === m.id || mem.memberId === "shared").slice(0, 5).map((mem) => (
                            <li key={mem.id} className="break-words">{mem.pinned ? "📌 " : "· "}{mem.content}</li>
                          ))}
                        </ul>
                        <button type="button" aria-label="打开团队记忆" onClick={() => setSheet("memory")} className="mt-2 text-sm font-semibold text-[var(--accent)]">管理团队记忆 →</button>
                      </div>
                    )}
                    {m.id !== "gao" && (
                      <button type="button" aria-label={`配置 ${m.name} 的角色和风格`}
                        onClick={() => { const c = configOf(m.id); setEditRole(c?.role ?? m.role); setEditGoal(c?.goal ?? m.goal); setEditSkills(c?.skills ?? m.skills); setEditStyle(c?.style ?? ""); setError(""); setSheet("editMember"); }}
                        className="mt-4 h-12 w-full rounded-full bg-[var(--accent-soft)] font-semibold text-[var(--accent)]">
                        配置角色 / 目标 / 发言风格
                      </button>
                    )}
                    {m.id !== "gao" && (
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          aria-label={`点名 ${m.name}`}
                          onClick={() => mention(m.name)}
                          className="h-12 flex-1 rounded-full bg-[var(--surface-3)] font-semibold"
                        >
                          @他说话
                        </button>
                        <button
                          type="button"
                          aria-label={`派任务给 ${m.name}`}
                          onClick={() => {
                            setTaskAssignee(m.id);
                            setSheet("task");
                          }}
                          className="h-12 flex-1 rounded-full bg-[var(--accent)] font-semibold text-[var(--on-accent)]"
                        >
                          派任务给他
                        </button>
                        {LOGIN_INFO[m.id] && (conn?.status ?? "not_started") === "not_started" && (
                          <button
                            type="button"
                            aria-label={`去登录 ${m.name}`}
                            onClick={() => setSheet("login")}
                            className="h-12 flex-1 rounded-full bg-[var(--surface-3)] font-semibold"
                          >
                            去登录
                          </button>
                        )}
                      </div>
                    )}
                  </>
                );
              })()}

            {sheet === "handoff" &&
              (() => {
                const task = messages.find((msg) => msg.id === handoffTaskId);
                return (
                  <>
                    <h2 className="pr-10 text-lg font-bold">交接任务</h2>
                    <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
                      {task
                        ? `把【${task.taskTitle ?? ""}】从 ${task.taskAssignee ?? ""} 交给谁？交接会记在群里，接收人会接单回复。`
                        : "这张任务卡找不到了，关掉面板再试。"}
                    </p>
                    {error && (
                      <p role="alert" className="mt-2 text-[13px] text-[var(--danger)]">
                        {error}
                      </p>
                    )}
                    <ul className="mt-2 divide-y divide-[var(--border)]">
                      {MEMBERS.filter(
                        (m) => m.id !== "gao" && m.name !== task?.taskAssignee,
                      ).map((m) => (
                        <li key={m.id}>
                          <button
                            type="button"
                            aria-label={`交接给 ${m.name}`}
                            disabled={handoff.isPending || !task}
                            onClick={() =>
                              task && handoff.mutate({ messageId: task.id, toMemberId: m.id })
                            }
                            className="flex w-full items-center gap-3 py-3 text-left disabled:opacity-50"
                          >
                            <Avatar id={m.id} size={40} presence={presenceOf(m.id)} />
                            <span className="min-w-0 flex-1">
                              <span className="block font-semibold">{m.name}</span>
                              <span className="block truncate text-sm text-[var(--faint)]">
                                {m.role} · {m.skills}
                              </span>
                            </span>
                            <span className="shrink-0 font-medium text-[var(--accent)]">
                              {handoff.isPending ? "交接中…" : "交给他"}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                );
              })()}

            {sheet === "board" && (
              <>
                <h2 className="pr-10 text-lg font-bold">任务看板</h2>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  共 {stats.tasks} 张任务卡 · 进行中 {stats.openTasks} · 已完成 {stats.doneTasks}
                  {goal ? ` · 当前目标：${goal}` : " · 还没定当前目标"}
                </p>
                <div className="mt-4 grid grid-cols-4 gap-2">
                  {stats.byStage.map((row) => (
                    <button
                      key={row.stage}
                      type="button"
                      aria-label={`查看${row.stage}的任务卡`}
                      onClick={() => {
                        setSheet(null);
                        openSearch(row.stage === "已完成" ? "done" : "open");
                        setQuery(row.stage);
                      }}
                      className={`rounded-2xl px-2 py-3 text-center ring-1 ring-[var(--border)] ${
                        row.stage === "已完成" ? "bg-[var(--success-soft)]" : row.stage === "审查中" ? "bg-[var(--warn-soft)]" : "bg-[var(--surface-2)]"
                      }`}
                    >
                      <span className="block text-xl font-bold">{row.count}</span>
                      <span className="mt-0.5 block text-[12.5px] text-[var(--dim)]">{row.stage}</span>
                    </button>
                  ))}
                </div>
                <h3 className="mt-5 font-semibold">成员手头任务</h3>
                <ul className="mt-2 flex flex-col gap-2.5">
                  {stats.byAssignee.map((row) => {
                    const member = MEMBERS.find((m) => m.name === row.name);
                    const max = Math.max(1, ...stats.byAssignee.map((r) => r.open));
                    return (
                      <li key={row.name} className="flex items-center gap-3">
                        {member && <Avatar id={member.id} size={30} presence={presenceOf(member.id)} />}
                        <span className="w-24 shrink-0 truncate text-sm font-medium">{row.name}</span>
                        <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--surface-3)]" aria-hidden>
                          <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${(row.open / max) * 100}%` }} />
                        </span>
                        <span className="shrink-0 text-[13px] text-[var(--faint)]">
                          进行 {row.open} · 完成 {row.done}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-5 flex gap-2">
                  <button
                    type="button"
                    disabled={summary.isPending}
                    onClick={() => summary.mutate()}
                    className="h-12 flex-1 rounded-full bg-[var(--accent)] font-semibold text-[var(--on-accent)] disabled:opacity-50"
                  >
                    {summary.isPending ? "秘书汇总中…" : "让秘书汇总进度"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheet("task")}
                    className="h-12 flex-1 rounded-full bg-[var(--surface-3)] font-semibold"
                  >
                    发任务卡
                  </button>
                </div>
              </>
            )}

            {sheet === "templates" && (
              <>
                <h2 className="pr-10 text-lg font-bold">任务模板库 · 一键拆卡</h2>
                <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">不用手搭画布：写主题、点模板，秘书立刻拆成 4 张卡派给对应成员，在「工作流」视图里推进。</p>
                <label className="mt-4 block text-sm font-medium" htmlFor="template-topic">主题（不填就用当前目标）</label>
                <input id="template-topic" aria-label="模板主题" value={templateTopic} onChange={(e) => setTemplateTopic(e.target.value)}
                  placeholder={goal || "比如：学校建模还原到 7 分"} {...FIELDS.applyTemplate.topic}
                  className="mt-1.5 h-12 w-full rounded-2xl bg-[var(--surface-2)] px-4 text-[16px] outline-none placeholder:text-[var(--faint)]" />
                {error && <p role="alert" className="mt-2 text-[13px] text-[var(--danger)]">{error}</p>}
                {customTemplates.length > 0 && (
                  <>
                    <h3 className="mt-5 font-semibold">我的模板</h3>
                    <div className="mt-2 flex flex-col gap-2">
                      {customTemplates.map((t) => (
                        <div key={t.id} className="flex items-center gap-2 rounded-2xl bg-[var(--accent-soft)] px-4 py-3 ring-1 ring-[var(--border)]">
                          <button type="button" aria-label={`套用我的模板：${t.name}`} disabled={applyTemplate.isPending}
                            onClick={() => { setError(""); applyTemplate.mutate({ templateId: `custom:${t.id}`, topic: templateTopic.trim() }); }}
                            className="min-w-0 flex-1 text-left disabled:opacity-50">
                            <span className="block font-bold">★ {t.name} <span className="text-[12px] font-medium text-[var(--faint)]">{t.cardCount} 张卡</span></span>
                            <span className="mt-0.5 block truncate text-[13px] text-[var(--dim)]">{t.description}</span>
                          </button>
                          <button type="button" aria-label={`删除我的模板：${t.name}`} disabled={deleteTpl.isPending}
                            onClick={() => deleteTpl.mutate(t.id)}
                            className="shrink-0 rounded-full bg-[var(--surface)] px-3 py-1.5 text-sm font-medium text-[var(--danger)]">删除</button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
                <h3 className="mt-5 font-semibold">内置模板 · {TEMPLATES_UI.length} 个</h3>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {TEMPLATES_UI.map((t) => (
                    <button key={t.id} type="button" aria-label={`套用模板：${t.name}`} disabled={applyTemplate.isPending}
                      onClick={() => { setError(""); applyTemplate.mutate({ templateId: t.id, topic: templateTopic.trim() }); }}
                      className="rounded-2xl bg-[var(--surface-2)] px-4 py-3.5 text-left ring-1 ring-[var(--border)] disabled:opacity-50">
                      <span className="flex items-center gap-2 font-bold"><span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[13px] text-[var(--accent)]">{t.icon}</span>{t.name}</span>
                      <span className="mt-1.5 block text-[13px] text-[var(--dim)]">{t.desc}</span>
                      <span className="mt-1 block text-[13px] font-semibold text-[var(--accent)]">{applyTemplate.isPending ? "拆卡中…" : "一键拆卡 →"}</span>
                    </button>
                  ))}
                </div>
                <h3 className="mt-6 font-semibold">把当前任务存为我的模板</h3>
                <p className="mt-1 text-[13.5px] text-[var(--dim)]">取最近 8 张任务卡的分工和顺序存下来，下次一键按同样套路拆卡（卡间自动带依赖链）。</p>
                <div className="mt-2.5 flex gap-2">
                  <input aria-label="自定义模板名称" value={customTplName} onChange={(e) => setCustomTplName(e.target.value)}
                    placeholder="模板名，比如：我的建模套路" {...FIELDS.saveCustomTemplate.name}
                    className="h-12 min-w-0 flex-1 rounded-2xl bg-[var(--surface-2)] px-4 text-[16px] outline-none placeholder:text-[var(--faint)]" />
                  <button type="button" aria-label="保存当前任务为模板" disabled={saveTpl.isPending || !customTplName.trim()}
                    onClick={() => { setError(""); saveTpl.mutate(customTplName.trim()); }}
                    className="h-12 shrink-0 rounded-full bg-[var(--accent)] px-5 font-semibold text-[var(--on-accent)] disabled:opacity-40">
                    {saveTpl.isPending ? "保存中…" : "存模板"}
                  </button>
                </div>
              </>
            )}

            {sheet === "termination" && (
              <>
                <h2 className="pr-10 text-lg font-bold">终止条件</h2>
                <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">防止全员讨论无限刷屏：到上限自动停。当前生效：单次最多 {latest?.maxRounds ?? 6} 条 · 讨论 {latest?.discussionRounds ?? 1} 轮。</p>
                <p className="mt-5 text-sm font-medium">单次最多回复条数（1–18）</p>
                <div className="mt-2 flex items-center gap-3">
                  <button type="button" aria-label="减少单次回复上限" onClick={() => setTermMax((n) => Math.max(1, n - 1))} className="h-11 w-11 rounded-full bg-[var(--surface-3)] text-xl font-bold">−</button>
                  <span className="min-w-16 text-center text-2xl font-bold" aria-live="polite">{termMax} 条</span>
                  <button type="button" aria-label="增加单次回复上限" onClick={() => setTermMax((n) => Math.min(18, n + 1))} className="h-11 w-11 rounded-full bg-[var(--surface-3)] text-xl font-bold">+</button>
                  <span className="text-[13px] text-[var(--faint)]">@全员是 6 条，讨论 2 轮最多 12 条</span>
                </div>
                <p className="mt-5 text-sm font-medium">并行开工上限（1–8 张）</p>
                <div className="mt-2 flex items-center gap-3">
                  <button type="button" aria-label="减少并行开工上限" onClick={() => setTermParallel((n) => Math.max(1, n - 1))} className="h-11 w-11 rounded-full bg-[var(--surface-3)] text-xl font-bold">−</button>
                  <span className="min-w-16 text-center text-2xl font-bold" aria-live="polite">{termParallel} 张</span>
                  <button type="button" aria-label="增加并行开工上限" onClick={() => setTermParallel((n) => Math.min(8, n + 1))} className="h-11 w-11 rounded-full bg-[var(--surface-3)] text-xl font-bold">+</button>
                  <span className="text-[13px] text-[var(--faint)]">工作流里「并行开工」一次最多启动这么多张</span>
                </div>
                <p className="mt-5 text-sm font-medium">全员讨论轮数（1–3）</p>
                <div className="mt-2 flex gap-2">
                  {[1, 2, 3].map((n) => (
                    <button key={n} type="button" aria-label={`讨论 ${n} 轮`} aria-pressed={termRounds === n} onClick={() => setTermRounds(n)}
                      className={`flex-1 rounded-full py-2.5 font-semibold ${termRounds === n ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface-3)]"}`}>{n} 轮</button>
                  ))}
                </div>
                {error && <p role="alert" className="mt-3 text-[13px] text-[var(--danger)]">{error}</p>}
                <button type="button" disabled={setTermination.isPending}
                  onClick={() => { setError(""); setTermination.mutate({ maxRounds: termMax, discussionRounds: termRounds, parallelLimit: termParallel }); }}
                  className="mt-5 h-12 w-full rounded-full bg-[var(--accent)] text-[16px] font-semibold text-[var(--on-accent)] disabled:opacity-50">
                  {setTermination.isPending ? "保存中…" : "保存终止条件"}
                </button>
              </>
            )}

            {sheet === "export" && (
              <>
                <h2 className="pr-10 text-lg font-bold">导出 / 导入</h2>
                <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">JSON 可再导入恢复（消息、目标、成员配置）；Markdown 报告可发给别人看。登录状态不导出、导入时保留。</p>
                {error && <p role="alert" className="mt-2 text-[13px] text-[var(--danger)]">{error}</p>}
                <button type="button" disabled={exportMut.isPending} onClick={() => { setError(""); exportMut.mutate(); }}
                  className="mt-4 h-12 w-full rounded-full bg-[var(--accent)] font-semibold text-[var(--on-accent)] disabled:opacity-50">
                  {exportMut.isPending ? "生成中…" : exported ? "重新生成导出" : "生成导出（JSON + Markdown 报告）"}
                </button>
                {exported && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button type="button" aria-label="下载 JSON 备份" onClick={() => downloadText("ai-team-backup.json", exported.json, "application/json")} className="rounded-full bg-[var(--surface-3)] py-2.5 font-semibold">下载 JSON</button>
                    <button type="button" aria-label="下载 Markdown 报告" onClick={() => downloadText("ai-team-report.md", exported.markdown, "text/markdown")} className="rounded-full bg-[var(--surface-3)] py-2.5 font-semibold">下载报告 .md</button>
                    <button type="button" aria-label="复制 JSON 备份" onClick={async () => { if (await copyText(exported.json)) { setCopiedExport(true); window.setTimeout(() => setCopiedExport(false), 1800); } }} className="rounded-full bg-[var(--surface-3)] py-2.5 font-semibold">{copiedExport ? "已复制" : "复制 JSON"}</button>
                    <button type="button" aria-label="复制 Markdown 报告" onClick={async () => { if (await copyText(exported.markdown)) { setCopiedExport(true); window.setTimeout(() => setCopiedExport(false), 1800); } }} className="rounded-full bg-[var(--surface-3)] py-2.5 font-semibold">复制报告</button>
                  </div>
                )}
                <h3 className="mt-6 font-semibold">导入恢复</h3>
                <p className="mt-1 text-[13.5px] text-[var(--dim)]">粘贴之前导出的 JSON，或选文件。导入会替换当前消息、目标和成员配置。</p>
                <input type="file" accept=".json,application/json" aria-label="选择要导入的 JSON 文件"
                  onChange={async (e) => { const f = e.target.files?.[0]; if (f) setImportText(await f.text()); }}
                  className="mt-2.5 w-full text-sm" />
                <textarea aria-label="粘贴要导入的 JSON" value={importText} onChange={(e) => { setImportText(e.target.value); setConfirmImport(false); }}
                  placeholder="把导出的 JSON 粘贴到这里…" rows={4} {...FIELDS.importData.json}
                  className="mt-2 w-full rounded-2xl bg-[var(--surface-2)] px-4 py-3 text-[14px] outline-none placeholder:text-[var(--faint)]" />
                {!confirmImport ? (
                  <button type="button" disabled={!importText.trim()} onClick={() => setConfirmImport(true)}
                    className="mt-3 h-12 w-full rounded-full bg-[var(--surface-3)] font-semibold disabled:opacity-40">导入这份 JSON…</button>
                ) : (
                  <div className="mt-3 flex gap-2">
                    <button type="button" aria-label="取消导入" onClick={() => setConfirmImport(false)} className="h-12 flex-1 rounded-full bg-[var(--surface-3)] font-semibold">取消</button>
                    <button type="button" aria-label="确认导入并替换当前记录" disabled={importMut.isPending}
                      onClick={() => { setError(""); importMut.mutate(importText.trim()); }}
                      className="h-12 flex-1 rounded-full bg-[var(--danger)] font-semibold text-white disabled:opacity-50">{importMut.isPending ? "导入中…" : "确认替换导入"}</button>
                  </div>
                )}
              </>
            )}

            {sheet === "editMember" && (
              <form onSubmit={(e) => {
                e.preventDefault();
                if (!editRole.trim() || !editGoal.trim() || !editSkills.trim()) { setError("角色、目标、擅长都要填"); return; }
                setError("");
                updateConfig.mutate({ memberId: selectedMember, role: editRole.trim(), goal: editGoal.trim(), skills: editSkills.trim(), style: editStyle.trim() });
              }}>
                <h2 className="pr-10 text-lg font-bold">配置 {memberOf(selectedMember)?.name}</h2>
                <p className="mt-1 text-sm text-[var(--dim)]">保存后立即生效：他之后在群里的回复会按新角色、目标和风格来。</p>
                {error && <p role="alert" className="mt-2 text-[13px] text-[var(--danger)]">{error}</p>}
                <label className="mt-4 block text-sm font-medium" htmlFor="edit-role">角色</label>
                <input id="edit-role" value={editRole} onChange={(e) => setEditRole(e.target.value)} placeholder="比如：严厉审查官" {...FIELDS.updateMemberConfig.role} className="mt-1.5 h-12 w-full rounded-2xl bg-[var(--surface-2)] px-4 text-[16px] outline-none placeholder:text-[var(--faint)]" />
                <label className="mt-4 block text-sm font-medium" htmlFor="edit-goal">目标</label>
                <input id="edit-goal" value={editGoal} onChange={(e) => setEditGoal(e.target.value)} placeholder="他负责把什么做好" {...FIELDS.updateMemberConfig.goal} className="mt-1.5 h-12 w-full rounded-2xl bg-[var(--surface-2)] px-4 text-[16px] outline-none placeholder:text-[var(--faint)]" />
                <label className="mt-4 block text-sm font-medium" htmlFor="edit-skills">擅长领域</label>
                <input id="edit-skills" value={editSkills} onChange={(e) => setEditSkills(e.target.value)} placeholder="比如：找 bug、性能、边界情况" {...FIELDS.updateMemberConfig.skills} className="mt-1.5 h-12 w-full rounded-2xl bg-[var(--surface-2)] px-4 text-[16px] outline-none placeholder:text-[var(--faint)]" />
                <label className="mt-4 block text-sm font-medium" htmlFor="edit-style">发言风格（可不填）</label>
                <input id="edit-style" value={editStyle} onChange={(e) => setEditStyle(e.target.value)} placeholder="比如：毒舌但给方案、先结论后理由" {...FIELDS.updateMemberConfig.style} className="mt-1.5 h-12 w-full rounded-2xl bg-[var(--surface-2)] px-4 text-[16px] outline-none placeholder:text-[var(--faint)]" />
                <button type="submit" disabled={updateConfig.isPending} className="mt-5 h-12 w-full rounded-full bg-[var(--accent)] text-[16px] font-semibold text-[var(--on-accent)] disabled:opacity-50">
                  {updateConfig.isPending ? "保存中…" : "保存配置"}
                </button>
                {configOf(selectedMember)?.customized && (
                  <button type="button" disabled={resetConfig.isPending} aria-label="恢复默认配置"
                    onClick={() => resetConfig.mutate(selectedMember, { onSuccess: () => setSheet("member") })}
                    className="mt-2 h-11 w-full rounded-full bg-[var(--surface-3)] font-medium disabled:opacity-50">恢复默认配置</button>
                )}
              </form>
            )}

            {sheet === "memory" && (
              <>
                <h2 className="pr-10 text-lg font-bold">团队记忆 · {memories.length} 条</h2>
                <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
                  沉淀下来的偏好、决策和约束，之后全员回复都会遵守，不用每次重复交代。置顶的优先注入。
                </p>
                {error && <p role="alert" className="mt-2 text-[13px] text-[var(--danger)]">{error}</p>}
                <button type="button" disabled={distill.isPending}
                  onClick={() => { setError(""); distill.mutate(); }}
                  className="grad-bg pop-shadow mt-4 h-12 w-full rounded-full font-semibold text-white disabled:opacity-50 disabled:shadow-none">
                  {distill.isPending ? "秘书提炼中…" : "✦ 让秘书从最近群聊自动沉淀"}
                </button>
                <form className="mt-5" onSubmit={(e) => {
                  e.preventDefault();
                  if (!memContent.trim()) { setError("先写要记住的内容"); return; }
                  setError("");
                  addMemory.mutate({ memberId: memMember, content: memContent.trim(), pinned: memPinned });
                }}>
                  <label className="block text-sm font-medium" htmlFor="mem-content">手动记一条</label>
                  <textarea id="mem-content" value={memContent} onChange={(e) => setMemContent(e.target.value)}
                    placeholder="比如：验收标准是手机端无溢出；不要枪械类内容；回复先给结论"
                    {...FIELDS.addMemory.content} rows={2}
                    className="mt-1.5 w-full rounded-2xl bg-[var(--surface-2)] px-4 py-3 text-[16px] outline-none placeholder:text-[var(--faint)]" />
                  <p className="mt-3 text-sm font-medium">归属</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button type="button" aria-label="记忆归属：团队共享" aria-pressed={memMember === "shared"} onClick={() => setMemMember("shared")}
                      className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${memMember === "shared" ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface-3)]"}`}>团队共享</button>
                    {MEMBERS.filter((m) => m.id !== "gao").map((m) => (
                      <button key={m.id} type="button" aria-label={`记忆归属：${m.name}`} aria-pressed={memMember === m.id} onClick={() => setMemMember(m.id)}
                        className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ${memMember === m.id ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface-3)]"}`}>
                        <Avatar id={m.id} size={18} showDot={false} />{m.name}
                      </button>
                    ))}
                    <button type="button" aria-label="置顶这条记忆" aria-pressed={memPinned} onClick={() => setMemPinned((v) => !v)}
                      className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${memPinned ? "bg-[var(--warn)] text-white" : "bg-[var(--surface-3)]"}`}>📌 置顶</button>
                  </div>
                  <button type="submit" disabled={addMemory.isPending || !memContent.trim()}
                    className="mt-4 h-12 w-full rounded-full bg-[var(--accent)] text-[16px] font-semibold text-[var(--on-accent)] disabled:opacity-40">
                    {addMemory.isPending ? "沉淀中…" : "沉淀这条记忆"}
                  </button>
                </form>
                {memories.length === 0 ? (
                  <div className="mt-6 rounded-3xl bg-[var(--surface-2)] p-5 text-center">
                    <p className="text-2xl" aria-hidden>🧠</p>
                    <p className="mt-2 font-semibold">还没有团队记忆</p>
                    <p className="mt-1 text-sm text-[var(--dim)]">点上面让秘书自动提炼，或手动记下你的偏好和验收标准。</p>
                  </div>
                ) : (
                  <ul className="mt-5 flex flex-col gap-2">
                    {memories.map((mem) => (
                      <li key={mem.id} className={`rounded-2xl px-4 py-3 ring-1 ring-[var(--border)] ${mem.pinned ? "bg-[var(--warn-soft)]" : "bg-[var(--surface-2)]"}`}>
                        <p className="flex flex-wrap items-center gap-1.5 text-[12px] font-semibold text-[var(--faint)]">
                          <span className="rounded-full bg-[var(--surface)] px-2 py-0.5">{mem.memberId === "shared" ? "团队共享" : (memberOf(mem.memberId)?.name ?? mem.memberId)}</span>
                          {mem.pinned && <span>📌 置顶</span>}
                          <span>{mem.source === "distilled" ? "秘书提炼" : mem.source === "import" ? "导入" : "手动"} · {dayLabel(mem.createdAt)} {fmtTime(mem.createdAt)}</span>
                        </p>
                        <p className="mt-1.5 text-[15px] leading-relaxed break-words">{mem.content}</p>
                        <p className="mt-2 flex gap-2">
                          <button type="button" aria-label={`${mem.pinned ? "取消置顶" : "置顶"}记忆：${mem.content.slice(0, 20)}`}
                            disabled={updateMemory.isPending}
                            onClick={() => updateMemory.mutate({ id: mem.id, pinned: !mem.pinned })}
                            className="rounded-full bg-[var(--surface)] px-3.5 py-1.5 text-sm font-medium disabled:opacity-50">{mem.pinned ? "取消置顶" : "置顶"}</button>
                          <button type="button" aria-label={`删除记忆：${mem.content.slice(0, 20)}`}
                            disabled={updateMemory.isPending}
                            onClick={() => updateMemory.mutate({ id: mem.id, remove: true })}
                            className="rounded-full bg-[var(--surface)] px-3.5 py-1.5 text-sm font-medium text-[var(--danger)] disabled:opacity-50">删除</button>
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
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
                  <button type="button" className="py-3.5 text-left text-[16px]" onClick={() => setSheet("mode")}>
                    调度模式（{MODE_LABEL[dispatchMode]}）
                  </button>
                  <button type="button" className="py-3.5 text-left text-[16px]" onClick={() => setSheet("login")}>
                    登录接入（已标记 {loggedCount}/5）
                  </button>
                  <button type="button" className="py-3.5 text-left text-[16px]" onClick={() => { setSheet(null); setView("board"); }}>
                    任务看板（进行中 {stats.openTasks} · 已完成 {stats.doneTasks}）
                  </button>
                  <button type="button" className="py-3.5 text-left text-[16px]" onClick={() => { setSheet(null); setView("workflow"); }}>
                    工作流视图（目标→方案→实现→审查→验收）
                  </button>
                  <button type="button" className="py-3.5 text-left text-[16px]" onClick={() => { setSheet(null); setView("trace"); }}>
                    运行轨迹（{traces.length} 条）
                  </button>
                  <button type="button" className="py-3.5 text-left text-[16px]" onClick={() => { setSheet(null); setView("overview"); }}>
                    数据概览 · 用量面板（完成率 {stats.completionRate}%）
                  </button>
                  <button type="button" className="py-3.5 text-left text-[16px]" onClick={() => { setTemplateTopic(goal); setSheet("templates"); }}>
                    任务模板库（一键拆卡 · 我的模板 {customTemplates.length}）
                  </button>
                  <button type="button" className="py-3.5 text-left text-[16px]" onClick={() => setSheet("memory")}>
                    团队记忆（{stats.memoryCount} 条 · 全员共享上下文）
                  </button>
                  <button type="button" disabled={parallel.isPending} className="py-3.5 text-left text-[16px] disabled:opacity-50" onClick={() => { setSheet(null); parallel.mutate(); }}>
                    {parallel.isPending ? "并行开工中…" : `并行开工（可开工 ${stats.readyTasks} · 阻塞 ${stats.blockedTasks}）`}
                  </button>
                  <button type="button" className="py-3.5 text-left text-[16px]" onClick={() => { setTermMax(latest?.maxRounds ?? 6); setTermRounds(latest?.discussionRounds ?? 1); setTermParallel(latest?.parallelLimit ?? 3); setSheet("termination"); }}>
                    终止条件（最多 {latest?.maxRounds ?? 6} 条 · 讨论 {latest?.discussionRounds ?? 1} 轮）
                  </button>
                  <button type="button" className="py-3.5 text-left text-[16px]" onClick={() => setSheet("export")}>
                    导出 / 导入（JSON + Markdown 报告）
                  </button>
                  <button
                    type="button"
                    disabled={summary.isPending}
                    className="py-3.5 text-left text-[16px] disabled:opacity-50"
                    onClick={() => summary.mutate()}
                  >
                    {summary.isPending ? "秘书汇总中…" : "让秘书汇总进度"}
                  </button>
                  <button type="button" className="py-3.5 text-left text-[16px]" onClick={exportChat}>
                    {copiedExport ? "已复制群聊记录" : "复制群聊记录"}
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

function Bar({ value, max, tone = "var(--accent)" }: { value: number; max: number; tone?: string }) {
  return (
    <span className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--surface-3)]" aria-hidden>
      <span className="block h-full rounded-full transition-all" style={{ width: `${max > 0 ? Math.min(100, (value / max) * 100) : 0}%`, background: tone }} />
    </span>
  );
}

function WorkbenchPanel(props: {
  view: View; goal: string; messages: Msg[]; stats: State["stats"];
  traces: State["traces"]; traceFilter: string; setTraceFilter: (v: string) => void;
  presenceOf: (id: string) => Presence; roleOf: (id: string) => string;
  loggedCount: number; hasMore: boolean;
  onJump: (id: number) => void; onGoal: () => void; onTemplates: () => void;
  onTask: () => void; onLogin: () => void; onSummary: () => void; summaryBusy: boolean;
  onMember: (id: string) => void;
  memories: State["memories"]; onMemory: () => void;
  onParallel: () => void; parallelBusy: boolean;
}) {
  const { stats, messages } = props;
  const tasks = messages.filter((m) => m.kind === "task");
  const steps = [
    { key: "goal", label: "目标", match: null as string[] | null },
    { key: "plan", label: "方案", match: ["方案", "设计", "定问题", "对照", "提纲"] },
    { key: "build", label: "实现", match: ["实现", "界面", "搜集", "建模", "初稿"] },
    { key: "review", label: "审查", match: ["审查", "核对"] },
    { key: "accept", label: "验收", match: ["验收", "补齐", "成文", "润色", "体验验收"] },
  ];
  const nodeTask = (match: string[] | null) => {
    if (!match) return undefined;
    const hits = tasks.filter((t) => match.some((k) => (t.taskTitle ?? "").includes(`【${k}】`)));
    return hits[hits.length - 1];
  };
  const stageTone = (stage: string | null | undefined) =>
    stage === "已完成" ? "var(--success)" : stage === "审查中" ? "var(--warn)" : stage === "执行中" ? "var(--accent)" : "var(--faint)";

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4" role="region" aria-label={`${VIEWS.find((v) => v.id === props.view)?.label}视图`}>
      {props.view === "workflow" && (
        <>
          <h2 className="text-[17px] font-bold">工作流 <span className="grad-text">依赖编排</span></h2>
          <p className="mt-0.5 text-sm text-[var(--dim)]">目标→方案→实现→审查→验收，卡间带依赖链：前置没完成，后面的自动阻塞；无依赖的可以并行开工。</p>
          <div className="card-shadow mt-3 flex items-center gap-2 rounded-3xl bg-[var(--surface)] p-3 ring-1 ring-[var(--border)]">
            <div className="min-w-0 flex-1 px-1">
              <p className="text-[14px] font-bold">可开工 {stats.readyTasks} 张 · 阻塞 {stats.blockedTasks} 张</p>
              <p className="truncate text-[12.5px] text-[var(--faint)]">上限内一次启动 · 返工/回滚 {stats.retryTotal} 次</p>
            </div>
            <button type="button" disabled={props.parallelBusy} onClick={props.onParallel}
              aria-label="并行开工所有可执行的任务"
              className="grad-bg pop-shadow shrink-0 rounded-full px-5 py-2.5 font-semibold text-white disabled:opacity-50 disabled:shadow-none">
              {props.parallelBusy ? "开工中…" : "⚡ 并行开工"}
            </button>
          </div>
          <div className="mt-4 overflow-x-auto pb-2" aria-label="工作流节点图，可横向滑动">
            <div className="flex min-w-[640px] items-stretch gap-0">
              {steps.map((step, i) => {
                const task = nodeTask(step.match);
                const assignee = task ? MEMBERS.find((m) => m.name === task.taskAssignee) : undefined;
                const isGoal = step.key === "goal";
                return (
                  <div key={step.key} className="flex flex-1 items-stretch">
                    <button type="button"
                      aria-label={isGoal ? `目标节点：${props.goal || "还没定，点这里定目标"}` : task ? `${step.label}节点：${task.taskTitle}，${task.taskStage ?? ""}，点这里定位任务卡` : `${step.label}节点：暂无任务卡`}
                      onClick={() => { if (isGoal) props.onGoal(); else if (task) props.onJump(task.id); else props.onTemplates(); }}
                      className="w-full rounded-3xl bg-[var(--surface)] p-3.5 text-left shadow-sm ring-1 ring-[var(--border)]">
                      <span className="flex items-center gap-1.5">
                        <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: isGoal ? (props.goal ? "var(--success)" : "var(--warn)") : stageTone(task?.taskStage) }} />
                        <span className="font-bold">{step.label}</span>
                      </span>
                      <span className="mt-2 line-clamp-3 block min-h-10 text-[13px] leading-snug text-[var(--dim)]">
                        {isGoal ? (props.goal || "还没定，点这里定目标自动拆卡") : task ? task.taskTitle : "暂无卡，点这里套模板拆卡"}
                      </span>
                      {assignee && task && (
                        <span className="mt-2 flex items-center gap-1.5 text-[12.5px] text-[var(--faint)]">
                          <Avatar id={assignee.id} size={20} presence={props.presenceOf(assignee.id)} />
                          {assignee.name} · {task.taskStage ?? ""}
                        </span>
                      )}
                      {isGoal && <span className="mt-2 block text-[12.5px] text-[var(--faint)]">群主 Gao 拍板</span>}
                    </button>
                    {i < steps.length - 1 && <span aria-hidden className="flex w-6 shrink-0 items-center justify-center text-[var(--faint)]">→</span>}
                  </div>
                );
              })}
            </div>
          </div>

          <h3 className="mt-5 font-semibold">全部任务节点（已加载 {tasks.length} 张{props.hasMore ? "，更早的在群聊里加载" : ""}）</h3>
          {tasks.length === 0 ? (
            <div className="mt-3 rounded-3xl bg-[var(--surface)] p-5 text-center ring-1 ring-[var(--border)]">
              <p className="font-semibold">还没有任务节点</p>
              <p className="mt-1 text-sm text-[var(--dim)]">定个目标自动拆卡，或套一个模板，节点就会出现在这里。</p>
              <div className="mt-4 flex justify-center gap-2">
                <button type="button" onClick={props.onGoal} className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]">定目标拆卡</button>
                <button type="button" onClick={props.onTemplates} className="rounded-full bg-[var(--surface-3)] px-5 py-2.5 font-semibold">套模板</button>
              </div>
            </div>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {[...tasks].reverse().map((t) => {
                const assignee = MEMBERS.find((m) => m.name === t.taskAssignee);
                return (
                  <li key={t.id}>
                    <button type="button" aria-label={`定位任务卡：${t.taskTitle ?? ""}`} onClick={() => props.onJump(t.id)}
                      className="flex w-full items-center gap-3 rounded-2xl bg-[var(--surface)] px-4 py-3 text-left shadow-sm ring-1 ring-[var(--border)]">
                      <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: stageTone(t.taskStage) }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{t.taskTitle}</span>
                        <span className="block text-[12.5px] text-[var(--faint)]">{t.taskAssignee} · {t.taskPriority}优先级 · {dayLabel(t.createdAt)} {fmtTime(t.createdAt)}{t.retryCount > 0 ? ` · 返工 ${t.retryCount} 次` : ""}</span>
                        {t.dependsOnId ? (
                          <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${t.dependsOnDone ? "bg-[var(--success-soft)] text-[var(--success)]" : "bg-[var(--warn-soft)] text-[var(--warn)]"}`}>
                            {t.dependsOnDone ? "✓ 前置已完成" : `⛓ 等【${t.dependsOnTitle ?? "前置任务"}】`}
                          </span>
                        ) : t.taskStatus !== "已完成" && (t.taskStage ?? "") === "待执行" ? (
                          <span className="mt-1 inline-block rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--accent)]">⚡ 可并行开工</span>
                        ) : null}
                      </span>
                      {assignee && <Avatar id={assignee.id} size={28} presence={props.presenceOf(assignee.id)} />}
                      <span className="shrink-0 rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 text-[12px] font-semibold">{t.taskStage ?? t.taskStatus}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {props.view === "board" && (
        <>
          <h2 className="text-[17px] font-bold">任务看板</h2>
          <p className="mt-0.5 text-sm text-[var(--dim)]">共 {stats.tasks} 张 · 进行中 {stats.openTasks} · 已完成 {stats.doneTasks} · 完成率 {stats.completionRate}% · 阻塞 {stats.blockedTasks} · 可开工 {stats.readyTasks}{props.hasMore ? "（卡片只显示已加载的）" : ""}</p>
          <div className="mt-4 overflow-x-auto pb-2" aria-label="看板列，可横向滑动">
            <div className="flex min-w-[620px] gap-3">
              {STAGES.map((stage) => {
                const col = tasks.filter((t) => (t.taskStage ?? "执行中") === stage);
                const count = stats.byStage.find((r) => r.stage === stage)?.count ?? col.length;
                return (
                  <section key={stage} aria-label={`${stage}列，共 ${count} 张`} className="w-[148px] shrink-0 rounded-3xl bg-[var(--surface-2)] p-2.5">
                    <h3 className="flex items-center gap-1.5 px-1.5 py-1 text-sm font-bold">
                      <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: stageTone(stage) }} />{stage}
                      <span className="ml-auto text-[var(--faint)]">{count}</span>
                    </h3>
                    <div className="flex flex-col gap-2">
                      {col.length === 0 && <p className="px-1.5 py-3 text-[12.5px] text-[var(--faint)]">暂无</p>}
                      {[...col].reverse().map((t) => (
                        <button key={t.id} type="button" aria-label={`定位任务卡：${t.taskTitle ?? ""}`} onClick={() => props.onJump(t.id)}
                          className="rounded-2xl bg-[var(--surface)] p-3 text-left shadow-sm ring-1 ring-[var(--border)]">
                          <span className="line-clamp-3 text-[13.5px] leading-snug font-semibold">{t.taskTitle}</span>
                          <span className="mt-1.5 block text-[12px] text-[var(--faint)]">{t.taskAssignee} · {t.taskPriority}优先级{t.retryCount > 0 ? ` · 返工${t.retryCount}` : ""}</span>
                          {t.dependsOnId && !t.dependsOnDone && (
                            <span className="mt-1 inline-block rounded-full bg-[var(--warn-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--warn)]">⛓ 阻塞中</span>
                          )}
                        </button>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            <button type="button" disabled={props.summaryBusy} onClick={props.onSummary} className="h-12 flex-1 rounded-full bg-[var(--accent)] font-semibold text-[var(--on-accent)] disabled:opacity-50">{props.summaryBusy ? "秘书汇总中…" : "让秘书汇总进度"}</button>
            <button type="button" onClick={props.onTask} className="h-12 flex-1 rounded-full bg-[var(--surface)] font-semibold shadow-sm ring-1 ring-[var(--border)]">发任务卡</button>
          </div>
        </>
      )}

      {props.view === "trace" && (
        <>
          <h2 className="text-[17px] font-bold">运行轨迹</h2>
          <p className="mt-0.5 text-sm text-[var(--dim)]">每次调度决策、派卡、交接、送审、完成都记一条。点带任务的轨迹可定位。</p>
          {props.traces.length > 0 && (
            <div className="card-shadow mt-3 rounded-3xl bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]" aria-label="轨迹类型分布">
              <p className="text-[13px] font-semibold text-[var(--faint)]">最近 {props.traces.length} 条轨迹分布</p>
              <ul className="mt-2.5 flex flex-col gap-2">
                {Object.entries(props.traces.reduce<Record<string, number>>((acc, t) => { acc[t.kind] = (acc[t.kind] ?? 0) + 1; return acc; }, {}))
                  .sort((a, b) => b[1] - a[1]).slice(0, 6).map(([kind, n]) => (
                    <li key={kind} className="flex items-center gap-2.5 text-[13px]">
                      <span className="w-20 shrink-0 truncate font-medium">{TRACE_LABEL[kind] ?? kind}</span>
                      <Bar value={n} max={props.traces.length} />
                      <span className="w-8 shrink-0 text-right text-[var(--faint)]">{n}</span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-1.5" aria-label="按成员筛选轨迹">
            <button type="button" aria-label="轨迹筛选：全部成员" aria-pressed={props.traceFilter === "all"} onClick={() => props.setTraceFilter("all")}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${props.traceFilter === "all" ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface)] ring-1 ring-[var(--border)]"}`}>全部</button>
            {MEMBERS.filter((m) => m.id !== "gao").map((m) => (
              <button key={m.id} type="button" aria-label={`轨迹筛选：${m.name}`} aria-pressed={props.traceFilter === m.id} onClick={() => props.setTraceFilter(m.id)}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ${props.traceFilter === m.id ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface)] ring-1 ring-[var(--border)]"}`}>
                <Avatar id={m.id} size={18} showDot={false} />{m.name}
              </button>
            ))}
          </div>
          {(() => {
            const list = [...props.traces].reverse().filter((t) => props.traceFilter === "all" || t.memberId === props.traceFilter);
            if (!list.length) return <p className="py-12 text-center text-sm text-[var(--faint)]">这个筛选下还没有轨迹，派一张卡或发条消息就会记上。</p>;
            return (
              <ol className="relative mt-4 ml-3 flex flex-col gap-1 border-l-2 border-[var(--border)] pl-5">
                {list.map((t) => (
                  <li key={t.id} className="relative py-1.5">
                    <span aria-hidden className="absolute top-3.5 -left-[27px] h-3 w-3 rounded-full ring-4 ring-[var(--bg)]" style={{ background: t.kind === "complete" ? "var(--success)" : t.kind === "review" ? "var(--warn)" : t.kind === "handoff" ? "#9b72cb" : "var(--accent)" }} />
                    <button type="button" disabled={!t.messageId} aria-label={t.messageId ? `定位轨迹对应任务：${t.title}` : `轨迹：${t.title}`}
                      onClick={() => t.messageId && props.onJump(t.messageId)} className="w-full text-left disabled:cursor-default">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--accent)]">{TRACE_LABEL[t.kind] ?? t.kind}</span>
                        <span className="text-[12px] text-[var(--faint)]">{dayLabel(t.createdAt)} {fmtTime(t.createdAt)} · {memberOf(t.memberId)?.name ?? "系统"}</span>
                      </span>
                      <span className="mt-1 block text-[15px] leading-snug font-medium break-words">{t.title}</span>
                      {t.detail && <span className="mt-0.5 block text-[13px] leading-snug break-words text-[var(--dim)]">{t.detail}</span>}
                    </button>
                  </li>
                ))}
              </ol>
            );
          })()}
        </>
      )}

      {props.view === "overview" && (
        <>
          <h2 className="text-[17px] font-bold">数据概览</h2>
          <p className="mt-0.5 text-sm text-[var(--dim)]">{props.goal ? `当前目标：${props.goal}` : "还没定当前目标"}</p>
          <div className="card-shadow mt-4 flex items-center gap-4 rounded-3xl bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
            <span className="relative h-[92px] w-[92px] shrink-0" role="img" aria-label={`任务完成率 ${stats.completionRate}%`}>
              <svg viewBox="0 0 92 92" className="h-full w-full -rotate-90">
                <defs>
                  <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#2f5bff" /><stop offset="55%" stopColor="#7c3aed" /><stop offset="100%" stopColor="#d946ef" />
                  </linearGradient>
                </defs>
                <circle cx="46" cy="46" r="40" fill="none" stroke="var(--surface-3)" strokeWidth="9" />
                <circle cx="46" cy="46" r="40" fill="none" stroke="url(#ring-grad)" strokeWidth="9" strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 40} strokeDashoffset={2 * Math.PI * 40 * (1 - stats.completionRate / 100)}
                  style={{ transition: "stroke-dashoffset .6s cubic-bezier(.22,1,.36,1)" }} />
              </svg>
              <span className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="grad-text text-[22px] leading-none font-extrabold">{stats.completionRate}%</span>
                <span className="mt-1 text-[10.5px] text-[var(--faint)]">完成率</span>
              </span>
            </span>
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 text-center">
              <div className="rounded-2xl bg-[var(--surface-2)] px-2 py-2.5"><p className="text-lg leading-none font-bold">{stats.readyTasks}</p><p className="mt-1 text-[11.5px] text-[var(--faint)]">⚡ 可开工</p></div>
              <div className="rounded-2xl bg-[var(--surface-2)] px-2 py-2.5"><p className="text-lg leading-none font-bold text-[var(--warn)]">{stats.blockedTasks}</p><p className="mt-1 text-[11.5px] text-[var(--faint)]">⛓ 依赖阻塞</p></div>
              <div className="rounded-2xl bg-[var(--surface-2)] px-2 py-2.5"><p className="text-lg leading-none font-bold">{stats.memoryCount}</p><p className="mt-1 text-[11.5px] text-[var(--faint)]">🧠 团队记忆</p></div>
              <div className="rounded-2xl bg-[var(--surface-2)] px-2 py-2.5"><p className="text-lg leading-none font-bold">{stats.retryTotal}</p><p className="mt-1 text-[11.5px] text-[var(--faint)]">↩ 返工/回滚</p></div>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-3xl bg-[var(--surface)] p-4 text-center shadow-sm ring-1 ring-[var(--border)]">
              <p className="text-[26px] leading-none font-bold text-[var(--accent)]">{stats.doneTasks}/{stats.tasks}</p>
              <p className="mt-1.5 text-[12.5px] text-[var(--faint)]">已完成任务</p>
            </div>
            <div className="rounded-3xl bg-[var(--surface)] p-4 text-center shadow-sm ring-1 ring-[var(--border)]">
              <p className="text-[26px] leading-none font-bold">{stats.openTasks}</p>
              <p className="mt-1.5 text-[12.5px] text-[var(--faint)]">进行中任务</p>
            </div>
            <div className="rounded-3xl bg-[var(--surface)] p-4 text-center shadow-sm ring-1 ring-[var(--border)]">
              <p className="text-[26px] leading-none font-bold">{stats.messages}</p>
              <p className="mt-1.5 text-[12.5px] text-[var(--faint)]">群聊消息</p>
            </div>
          </div>
          <div className="mt-3 rounded-3xl bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--border)]">
            <p className="flex items-baseline justify-between"><span className="font-semibold">完成进度</span><span className="text-sm text-[var(--faint)]">完成 {stats.doneTasks} / 共 {stats.tasks} 张</span></p>
            <div className="mt-2.5 flex"><Bar value={stats.doneTasks} max={Math.max(1, stats.tasks)} tone="var(--success)" /></div>
            <p className="mt-3 text-[13.5px] leading-relaxed text-[var(--dim)]">
              任务平均已存在 {stats.avgTaskAgeHours < 1 ? "不到 1" : stats.avgTaskAgeHours} 小时，进行中的平均停留 {stats.openAvgAgeHours < 1 ? "不到 1" : stats.openAvgAgeHours} 小时。
              {stats.openTasks > 0 && stats.openAvgAgeHours >= 24 ? "有卡停留超过一天，建议送审、交接或让秘书汇总催办。" : ""}
            </p>
          </div>

          <h3 className="mt-5 font-semibold">用量面板 <span className="text-[12.5px] font-normal text-[var(--faint)]">按字数排序 · 占比不含系统通知</span></h3>
          <div className="mt-2.5 grid grid-cols-2 gap-2" aria-label="团队用量总览">
            <div className="rounded-3xl bg-[var(--surface)] p-3.5 shadow-sm ring-1 ring-[var(--border)]">
              <p className="text-[20px] leading-none font-bold">{stats.usage.totalMessages.toLocaleString()}</p>
              <p className="mt-1.5 text-[12px] text-[var(--faint)]">团队总消息 · 共 {stats.usage.totalChars.toLocaleString()} 字</p>
            </div>
            <div className="rounded-3xl bg-[var(--surface)] p-3.5 shadow-sm ring-1 ring-[var(--border)]">
              <p className="text-[20px] leading-none font-bold">{stats.usage.totalTasks.toLocaleString()}</p>
              <p className="mt-1.5 text-[12px] text-[var(--faint)]">团队总任务 · 进行 {stats.openTasks} / 完成 {stats.doneTasks}</p>
            </div>
            <div className="grad-bg rounded-3xl p-3.5 text-white shadow-sm">
              <p className="text-[20px] leading-none font-bold">今日 {stats.usage.todayMessages.toLocaleString()} 条</p>
              <p className="mt-1.5 text-[12px] opacity-90">今日 {stats.usage.todayChars.toLocaleString()} 字 · 新任务 {stats.usage.todayTasks} 张</p>
            </div>
            <div className="rounded-3xl bg-[var(--surface)] p-3.5 shadow-sm ring-1 ring-[var(--border)]">
              <p className="text-[20px] leading-none font-bold">{stats.usage.agentMessages.toLocaleString()}</p>
              <p className="mt-1.5 text-[12px] text-[var(--faint)]">成员回复 · 共 {stats.usage.agentChars.toLocaleString()} 字</p>
            </div>
          </div>
          <ul className="mt-2.5 flex flex-col gap-1 rounded-3xl bg-[var(--surface)] p-2 shadow-sm ring-1 ring-[var(--border)]" aria-label="每位成员用量">
            {stats.usage.members.map((row) => {
              const member = MEMBERS.find((m) => m.id === row.memberId);
              const maxChars = Math.max(1, ...stats.usage.members.map((r) => r.chars));
              return (
                <li key={row.memberId}>
                  <button type="button" aria-label={`查看 ${row.name} 的成员卡片，用量占比 ${row.sharePct}%`} onClick={() => props.onMember(row.memberId)}
                    className="w-full rounded-2xl px-2.5 py-2.5 text-left">
                    <span className="flex items-center gap-2.5">
                      <Avatar id={row.memberId} size={32} presence={props.presenceOf(row.memberId)} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{row.name} <span className="text-[11.5px] font-normal text-[var(--faint)]">{member ? props.roleOf(member.id) : ""}</span></span>
                        <span className="mt-1 flex items-center gap-2">
                          <Bar value={row.chars} max={maxChars} tone={row.memberId === "gao" ? "var(--faint)" : "var(--accent)"} />
                          <span className="shrink-0 text-[12px] font-semibold text-[var(--accent)]">{row.sharePct}%</span>
                        </span>
                      </span>
                    </span>
                    <span className="mt-1.5 block pl-[42px] text-[12.5px] leading-relaxed break-words text-[var(--dim)]">
                      消息 {row.messages} 条 · {row.chars.toLocaleString()} 字 · 任务 {row.tasksTotal} 张（进行 {row.tasksOpen} / 完成 {row.tasksDone}{row.retries > 0 ? ` / 返工 ${row.retries}` : ""}）
                      <span className="text-[var(--faint)]"> · 今日 {row.todayMessages} 条 {row.todayChars.toLocaleString()} 字{row.todayTasks > 0 ? ` · 新任务 ${row.todayTasks}` : ""}{row.lastActiveAt ? ` · 最近 ${dayLabel(row.lastActiveAt)} ${fmtTime(row.lastActiveAt)}` : " · 还没发言"}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex gap-3 rounded-3xl bg-[var(--surface-2)] p-4 ring-1 ring-[var(--border)]">
            <Avatar id="muse" size={36} presence="online" />
            <div className="min-w-0">
              <p className="text-sm font-semibold">秘书用量说明</p>
              <p className="mt-1 text-[13px] leading-relaxed text-[var(--dim)]">
                上面是这个群里真实的消息、字数和任务统计。除 Muse 秘书pp 外，成员是在页面内扮演回复，并没有直连各自的账号，所以这里没有他们各自的额度。
                真正消耗的是你的 Muse 订阅额度；这个页面读不到 Muse 账号的免费周额度、已用百分比和重置时间，想看就在 Muse 里问「用量」，别信页面里编的数字。
              </p>
            </div>
          </div>

          <h3 className="mt-5 font-semibold">各阶段任务</h3>
          <ul className="mt-2.5 flex flex-col gap-2.5 rounded-3xl bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--border)]">
            {stats.byStage.map((row) => (
              <li key={row.stage} className="flex items-center gap-3">
                <span className="w-14 shrink-0 text-sm font-medium">{row.stage}</span>
                <Bar value={row.count} max={Math.max(1, ...stats.byStage.map((r) => r.count))} tone={stageTone(row.stage)} />
                <span className="w-8 shrink-0 text-right text-sm text-[var(--faint)]">{row.count}</span>
              </li>
            ))}
          </ul>

          <h3 className="mt-5 font-semibold">成员任务量（点成员看配置）</h3>
          <ul className="mt-2.5 flex flex-col gap-1 rounded-3xl bg-[var(--surface)] p-2 shadow-sm ring-1 ring-[var(--border)]">
            {stats.byAssignee.map((row) => {
              const member = MEMBERS.find((m) => m.name === row.name);
              const max = Math.max(1, ...stats.byAssignee.map((r) => r.open + r.done));
              return (
                <li key={row.name}>
                  <button type="button" aria-label={`查看 ${row.name} 的成员卡片`} onClick={() => member && props.onMember(member.id)}
                    className="flex w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left">
                    {member && <Avatar id={member.id} size={32} presence={props.presenceOf(member.id)} />}
                    <span className="w-24 shrink-0">
                      <span className="block truncate text-sm font-semibold">{row.name}</span>
                      <span className="block truncate text-[11.5px] text-[var(--faint)]">{member ? props.roleOf(member.id) : ""}</span>
                    </span>
                    <Bar value={row.open + row.done} max={max} />
                    <span className="shrink-0 text-[12.5px] text-[var(--faint)]">进行 {row.open} · 完成 {row.done}</span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="card-shadow mt-3 flex items-center gap-3 rounded-3xl bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">🧠 团队记忆 {props.memories.length} 条</p>
              <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-[var(--faint)]">
                {props.memories[0] ? `${props.memories[0].pinned ? "📌 " : ""}${props.memories[0].content}` : "还没有记忆，沉淀偏好和验收标准后全员回复都会遵守。"}
              </p>
            </div>
            <button type="button" onClick={props.onMemory} className="grad-bg pop-shadow shrink-0 rounded-full px-4 py-2.5 font-semibold text-white">管理记忆</button>
          </div>
          <div className="mt-3 flex items-center gap-3 rounded-3xl bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--border)]">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">成员登录接入 {props.loggedCount}/5</p>
              <div className="mt-2 flex"><Bar value={props.loggedCount} max={5} /></div>
              <p className="mt-1.5 text-[12.5px] text-[var(--faint)]">秘书已接入；其余成员标记官方登录后待秘书确认真接入</p>
            </div>
            <button type="button" onClick={props.onLogin} className="shrink-0 rounded-full bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]">去登录</button>
          </div>
        </>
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
        <div className="pop-shadow rounded-3xl rounded-br-lg px-4 py-3 text-[16.5px] leading-relaxed break-words whitespace-pre-wrap text-white" style={{ background: "var(--user-bubble)" }}>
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
  onAdvance,
  onReview,
  onReject,
  onRollback,
  onHandoff,
  onMember,
  roleLabel,
}: {
  msg: Msg;
  grouped: boolean;
  presence: Presence;
  busy: boolean;
  busyTaskId: number | undefined;
  onReport: (messageId: number) => void;
  onComplete: (messageId: number) => void;
  onAdvance: (messageId: number) => void;
  onReview: (messageId: number) => void;
  onReject: (messageId: number) => void;
  onRollback: (messageId: number) => void;
  onHandoff: (messageId: number) => void;
  onMember: (memberId: string) => void;
  roleLabel?: string;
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
        <div className="card-shadow w-[88%] max-w-md overflow-hidden rounded-3xl rounded-br-lg bg-[var(--surface)] ring-1 ring-[var(--border)]">
          <div aria-hidden className="grad-bg h-1.5" />
          <div className="p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="grad-bg rounded-full px-2.5 py-0.5 text-[12px] font-semibold text-white">
              任务卡
            </span>
            {msg.retryCount > 0 && (
              <span className="rounded-full bg-[var(--surface-3)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--dim)]">↩ 返工 {msg.retryCount} 次</span>
            )}
            {msg.dependsOnId && !msg.dependsOnDone && msg.taskStatus !== "已完成" && (
              <span className="rounded-full bg-[var(--warn-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--warn)]">⛓ 依赖阻塞</span>
            )}
            <span
              className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                msg.taskPriority === "高"
                  ? "bg-[var(--danger)] text-white"
                  : msg.taskPriority === "低"
                    ? "bg-[var(--surface-3)] text-[var(--faint)]"
                    : "bg-[var(--warn-soft)] text-[var(--warn)]"
              }`}
            >
              {msg.taskPriority}优先级
            </span>
            <span
              className={`ml-auto rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                msg.taskStage === "已完成" || msg.taskStatus === "已完成"
                  ? "bg-[var(--success-soft)] text-[var(--success)]"
                  : "bg-[var(--warn-soft)] text-[var(--warn)]"
              }`}
            >
              {msg.taskStage ?? msg.taskStatus ?? "进行中"}
            </span>
          </div>
          <div
            className="mt-2.5 flex items-center gap-1"
            aria-label={`阶段进度：${msg.taskStage ?? "执行中"}`}
          >
            {STAGES.map((stage, i) => {
              const current = STAGES.indexOf(msg.taskStage ?? "执行中");
              return (
                <span key={stage} className="flex flex-1 items-center gap-1 last:flex-none">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      i <= current ? "bg-[var(--accent)]" : "bg-[var(--surface-3)]"
                    }`}
                  />
                  <span
                    className={`text-[11px] whitespace-nowrap ${
                      i === current
                        ? "font-semibold text-[var(--accent)]"
                        : "text-[var(--faint)]"
                    }`}
                  >
                    {stage}
                  </span>
                  {i < STAGES.length - 1 && (
                    <span
                      className={`h-px min-w-2 flex-1 ${
                        i < current ? "bg-[var(--accent)]" : "bg-[var(--surface-3)]"
                      }`}
                    />
                  )}
                </span>
              );
            })}
          </div>
          <p className="mt-2.5 text-[17px] leading-snug font-bold break-words">{msg.taskTitle}</p>
          {msg.text && (
            <p className="mt-1.5 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-[var(--dim)]">
              {msg.text}
            </p>
          )}
          {msg.taskExpectedOutput && (
            <p className="mt-2 rounded-xl bg-[var(--surface-2)] px-3 py-2 text-[13.5px] leading-relaxed break-words">
              <span className="font-semibold text-[var(--accent)]">预期产出</span>{" "}
              {msg.taskExpectedOutput}
            </p>
          )}
          {msg.dependsOnId && (
            <p className={`mt-2 rounded-xl px-3 py-2 text-[13px] leading-relaxed ${msg.dependsOnDone ? "bg-[var(--success-soft)] text-[var(--success)]" : "bg-[var(--warn-soft)] text-[var(--warn)]"}`}>
              {msg.dependsOnDone ? "✓ 前置任务已完成，可以开工" : `⛓ 等前置【${msg.dependsOnTitle ?? "任务"}】完成后才能开工`}
            </p>
          )}
          <p className="mt-3 flex items-center gap-1.5 text-[13.5px] text-[var(--faint)]">
            派给
            {assignee ? (
              <button
                type="button"
                aria-label={`查看 ${assignee.name} 的成员卡片`}
                onClick={() => onMember(assignee.id)}
                className="flex items-center gap-1.5"
              >
                <Avatar id={assignee.id} size={20} showDot={false} />
                <span className="font-medium text-[var(--text)]">{msg.taskAssignee}</span>
              </button>
            ) : (
              <span className="font-medium text-[var(--text)]">{msg.taskAssignee}</span>
            )}
            ·{" "}
            {fmtTime(msg.createdAt)}
            <button
              type="button"
              aria-label={`复制任务卡：${msg.taskTitle ?? ""}`}
              onClick={() => copy(`【任务卡】${msg.taskTitle ?? ""}（${msg.taskPriority}优先级 · ${msg.taskStage ?? ""}）${msg.text ? `\n${msg.text}` : ""}${msg.taskExpectedOutput ? `\n预期产出：${msg.taskExpectedOutput}` : ""}\n派给：${msg.taskAssignee ?? ""}`)}
              className="ml-auto text-[12.5px] font-medium text-[var(--faint)]"
            >
              {copied ? "已复制" : "复制"}
            </button>
          </p>
          {msg.taskStatus !== "已完成" && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || (!!msg.dependsOnId && !msg.dependsOnDone)}
                aria-label={`推进任务阶段：${msg.taskTitle ?? ""}`}
                onClick={() => onAdvance(msg.id)}
                className="grad-bg min-w-[30%] flex-1 rounded-full py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {thisBusy
                  ? "处理中…"
                  : msg.dependsOnId && !msg.dependsOnDone
                    ? "等前置完成"
                    : msg.taskStage === "待执行"
                      ? "开始执行"
                      : msg.taskStage === "审查中"
                        ? "审批通过·完成"
                        : "推进到审查"}
              </button>
              {msg.taskStage === "审查中" && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`审批不通过，打回返工：${msg.taskTitle ?? ""}`}
                  onClick={() => onReject(msg.id)}
                  className="min-w-[30%] flex-1 rounded-full bg-[var(--danger)] py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  打回返工
                </button>
              )}
              {msg.taskStage !== "待执行" && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`回滚任务到上一阶段：${msg.taskTitle ?? ""}`}
                  onClick={() => onRollback(msg.id)}
                  className="min-w-[30%] flex-1 rounded-full bg-[var(--surface-3)] py-2 text-sm font-medium disabled:opacity-50"
                >
                  ↩ 回退一阶段
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                aria-label={`让负责人汇报任务进度：${msg.taskTitle ?? ""}`}
                onClick={() => onReport(msg.id)}
                className="min-w-[30%] flex-1 rounded-full bg-[var(--surface-3)] py-2 text-sm font-medium disabled:opacity-50"
              >
                汇报进度
              </button>
              {msg.taskStage !== "审查中" && msg.taskStage !== "待执行" && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`送审任务到审查席：${msg.taskTitle ?? ""}`}
                  onClick={() => onReview(msg.id)}
                  className="min-w-[30%] flex-1 rounded-full bg-[var(--surface-3)] py-2 text-sm font-medium disabled:opacity-50"
                >
                  送审
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                aria-label={`交接任务：${msg.taskTitle ?? ""}`}
                onClick={() => onHandoff(msg.id)}
                className="min-w-[30%] flex-1 rounded-full bg-[var(--surface-3)] py-2 text-sm font-medium disabled:opacity-50"
              >
                交接
              </button>
              <button
                type="button"
                disabled={busy}
                aria-label={`标记任务完成：${msg.taskTitle ?? ""}`}
                onClick={() => onComplete(msg.id)}
                className="min-w-[30%] flex-1 rounded-full bg-[var(--surface-3)] py-2 text-sm font-medium disabled:opacity-50"
              >
                {msg.taskStage === "审查中" ? "确认完成" : "标记完成"}
              </button>
            </div>
          )}
          </div>
        </div>
        <Avatar id="gao" size={40} presence="online" />
      </div>
    );
  }

  if (msg.kind === "user") {
    return (
      <div className="flex justify-end gap-2.5">
        <div className="max-w-[78%]">
          <div className="pop-shadow rounded-3xl rounded-br-lg px-4 py-3 text-[16.5px] leading-relaxed break-words whitespace-pre-wrap text-white" style={{ background: "var(--user-bubble)" }}>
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
        <button
          type="button"
          aria-label={`查看 ${m?.name ?? "成员"} 的成员卡片`}
          onClick={() => onMember(msg.senderId)}
          className="shrink-0 self-start"
        >
          <Avatar id={msg.senderId} size={40} presence={presence} />
        </button>
      )}
      <div className="min-w-0 max-w-[82%]">
        {!grouped && (
          <p className="flex items-center gap-2 text-[13.5px] text-[var(--faint)]">
            <span>
              {m?.name ?? msg.senderId}
              {m ? ` · ${roleLabel ?? m.role}` : ""}　{fmtTime(msg.createdAt)}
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
          className={`card-shadow rounded-3xl rounded-tl-lg bg-[var(--surface)] px-4 py-3 text-[16.5px] leading-relaxed break-words whitespace-pre-wrap ring-1 ring-[var(--border)] ${
            grouped ? "" : "mt-1"
          }`}
        >
          {msg.text}
        </div>
      </div>
    </div>
  );
});
