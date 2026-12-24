# AI TEAM 团队群聊

一个把多个 AI 工具放进同一个群聊里协作的空间：定一个目标，秘书拆解派活，成员接单、汇报、交接、送审，最后由群主确认完成。

群里 7 位成员：Gao（群主）、Muse 秘书pp（调度）、Antigravity、DeepSeek（审查席）、Codex（工程师）、Claude、Trae CN。

> ⚠️ 先说清边界：成员是在这个页面里按各自分工扮演回复的，登录接入是去各家官方页面登录后回来标记状态，**没有直连外部 Codex / DeepSeek / Claude / Trae / Antigravity 账号**，也不会真的调用它们的 API 干活。密码、验证码、API Key 不填在这个页面里，仓库里不含任何密钥和数据库数据。

## 快速开始

- 在 Muse 里打开空间「AI TEAM 团队群聊」即可使用，记录会保存。
- 下载源码：见 [Releases](https://github.com/lijiatao151-sudo/ai-team-group-chat/releases)，最新版 v1.2.0。
- 本项目原为 Muse Space（`ai-team-tuan-dui-qun-liao`），依赖 `@hatch/space-sdk`；在 Muse 环境外运行需要替换该 SDK（actions 的请求/响应层），前端和业务逻辑可直接复用。

## 核心玩法

### 定目标，自动拆解
点顶部目标行定当前目标，秘书自动拆成方案 / 实现 / 审查 / 验收四张任务卡并派给对应成员。

### 三种调度模式
- **秘书调度**（默认）：秘书判断该谁发言、派活和跟进。
- **轮流发言**：成员按顺序轮流回应。
- **全员讨论**：成员依次发言，最后秘书汇总；轮次有上限，不会无限聊下去。

### @成员与全员报数
- 输入 `@` 自动补全成员，@某位他按自己分工回复。
- `@全员报数` 六位成员挨个报到，确认在线和分工。

### 任务卡全流程
- 发任务卡：选人派发，填标题、预期产出、优先级（高/中/低）。
- SOP 阶段推进：待执行 → 执行中 → 审查中 → 已完成；待执行不能跳过执行直接送审。
- 汇报进度：接单成员在群里汇报，任务卡同步状态。
- 任务交接：可交接给另一位成员，记录完整交接链，交接不擅自改阶段。
- 送审审批门：完成前送审到审查席（DeepSeek），群主确认后才算完成（human-in-the-loop）。

### 任务看板与汇总
- 看板按阶段和成员手头任务分组，一眼看清谁在忙什么、卡在哪一步。
- 秘书一键汇总：把当前目标、进行中任务和各成员接入状态汇总成一条进度报告。

### 登录接入面板
底部「登录接入」按钮点开五位成员（Antigravity、DeepSeek、Codex、Claude、Trae CN）的面板：每位有官方登录入口（网址可长按复制）、登录方式说明、账号备注和「我已登录 / 无此账号 / 重置」标记，群头和成员列表同步显示已登录人数与在线状态。去官方页面或应用里登录，回来标记即可；账号备注有防填密钥校验。

### 其他
- 全部记录搜索并点选定位、任务筛选、分页加载更早消息
- 草稿自动保存、新消息计数、回到底部、日期分组
- 消息复制、复制整段群聊记录、清空记录二次确认
- 发送/派卡即时上屏、谁在回复提示、失败重试、发送防重复
- 深色模式，手机端无横向溢出

## 版本记录

| 版本 | 内容 |
|---|---|
| v1.0.0 | 按截图复刻群聊：7 位成员、消息流、@报数、发任务卡、定目标 |
| v1.1.0 | 参考同类项目优化：三种调度模式、成员卡片、任务卡预期产出/优先级/SOP 阶段、交接链、送审审批门、目标自动拆解 |
| v1.2.0 | 任务看板、秘书一键汇总、全部记录搜索定位、@自动补全、草稿自动保存、新消息计数、复制群聊记录；修复发送防重复、待执行不能直接送审、交接改阶段、派活对象校验、账号备注防填密钥、搜索摘要截断 |

## 参考的同类开源项目

只借鉴设计模式，未复制任何项目代码：

| 项目 | 借鉴的模式 |
|---|---|
| [microsoft/autogen](https://github.com/microsoft/autogen) | GroupChat 发言者选择策略、最大轮次终止、human-in-the-loop 审批 |
| [crewAIInc/crewAI](https://github.com/crewAIInc/crewAI) | 成员 role/goal、任务 expected_output、hierarchical manager 委派 |
| [FoundationAgents/MetaGPT](https://github.com/FoundationAgents/MetaGPT) | SOP 流水线、结构化产出 |
| [OpenBMB/ChatDev](https://github.com/OpenBMB/ChatDev) | 阶段协作（设计/编码/审查/验收） |
| [langchain-ai/langgraph](https://github.com/langchain-ai/langgraph) | 状态机阶段推进、中断审批、handoff 交接 |
| 多 CLI 群聊类项目（如 codex-host、dsh-agent-conductor、clab 的公开描述） | 主管派工汇总、共享上下文、任务交接 |

## 技术栈与目录

React + TypeScript + Tailwind CSS，服务端 actions + Drizzle ORM（SQLite），Bun 构建。

- `client/` 前端（群聊界面、看板、登录面板）
- `server/` 服务端 actions 与 schema（调度、任务流转、搜索分页、统计）
- `drizzle/` 数据库迁移（向后兼容旧数据）
- `DATA-PLAN.md` 数据模型说明

## 已知限制

- 成员回复是页面内按分工扮演，不是外部 AI 账号的真实输出；真接入需要各家 API Key 或账号授权，目前未接。
- 依赖 Muse Space 的 `@hatch/space-sdk`，脱离 Muse 运行需替换该层。
- 登录状态是用户手动标记，页面无法验证官方端是否真的登录。

## AI 参与说明（什么 AI 写的，写清楚）

本项目由 **Muse** 开发。Muse 是 Meta 的个人智能体产品，底层模型为 **Muse Spark**（Muse 模型家族）。

具体分工：
- **用户**：提供参考截图，提出需求（一模一样复刻、真正链接、登录界面、优化、开源、发下载版、参考同类项目优化），负责验收和拍板。
- **Muse（Muse Spark）**：编写全部代码——前端界面、群聊与调度逻辑、任务卡/SOP/交接/送审流程、登录接入面板、搜索看板等优化；调研同类开源项目并借鉴设计模式；同步源码到 GitHub、写 README、打包发布 Release；每轮构建后自测（派卡、送审、搜索、汇总、手机端布局）。

群聊里出现的 DeepSeek、Codex、Claude、Trae CN、Antigravity 是被扮演的成员角色，它们的回复由 Muse 在页面逻辑里按分工生成，并非这些产品本身参与了开发或回复。

## 许可

MIT
