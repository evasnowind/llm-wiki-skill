[English](README.en.md) | 中文

<div align="center">

# llm-wiki

基于 [Andrej Karpathy](https://karpathy.ai/) 的 [llm-wiki 方法论](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f)

**更适合国内宝宝体质的 K 神知识库**

把碎片化的信息变成持续积累、互相链接的知识库

[![version](https://img.shields.io/badge/v3.8.2-Skill--first%20大规模治理版-E8D5B5?style=flat-square&labelColor=3a3026&color=E8D5B5)](https://github.com/evasnowind/llm-wiki-skill)
[![license](https://img.shields.io/badge/MIT-license-5a6e5c?style=flat-square&labelColor=3a3026)](LICENSE)
![platforms](https://img.shields.io/badge/Claude·Codex·OpenClaw·Hermes-多平台-7a96a6?style=flat-square&labelColor=3a3026)

</div>

---

> [!NOTE]
> **项目状态（v3.8.2 · Skill-first 演进分支）**
>
> 本分支基于 `sdyckjq-lab/llm-wiki-skill` v3.7.0 深度演进，聚焦 **纯 Skill 大规模个人知识库引擎**：提供中文分词与别名加权检索、可核验证据包、Review 原子发布、Markdown 保真增量更新、知识新鲜度追踪、分层索引与 2-Source 实体治理，以及统一 CLI 入口 `node scripts/llm-wiki.js <command>`。
>
> v3.8.1 修复了旧版 ZIP 遗漏季度日志的问题。用旧版归档过日志的用户，请从仍保有 `logs/` 的原库[重新备份并校验](scripts/skill-workflows/archive.md)。
>
> 仓库内的 `workbench/` 原样保留作为历史实验原型（CI 已按路径隔离，不阻塞纯 Skill 迭代）；日常使用推荐直接搭配 **Claude Code / Codex / OpenClaw / Hermes / Cursor + Obsidian**。

---

## 效果预览

<div align="center">
<img src="assets/graph-demo.gif?v=20260428" width="100%" alt="知识图谱演示">
</div>

东方编辑部 × 数字山水风交互式知识图谱 — 双击 HTML 文件即可在浏览器中探索。搜索、社区图例、聚焦筛选、节点视觉分层、社区近景地图、悬停预览、轻量摘要、明确进入阅读、Shift 多选、画布缩放拖拽和小地图定位，全部离线运行，不依赖服务器。

---

## 两种入口

本仓库是 llm-wiki 的 monorepo，包含两种使用形态，读写同一份知识库格式：

- **Skill 形态**（推荐 · 稳定主线）：把仓库链接丢给 Claude Code / Codex / OpenClaw / Hermes 一键安装，或搭配 Claude Cowork / Cursor + Obsidian，在常用 AI 工具里持续维护知识库。
- **agent 工作台**（`workbench/` · 实验原型）：早期探索的本地对话工作台原型，内置 Paper 暖纸界面与交互式数字山水活地图（`npm run dev` 启动），原样保留供参考与开发者体验，不再推进桌面端打包。

交互式图谱引擎（`packages/graph-engine/`）由两种形态共享：Skill 的离线 HTML 和工作台的图谱视图，是同一个引擎的两个出口。

**隐私边界**：知识库文件和离线图谱产物保存在本机；当你让 agent 回答、消化或生成内容时，prompt、选中的引用、检索片段、工具输出和生成产物可能会发送给你配置的模型提供商。API key 不写入 llm-wiki 自己的配置；第三方 Skill 只有显式安装并启用后才作为受信任本地代码运行。

---

## 30 秒上手

把仓库链接扔给你正在用的 agent，让它自己完成安装。

```bash
# Claude Code
bash install.sh --platform claude

# Codex
bash install.sh --platform codex

# OpenClaw
bash install.sh --platform openclaw

# Hermes
bash install.sh --platform hermes
```

然后说：

> "帮我初始化一个知识库"
> "帮我消化这篇：<链接>"

核心区别：知识被**编译一次，持续维护**，而不是每次查询都从原始文档重新推导。

---

## 核心亮点

### Skill 稳定主线

| | 功能 | 说明 |
|---|---|---|
| 🛡️ | **知识库数据保护** | 批量入库默认只预览重复项，清理时移入可恢复的隔离目录。分层索引保留手写导航和 Review 标记，ZIP 备份包含季度日志 |
| 🗺️ | **数字山水知识图谱** | 自包含单文件 HTML，双击即可浏览；三栏国风布局、山水底图、可拖拽缩放画布、小地图定位和左右阅读区全部离线运行 |
| ✨ | **图谱阅读体验打磨** | 节点按地名、索引签条、朱砂批注分层；默认画面更轻，悬停可预览，点击先看摘要，再通过明确动作进入阅读 |
| 🎓 | **本地阅读动线** | 社区图例、聚焦筛选、图谱搜索、右侧摘要/阅读抽屉和选区抽屉保持联动；社区阅读内搜索和类型筛选只作用于当前社区 |
| 📦 | **零配置初始化** | 一句话创建完整知识库，自动生成目录结构、模板和研究方向页 |
| 🤖 | **知识库 `AGENTS.md`** | `init` 自动在知识库根目录生成中/英双语 `AGENTS.md` 智能体开机读物（不覆盖已有文件），任何 AI 代理进入目录即可读懂结构与规范 |
| 🔗 | **结构化 Wiki** | 自动生成实体页、主题页、素材摘要，用 `[[双向链接]]` 互相关联 |
| 📄 | **Markdown 保真入库** | 按原始字节保存正文和授权目录内的附件；相对链接、图片及双链生成独立阅读副本，原文不改写，缺失或歧义依赖阻止采用 |
| 🔁 | **手动增量更新** | 主动扫描新增、修改、改名、删除及待修复项；稳定资料身份与摘要路径，仅处理选中变化，保留人工补充和旧版，删除只提示 |
| 🕒 | **知识新鲜度与影响检查** | 只读区分旧版依据和潜在关联影响，查询提示依据版本；显式跟踪受影响页面后进入 Review 复核 |
| 🔎 | **可核验检索** | 纯 Skill 按关键词、同组别名、章节、标签和明确双链检索；可选择只查原始 Markdown／文本，证据包保留行号与内容哈希并支持重新核验 |
| ✍️ | **Review／研究回写** | 持久跟踪知识问题，研究结果先保存为候选；核对后显式采用，检查来源与外部编辑，更新正式页面、索引日志，并支持中断恢复和重复采用去重 |
| 🗂️ | **候选生命周期** | 支持取消、同目标替代、分页查看与安全整理；活动候选和历史分开计数，历史仍可追溯、核验与归档 |
| 🗃️ | **归档与恢复** | 保存原文、附件、wiki 及 Review 历史；manifest 逐文件校验，恢复到新目录或空目录，缓存失效重建，不改变全局库指针 |
| 🏷️ | **置信度标注** | EXTRACTED / INFERRED / AMBIGUOUS / UNVERIFIED，一眼看出哪些需要核实 |
| 🔄 | **智能缓存** | SHA256 去重 + 写入即更新 + 自愈安全网，弱模型也不会漏缓存 |
| 🧠 | **对话结晶** | 把有价值的对话内容直接沉淀为知识库页面 |
| 📡 | **自动上下文注入** | SessionStart hook 让 agent 每次会话自动感知知识库 |
| 📊 | **多格式分析** | 深度报告、对比表、时间线三种综合分析格式 |

### 工作台实验原型（`workbench/`）

| | 功能 | 说明 |
|---|---|---|
| 📥 | **可靠入库队列** | 保留原文、生成素材摘要并更新索引日志；任务持久化，刷新、关闭面板或切换知识库后仍可继续查看；支持取消、失败重试和重启恢复，相同输入不重复生成 |
| 🔄 | **Markdown 增量更新** | 主动检查已确认的来源目录，查看新增、修改、删除和未变化清单；仅为选中变化生成候选，对照确认后采用并保留版本历史；来源删除只提示，不删除已有知识 |
| ✍️ | **摘要重新生成** | 为已完成素材选择模型、填写改进要求，基于保留原文生成独立候选；确认采用前不改正式内容，外部编辑会阻止覆盖，刷新或重启后仍可继续核对 |
| 🪟 | **Windows 工作台兼容** | 初始化与图谱统一定位 Git Bash，支持中文空格路径；原生目录选择器、可移植库名校验和 Windows 工作台 CI 覆盖关键流程 |
| 🔎 | **Markdown 检索与出处** | 按章节、标签、别名和一跳双链查找资料；选择“知识综合”或“仅原文”，点击回答引用可定位原文；历史保留出处，原文变化会提示重新定位或核对 |
| 🧮 | **共享绘制策略** | 密度、节点显示、标签与关系预算、稳定骨架和社区层级由一份规则产出；旧工具箱与早期 wash 模板已退休，Sigma 主路线与 DOM/SVG 故障回退使用同一份准备结果，每次更新只计算一次 |
| 🧯 | **图谱故障恢复** | 共享结果失败时，工作台和离线图谱都会清掉旧内容并显示明确提示；只有 Sigma 自身故障才进入 DOM/SVG 回退，不会留下可操作的半成品 |
| ⚠️ | **图谱身份与告警** | 同名页面按知识库内相对路径分别保留；歧义、断链、待创建和路径冲突会集中提示，图谱仍可阅读，详情只读并按页加载；无效详情也不会把本机绝对路径带入离线文件；只有迁移提示的刷新不会卡在待播放状态 |
| 📝 | **图谱安全改名与恢复** | 可从可处理的告警或页面阅读区选择同目录安全改名；提交前查看完整影响并确认全部歧义，外部编辑、意外中断或图谱更新失败后都有明确恢复和重试入口，排队中的图谱更新完成后会自动显示最终结果 |
| 🗺️ | **图谱位置与视野连续** | 初始布局、Pin 和实时拖动共同维护同一张地图；远端节点仍在完整内容范围内，社区取景、缩放、平移、重置、窗口变化和小地图保持一致 |
| 🧭 | **社区近景地图** | 进入社区后像从全局图靠近刚才那片区域；节点位置、层级和标签更稳定，社区内可多选节点并带入对话，返回全图时高亮会跟随视野稳定后再淡出 |
| 🧩 | **全局意图反馈** | 全局图谱悬停节点可轻量看一阶关系，单击节点固定关系强调并打开摘要；选中社区只预览少量内部结构和跨社区通道，不直接变成完整社区阅读 |
| 🖱️ | **图谱全区域缩放** | 在桌面上，鼠标停在节点、社区色块、关系或空白处时，滚轮和触摸板都只缩放图谱，不会误缩放浏览器；地图内控件和图谱外页面保持各自应有的行为 |
| 🪶 | **图谱增强显示** | 工作台图谱默认已分清主次；需要时可打开语义强调和聚焦点亮，让关键关系更容易看清 |
| 🎨 | **工作台 Paper 视觉** | 工作台沿用暖纸配色，按钮、消息、侧栏和图谱控件保持统一，长标题不会撑开页面 |
| 💬 | **工作台对话自动跟随** | 发送和流式回复时自动停在最新内容，用户上翻时暂停，并用向下箭头一键回到底部 |
| 🧰 | **工作台动态工具状态** | agent 执行工具时显示当前动作；完成后折叠成摘要，避免主对话被工具流水账刷屏 |
| 🛡️ | **工作台安全流式状态** | prompt、工具状态、产物和终态使用统一流式契约；检索内容只进入发起它的运行和对话，切换、取消或重复发送不会串用旧内容；模型失败不会显示为完成，图谱断线后会重新取得当前错误或当前图谱，异常流会安全结束并恢复操作 |
| / | **工作台检索日志隐私** | 默认检索日志只保留排障所需的会话、知识库、触发状态、结果信息和稳定失败状态，不保存用户提问或可恢复的派生内容 |
| 🔒 | **工作台本地访问保护** | 本地配置、对话、页面、图谱事件、文件和状态操作都只对同时通过来源与启动凭证检查的工作台开放 |
| 🧷 | **工作台请求边界** | 前台只会发送已登记的请求方式与入口组合；产出物清单和下载统一拒绝不合规编号，文件下载和事件流保持各自独立处理 |
| / | **工作台命令清单** | 对话里的 `/` 菜单和设置里的能力统计使用同一套受保护读取；列表不会显示本机能力路径 |
| 🔑 | **工作台认证设置** | 保存 API key 和测试连接使用同一套保护与提示；失败不会暴露本机信息、密钥或底层错误 |
| 📚 | **工作台知识库创建** | 侧栏可以分别在默认目录新建知识库或添加已有目录；初始化已有目录和批量消化保持独立，取消、重复名称、同名请求正在处理和异常不会暴露本机路径或内部信息 |
| ✅ | **工作台可靠启动** | 后台只监听本机，失败启动不会替换现有凭证，重启会换新并恢复上次知识库；退出时会有序结束持续连接和图谱重建进程，必要时再启用兜底清理 |
| 🧪 | **工作台真实浏览器检查** | 自动启动真实前台和后台，检查知识库、对话、页面、图谱、消息、产出物、设置与模型的主要流程，以及隔离、取消、断线和失败恢复；线上准备、正式检查、清理和诊断各有明确时限，冷启动不会静默挤掉正式检查；Paper 视觉检查会从页面搜索进入右侧阅读区并确认正文已经显示，也会实际读取产出物、设置和模型，旧结果形状会被明确拒绝；平板打开阅读区时输入区仍保持可用，文字和发送按钮不会重叠 |
| 🔎 | **工作台统一质量检查** | 本机与 GitHub 使用同一入口，顺序检查公开内容隐私、前后台、共享规则、图谱、边界、类型、规范和构建，并在隔离环境验证启动与入口反例；图谱交互结束按实际视图提交时点确认，不会因短暂繁忙被提前判定完成 |

---

## 素材来源

| 分类 | 来源 | 处理方式 |
|---|---|---|
| 核心 | PDF、Markdown、文本、HTML、纯文本粘贴 | 直接消化，不依赖外挂 |
| 可选 | 网页文章、X/Twitter、微信公众号、YouTube、知乎 | 自动提取；失败时按回退提示改走手动 |
| 手动 | 小红书 | 当前只支持手动粘贴 |

可选提取器需要在安装时显式开启：

```bash
bash install.sh --platform claude --with-optional-adapters
```

---

## 平台入口

每个平台有专属入口说明：

- [Claude Code](platforms/claude/CLAUDE.md)
- [Codex](platforms/codex/AGENTS.md)
- [OpenClaw](platforms/openclaw/README.md)
- [Hermes](platforms/hermes/README.md)

---

<details>
<summary><strong>完整功能列表</strong></summary>

- **研究方向引导** — `purpose.md` 让 agent 在整理和查询时有明确方向
- **智能体开机读物** — `init` 自动生成知识库根目录 `AGENTS.md`（中/英双语，不覆盖已有文件），并纳入 `lint` 检查
- **两步式整理** — 先分析后生成，长内容走两步链式思考，短内容简化处理
- **ingest 格式验证** — 脚本自动校验分析结果，模型再笨也不会写出残缺数据
- **智能素材路由** — 根据 URL 域名自动选择最佳提取方式
- **核心优先安装** — 默认只准备知识库主线，网页/X/公众号/YouTube/知乎按需显式开启
- **伴随升级命令** — Claude Code 安装后自带 `/llm-wiki-upgrade`
- **素材删除** — 级联删除时自动清理关联页面、断链和缓存
- **离线交互图谱** — 基于共享 `@llm-wiki/graph-engine` 生成自包含单文件 HTML，按相对路径区分同名页面，支持社区近景阅读、搜索筛选、悬停预览、Shift 多选与告警提示
- **查询结果持久化** — 有价值的综合回答可保存回知识库，越用越完整
- **批量消化** — 给一个文件夹路径，批量处理所有文件
- **知识库健康检查** — 脚本检测孤立页面、断链（兼容 Markdown 表格转义别名 `[[页面\|别名]]`）、index 一致性与 `AGENTS.md` 完整性；AI 层面检查矛盾和交叉引用
- **ingest 隐私自查** — 首次消化素材时提醒检查手机号、API key 等敏感信息
- **图谱关系词汇表** — 可选的手动标注词汇，让图谱表达更精确
- **Obsidian 兼容** — 所有内容都是本地 Markdown，直接用 Obsidian 打开

</details>

<details>
<summary><strong>安装详情</strong></summary>

### 默认安装位置

| 平台 | 路径 |
|---|---|
| Claude Code | `~/.claude/skills/llm-wiki` |
| Codex | `~/.codex/skills/llm-wiki` |
| OpenClaw | `~/.openclaw/skills/llm-wiki` |
| Hermes | `~/.hermes/skills/llm-wiki` |

### 更新

已安装？进入仓库目录执行：

```bash
bash install.sh --upgrade
```

自动完成：`git pull` → 检测已安装平台 → 重新复制核心文件 → 已有 hook 不受影响。

Claude Code 默认安装的，可以直接用 `/llm-wiki-upgrade`。

自定义目录：

```bash
bash install.sh --upgrade --platform openclaw --target-dir <你的技能目录>/llm-wiki
```

```bash
bash install.sh --upgrade --platform hermes --target-dir <你的技能目录>/llm-wiki
```

### 前置条件

- 核心：agent 能执行 shell 命令、读写本地文件即可；图谱构建和来源信号覆盖检查需要 `jq` + `node`
- Markdown 保真入库／更新、可核验检索与 Review 发布恢复：需要 Node.js `>=22.19.0`；没有 Node 时保留手动导入／搜索／草稿流程。归档恢复需要 Python 3.8+；这些命令不需要启动工作台或安装 npm 依赖。
- 可选：微信公众号提取需要 `uv`；网页提取需要 `bun` 或 `npm`；需要登录态的内容可开启 Chrome 调试端口 9222

</details>

<details>
<summary><strong>目录结构</strong></summary>

```
你的知识库/
├── raw/                    # 原始素材（不可变）
│   ├── articles/           # 网页文章
│   ├── tweets/             # X/Twitter
│   ├── wechat/             # 微信公众号
│   ├── xiaohongshu/        # 小红书
│   ├── zhihu/              # 知乎
│   ├── pdfs/               # PDF
│   ├── notes/              # 笔记
│   └── assets/             # 图片等附件
├── wiki/                   # AI 生成的知识库
│   ├── entities/           # 实体页（人物、概念、工具）
│   ├── topics/             # 主题页
│   ├── sources/            # 素材摘要
│   ├── comparisons/        # 对比分析
│   ├── synthesis/          # 综合分析
│   │   └── sessions/       # 对话结晶页面
│   └── queries/            # 保存的查询结果
├── AGENTS.md               # 智能体开机读物（init 自动生成）
├── purpose.md              # 研究方向与目标
├── index.md                # 索引
├── log.md                  # 操作日志
├── .wiki-schema.md         # 配置
├── .wiki-review/           # 知识问题、候选与可恢复发布记录（使用后生成）
└── .wiki-cache.json        # 素材去重缓存
```

</details>

<details>
<summary><strong>常见问题</strong></summary>

**这个仓库还是只给 Claude 用吗？**
不是。Claude 只是其中一个入口。同一个链接能被 Claude Code、Codex、OpenClaw、Hermes 安装和使用。

**为什么 Hermes 要看 `HERMES.md`？**
Hermes 会优先加载仓库根的 `HERMES.md` 作为项目上下文。这个文件只负责 Hermes 的入口与安装说明，核心能力和工作流仍以 `SKILL.md` 为准。

**Claude Code 里可以直接用命令更新吗？**
可以。默认安装后自带 `/llm-wiki-upgrade`，更新核心主线。需要网页/X/公众号/YouTube/知乎提取能力时，再加 `--with-optional-adapters`。

**X/Twitter 提取失败？**
确保已安装可选提取器（`--with-optional-adapters`）。需要登录态的内容请开启 Chrome 调试端口 9222，或者直接粘贴内容给 agent。

**公众号提取失败？**
需要 `uv`。安装后重新运行 `bash install.sh --platform <你的平台> --with-optional-adapters`。

</details>

## Windows 用户

### 工作台

准备 Node.js `>=22.19.0`（版本以 `.nvmrc` 为准）、Git for Windows、Python 3 和图谱所需的 `jq`。初始化工具仍使用已安装的 llm-wiki Skill；安装方法见下节。

工作台的初始化与图谱脚本会识别 Git Bash 的常见安装位置，不要求额外将 `bash.exe` 加入 PATH。自定义 Bash 位置沿用 pi 的 `shellPath` 设置。Windows 的“选择文件夹”使用系统目录对话框；取消后可以继续手动填写路径。

```powershell
npm ci
npm run dev
```

库名会提前检查 Windows 保留设备名、非法字符和尾点。原生 Windows CI 覆盖包含空格的仓库路径、脚本初始化、入库、检索引用与浏览器流程；目录选择器验证 PowerShell 和 WinForms 调用，不在 CI 中弹窗。macOS 本机通过不能代替该 Windows 运行结果。

Windows 使用以下专用入口验证工作台（先完成 `npm ci`）。全仓 `npm run quality-and-tests` 当前以 macOS/Linux 为基线，其中的 Bash 定位和环境隔离尚未完整适配 Windows。

```powershell
node workbench/scripts/run-platform-workbench-tests.mjs build --require-windows
node workbench/scripts/run-platform-workbench-tests.mjs backend --require-windows
node node_modules/playwright/cli.js install chromium
node workbench/scripts/run-platform-workbench-tests.mjs browser --require-windows
```

### Skill 安装

Windows PowerShell 5.1（Win10 / Win11 系统自带）默认 console 编码为 GB2312、`$OutputEncoding` 为 ASCII，Python 子进程 `sys.stdout.encoding` 默认为 `gbk`。直接在 PS 5.1 下运行 `bash install.sh` 会导致中文输出和 hook JSON 出现乱码（[#16](https://github.com/sdyckjq-lab/llm-wiki-skill/issues/16)）。

**方案 A — 使用 `install.ps1`（推荐）**

在仓库根目录下：

```powershell
powershell -ExecutionPolicy Bypass -File install.ps1 --platform claude
powershell -ExecutionPolicy Bypass -File install.ps1 --platform codex --dry-run
```

`install.ps1` 会自动把 console / `$OutputEncoding` / `PYTHONIOENCODING` 全部设为 UTF-8，再转发到 `bash install.sh`。

**方案 B — 手动设置 PowerShell 编码**

```powershell
chcp 65001
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$env:PYTHONIOENCODING = 'utf-8'
bash install.sh --platform claude
```

**方案 C — 升级到 PowerShell 7+**

PowerShell 7 默认 UTF-8。安装：`winget install Microsoft.PowerShell`，然后 `pwsh` 下直接 `bash install.sh --platform claude`。

### Python 命令

Windows 上 Python 通常安装为 `python.exe` 而非 `python3.exe`（Microsoft Store 的 `python3` 是安装提示 stub，调用会失败）。本项目 `scripts/shared-config.sh` 已加入自动检测：**先尝试 `python3`，失败回退到 `python`**。所以只要 Python 3.8+ 在 PATH 中（任一命名即可），脚本能正常工作。

---

## 致谢

本项目复用和集成了以下开源项目：

- **[Andrej Karpathy](https://karpathy.ai/)** — [llm-wiki gist](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f)，核心方法论来源
- **[baoyu-url-to-markdown](https://github.com/JimLiu/baoyu-skills#baoyu-url-to-markdown)** by [JimLiu](https://github.com/JimLiu) — 网页、X/Twitter 内容提取
- **youtube-transcript** — YouTube 字幕提取
- **[wechat-article-to-markdown](https://github.com/jackwener/wechat-article-to-markdown)** — 微信公众号文章提取

## License

MIT

---

## Star History

[![Star History Chart](https://api.star-history.com/chart?repos=sdyckjq-lab/llm-wiki-skill&type=date)](https://www.star-history.com/?repos=sdyckjq-lab%2Fllm-wiki-skill&type=date)
