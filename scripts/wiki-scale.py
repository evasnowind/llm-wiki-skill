#!/usr/bin/env python3
"""
llm-wiki 大规模知识库治理工具（零外部依赖，Python 3.8+）

子命令：
  rebuild-index <kb_root>     生成轻量根 index.md + wiki/indexes/ 分卷明细索引，并同步刷新 wiki/overview.md 实测计数
  check-entity <kb_root> <name> 归一化查重（文件名 / aliases / .wiki-schema.md 别名表），防重复建实体页
  distill-triggers <kb_root>  检查长期未更新的高活跃 Topic 与核心综合页，输出建议蒸馏清单
  archive-log <kb_root>       按季度归档早期 log.md 到 logs/log-YYYY-QN.md，保持根 log.md 轻量
  clean-inbox <kb_root>       预览 inbox/ 与 raw/ 的相同副本。--apply [--plan JSON] 将匹配项移入隔离区
"""

import argparse
import json
import os
import re
import stat
import sys
import tempfile

from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

import archive as kb_archive


def detect_eol(kb_root: Path) -> str:
    ga = kb_root / ".gitattributes"
    if ga.exists():
        txt = ga.read_text(encoding="utf-8", errors="ignore")
        if re.search(r"\*\.md\s+.*eol=crlf", txt):
            return "\r\n"
    idx = kb_root / "index.md"
    if idx.exists():
        raw = idx.read_bytes()[:4096]
        if b"\r\n" in raw:
            return "\r\n"
    return "\n"


def snapshot(path: Path):
    kb_archive.absolute_safe(path)
    return path.read_bytes() if path.exists() else None


def replace_bytes(path: Path, previous, content: bytes):
    """Publish through a unique sibling, refusing intervening user edits."""
    if previous == content:
        return
    stream = tempfile.NamedTemporaryFile(dir=path.parent, prefix=".wiki-scale-", suffix=".tmp", delete=False)
    tmp = Path(stream.name)
    try:
        with stream:
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        if snapshot(path) != previous:
            kb_archive.fail("source_changed")
        os.replace(tmp, path)
        kb_archive.sync_directory(path.parent)
    finally:
        tmp.unlink(missing_ok=True)


def read_text(path: Path) -> str:
    return path.read_bytes().decode("utf-8", errors="ignore").replace("\r\n", "\n")


def parse_frontmatter_list(fm: str, key: str) -> list:
    """Parse both inline YAML arrays (key: [a, b]) and multi-line YAML block lists."""
    lines = fm.splitlines()
    pattern = re.compile(rf"^{re.escape(key)}\s*:(.*)$", re.IGNORECASE)
    for idx, line in enumerate(lines):
        m = pattern.match(line)
        if not m:
            continue
        rest = m.group(1).strip()
        if rest.startswith("["):
            end_bracket = rest.find("]")
            inner = rest[1:end_bracket] if end_bracket >= 0 else rest[1:]
            return [
                item.strip().strip('"').strip("'")
                for item in inner.split(",")
                if item.strip().strip('"').strip("'")
            ]
        if rest:
            val = rest.strip().strip('"').strip("'")
            return [val] if val else []
        items = []
        for sub in lines[idx + 1 :]:
            if not sub.strip() or sub.lstrip().startswith("#"):
                continue
            m_item = re.match(r"^[ \t]*-\s+(.*)$", sub)
            if m_item:
                val = m_item.group(1).strip().strip('"').strip("'")
                if val:
                    items.append(val)
            else:
                break
        return items
    return []


def extract_wikilinks(body: str) -> list:
    """Extract wikilink targets from Markdown body, skipping fenced code blocks and inline code."""
    links = []
    fence = None
    for line in body.splitlines():
        if fence:
            if re.fullmatch(r" {0,3}" + re.escape(fence[0]) + "{" + str(len(fence)) + r",}\s*", line):
                fence = None
            continue
        opening = re.match(r"^ {0,3}(`{3,}|~{3,})", line)
        if opening:
            fence = opening.group(1)
            continue
        cleaned = re.sub(r"`[^`]*`", "", line)
        for raw_link in re.findall(r"(?<!!)\[\[([^\]]+)\]\]", cleaned):
            target = re.split(r"\\?\|", raw_link, maxsplit=1)[0].split("#", 1)[0].strip()
            if target:
                links.append(target)
    return links


