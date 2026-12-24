# AI TEAM 团队群聊

一个 AI 团队群聊空间：7 位成员（Gao、Muse 秘书pp、Antigravity、DeepSeek、Codex、Claude、Trae CN），可以定目标、@成员、@全员报数、发任务卡派活、汇报进度、标记完成，带消息搜索、任务筛选、深色模式和登录接入面板。

## 功能

- **三种调度模式**：秘书调度（默认）/ 轮流发言 / 全员讨论（成员依次发言、秘书汇总，轮次有上限）
- **成员卡片**：每位成员的目标与擅长领域
- **任务卡**：预期产出、优先级（高/中/低）、SOP 阶段推进（待执行 → 执行中 → 审查中 → 已完成）
- **任务交接与送审**：任务可交接给另一位成员并记录交接链；完成前可送审到审查席，群主再确认完成
- **目标自动拆解**：定当前目标后自动拆成方案 / 实现 / 审查 / 验收四张任务卡
- 消息搜索、任务筛选、分页加载、深色模式、登录接入面板
- **v1.2.0**：任务看板（按阶段/成员手头任务）、秘书一键汇总进度、全部记录搜索并点选定位、输入 @ 自动补全成员、草稿自动保存、新消息计数、复制群聊记录；修复发送防重复、待执行不能直接送审、交接不再擅自改阶段、派活对象校验、账号备注防填密钥、搜索摘要截断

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

## 说明

- 成员在页面里按分工扮演回复，登录接入是去各家官方页面登录后回来标记，**不是直连外部 Codex/DeepSeek/Claude 账号**。
- 密码、验证码、API Key 不填在这个页面里，仓库里也不含任何密钥和数据库数据。

## 技术栈

React + TypeScript + Tailwind CSS，服务端 actions + Drizzle ORM（SQLite），Bun 构建。原为 Muse Space（`ai-team-tuan-dui-qun-liao`），依赖 `@hatch/space-sdk`，在 Muse 环境外运行需要替换该 SDK。

## 目录

- `client/` 前端
- `server/` 服务端 actions 与 schema
- `drizzle/` 数据库迁移

## AI 参与说明

本项目由 Muse（Meta 的个人智能体，模型 Muse Spark）根据用户提供的截图一比一复刻并迭代开发：界面、群聊逻辑、任务卡、登录接入面板和优化均由 Muse 编写，用户负责提出需求和验收。

## 许可

MIT
