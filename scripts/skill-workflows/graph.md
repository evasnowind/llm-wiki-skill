# Graph 知识图谱生成指南（Mermaid + 交互式离线 HTML）

执行 `graph` 工作流时读取本文件。依赖：`jq` + `node`（不需要额外 `npm install`）。

## 1. 生成 Mermaid 静态图（`wiki/knowledge-graph.md`）

- 仅纳入有双向链接关系的节点（排除孤立节点）；关系超 50 条时仅保留度数 Top 30 节点，节点名超 10 字截断。
- 默认统一使用无标注箭头 `A --> B`，不自动猜测语义标签；用户可参考 `.wiki-schema.md` 关系词汇表（实现 / 依赖 / 对比 / 矛盾 / 衍生）手工给核心 3–5 条边加标。

## 2. 生成交互式图谱数据与离线 HTML

```bash
bash "${SKILL_DIR}/scripts/build-graph-data.sh" "${WIKI_PATH}"
bash "${SKILL_DIR}/scripts/build-graph-html.sh" "${WIKI_PATH}"
```

- `build-graph-data.sh` 计算 3 信号边权重（共引强度 / 来源重叠 / 类型亲和度）、Louvain 社区与规则 insights，成对写入 `wiki/graph-data.json` 与 `wiki/graph-warnings.json`（均建议列入 `.gitignore` 本地按需重建，不入 Git）。
- 节点身份采用库内相对路径；歧义链接不建边并记录候选；正常构建返回 `0`（仅工具/读取失败返回 `1`）。如需 CI 严格阻断，另运行 `node "${SKILL_DIR}/scripts/wiki-link-cli.js" check "${WIKI_PATH}" --strict`。
- `build-graph-html.sh` 生成离线可双击打开的三栏东方编辑部 × 数字山水图谱 `wiki/knowledge-graph.html`（内置告警详情最多 2 MiB gzip 裁剪）。

## 3. 展示 Insights 模板

先读取 `jq '.insights' "${WIKI_PATH}/wiki/graph-data.json"`，再输出：

```text
知识图谱已生成！共 {N} 个节点，{M} 条关联

图谱洞察：
- 惊人连接：{from} ↔ {to}（跨社区，权重 {weight}）
- 桥节点：{node}（连接 {count} 个社区）
- 知识缺口：{node}（度数 {degree}，建议补充素材）
- 稀疏社区：{community}（密度 {density}）

查看方式：
- 交互式（推荐）：双击 wiki/knowledge-graph.html
  （Safari 若拦截本地脚本，可在 wiki/ 下跑 `python3 -m http.server 8000` 访问）
- Mermaid 静态图：wiki/knowledge-graph.md
```
