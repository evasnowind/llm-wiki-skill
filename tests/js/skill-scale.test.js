"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const UNIFIED_CLI = path.join(REPO_ROOT, "scripts", "llm-wiki.js");
const QUERY_CLI = path.join(REPO_ROOT, "scripts", "query-cli.js");
const SCALE_PY = path.join(REPO_ROOT, "scripts", "wiki-scale.py");

function findPython() {
  for (const cand of process.platform === "win32" ? ["python", "python3"] : ["python3", "python"]) {
    const res = spawnSync(cand, ["--version"], { stdio: "ignore" });
    if (res.status === 0) return cand;
  }
  return null;
}

function makeFixture(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "llm-wiki-scale-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, ...rel.split("/"));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, "utf8");
  }
  return dir;
}

test("CJK natural-language query without spaces recalls matching Chinese docs and frontmatter aliases", (t) => {
  const root = makeFixture(t, {
    ".wiki-schema.md": "# Schema\n\n## 别名词表\n\n```\nLLM Wiki = LLM-Wiki\n```\n",
    "index.md": "# Index\n",
    "log.md": "# Log\n",
    "wiki/sources/2026-12-17-如何验证AI生成的代码.md": [
      "---",
      "tags: [AI编程]",
      "created: 2026-12-17",
      "updated: 2026-12-17",
      "sources: []",
      "---",
      "# 如何验证 AI 生成的代码",
      "",
      "## 核心原则",
      "在团队全面使用 AI 编写代码后，可验证性比可读性更重要。",
    ].join("\n"),
    "wiki/entities/Grill Me.md": [
      "---",
      "tags: [实体, AI编程]",
      "aliases: [grill-me, 拷问设计]",
      "created: 2026-05-15",
      "updated: 2026-12-27",
      "sources: []",
      "---",
      "# Grill Me",
      "",
      "动手写代码前让 AI 逐分支提问厘清设计方案。",
    ].join("\n"),
  });

  // 1) Unspaced Chinese sentence query
  const r1 = spawnSync(process.execPath, [QUERY_CLI, "search", root, "--mode", "wiki", "--query", "如何验证AI生成的代码", "--json"], { encoding: "utf8" });
  assert.equal(r1.status, 0, r1.stderr);
  const p1 = JSON.parse(r1.stdout);
  assert.ok(p1.evidence.length > 0, "expected CJK sentence query to return evidence");
  assert.equal(p1.evidence[0].path, "wiki/sources/2026-12-17-如何验证AI生成的代码.md");

  // 2) Frontmatter aliases ranking
  const r2 = spawnSync(process.execPath, [QUERY_CLI, "search", root, "--mode", "wiki", "--query", "拷问设计", "--json"], { encoding: "utf8" });
  assert.equal(r2.status, 0, r2.stderr);
  const p2 = JSON.parse(r2.stdout);
  assert.ok(p2.evidence.length > 0, "expected alias query to match entity");
  assert.equal(p2.evidence[0].path, "wiki/entities/Grill Me.md");
});

