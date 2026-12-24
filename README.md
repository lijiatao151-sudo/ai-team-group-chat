# AI TEAM 团队群聊

一个 AI 团队群聊空间：7 位成员（Gao、Muse 秘书pp、Antigravity、DeepSeek、Codex、Claude、Trae CN），可以定目标、@成员、@全员报数、发任务卡派活、汇报进度、标记完成，带消息搜索、任务筛选、深色模式和登录接入面板。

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