def extract_summary_and_meta(path: Path) -> dict:
    txt = read_text(path)
    fm = ""
    body = txt
    if txt.startswith("---"):
        end = txt.find("\n---", 3)
        if end > 0:
            fm = txt[3:end]
            body = txt[end + 4 :]

    updated = ""
    m = re.search(r"^updated:\s*(\d{4}-\d{2}-\d{2})", fm, re.MULTILINE)
    if m:
        updated = m.group(1)
    else:
        m = re.search(r"^created:\s*(\d{4}-\d{2}-\d{2})", fm, re.MULTILINE)
        if m:
            updated = m.group(1)

    aliases = parse_frontmatter_list(fm, "aliases")
    tags = parse_frontmatter_list(fm, "tags")

    quote = ""
    for line in body.splitlines()[:25]:
        s = line.strip()
        if s.startswith("> "):
            quote = re.sub(r"\s+", " ", s[2:].strip())
            break
    # 先把 [[path|alias]] / [[path\|alias]] 归一为 alias、[[target]] 归一为 target，再截断长度
    quote = re.sub(r"\[\[[^\[\]|]+\\?\|([^\[\]]+)\]\]", r"\1", quote)
    quote = quote.replace("`", "'").replace("[[", "").replace("]]", "")
    if len(quote) > 88:
        quote = quote[:85] + "..."

    links = extract_wikilinks(body)
    return {
        "updated": updated,
        "aliases": aliases,
        "tags": tags,
        "quote": quote,
        "links": links,
    }


def norm_key(name: str) -> str:
    return re.sub(r"[\s\-_\.·/]+", "", name.strip().lower())


def parse_schema_aliases(kb_root: Path) -> list:
    schema = kb_root / ".wiki-schema.md"
    if not schema.exists():
        return []
    txt = read_text(schema)
    groups = []
    in_alias = False
    for line in txt.splitlines():
        if re.match(r"^#{1,6}\s", line):
            in_alias = bool(re.search(r"别名|alias\s+table", line, re.IGNORECASE))
            continue
        if not in_alias:
            continue
        stripped = line.strip()
        if not stripped or stripped.startswith(("```", "~~~", "-", "*", "|", ">")):
            continue
        if "=" in stripped:
            parts = [p.strip() for p in stripped.split("=") if p.strip()]
            if len(parts) >= 2:
                groups.append(parts)
    return groups


def quarter_of(stem: str) -> str:
    m = re.match(r"^(\d{4})-(\d{2})", stem)
    if not m:
        return "other"
    year, month = int(m.group(1)), int(m.group(2))
    q = (month - 1) // 3 + 1
    return f"{year}-Q{q}"


NAV_START = "<!-- llm-wiki:scale "
NAV_END = "<!-- /llm-wiki:scale -->"


def generated(name, text, eol):
    body = text.replace("\r\n", "\n").rstrip("\n") + "\n"
    checksum = kb_archive.digest((name + "\n" + body).encode("utf-8"))
    return (NAV_START + checksum + " -->\n" + body + NAV_END + "\n").replace("\n", eol)


def split_navigation(text):
    """Retain everything outside our single verified block, including Review pairs."""
    if NAV_START not in text and NAV_END not in text:
        separator = "" if not text or text.endswith("\n") else "\n"
        return text + separator, "", ""
    if text.count(NAV_START) != 1 or text.count(NAV_END) != 1:
        kb_archive.fail("navigation_changed")
    before, _, rest = text.partition(NAV_START)
    block, _, after = rest.partition(NAV_END)
    _, _, body = block.partition("\n")
    if (NAV_START + block + NAV_END).replace("\r\n", "\n") != generated("index.md", body, "\n").rstrip("\n"):
        kb_archive.fail("navigation_changed")
    return before, body, re.sub(r"^\r?\n", "", after, count=1)


def owned_shard(path, data):
    if not data:
        return False
    text = data.decode("utf-8").replace("\r\n", "\n")
    _, _, body = text.partition("\n")
    return text == generated(path.name, body.partition(NAV_END)[0], "\n")


def legacy_auto_shard(data):
    if not data:
        return False
    head = "\n".join(data.decode("utf-8", errors="ignore").replace("\r\n", "\n").splitlines()[:5])
    return "> 自动生成：" in head and "[[index.md|知识库总导航]]" in head


