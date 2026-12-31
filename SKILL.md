---
name: llm-wiki
license: MIT
description: |
  个人知识库构建系统（基于 Karpathy llm-wiki 方法论）。让 AI 持续构建和维护你的知识库，
  支持多种素材源（网页、推特、公众号、小红书、知乎、YouTube、PDF、本地文件），
  自动整理为结构化的 wiki。
  触发条件：用户明确提到"知识库"、"wiki"、"llm-wiki"，或要求对已初始化的知识库执行
  消化、查询、健康检查等操作。不要在用户只是要求"总结这篇文章"时触发——必须是明确的
  知识库相关意图。
metadata:
  version: "3.8.2"
  author: sdyckjq-lab
  hermes:
    tags:
      - knowledge-base
      - wiki
      - research
      - note-taking
---

# llm-wiki — 个人知识库构建系统

> 把碎片化的信息变成持续编译、互相链接、可验证的知识库。本文件保持轻量总纲，详细模板与操作步骤按需读取 `scripts/skill-workflows/`（渐进式披露）。

## 快速开始

1. **初始化**：说"帮我初始化一个知识库"
2. **添加素材**：给链接、文件或粘贴文本，说"帮我消化这篇"
3. **增量更新 / 治理**：说"检查这个 Markdown 文件夹的变化"或"重建分层索引"

## Script Directory & 链接铁律

- `SKILL_DIR` = 本 `SKILL.md` 所在目录；统一入口：`node "${SKILL_DIR}/scripts/llm-wiki.js" <subcommand>`（也可直接调用 `${SKILL_DIR}/scripts/<script-name>`）。
- **生成链接**：新写入的索引、正文关联和素材引用统一使用知识库相对路径（如 `[[wiki/sources/日期-短标题.md|标题]]`、`[[wiki/entities/规范名.md|规范名]]`），避免与 `raw/` 同名歧义。

## 依赖检查与外挂状态模型

核心主线（本地文件、纯文本、已有知识库操作）默认无需提取外挂。仅当自动提取 URL 类来源且缺失依赖时，提示运行：
`bash ${SKILL_DIR}/install.sh --platform <当前平台> --with-optional-adapters`

外挂失败统一分成 `not_installed / env_unavailable / runtime_failed / unsupported / empty_result` 五类：
- 来源总表：`bash ${SKILL_DIR}/scripts/source-registry.sh list`、`bash ${SKILL_DIR}/scripts/source-registry.sh get <source_id>`、`match-url`、`match-file`（返回 `source_id`、`adapter_name` 等 10 列）
- 状态与回退：`bash ${SKILL_DIR}/scripts/adapter-state.sh check <source_id>` 与 `classify-run <source_id> <exit_code> <output_path>`（按返回中的 `detail`、`recovery_action`、`install_hint`、`fallback_hint` 提示用户）

---

## 工作流路由

| 用户意图关键词 | 工作流 | 详细指南 |
|---|---|---|
| "初始化知识库"、"新建 wiki"、"创建知识库" | → **init** | 见下方工作流 1 |
| URL / 文件路径 / "添加素材"、"消化"、"整理" | → **ingest** | [ingest.md](scripts/skill-workflows/ingest.md) |
| "批量消化"、"把这些都整理" / 给了文件夹路径 | → **batch-ingest** | [batch-ingest.md](scripts/skill-workflows/batch-ingest.md) |
| "关于 XX"、"查询"、"XX 是什么"、"总结一下" | → **query** | [query.md](scripts/skill-workflows/query.md) |
| "给我讲讲 XX"、"深度分析 XX"、"对比/时间线" | → **digest** | [digest.md](scripts/skill-workflows/digest.md) |
| "检查知识库"、"健康检查"、"lint" | → **lint** | [lint.md](scripts/skill-workflows/lint.md) |
| "知识库状态"、"现在有什么"、"有多少素材" | → **status** | 见下方工作流 6 |
| "画个知识图谱"、"看看关联图"、"graph" | → **graph** | [graph.md](scripts/skill-workflows/graph.md) |
| "删除素材"、"remove"、"delete source"、"移除" | → **delete** | 见下方工作流 9 |
| "结晶化"、"crystallize"、"总结这段对话" | → **crystallize** | 见下方工作流 10 |
| "待核对问题"、"记录矛盾"、"采用/取消候选" | → **review** | [review.md](scripts/skill-workflows/review.md) |
| "备份"、"迁移"、"归档"、"恢复知识库" | → **archive** | [archive.md](scripts/skill-workflows/archive.md) |
| "检查 Markdown 文件夹变化"、"更新这份笔记" | → **markdown** | [markdown.md](scripts/skill-workflows/markdown.md) |
| "知识新鲜度"、"哪些知识过期"、"更新影响" | → **freshness** | [freshness.md](scripts/skill-workflows/freshness.md) |
| "重建索引"、"分卷索引"、"蒸馏提醒"、"归档日志"、"清理 inbox" | → **scale** | 见下方工作流 15 |

