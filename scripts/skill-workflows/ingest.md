# Ingest 详细指南（隐私自查、来源路由、双步结构化分析与输出模板）

执行 `ingest` 工作流时按需读取本文件。

## 1. 隐私自查提示（首次进入 ingest 必须执行）

在开始提取或分析任何内容之前，先向用户展示以下确认提示并等待明确回复（若用户本轮已明确声明无敏感信息，或属于 `batch-ingest` 顶层已确认，可跳过）：

> 在开始分析这份素材前，请先快速确认里面**不**包含这些敏感内容：
> - 手机号码、身份证号
> - API 密钥（`sk-...`、`AIzaSy...`、`OPENAI_API_KEY=`、`ANTHROPIC_API_KEY=`、`Bearer ...`）
> - 明文密码（`password=`、`passwd=`）或其他不希望进入知识库的个人信息
>
> 确认无上述内容请回复 `y`，要中止请回复 `n`。

规则：`y`/明确肯定继续；`n`/明确否定中止；模糊回复最多追问 2 次仍不明确则中止。

## 2. 来源路由与外挂回退细节

- URL：`bash ${SKILL_DIR}/scripts/source-registry.sh match-url "<url>"`
- 本地文件：`bash ${SKILL_DIR}/scripts/source-registry.sh match-file "<path>"`
- 纯文本：`bash ${SKILL_DIR}/scripts/source-registry.sh get plain_text`
- 状态检测：`bash ${SKILL_DIR}/scripts/adapter-state.sh check <source_id>`（返回 8 列：`source_id / source_label / state / state_label / detail / recovery_action / install_hint / fallback_hint`）；仅 `state=available` 时执行自动提取。
- Chrome 提示（仅 `adapter_name=baoyu-url-to-markdown`）：即使 `detail` 提示未检测到 9222 端口，仍直接继续执行；仅当需登录态且提取失败时提示用户运行 `open -na "Google Chrome" --args --remote-debugging-port=9222`。
- 提取后统一运行 `bash ${SKILL_DIR}/scripts/adapter-state.sh classify-run <source_id> <exit_code> <output_path>` 生成回退提示，不手写第二套文案。

## 3. 缓存核对、图片检测与追踪

对每份原始素材先执行 `bash "${SKILL_DIR}/scripts/cache.sh" check "<raw 文件路径>"`。

- `HIT` 或 `HIT(repaired)` 表示可以复用摘要页，跳过重复写入。
- `MISS:no_entry` 时首次处理，`MISS:hash_changed` 时按更新处理，`MISS:no_source` 时补建丢失的摘要页。
- `MISS:repaired_needs_verify` 表示同名页面的来源尚未核实。核对 `source_path` 后再决定复用或另建，保留原页面。

保存原始素材到 `raw/` 后，若正文含 `![`、`<img` 或 `.png/.jpg/.gif/.svg` 引用，提醒用户注意图床失效，并在 source 页 frontmatter 记录：

```yaml
images: 2
image_paths:
  - raw/assets/2026-01-15-fig1.png
  - raw/assets/2026-01-15-fig2.jpg
```

## 4. Step 1 结构化分析 JSON 契约

```json
{
  "source_summary": "一句话概括",
  "entities": [{"name": "xxx", "type": "concept", "relevance": "high", "confidence": "EXTRACTED", "evidence": "原文摘录或推理依据"}],
  "topics": [{"name": "xxx", "importance": "high"}],
  "connections": [{"from": "A", "to": "B", "type": "因果", "confidence": "INFERRED", "evidence": "推理依据"}],
  "contradictions": [{"claim_a": "...", "claim_b": "...", "context": "..."}],
  "new_vs_existing": {"new_entities": [], "updates": []}
}
```

- 置信度赋值：`EXTRACTED`（原文可定位，建议附 ≤50 字摘录）、`INFERRED`（跨处推断，附依据）、`AMBIGUOUS`（原文含糊）、`UNVERIFIED`（背景知识无原文依据）。
- 校验流程：写入 `{wiki_root}/.wiki-tmp/step1-latest.json` → `bash ${SKILL_DIR}/scripts/validate-step1.sh {wiki_root}/.wiki-tmp/step1-latest.json` → 删除临时文件。非 0 退出则降级单步处理，并在页面顶部加注释说明本次处理因格式问题降级、统一标注 `<!-- confidence: UNVERIFIED -->`。

## 5. Step 2 页面生成、实体门禁与输出模板

- **写入 source 页**：统一调用 `bash ${SKILL_DIR}/scripts/create-source-page.sh "<raw 文件路径>" "wiki/sources/{日期}-{短标题}.md" /tmp/source-content.tmp`（自动原子写盘并更新 `.wiki-cache.json`）。
- **实体 2-Source 门槛与查重**：
  - 首次出现的非核心短语/金句不建实体页，正文加粗或标 `[待创建]`；
  - 建页前先跑 `python3 ${SKILL_DIR}/scripts/wiki-scale.py check-entity "${WIKI_PATH}" "<候选名>"`，命中既有实体或别名则直接复用并补 `sources`/`aliases`；
  - `tags` 严格从 `.wiki-schema.md` 受控一级标签表中选取 2–4 个；新链接使用库内相对路径 `[[wiki/entities/规范名.md|规范名]]`。
- **简化处理**（≤ 1000 字或一次性热点）：生成简化摘要页、提取 1–3 个概念（已有则追加，无则标 `[待创建: [[概念名]]]`），跳过主题页和 overview 更新。

## 6. 收尾

摘要页写入成功后，更新 `index.md` 中对应的入口并在 `log.md` 追加本次处理记录。保留手写内容和 Review 标记，在自动生成区块外编辑。`create-source-page.sh` 已更新缓存，无需再次写入。

### 完整处理输出模板（zh）

```text
已消化：{素材标题}

新增页面：
- {素材摘要页}
- {新实体页1}

更新页面：
- {已有实体页2}（追加了新信息）

发现关联：
- 这篇素材和 [[已有素材]] 在 {某概念} 上有联系

别名建议：（仅当发现新同义词关系时显示）
- 建议添加到别名词表：{术语A} = {术语B}
```