def publish_index(root, lines, shards, eol, previous, adopt_legacy=False):
    directory = root / "wiki/indexes"
    kb_archive.absolute_safe(directory).mkdir(exist_ok=True)
    prev_text = (previous or b"").decode("utf-8")
    if adopt_legacy and NAV_START not in prev_text and NAV_END not in prev_text:
        if prev_text.lstrip().startswith("# 知识库索引（分层导航）") and "<!-- review-target:" not in prev_text:
            before, old, after = "", "", ""
        else:
            kb_archive.fail("legacy_navigation_unrecognized")
    else:
        before, old, after = split_navigation(prev_text)
    retained = before + after
    existing = set(re.findall(r"\[\[(wiki/[^\]|#]+?\.md)(?=[|#\]])", retained))
    review_targets = set(re.findall(r"<!-- review-target:([0-9a-f]{24}) -->", retained))
    planned = {}
    # v3.8.0 shards have no ownership proof. Never overwrite unknown files unless explicitly adopting legacy shards.
    names = {}
    for name, body in shards.items():
        for candidate in (name, "scale-" + name):
            path = directory / candidate
            data = snapshot(path)
            adoptable = adopt_legacy and candidate == name and legacy_auto_shard(data)
            if data is None or owned_shard(path, data) or adoptable:
                names["wiki/indexes/" + name] = "wiki/indexes/" + candidate
                planned[path] = (data, generated(candidate, body, eol).encode("utf-8"))
                break
        else:
            kb_archive.fail("shard_conflict")

    navigation = []
    for line in lines:
        link = re.match(r"^- \[\[(wiki/.+?\.md)\|", line)
        if link:
            target = link.group(1)
            actual = names.get(target, target)
            if actual in existing or kb_archive.digest(actual.encode("utf-8"))[:24] in review_targets:
                continue
            line = line.replace(target, actual, 1)
        navigation.append(line)
    result = (before + generated("index.md", "\n".join(navigation), eol) + after).encode("utf-8")
    # No old destination disappears until all new links can resolve.
    for path, (was, data) in planned.items():
        replace_bytes(path, was, data)
    replace_bytes(root / "index.md", previous, result)
    for name in set(re.findall(r"\[\[wiki/indexes/([a-zA-Z0-9-]+\.md)\|", old)):
        path = directory / name
        if path not in planned and "wiki/indexes/" + name not in existing and owned_shard(path, snapshot(path)):
            path.unlink()
    return len(result)