直接给 URL 或文件但未指明操作时默认走 **ingest**；未初始化时先走 **init**。

---

## 通用前置检查

1. 优先检查**当前工作目录**是否含 `.wiki-schema.md`，无则回退读取 `~/.llm-wiki-path`。
2. 读取 `.wiki-schema.md`，由“语言”字段确定 `WIKI_LANG`（`中文` → `zh`，`English` → `en`）。
3. 存在 `AGENTS.md` 时一并遵循库内慢变铁律。

## 输出语言规则

根据 `WIKI_LANG` 切换所有输出、标题与模板语言：
- 核心术语对照：`素材 → Source`、`实体 → Entity`、`主题 → Topic`、`综合分析 → Synthesis`、`知识图谱 → Knowledge Graph`、`健康检查 → Lint`。
- `WIKI_LANG=en` 初始化种子文件直接读取 `templates/index-en-template.md`、`templates/overview-en-template.md`、`templates/log-en-template.md`。

---

## 工作流 1：init（初始化知识库）

1. 检查当前目录 `.wiki-schema.md` 与 `~/.llm-wiki-path`，避免覆盖已有库。
2. 询问主题、语言（`zh`/`en`）与保存位置，执行 `bash ${SKILL_DIR}/scripts/init-wiki.sh "<路径>" "<主题>"`。
3. `init-wiki.sh` 会生成 `.wiki-schema.md`、`purpose.md`、`.wiki-cache.json` 和 `AGENTS.md`（智能体开机读物）；提醒用户优先**填写核心目标和关键问题**。
4. 若 `WIKI_LANG=en`，用 `templates/index-en-template.md`、`templates/overview-en-template.md`、`templates/log-en-template.md` 替换种子文件；将路径写入 `~/.llm-wiki-path`。

---

## 工作流 2：ingest（消化素材）

完整步骤、隐私自查提示与输出模板见 [ingest.md](scripts/skill-workflows/ingest.md)。核心铁律：
1. **隐私自查**：首次进入必做敏感信息确认（`batch-ingest` 顶层确认过或用户明确声明可跳过）。
2. **来源路由**：URL 走 `scripts/source-registry.sh match-url`，本地文件走 `scripts/source-registry.sh match-file`（据 `adapter_name` 调用对应外挂并用 `adapter-state.sh` 统一回退）；本地 `.md` 持续修订笔记优先走 [markdown.md](scripts/skill-workflows/markdown.md)。
3. **上下文与缓存**：读取优先级 `` `purpose.md` > `.wiki-schema.md` > `index.md` ``；处理前先跑 `bash ${SKILL_DIR}/scripts/cache.sh check "<raw 文件路径>"`，命中 `HIT`/`HIT(repaired)` 直接复用。
4. **双步结构化分析**（长素材 > 1000 字）：
   - **Step 1：结构化分析**：输出含 `entities`/`topics`/`connections` 及 `"confidence": "EXTRACTED"` 等字段的 JSON，经 `validate-step1.sh` 校验；异常则降级单步处理，统一标 `<!-- confidence: UNVERIFIED -->` 并在**页面顶部加注释说明本次处理因格式问题降级**。
   - **Step 2：页面生成**：用 `create-source-page.sh` 原子写入摘要页并更新缓存。