test("wiki-scale.py rebuild-index, check-entity, archive-log, clean-inbox and unified llm-wiki.js CLI work end-to-end", (t) => {
  const py = findPython();
  if (!py) t.skip("python not available");

  const root = makeFixture(t, {
    ".wiki-schema.md": "# Schema\n\n## 别名词表\n\n```\nLLM Wiki = LLM-Wiki = llm-wiki\n```\n",
    "index.md": "# 知识库索引\n",
    "log.md": [
      "# 操作日志",
      "",
      "## 2026-12-20 ingest | recent item",
      "- new source",
      "",
      "## 2026-06-10 ingest | old Q2 item",
      "- old source",
    ].join("\n"),
    "wiki/overview.md": "| 类型 | 数量 |\n|---|---|\n| 素材 | 0 |\n| 实体 | 0 |\n| 主题 | 0 |\n| 对比 | 0 |\n| 综合 | 0 |\n",
    "wiki/entities/LLM Wiki.md": "---\ntags: [实体]\naliases: [LLM-Wiki]\ncreated: 2026-04-08\nupdated: 2026-12-27\nsources: []\n---\n# LLM Wiki\n\n> 编译型个人知识库 `demo` [[foo]]\n",
    "wiki/entities/GLM-4.7.md": "---\ntags: [实体]\ncreated: 2026-10-01\nupdated: 2026-10-01\nsources: []\n---\n# GLM-4.7\n\n> 带小数点文件名的模型实体\n",
    "wiki/sources/2026-12-20-test-source.md": "---\ntags: [素材摘要]\ncreated: 2026-12-20\nupdated: 2026-12-20\nsources: []\n---\n# Test Source\n\n关联 [[wiki/entities/LLM Wiki.md|LLM Wiki]] 与 [[wiki/entities/GLM-4.7.md|GLM-4.7]]。\n",
    "raw/articles/2026-12-20/dup.md": "# already in raw\n",
    "inbox/2026-12-20/dup.md": "# already in raw\n",
    "inbox/2026-12-21/fresh.md": "# genuinely new\n",
  });

  // 1) Unified CLI --help
  const help = spawnSync(process.execPath, [UNIFIED_CLI, "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /llm-wiki unified CLI/);

  // 2) rebuild-index via unified CLI
  const rb = spawnSync(process.execPath, [UNIFIED_CLI, "scale", "rebuild-index", root], { encoding: "utf8" });
  assert.equal(rb.status, 0, rb.stderr);
  const rbJson = JSON.parse(rb.stdout);
  assert.equal(rbJson.counts.sources, 1);
  assert.equal(rbJson.counts.entities, 2);
  assert.ok(fs.existsSync(path.join(root, "wiki", "indexes", "entities-longtail.md")));
  const ltText = fs.readFileSync(path.join(root, "wiki", "indexes", "entities-longtail.md"), "utf8");
  assert.ok(ltText.includes("[[wiki/entities/GLM-4.7.md|GLM-4.7]]"), "dotted filename must use canonical .md link");
  assert.ok(!ltText.includes("`demo`"), "summary backticks must be sanitized");

  // 3) check-entity dedup
  const ce = spawnSync(py, [SCALE_PY, "check-entity", root, "llm-wiki"], { encoding: "utf8" });
  assert.equal(ce.status, 0, ce.stderr);
  const ceJson = JSON.parse(ce.stdout);
  assert.equal(ceJson.exists, true);
  assert.equal(ceJson.canonical, "LLM Wiki");

  // 4) archive-log
  const al = spawnSync(py, [SCALE_PY, "archive-log", root, "--keep-months", "2"], { encoding: "utf8" });
  assert.equal(al.status, 0, al.stderr);
  const alJson = JSON.parse(al.stdout);
  assert.equal(alJson.archived_entries, 1);
  assert.equal(alJson.kept_entries, 1);
  assert.ok(fs.existsSync(path.join(root, "logs", "log-2026-Q2.md")));

  // 5) clean-inbox --apply removes dup.md but keeps fresh.md
  const ci = spawnSync(py, [SCALE_PY, "clean-inbox", root, "--apply"], { encoding: "utf8" });
  assert.equal(ci.status, 0, ci.stderr);
  const ciJson = JSON.parse(ci.stdout);
  assert.equal(ciJson.removable_count, 1);
  assert.equal(ciJson.kept_count, 1);
  assert.ok(!fs.existsSync(path.join(root, "inbox", "2026-12-20", "dup.md")));
  assert.ok(fs.existsSync(path.join(root, "inbox", "2026-12-21", "fresh.md")));

  // 6) On POSIX where bash is available, verify lint-runner.sh --json recognizes wiki/indexes/ with 0 unlisted & 0 orphans
  if (process.platform !== "win32") {
    const lr = spawnSync(process.execPath, [UNIFIED_CLI, "lint", root, "--json"], { encoding: "utf8" });
    assert.equal(lr.status, 0, lr.stderr);
    const lintJson = JSON.parse(lr.stdout);
    assert.equal(lintJson.derived.index_missing_count, 0);
    assert.equal(lintJson.derived.index_unlisted_count, 0);
    assert.equal(lintJson.derived.orphan_count, 0);
  }
});

test("lint-runner.sh --strict exits 2 on errors even without jq on PATH", (t) => {
  if (process.platform === "win32") return t.skip("POSIX bash test");
  const root = makeFixture(t, {
    ".wiki-schema.md": "# Schema\n",
    "index.md": "# Index\n- [[wiki/entities/Missing.md|Missing]]\n",
    "wiki/sources/2026-12-20-a.md": "# A\nSee [[wiki/entities/Missing.md|Missing]].\n",
  });
  const binDir = fs.mkdtempSync(path.join(os.tmpdir(), "llm-wiki-nojq-"));
  t.after(() => fs.rmSync(binDir, { recursive: true, force: true }));
  // Provide node, bash, mktemp, rm, dirname without jq on PATH.
  fs.symlinkSync(process.execPath, path.join(binDir, "node"));
  for (const tool of ["bash", "mktemp", "rm", "dirname"]) {
    const found = spawnSync("which", [tool], { encoding: "utf8" }).stdout.trim();
    if (found) fs.symlinkSync(found, path.join(binDir, tool));
  }
  const env = { ...process.env, PATH: binDir };
  const lintScript = path.join(REPO_ROOT, "scripts", "lint-runner.sh");
  const resText = spawnSync("bash", [lintScript, root, "--strict"], { encoding: "utf8", env });
  assert.equal(resText.status, 2, resText.stderr || resText.stdout);
  const resJson = spawnSync("bash", [lintScript, root, "--strict", "--json"], { encoding: "utf8", env });
  assert.equal(resJson.status, 2, resJson.stderr || resJson.stdout);
  const parsed = JSON.parse(resJson.stdout);
  assert.ok(parsed.derived.broken_count > 0);
});

test("wiki-scale.py normalizes wikilinks in index quotes before 88-char truncation", (t) => {
  const py = findPython();
  if (!py) return t.skip("python not available");
  const root = makeFixture(t, {
    ".wiki-schema.md": "# Schema\n",
    "index.md": "# Index\n",
    "log.md": "# Log\n",
    "wiki/sources/2026-12-20-long-quote.md": [
      "---",
      "tags: [素材摘要]",
      "created: 2026-12-20",
      "updated: 2026-12-20",
      "---",
      "# Long Quote",
      "",
      "> 前置摘要文字长度接近截断边界，这里重点讨论 [[wiki/entities/VeryLongEntityPathNameForTesting.md|核心实体]] 与 [[wiki/entities/TableAlias.md\\|表格别名]] 的关系。",
    ].join("\n"),
  });
  const rb = spawnSync(py, [SCALE_PY, "rebuild-index", root], { encoding: "utf8" });
  assert.equal(rb.status, 0, rb.stderr);
  const shard = fs.readFileSync(path.join(root, "wiki", "indexes", "sources-2026-Q4.md"), "utf8");
  assert.ok(shard.includes("核心实体"), shard);
  assert.ok(shard.includes("表格别名"), shard);
  assert.ok(!shard.includes("VeryLongEntityPathNameForTesting"), "raw wikilink path must not leak into quote");
});

test("wiki-scale.py check-entity matches multi-line YAML block-list aliases", (t) => {
  const py = findPython();
  if (!py) return t.skip("python not available");
  const root = makeFixture(t, {
    ".wiki-schema.md": "# Schema\n",
    "wiki/entities/Obsidian Note.md": [
      "---",
      "tags:",
      "  - 实体",
      "aliases:",
      "  - \"Block Alias\"",
      "  - 块列表别名",
      "---",
      "# Obsidian Note",
    ].join("\n"),
  });
  const ce = spawnSync(py, [SCALE_PY, "check-entity", root, "块列表别名"], { encoding: "utf8" });
  assert.equal(ce.status, 0, ce.stderr);
  const res = JSON.parse(ce.stdout);
  assert.equal(res.exists, true);
  assert.equal(res.canonical, "Obsidian Note");
  assert.equal(res.matched_by, "alias_or_schema");
});

test("wiki-scale.py deduplicates entity in-degree per page, skips code fences, and supports table-escaped aliases", (t) => {
  const py = findPython();
  if (!py) return t.skip("python not available");
  const files = {
    ".wiki-schema.md": "# Schema\n",
    "index.md": "# Index\n",
    "log.md": "# Log\n",
    "wiki/entities/Core.md": "# Core\n",
    "wiki/entities/Dup.md": "# Dup\n",
    "wiki/sources/Dup.md": "# Source with same stem\n",
    "wiki/sources/2026-12-20-spam.md": [
      "# Spam",
      "[[Dup]] [[Dup]] [[Dup]] [[Dup]] [[Dup]] [[Dup]]",
      "```md",
      "[[Core]]",
      "```",
      "`[[Core]]`",
      "[[wiki/sources/Dup.md|Dup]]",
    ].join("\n"),
  };
  for (let i = 1; i <= 5; i += 1) {
    files[`wiki/sources/2026-12-0${i}-ref.md`] = `# Ref ${i}\n| col |\n|---|\n| [[wiki/entities/Core.md\\|Core]] |\n`;
  }
  const root = makeFixture(t, files);
  const rb = spawnSync(py, [SCALE_PY, "rebuild-index", root], { encoding: "utf8" });
  assert.equal(rb.status, 0, rb.stderr);
  const res = JSON.parse(rb.stdout);
  assert.equal(res.counts.core_entities, 1, "only Core should reach 5 distinct referring pages");
  const coreShard = fs.readFileSync(path.join(root, "wiki", "indexes", "entities-core.md"), "utf8");
  const ltShard = fs.readFileSync(path.join(root, "wiki", "indexes", "entities-longtail.md"), "utf8");
  assert.ok(coreShard.includes("[[wiki/entities/Core.md|Core]]（5链）"), coreShard);
  assert.ok(ltShard.includes("[[wiki/entities/Dup.md|Dup]]"), ltShard);
});

test("wiki-scale.py supports English Alias Table and English overview.md counts", (t) => {
  const py = findPython();
  if (!py) return t.skip("python not available");
  const root = makeFixture(t, {
    ".wiki-schema.md": "# Schema\n\n## Alias Table\n\nRetrieval Augmented Generation = RAG\n",
    "index.md": "# Wiki Index\n",
    "log.md": "# Log\n",
    "wiki/overview.md": [
      "| Type | Count | View |",
      "|------|-------|------|",
      "| Sources | 0 | [Source Summaries](../index.md#source-summaries) |",
      "| Entities | 0 | [Entity Pages](../index.md#entity-pages) |",
      "| Topics | 0 | [Topic Pages](../index.md#topic-pages) |",
      "| Comparisons | 0 | [Comparisons](../index.md#comparisons) |",
      "| Synthesis | 0 | [Synthesis](../index.md#synthesis) |",
    ].join("\n") + "\n",
    "wiki/entities/Retrieval Augmented Generation.md": "# Retrieval Augmented Generation\n",
    "wiki/sources/2026-12-20-rag.md": "# RAG Paper\n",
    "wiki/topics/Search.md": "# Search\n",
  });
  const ce = spawnSync(py, [SCALE_PY, "check-entity", root, "RAG"], { encoding: "utf8" });
  assert.equal(ce.status, 0, ce.stderr);
  const ceJson = JSON.parse(ce.stdout);
  assert.equal(ceJson.exists, true);
  assert.equal(ceJson.canonical, "Retrieval Augmented Generation");

  const rb = spawnSync(py, [SCALE_PY, "rebuild-index", root], { encoding: "utf8" });
  assert.equal(rb.status, 0, rb.stderr);
  const ov = fs.readFileSync(path.join(root, "wiki", "overview.md"), "utf8");
  assert.ok(ov.includes("| Sources | 1 |"), ov);
  assert.ok(ov.includes("| Entities | 1 |"), ov);
  assert.ok(ov.includes("| Topics | 1 |"), ov);
  assert.ok(ov.includes("| Comparisons | 0 |"), ov);
  assert.ok(ov.includes("| Synthesis | 0 |"), ov);
});

test("install.sh supports --platform all for multi-platform install/upgrade and writes .llm-wiki-commit", (t) => {
  if (process.platform === "win32") return t.skip("POSIX bash test");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "llm-wiki-install-all-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
  fs.mkdirSync(path.join(home, ".codex"), { recursive: true });
  const env = { ...process.env, HOME: home, LLM_WIKI_SKIP_GRAPH_ENGINE_BUILD: "1" };

  const inst = spawnSync("bash", [path.join(REPO_ROOT, "install.sh"), "--platform", "all"], { encoding: "utf8", env });
  assert.equal(inst.status, 0, inst.stderr || inst.stdout);
  for (const dir of [path.join(home, ".claude", "skills", "llm-wiki"), path.join(home, ".codex", "skills", "llm-wiki")]) {
    assert.ok(fs.existsSync(path.join(dir, "SKILL.md")), dir);
    const stamp = fs.readFileSync(path.join(dir, ".llm-wiki-commit"), "utf8").trim();
    assert.match(stamp, /^[0-9a-f]{40}$/);
  }
  assert.ok(fs.existsSync(path.join(home, ".claude", "skills", "llm-wiki-upgrade", "SKILL.md")));

  // Multi-platform upgrade via --platform all (using a non-git copy so git pull is skipped cleanly)
  const upgDry = spawnSync("bash", [path.join(REPO_ROOT, "install.sh"), "--upgrade", "--platform", "all", "--dry-run"], { encoding: "utf8", env });
  assert.equal(upgDry.status, 0, upgDry.stderr || upgDry.stdout);
  assert.ok(upgDry.stdout.includes("更新 claude 的 llm-wiki"), upgDry.stdout);
  assert.ok(upgDry.stdout.includes("更新 codex 的 llm-wiki"), upgDry.stdout);
});

test("llm-wiki.js rejects Python < 3.8 stubs and falls back to valid Python 3.8+", (t) => {
  if (process.platform === "win32") return t.skip("POSIX stub test");
  const realPy = findPython();
  if (!realPy) return t.skip("python not available");
  const realPyPath = spawnSync("which", [realPy], { encoding: "utf8" }).stdout.trim();
  const root = makeFixture(t, {
    ".wiki-schema.md": "# Schema\n",
    "wiki/entities/Alpha.md": "# Alpha\n",
  });
  const binDir = fs.mkdtempSync(path.join(os.tmpdir(), "llm-wiki-pystub-"));
  t.after(() => fs.rmSync(binDir, { recursive: true, force: true }));
  // Fake python3 stub that passes --version (like Python 2 or MS Store shim) but fails the 3.8+ check
  const fakePy3 = path.join(binDir, "python3");
  fs.writeFileSync(fakePy3, "#!/bin/sh\nif [ \"$1\" = \"--version\" ]; then echo 'Python 2.7.18'; exit 0; fi\nexit 1\n", { mode: 0o755 });
  // Use a wrapper script instead of a symlink so macOS /usr/bin/python3 xcrun shims preserve argv[0].
  fs.writeFileSync(path.join(binDir, "python"), `#!/bin/sh\nexec "${realPyPath}" "$@"\n`, { mode: 0o755 });

  const env = { ...process.env, PATH: `${binDir}:${process.env.PATH}` };
  delete env.PYTHON_CMD;
  const res = spawnSync(process.execPath, [UNIFIED_CLI, "scale", "check-entity", root, "Alpha"], { encoding: "utf8", env });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.equal(JSON.parse(res.stdout).exists, true);
});