def cmd_rebuild_index(args) -> int:
    kb_root = Path(args.kb_root).resolve()
    wiki = kb_root / "wiki"
    if not wiki.exists():
        print(f"ERROR: wiki/ not found under {kb_root}", file=sys.stderr)
        return 1

    kb_archive.checked(kb_root, "wiki")
    previous = snapshot(kb_root / "index.md")
    eol = detect_eol(kb_root)
    today = date.today().isoformat()

    sources = sorted((wiki / "sources").glob("*.md")) if (wiki / "sources").exists() else []
    entities = sorted((wiki / "entities").glob("*.md")) if (wiki / "entities").exists() else []
    topics = sorted((wiki / "topics").glob("*.md")) if (wiki / "topics").exists() else []
    comparisons = sorted((wiki / "comparisons").glob("*.md")) if (wiki / "comparisons").exists() else []
    synthesis = sorted((wiki / "synthesis").glob("*.md")) if (wiki / "synthesis").exists() else []
    synthesis_sessions = sorted((wiki / "synthesis" / "sessions").glob("*.md")) if (wiki / "synthesis" / "sessions").exists() else []
    queries = sorted((wiki / "queries").glob("*.md")) if (wiki / "queries").exists() else []

    all_wiki_md = [
        p for p in wiki.rglob("*.md")
        if "indexes" not in p.relative_to(wiki).parts
    ]

    # Compute per-page deduplicated entity in-degree across wiki pages (excluding wiki/indexes/)
    entity_stems = {f.stem for f in entities}
    in_deg = Counter()
    meta_cache = {}
    for p in all_wiki_md:
        meta = extract_summary_and_meta(p)
        meta_cache[p] = meta
        seen_targets = set()
        for target in meta["links"]:
            if not target or target.startswith("raw/") or target.startswith("inbox/"):
                continue
            normalized = target[:-3] if target.endswith(".md") else target
            if "/" in normalized:
                if not normalized.startswith("wiki/entities/"):
                    continue
                stem = normalized.split("/")[-1]
            else:
                stem = normalized
            if stem not in entity_stems:
                continue
            if p.parent == (wiki / "entities") and stem == p.stem:
                continue
            seen_targets.add(stem)
        for stem in seen_targets:
            in_deg[stem] += 1

    shards = {}

    # 1. Shard sources by quarter
    src_by_q = defaultdict(list)
    for f in sources:
        src_by_q[quarter_of(f.stem)].append(f)

    source_shards = []
    for q in sorted(src_by_q.keys(), reverse=True):
        files = sorted(src_by_q[q], key=lambda x: x.stem, reverse=True)
        shard_name = f"sources-{q}.md"
        source_shards.append((q, shard_name, len(files)))
        lines = [
            f"# 素材摘要分卷索引（{q}）",
            "",
            f"> 自动生成：{today} | 共 {len(files)} 篇 | 返回 [[index.md|知识库总导航]]",
            "",
        ]
        by_month = defaultdict(list)
        for f in files:
            m = re.match(r"^(\d{4}-\d{2})", f.stem)
            by_month[m.group(1) if m else "未标注日期"].append(f)
        for mon in sorted(by_month.keys(), reverse=True):
            lines.append(f"## {mon}")
            lines.append("")
            for f in by_month[mon]:
                qtxt = meta_cache.get(f, {}).get("quote", "")
                suffix = f" — {qtxt}" if qtxt else ""
                lines.append(f"- [[wiki/sources/{f.name}|{f.stem}]]{suffix}")
            lines.append("")
        shards[shard_name] = "\n".join(lines)

    # 2. Shard entities into core (in_deg >= 5) and longtail (in_deg < 5)
    core_entities = sorted(
        [f for f in entities if in_deg[f.stem] >= 5],
        key=lambda x: (-in_deg[x.stem], x.stem.lower()),
    )
    longtail_entities = sorted(
        [f for f in entities if in_deg[f.stem] < 5],
        key=lambda x: x.stem.lower(),
    )

    core_lines = [
        "# 核心实体分卷索引（入链 ≥ 5）",
        "",
        f"> 自动生成：{today} | 共 {len(core_entities)} 个核心实体 | 返回 [[index.md|知识库总导航]]",
        "",
    ]
    for f in core_entities:
        qtxt = meta_cache.get(f, {}).get("quote", "")
        deg = in_deg[f.stem]
        suffix = f" — {qtxt}" if qtxt else ""
        core_lines.append(f"- [[wiki/entities/{f.name}|{f.stem}]]（{deg}链）{suffix}")
    shards["entities-core.md"] = "\n".join(core_lines)

    lt_lines = [
        "# 长尾实体分卷索引（入链 < 5）",
        "",
        f"> 自动生成：{today} | 共 {len(longtail_entities)} 个长尾实体 | 返回 [[index.md|知识库总导航]]",
        "",
    ]
    for f in longtail_entities:
        qtxt = meta_cache.get(f, {}).get("quote", "")
        suffix = f" — {qtxt}" if qtxt else ""
        lt_lines.append(f"- [[wiki/entities/{f.name}|{f.stem}]]{suffix}")
    shards["entities-longtail.md"] = "\n".join(lt_lines)

    # 3. Build lightweight root index.md (< 20 KB) keeping standard section headings
    total_wiki = len(all_wiki_md)
    idx_lines = [
        "# 知识库索引（分层导航）",
        "",
        f"> 最后更新：{today} | 本页为轻量根导航（明细已按分卷收纳于 `wiki/indexes/`，查全库请优先用 `query-cli.js search`）",
        "",
        "---",
        "",
        "## 概览",
        "",
        f"- 素材总数：{len(sources)}",
        f"- 实体页总数：{len(entities)}（核心 ≥5 链：{len(core_entities)} / 长尾：{len(longtail_entities)}）",
        f"- 主题页总数：{len(topics)}",
        f"- 综合分析：{len(synthesis)}（另含会话结晶 {len(synthesis_sessions)} 篇）",
        f"- 对比分析：{len(comparisons)}",
        f"- 问答记录：{len(queries)}",
        f"- Wiki 页面总数：{total_wiki}（不含 `wiki/indexes/` 分卷索引）",
        "",
        "## 分卷明细索引",
        "",
        f"- [[wiki/indexes/entities-core.md|核心实体索引（{len(core_entities)} 个）]]",
        f"- [[wiki/indexes/entities-longtail.md|长尾实体索引（{len(longtail_entities)} 个）]]",
    ]
    for q, sname, cnt in source_shards:
        idx_lines.append(f"- [[wiki/indexes/{sname}|素材摘要 {q}（{cnt} 篇）]]")

    idx_lines += ["", "## 综合分析", ""]
    for f in synthesis:
        qtxt = meta_cache.get(f, {}).get("quote", "")
        suffix = f" — {qtxt}" if qtxt else ""
        idx_lines.append(f"- [[wiki/synthesis/{f.name}|{f.stem}]]{suffix}")
    if synthesis_sessions:
        idx_lines.append("")
        idx_lines.append("### 会话结晶")
        idx_lines.append("")
        for f in synthesis_sessions:
            idx_lines.append(f"- [[wiki/synthesis/sessions/{f.name}|{f.stem}]]")

    idx_lines += ["", "## 对比分析", ""]
    for f in comparisons:
        qtxt = meta_cache.get(f, {}).get("quote", "")
        suffix = f" — {qtxt}" if qtxt else ""
        idx_lines.append(f"- [[wiki/comparisons/{f.name}|{f.stem}]]{suffix}")

    idx_lines += ["", "## 主题页", ""]
    for f in topics:
        qtxt = meta_cache.get(f, {}).get("quote", "")
        upd = meta_cache.get(f, {}).get("updated", "")
        upd_tag = f" ({upd})" if upd else ""
        suffix = f" — {qtxt}" if qtxt else ""
        idx_lines.append(f"- [[wiki/topics/{f.name}|{f.stem}]]{upd_tag}{suffix}")

    idx_lines += ["", "## 实体页", "", "> 仅展示 Top 30 高连接核心实体，完整列表见上方「核心实体索引 / 长尾实体索引」", ""]
    for f in core_entities[:30]:
        qtxt = meta_cache.get(f, {}).get("quote", "")
        suffix = f" — {qtxt}" if qtxt else ""
        idx_lines.append(f"- [[wiki/entities/{f.name}|{f.stem}]]（{in_deg[f.stem]}链）{suffix}")

    idx_lines += ["", "## 素材摘要", "", "> 仅展示最新 25 篇素材，完整历史按季度分卷见上方「素材摘要分卷索引」", ""]
    recent_sources = sorted(sources, key=lambda x: x.stem, reverse=True)[:25]
    for f in recent_sources:
        qtxt = meta_cache.get(f, {}).get("quote", "")
        suffix = f" — {qtxt}" if qtxt else ""
        idx_lines.append(f"- [[wiki/sources/{f.name}|{f.stem}]]{suffix}")

    idx_lines += ["", "## 问答记录", ""]
    for f in sorted(queries, key=lambda x: x.stem, reverse=True):
        qtxt = meta_cache.get(f, {}).get("quote", "")
        suffix = f" — {qtxt}" if qtxt else ""
        idx_lines.append(f"- [[wiki/queries/{f.name}|{f.stem}]]{suffix}")

    # Decode the original before publishing. Only the count cells may change.
    ov = wiki / "overview.md"
    ov_bytes = snapshot(ov)
    if ov_bytes is not None:
        ov_txt = ov_bytes.decode("utf-8")
        replacements = [
            (r"(\|\s*(?:素材|Sources)\s*\|\s*)\d+(\s*\|)", rf"\g<1>{len(sources)}\g<2>"),
            (r"(\|\s*(?:实体|Entities)\s*\|\s*)\d+(\s*\|)", rf"\g<1>{len(entities)}\g<2>"),
            (r"(\|\s*(?:主题|Topics)\s*\|\s*)\d+(\s*\|)", rf"\g<1>{len(topics)}\g<2>"),
            (r"(\|\s*(?:对比|Comparisons)\s*\|\s*)\d+(\s*\|)", rf"\g<1>{len(comparisons)}\g<2>"),
            (r"(\|\s*(?:综合|Synthesis)\s*\|\s*)\d+(\s*\|)", rf"\g<1>{len(synthesis)}\g<2>"),
        ]
        new_ov = ov_txt
        for pat, rep in replacements:
            new_ov = re.sub(pat, rep, new_ov)

    index_bytes = publish_index(kb_root, idx_lines, shards, eol, previous, adopt_legacy=getattr(args, "adopt_legacy", False))
    if ov_bytes is not None:
        replace_bytes(ov, ov_bytes, new_ov.encode("utf-8"))

    res = {
        "index_bytes": index_bytes,
        "shards_written": len(source_shards) + 2,
        "counts": {
            "sources": len(sources),
            "entities": len(entities),
            "core_entities": len(core_entities),
            "topics": len(topics),
            "synthesis": len(synthesis),
            "comparisons": len(comparisons),
            "queries": len(queries),
            "total_wiki": total_wiki,
        },
    }
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0


