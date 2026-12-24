# Data Plan

Group messages, goal, task cards, and member login-connection status are
populated by user input through the artifact's own actions. Login status only
records whether the user marked a member as signed in on the official
site/app, an optional non-secret account note, and the update time; passwords,
verification codes, and API keys are never collected or stored here.

Official sign-in entries linked from the login panel (checked 2026-12-24 via
web search; URLs copied verbatim from search results):

- Antigravity: https://antigravity.google/docs/getting-started/
- DeepSeek: https://platform.deepseek.com/api_keys
- Codex: https://openai.com/codex
- Claude: https://claude.ai/login
- Trae CN: https://www.trae.cn

Design patterns borrowed from similar open-source multi-agent projects
(researched 2026-12-24; patterns only, no code copied):

- AutoGen GroupChat (microsoft/autogen): speaker-selection strategies and
  bounded rounds -> dispatch modes (secretary / round-robin / discussion
  with secretary summary).
- CrewAI (crewAIInc/crewAI): agent role/goal/backstory and task
  expected_output -> member cards (goal/skills), task expected output and
  priority.
- MetaGPT / ChatDev (FoundationAgents/MetaGPT, OpenBMB/ChatDev): SOP
  pipeline -> task stages and goal auto-split into 方案/实现/审查/验收 cards.
- LangGraph (langchain-ai/langgraph): state machine, handoffs and
  human-in-the-loop approval -> task handoff with recorded chain, review
  gate before completion.

Optimization round (2026-12-24): full-history search (searchMessages), task board
stats by stage/assignee, and secretary progress summary (requestSummary) all
derive from the artifact's own messages/tasks tables; no new external source.
Members other than Muse 秘书pp remain role-played replies, not direct logins.

Workbench round (2026-12-24): workflow node view, run traces, editable member
configs, one-click templates, termination conditions, JSON/Markdown
export-import and overview stats all derive from the artifact's own tables
(messages/settings/connections + new member_configs/traces). Design patterns
only (AutoGen Studio/LangGraph Studio/CrewAI/MetaGPT), no code copied, no new
external source. Differentiation: phone-first Chinese chat workbench with
chat/workflow/board/trace/overview views, one-click template split instead of
hand-built canvas, login panel + review gate + handoff chain. Members other
than Muse 秘书pp still reply in role, not direct account connections.

Deep optimization round (2026-12-24, v2): task dependencies (LangGraph edges,
blocked/ready computation, parallel start with limit), intent routing +
load-aware auto-assign (AutoGen speaker selection), shared/per-member memory
injected into reply prompts + secretary distillation (CrewAI memory),
approval reject/rollback with retry counts (human-in-the-loop), expanded +
user-saved custom templates, export/import v2 (memories, custom templates,
dependency id remapping). All derive from the artifact's own tables; no new
external source. Members still reply in role, not direct account connections.

Usage panel round (2026-12-24): per-member message/char/task counts, share
bars, team totals and today (Asia/Shanghai) usage all derive live from the
artifact's own messages/tasks tables. The panel explicitly does not read or
fabricate Muse subscription quota (free weekly allowance / reset time);
members other than Muse 秘书pp reply in role, not via direct accounts.
