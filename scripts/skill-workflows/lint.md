# Lint 健康检查详细指南

执行 `lint` 工作流时读取本文件。

## Step 0：机械检查（必做）

```bash
bash "${SKILL_DIR}/scripts/lint-runner.sh" "${WIKI_PATH}"
# 严格门禁（CI 阻断 error，返回码 2）：
bash "${SKILL_DIR}/scripts/lint-runner.sh" "${WIKI_PATH}" --strict
# 结构化 JSON（支持管道透传）：
bash "${SKILL_DIR}/scripts/lint-runner.sh" "${WIKI_PATH}" --json
```

脚本一次扫描孤立页、index 一致性（原生兼容 `index.md` + `wiki/indexes/*.md`）、图片资产、source-signal 与全部 wikilink（歧义、断链、待创建、可移植路径冲突）。默认只读不改 Markdown。

## Step 1：AI 语义抽查（最近更新 10 页 + 随机抽查 10 页）

1. **矛盾信息**：核查不同页面观点是否冲突，标出双方来源。
2. **交叉引用缺失**：识别相关页面之间缺失的双向链接并给出建议。
3. **开机文件检查（`AGENTS.md`）**：
   - 缺失 → 建议基于 `index.md`、`purpose.md` 和实际目录生成一份薄的（只写慢变铁律与职责，不写易变计数）；
   - 已存在 → 抽查目录职责表是否与实际一致。
4. **置信度审计**：统计 `EXTRACTED` / `INFERRED` / `AMBIGUOUS` / `UNVERIFIED`，高亮 `AMBIGUOUS` 并抽查 `EXTRACTED` 是否可回溯原文。
5. **活跃主题蒸馏检查**：顺手运行 `python3 "${SKILL_DIR}/scripts/wiki-scale.py" distill-triggers "${WIKI_PATH}" --threshold 15`，提示需要专题蒸馏的过期 Topic。

## 输出报告模板（zh）

```text
知识库健康检查报告

检查范围：最近更新 10 页 + 随机抽查 10 页（共 {N} 页）

孤立页面：
- [[某页面]] → 建议从 [[相关页面]] 添加链接

断链：
- [[某概念]] → 建议创建新页面或改写目标

矛盾信息：
- 关于"XX"，[[页面A]] 说是 Y，[[页面B]] 说是 Z

缺失索引 / 开机文件（AGENTS.md） / 蒸馏提醒：
- ...

置信度报告：
- EXTRACTED / INFERRED / AMBIGUOUS / UNVERIFIED
```

## 问题处理边界

默认只展示报告，不自动改写。用户要求跟踪或研究时，按 [Review 指南](review.md) 记录问题并生成候选，经用户采用后才正式落盘。