def cmd_check_entity(args) -> int:
    kb_root = Path(args.kb_root).resolve()
    entities_dir = kb_root / "wiki" / "entities"
    cand = args.name.strip()
    cand_norm = norm_key(cand)

    # Build lookup from schema aliases
    alias_groups = parse_schema_aliases(kb_root)
    schema_canonical = None
    for grp in alias_groups:
        if any(norm_key(g) == cand_norm for g in grp):
            schema_canonical = grp[0]
            break

    # Scan existing entity files & aliases
    exact_match = None
    norm_match = None
    alias_match = None
    if entities_dir.exists():
        for f in sorted(entities_dir.glob("*.md")):
            if f.stem == cand:
                exact_match = f
                break
            if norm_key(f.stem) == cand_norm and norm_match is None:
                norm_match = f
            meta = extract_summary_and_meta(f)
            if any(norm_key(a) == cand_norm for a in meta["aliases"]) and alias_match is None:
                alias_match = f
            if schema_canonical and norm_key(f.stem) == norm_key(schema_canonical) and alias_match is None:
                alias_match = f

    hit = exact_match or norm_match or alias_match
    matched_by = "exact" if exact_match else ("normalized_name" if norm_match else ("alias_or_schema" if alias_match else None))
    out = {
        "candidate": cand,
        "exists": hit is not None,
        "matched_by": matched_by,
        "canonical": hit.stem if hit else (schema_canonical or cand),
        "path": f"wiki/entities/{hit.name}" if hit else None,
        "schema_group_canonical": schema_canonical,
    }
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0