5. **实体 2-Source 门槛与查重**：单篇首次出现的非核心短语/金句不建实体页；建页前必须跑 `python3 ${SKILL_DIR}/scripts/wiki-scale.py check-entity "${WIKI_PATH}" "<候选名>"` 查重并遵守 `.wiki-schema.md` 受控一级标签。

---

## 工作流 3：batch-ingest（批量消化）

面向 `inbox/` 外部只读文章的双轨流水线详见 [batch-ingest.md](scripts/skill-workflows/batch-ingest.md)。通用步骤：
1. **确认知识库路径**（通用前置检查）。
2. **列出所有可处理文件**（`.md`、`.txt`、`.pdf`、`.html`，跳过隐藏目录与核实为空的同步元数据）。
3. **展示文件列表**并确认范围。
4. 逐个处理：**每个文件先 `cache check`**，命中跳过，每 5 个暂停汇报。
5. 默认只预览 `clean-inbox`，按需重建分卷。汇总 `已跳过 N 个（无变化），处理 M 个（新增/更新）`。

---

## 工作流 4：query（查询知识库）

完整检索、证据包核验与回写规则见 [query.md](scripts/skill-workflows/query.md) 与 [review.md](scripts/skill-workflows/review.md)。
1. **轻量感知全貌（禁整读超大 `index.md`）**：先读 `AGENTS.md` 与 `wiki/overview.md`；仅当 `index.md` ≤ 30 KB 时整读。
2. **多信号检索**：调用 `node "${SKILL_DIR}/scripts/query-cli.js" search "${WIKI_PATH}" --mode wiki|raw --query "<问题>" --json`（支持中文分词、同组别名展开、`aliases` 加权与一跳双链），回答前用 `verify` 核验证据包并标注路径/行号。
3. **按需持久化**：仅当回答**引用了 3 个及以上来源**时建议保存。先**通过 frontmatter tags 和 title 匹配**检查 `wiki/queries/` 重复主题（更新旧页时加 `superseded-by` 标记），生成 `wiki/queries/{date}-{short-hash}.md` 候选（含 `type: query`、`derived: true`），经 `review-cli.js stage` → `adopt` 发布。衍生 query **不作为主要知识来源**重新 ingest。

---

## 工作流 5：lint（健康检查）

完整检查清单与报告模板见 [lint.md](scripts/skill-workflows/lint.md)。
- 必先运行 `bash ${SKILL_DIR}/scripts/lint-runner.sh "${WIKI_PATH}"`（支持 `--strict` 与 `--json`；原生兼容 `wiki/indexes/`）。
- 再由 AI 抽查最近 10 页 + 随机 10 页的矛盾、交叉引用、开机文件 `AGENTS.md`、置信度，并运行 `wiki-scale.py distill-triggers` 给出蒸馏提醒。默认只读，跟踪/修复转 [review.md](scripts/skill-workflows/review.md)。

---

## 工作流 6：status（查看状态）

1. 读取 `source-registry.sh list`，按来源总表中的 `source_label` 和 `raw_dir` 逐项统计 `raw/` 与 `wiki/` 各目录页数、确认 **`purpose.md 是否存在`**。
2. 读取 `log.md` 最近 5 条、轻量 `index.md` / `wiki/overview.md`。
3. 外挂状态直接使用 `bash ${SKILL_DIR}/scripts/adapter-state.sh summary-human` 输出，运行 `node ${SKILL_DIR}/scripts/source-signal-coverage.js "${WIKI_PATH}"` 获取来源信号覆盖，并附 `wiki-scale.py distill-triggers` 蒸馏建议。

---

## 工作流 7：digest（深度综合报告）

完整模板 A（深度报告）、B（对比表）、C（时间线）见 [digest.md](scripts/skill-workflows/digest.md)。
1. 通过 [query.md](scripts/skill-workflows/query.md) 检索并核验证据。
2. 深度阅读相关页面（单页上限 3000 字），按触发词选择模板生成候选 `wiki/synthesis/{主题}-{格式}.md`（带 `derived: true`）。
3. 经 `review-cli.js stage` → 用户核对后 `adopt` 发布至正式页面、索引与日志。

---

