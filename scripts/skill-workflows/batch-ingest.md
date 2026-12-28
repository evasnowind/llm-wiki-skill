# 批量只读收件箱流水线（batch-ingest）

适用于外部只读素材批量落盘到 `inbox/YYYY-MM-DD/`（如微信公众号同步助手、网页剪藏批量导入）的高频场景。
与面向“持续手工修订笔记”的 [Markdown 保真更新](markdown.md) 形成**双轨分工**：

- **精细修订轨**（`markdown-cli` + `review-cli`）：个人持续修改的笔记、深度研究、矛盾裁决。
- **批量只读轨**（本指南）：外部只读文章批量归档入库，减少仪式感、严守本体卫生。

## 标准四阶段流水线

### Phase 1：勘察与去重
1. 预览 `inbox/` 中有相同原件的文件。`同步助手_*.md` 和 ` 2.md` 也必须核对内容，不能仅凭文件名排除。
   ```bash
   python3 "${SKILL_DIR}/scripts/wiki-scale.py" clean-inbox "${WIKI_PATH}"
   ```
2. 对剩余新文件做正文指纹去重（比对 `raw/articles/` 已有正文），避免标题相似假阳性误杀，也避免真重复建页。

### Phase 2：保留原件与图片引用
1. 将新增文章与图片按原始字节复制到 `raw/articles/<日期>/`，保留相对目录。若同名文件内容不同，使用独立子目录，保留两份。图片链接仅在生成的摘要页中按库内路径改写。
2. 验证原件与副本一致，确认摘要页不依赖 `inbox/` 且图片可用。保留收件箱原件，直至用户选择清理。

### Phase 3：分级建页与本体卫生守卫
1. **分级处理**：
   - 完整处理（> 1000 字且命中 `purpose.md` 核心领域）：写 `wiki/sources/YYYY-MM-DD-短标题.md`，按规则更新/复用实体页。
   - 简化处理（< 1000 字或属泛娱乐/一次性热点）：只写简化摘要页，**不建实体页**、不改写 `topics/`。
2. **实体 2-Source 门槛与查重**：
   - 首次出现的非核心短语/金句**不新建实体页**，仅在摘要正文加粗。
   - 准备新建实体页前，必须先跑查重：
     ```bash
     python3 "${SKILL_DIR}/scripts/wiki-scale.py" check-entity "${WIKI_PATH}" "<候选实体名>"
     ```
   - 若 `exists: true`，直接复用规范实体并补充 `sources` 与 `aliases`。
3. **路径式双链 & 受控标签**：
   - 新写链接优先用 `[[wiki/entities/X|X]]`、`[[wiki/sources/Y|Y]]` 防同名歧义；
   - `tags` 严格从 `.wiki-schema.md` 的受控一级标签表中选取 2–4 个。

### Phase 4：收尾、清理与增量门禁
1. 按 [ingest 指南](ingest.md) 更新摘要页、缓存、索引入口和日志。
2. 需要重建分卷时才运行 `python3 "${SKILL_DIR}/scripts/wiki-scale.py" rebuild-index "${WIKI_PATH}"`。保留生成区域之外的手写导航和 Review 标记。
3. 默认只预览重复副本，报告 `source`、`raw`、`size` 和 `sha256`。
   ```bash
   python3 "${SKILL_DIR}/scripts/wiki-scale.py" clean-inbox "${WIKI_PATH}"
   ```
   用户要求清理时，将预览 JSON 保存在库外，`removable` 只保留选中的条目，追加参数 `--apply --plan "<预览文件>"` 执行。若文件有变化，先重新预览。执行结果中的 `quarantine` 指向隔离副本，恢复时核对摘要并移回空闲的 `source` 路径。
4. 检查是否有主题触发周期蒸馏阈值：
   ```bash
   python3 "${SKILL_DIR}/scripts/wiki-scale.py" distill-triggers "${WIKI_PATH}" --threshold 15
   ```