def cmd_distill_triggers(args) -> int:
    kb_root = Path(args.kb_root).resolve()
    wiki = kb_root / "wiki"
    topics_dir = wiki / "topics"
    sources_dir = wiki / "sources"
    threshold = args.threshold

    # Map source stems -> created/date prefix & links
    source_dates = {}
    link_to_sources = defaultdict(list)
    for sf in sources_dir.glob("*.md"):
        m = re.match(r"^(\d{4}-\d{2}-\d{2})", sf.stem)
        sdate = m.group(1) if m else "0000-00-00"
        source_dates[sf.stem] = sdate
        meta = extract_summary_and_meta(sf)
        for target in set(meta["links"]):
            t = target.split("/")[-1]
            if t.endswith(".md"):
                t = t[:-3]
            link_to_sources[t].append((sdate, sf.stem))

    triggers = []
    for tf in sorted(topics_dir.glob("*.md")):
        meta = extract_summary_and_meta(tf)
        t_upd = meta["updated"] or "0000-00-00"
        clean_name = tf.stem.replace("主题-", "")
        # Count sources referencing this topic or its matching entity after topic's updated date
        cand_sources = {}
        for key in {tf.stem, clean_name}:
            for sdate, sname in link_to_sources.get(key, []):
                if sdate > t_upd:
                    cand_sources[sname] = sdate
        if len(cand_sources) >= threshold:
            triggers.append({
                "topic": tf.stem,
                "path": f"wiki/topics/{tf.name}",
                "last_updated": t_upd,
                "newer_linked_sources": len(cand_sources),
                "latest_source_date": max(cand_sources.values()),
            })

    triggers.sort(key=lambda x: -x["newer_linked_sources"])
    print(json.dumps({"threshold": threshold, "triggers": triggers}, ensure_ascii=False, indent=2))
    return 0


def split_log(text):
    """Keep exact line endings. A Review entry starts one line before its heading."""
    lines = text.splitlines(keepends=True)
    starts = []
    fence = None
    for i, line in enumerate(lines):
        if fence:
            if re.fullmatch(r" {0,3}" + re.escape(fence[0]) + "{" + str(len(fence)) + r",}\s*", line):
                fence = None
            continue
        opening = re.match(r"^ {0,3}(`{3,}|~{3,})", line)
        if opening:
            fence = opening.group(1)
            continue
        match = re.match(r"^##[ \t]+([0-9]{4}-[0-9]{2}-[0-9]{2})\b", line)
        if match:
            try:
                day = date.fromisoformat(match.group(1))
            except ValueError:
                continue
            marked = i > 0 and re.fullmatch(r"<!-- review-adopt:[^>\r\n]+ -->\s*", lines[i-1])
            starts.append((i-1 if marked else i, day))
    if not starts:
        return text, []
    ends = [start for start, _ in starts[1:]] + [len(lines)]
    return "".join(lines[:starts[0][0]]), [
        (day, "".join(lines[start:end])) for (start, day), end in zip(starts, ends)
    ]