## 工作流 8：graph（知识图谱 · Mermaid + 交互式 HTML）

详细配置、美化规则与洞察模板见 [graph.md](scripts/skill-workflows/graph.md)。
- 生成 Mermaid 静态图 `wiki/knowledge-graph.md`（无标注箭头、Top 30 节点）。
- 运行 `bash ${SKILL_DIR}/scripts/build-graph-data.sh "${WIKI_PATH}"` 与 `bash ${SKILL_DIR}/scripts/build-graph-html.sh "${WIKI_PATH}"` 生成离线交互图谱（派生文件建议加入 `.gitignore`，不入 Git）。

---

## 工作流 9：delete（删除素材）

1. 在 `raw/` 定位目标素材；多候选时先让用户确认。
2. 运行 `bash ${SKILL_DIR}/scripts/delete-helper.sh scan-refs "<wiki 根目录>" "<素材文件名>"` 扫描全库引用。
3. **影响超过 5 个页面时**，先列出完整受影响列表二次确认；仅被该素材引用的孤立实体/主题询问是否连删。
4. 清理 `raw/`、摘要页与受影响页引用，更新索引与 `log.md`，执行 `bash ${SKILL_DIR}/scripts/cache.sh invalidate "<raw 文件路径>"` 并复查断链。

---

## 工作流 10：crystallize（结晶化）

仅在用户主动提供/指定对话内容时触发。提取 3–5 条核心洞见、关键决策与结论，写入 `wiki/synthesis/sessions/{主题}-{日期}.md`（默认标注 `<!-- confidence: INFERRED -->`），追加 `log.md`；MVP 阶段不自动建 entity。

---

## 工作流 11：review（知识问题与研究回写）

读 [review.md](scripts/skill-workflows/review.md)。问题、候选与正式发布分离；通过 `review-cli.js add / stage / adopt / recover` 执行原子发布与崩溃恢复。

## 工作流 12：archive（知识库归档与恢复）

读 [archive.md](scripts/skill-workflows/archive.md)。使用 `archive.sh` / `archive.py` 导出、逐字节校验并恢复便携 ZIP 归档（含 `AGENTS.md`、原文、附件、wiki 与 Review 历史）。

## 工作流 13：Markdown 资料更新

读 [markdown.md](scripts/skill-workflows/markdown.md)。手动扫描持续维护的 Markdown 文件夹变化，通过稳定 `sourceId` 与人工补充区保护生成摘要候选并采用。

## 工作流 14：freshness（知识新鲜度与更新影响）

读 [freshness.md](scripts/skill-workflows/freshness.md)。只读检查引用依据是否最新（区分 `current / stale / potential / unknown / untracked`），按需建 Review 问题跟踪。

## 工作流 15：大规模知识库治理（scale）

使用 `python3 "${SKILL_DIR}/scripts/wiki-scale.py"`（或统一入口 `node "${SKILL_DIR}/scripts/llm-wiki.js" scale`）：
- `rebuild-index <kb_root>` 只替换带校验标记的导航区块和分卷，保留已有手写内容、Review 标记及未托管分卷，并刷新 `wiki/overview.md` 计数。
- `check-entity <name>`：归一化文件名 + 实体 `aliases` + `.wiki-schema.md` 别名表联合查重
- `distill-triggers [--threshold 15]`：扫描长期未更新的高活跃 Topic 提醒蒸馏
- `archive-log <kb_root> [--keep-months 2]` 按最新记录月份保留近期日志，其余写入 `logs/log-YYYY-QN.md`。季度文件包含在 [ZIP 归档](scripts/skill-workflows/archive.md)中。
- `clean-inbox <kb_root>` 默认只预览与 `raw/` 大小、SHA-256 均相同的副本。`--apply` 隔离当前全部匹配项，指定 `--apply --plan <预览.json>` 仅隔离清单内复核通过的副本。按输出的 `quarantine` 和 `source` 可从 `.wiki-trash/` 恢复。隔离区不随 ZIP 备份。

上述写操作与 Review 共用锁。若发布未完成，先按 [Review 指南](scripts/skill-workflows/review.md) 执行 `recover`，再重试。