def cmd_archive_log(args) -> int:
    if args.keep_months < 1:
        kb_archive.fail("invalid_keep_months")
    root = Path(args.kb_root)
    log_path = root / "log.md"
    previous = snapshot(log_path)
    if previous is None:
        kb_archive.fail("missing_log")
    header, entries = split_log(previous.decode("utf-8"))
    if not entries:
        print(json.dumps({"archived": 0, "kept": 0}))
        return 0

    latest = max(day for day, _ in entries)
    year, month = divmod(latest.year * 12 + latest.month - args.keep_months, 12)
    cutoff = date(year, month + 1, 1) if year > 0 else date.min
    keep = []
    by_quarter = defaultdict(list)
    for day, content in entries:
        if day >= cutoff:
            keep.append(content)
        else:
            by_quarter[quarter_of(day.isoformat())].append(content)
    if not by_quarter:
        print(json.dumps({"archived": 0, "kept": len(keep), "cutoff": cutoff.isoformat()}))
        return 0

    kb_archive.absolute_safe(root / "logs").mkdir(exist_ok=True)
    eol = "\r\n" if b"\r\n" in previous else "\n"
    planned = {}
    # A crash can leave a subset of the quarters published. A matching batch
    # must already contain every original byte before we may trim log.md.
    operation = kb_archive.digest(previous)
    for quarter, blocks in sorted(by_quarter.items()):
        relative = f"logs/log-{quarter}.md"
        original = snapshot(root / relative)
        prefix = original if original is not None else f"# 操作日志归档（{quarter}）{eol}".encode("utf-8")
        marker = f"<!-- llm-wiki:archive-log:{operation}:{quarter} -->".encode("ascii")
        batch = marker + eol.encode("ascii") + "".join(blocks).encode("utf-8")
        if marker in prefix:
            if batch not in prefix:
                kb_archive.fail("archive_log_conflict")
            updated = prefix
        else:
            updated = prefix + eol.encode("ascii") + batch
        planned[relative] = (original, updated)

    for relative, (original, updated) in planned.items():
        replace_bytes(root / relative, original, updated)
    for relative, (_, expected) in planned.items():
        if snapshot(root / relative) != expected:
            kb_archive.fail("archive_log_conflict")
    if "`logs/`" not in header:
        header += f"> 历史归档见 `logs/`{eol}{eol}"
    replace_bytes(log_path, previous, (header + "".join(keep)).encode("utf-8"))

    print(json.dumps({
        "cutoff": cutoff.isoformat(),
        "archived_entries": len(entries) - len(keep),
        "kept_entries": len(keep),
        "archive_files": list(planned),
        "new_log_bytes": log_path.stat().st_size,
    }, ensure_ascii=False, indent=2))
    return 0


def regular_files(root: Path, folder: str):
    """Walk only regular files; never descend through links or Windows junctions."""
    top = root / folder
    if not top.exists():
        return
    kb_archive.checked(root, folder)
    for parent, dirs, names in os.walk(top):
        directory = Path(parent)
        dirs[:] = sorted(d for d in dirs if not kb_archive.linked((directory / d).lstat())
                         and not kb_archive.transient(d))
        for name in sorted(names):
            path = directory / name
            info = path.lstat()
            if stat.S_ISREG(info.st_mode) and not kb_archive.linked(info) and not kb_archive.transient(name):
                yield path.relative_to(root).as_posix(), info.st_size


def fingerprint(root, relative):
    with kb_archive.safe_open(root, relative) as stream:
        return kb_archive.stream_hash(stream, kb_archive.DEFAULTS["max_file_bytes"])


def cmd_clean_inbox(args) -> int:
    root = Path(args.kb_root).resolve()
    originals = defaultdict(list)
    for relative, size in regular_files(root, "raw"):
        # A Markdown package's generated reading copy is not an original.
        if relative.startswith("raw/markdown/") and not re.match(r"^raw/markdown/[^/]+/[^/]+/files/", relative):
            continue
        originals[(Path(relative).name, size)].append(relative)

    removable, kept, hashes = [], [], {}
    for source, size in regular_files(root, "inbox"):
        name = Path(source).name
        base = re.sub(r" 2(\.[^.]+)$", r"\1", name)
        candidates = originals.get((name, size), []) + (originals.get((base, size), []) if base != name else [])
        if candidates and size <= kb_archive.DEFAULTS["max_file_bytes"]:
            expected = fingerprint(root, source)
            for raw in candidates:
                if raw not in hashes:
                    hashes[raw] = fingerprint(root, raw)
                if hashes[raw] == expected:
                    removable.append({"source": source, "raw": raw, "size": size,
                                      "sha256": expected[1], "reason": "identical_bytes"})
                    break
            else:
                kept.append(source)
        else:
            kept.append(source)

    if args.plan:
        # Restrict a fresh scan to the approved pairs; never follow paths from a plan.
        plan = json.loads(Path(args.plan).read_text(encoding="utf-8-sig"))
        approved = plan.get("removable") if isinstance(plan, dict) else None
        if not isinstance(approved, list) or plan.get("applied") is not False:
            kb_archive.fail("invalid_cleanup_plan")
        current = {item["source"]: item for item in removable}
        for item in approved:
            if not isinstance(item, dict) or not isinstance(item.get("source"), str) or current.pop(item["source"], None) != item:
                kb_archive.fail("stale_cleanup_plan")
        kept.extend(current)
        removable = approved

    if args.apply and removable:
        # Preflight-verify every candidate before moving any file to minimize partial moves.
        for item in removable:
            expected = (item["size"], item["sha256"])
            if any(fingerprint(root, item[key]) != expected for key in ("source", "raw")):
                kb_archive.fail("source_changed")
        trash = root / ".wiki-trash"
        trash.mkdir(exist_ok=True)
        kb_archive.checked(root, ".wiki-trash")
        batch = Path(tempfile.mkdtemp(prefix="inbox-", dir=trash))
        for item in removable:
            expected = (item["size"], item["sha256"])
            if any(fingerprint(root, item[key]) != expected for key in ("source", "raw")):
                kb_archive.fail("source_changed")
            target = batch / item["source"]
            target.parent.mkdir(parents=True, exist_ok=True)
            kb_archive.checked(root, item["source"]).rename(target)
            item["quarantine"] = target.relative_to(root).as_posix()
        # Prune completely empty subdirectories left under inbox/ (never follow symlinks or touch inbox/ root).
        inbox_root = root / "inbox"
        if inbox_root.exists() and not kb_archive.linked(inbox_root.lstat()):
            for parent, dirs, _ in os.walk(inbox_root, topdown=False):
                for name in dirs:
                    sub = Path(parent) / name
                    try:
                        if not kb_archive.linked(sub.lstat()):
                            sub.rmdir()
                    except OSError:
                        pass

    print(json.dumps({
        "applied": args.apply, "removable_count": len(removable), "removable": removable,
        "kept_count": len(kept), "kept_files": kept[:30],
    }, ensure_ascii=False, indent=2))
    return 0


def check_pending_publications(root):
    # Only hot journals can be pending. Check them under the same lock as Review/export.
    folder = ".wiki-review/journals"
    try:
        directory = kb_archive.checked(root, folder)
    except FileNotFoundError:
        return
    for path in directory.iterdir():
        relative = folder + "/" + path.name
        if kb_archive.transient(relative):
            continue
        if path.suffix != ".json" or not kb_archive.CANDIDATE.fullmatch(path.stem):
            kb_archive.fail("invalid_review_journal")
        data = kb_archive.read_file(root, relative, kb_archive.MAX_JOURNAL)
        kb_archive.require_committed_journal(kb_archive.parse_json(data, "invalid_review_journal"), path.stem)


def main() -> int:
    parser = argparse.ArgumentParser(description="llm-wiki 大规模知识库治理 CLI")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p1 = sub.add_parser("rebuild-index", help="重建轻量根 index.md 与 wiki/indexes/ 分卷索引并刷新 overview.md")
    p1.add_argument("kb_root")
    p1.add_argument("--adopt-legacy", action="store_true", help="显式将 v3.7.1/v3.8.0 无校验标记的分层索引平滑升级为 v3.8.1 托管格式")
    p1.set_defaults(func=cmd_rebuild_index)

    p2 = sub.add_parser("check-entity", help="新建实体前归一化查重与别名表核对")
    p2.add_argument("kb_root")
    p2.add_argument("name")
    p2.set_defaults(func=cmd_check_entity)

    p3 = sub.add_parser("distill-triggers", help="扫描需要周期蒸馏的高活跃主题页")
    p3.add_argument("kb_root")
    p3.add_argument("--threshold", type=int, default=15)
    p3.set_defaults(func=cmd_distill_triggers)

    p4 = sub.add_parser("archive-log", help="按季度归档早期 log.md")
    p4.add_argument("kb_root")
    p4.add_argument("--keep-months", type=int, default=2)
    p4.set_defaults(func=cmd_archive_log)

    p5 = sub.add_parser("clean-inbox", help="检查或清理 inbox/ 中已入库 raw/ 的重复文件")
    p5.add_argument("kb_root")
    p5.add_argument("--apply", action="store_true", help="复核后移入 .wiki-trash/，默认只预览")
    p5.add_argument("--plan", help="只处理先前预览 JSON 中仍完全匹配的文件")
    p5.set_defaults(func=cmd_clean_inbox)

    args = parser.parse_args()
    if getattr(args, "plan", None) is not None and (not args.apply or not args.plan):
        parser.error("--plan requires --apply and a non-empty path")
    try:
        if args.cmd in ("rebuild-index", "archive-log") or getattr(args, "apply", False):
            root = Path(args.kb_root)
            if kb_archive.linked(root.lstat()) or not root.is_dir():
                kb_archive.fail("invalid_root")
            args.kb_root = root.resolve()
            with kb_archive.review_lock(args.kb_root):
                check_pending_publications(args.kb_root)
                return args.func(args)
        return args.func(args)
    except kb_archive.ArchiveError as error:
        print(json.dumps({"ok": False, "error": str(error)}), file=sys.stderr)
    except (OSError, ValueError):
        print(json.dumps({"ok": False, "error": "scale_failed"}), file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
