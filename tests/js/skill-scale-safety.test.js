"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const review = require("../../scripts/lib/skill-review");
const { search } = require("../../scripts/lib/skill-retrieval");

const cli = path.resolve(__dirname, "../../scripts/llm-wiki.js");

function fixture(t, files = {}) {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "wiki-scale safe ")));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const root = path.join(tmp, "kb");
  const at = (name) => path.join(root, name);
  function write(name, body) {
    fs.mkdirSync(path.dirname(at(name)), { recursive: true });
    fs.writeFileSync(at(name), body);
  }
  for (const [name, body] of Object.entries({
    ".wiki-schema.md": "# Schema\n", "index.md": "# My wiki\n", "log.md": "# Log\n",
    "wiki/overview.md": "# Overview\n", "raw/notes/input.md": "Source material.\n", ...files,
  })) write(name, body);
  const read = (name) => fs.readFileSync(at(name), "utf8");
  function run(...args) {
    return spawnSync(process.execPath, [cli, ...args], {
      cwd: tmp, encoding: "utf8", timeout: 30000,
      env: { ...process.env, HOME: tmp, USERPROFILE: tmp, PYTHONIOENCODING: "utf-8" },
    });
  }
  function ok(...args) {
    const result = run(...args);
    assert.equal(result.status, 0, result.stderr || result.stdout || String(result.error));
    return JSON.parse(result.stdout);
  }
  const scale = (cmd, ...rest) => ok("scale", cmd, root, ...rest);
  return { root, tmp, at, write, read, run, ok, scale };
}

test("clean-inbox previews exact copies and quarantines only byte-identical originals", (t) => {
  const keep = {
    "inbox/new/article.md": "v2", "inbox/new/article 2.md": "v3",
    "inbox/images/1.png": Buffer.from([0, 255]), "inbox/同步助手_笔记.md": "only copy",
    "inbox/unique.md": "other", "inbox/notes.md": "text\r\n",
  };
  const f = fixture(t, {
    "raw/articles/old/article.md": "v1", "raw/articles/images/1.png": Buffer.from([0, 254]),
    "raw/articles/notes.md": "text\n", "inbox/archive/article.md": "v1", ...keep,
  });
  const preview = f.scale("clean-inbox");
  assert.equal(preview.removable_count, 1);
  assert.equal(preview.removable[0].source, "inbox/archive/article.md");
  assert.equal(preview.removable[0].raw, "raw/articles/old/article.md");
  assert.match(preview.removable[0].sha256, /^[0-9a-f]{64}$/);
  assert.equal(f.read("inbox/archive/article.md"), "v1");
  assert.equal(fs.existsSync(f.at(".wiki-trash")), false);

  const result = f.scale("clean-inbox", "--apply");
  assert.equal(result.kept_count, Object.keys(keep).length);
  assert.equal(fs.existsSync(f.at("inbox/archive/article.md")), false);
  assert.equal(f.read(result.removable[0].quarantine), "v1");
  for (const [name, expected] of Object.entries(keep)) {
    assert.deepEqual(fs.readFileSync(f.at(name)), Buffer.from(expected), name);
  }
  assert.equal(f.scale("clean-inbox", "--apply").removable_count, 0);
});

test("a reviewed inbox plan excludes later arrivals and refuses changed copies before moving any file", (t) => {
  const f = fixture(t, {
    "raw/articles/a.txt": "a", "raw/articles/b.txt": "b",
    "inbox/a.txt": "a", "inbox/b.txt": "b",
  });
  const preview = f.scale("clean-inbox");
  f.write("plan.json", JSON.stringify(preview));
  f.write("inbox/next/a.txt", "a");
  f.write("raw/articles/b.txt", "x");
  const rejected = f.run("scale", "clean-inbox", f.root, "--apply", "--plan", f.at("plan.json"));
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stderr, /stale_cleanup_plan/);
  assert.equal(f.read("inbox/a.txt"), "a");
  assert.equal(f.read("inbox/b.txt"), "b");
  f.write("raw/articles/b.txt", "b");
  const result = f.scale("clean-inbox", "--apply", "--plan", f.at("plan.json"));
  assert.equal(result.removable_count, 2);
  assert.equal(result.kept_count, 1);
  assert.equal(f.read("inbox/next/a.txt"), "a");
});

test("rebuild-index replaces only its navigation and shards, retaining user bytes and unmanaged files", (t) => {
  const manual = "# 个人导航\r\n\r\n[[wiki/topics/手写.md|手写链接]]\r\n";
  const f = fixture(t, {
    "index.md": manual, "wiki/topics/手写.md": "# 手写\n",
    "wiki/indexes/my-map.md": "Keep me.\n", "wiki/sources/2025-01-02-old.md": "# Old\n",
  });
  f.scale("rebuild-index");
  assert.ok(f.read("index.md").includes(manual));
  assert.equal(f.read("wiki/indexes/my-map.md"), "Keep me.\n");
  const extra = "人工补充（保留行尾）\r\n";
  fs.appendFileSync(f.at("index.md"), extra);
  fs.unlinkSync(f.at("wiki/sources/2025-01-02-old.md"));
  f.scale("rebuild-index");
  const index = f.read("index.md");
  assert.ok(index.includes(manual) && index.includes(extra));
  assert.equal((index.match(/wiki\/topics\/手写\.md/g) || []).length, 1);
  assert.equal((index.match(/知识库索引（分层导航）/g) || []).length, 1);
  assert.ok(!index.includes("sources-2025-Q1"));
  assert.equal(fs.existsSync(f.at("wiki/indexes/sources-2025-Q1.md")), false);
  f.scale("rebuild-index");
  assert.equal(f.read("index.md"), index);
});

test("rebuild-index respects manual edits inside generated sections and name collisions", (t) => {
  const custom = "wiki/indexes/entities-core.md";
  const f = fixture(t, { [custom]: "# Custom topics\n" });
  f.scale("rebuild-index");
  assert.equal(f.read(custom), "# Custom topics\n");
  const shard = "wiki/indexes/scale-entities-core.md";
  assert.ok(f.read("index.md").includes(shard));
  const handEdited = f.read("index.md").replace("## 概览", "## 我的独立补充");
  f.write("index.md", handEdited);
  const originalShard = f.read(shard);
  f.write("wiki/sources/2024-01-01.md", "More material\n");
  const refused = f.run("scale", "rebuild-index", f.root);
  assert.match(refused.stderr, /navigation_changed/);
  assert.notEqual(refused.status, 0);
  assert.equal(f.read("index.md"), handEdited);
  assert.equal(f.read(shard), originalShard);
  assert.ok(!fs.existsSync(f.at("wiki/indexes/sources-2024-Q1.md")));
});

test("rebuild-index preserves overview line endings and refuses unreadable content before publishing", (t) => {
  const overview = "wiki/overview.md";
  const bytes = "| 素材 | 9 |\r\n手写行  \r\n";
  const f = fixture(t, { [overview]: bytes });
  f.scale("rebuild-index");
  assert.equal(f.read(overview), bytes.replace("9", "0"));
  const index = f.read("index.md");
  const broken = Buffer.concat([Buffer.from(bytes), Buffer.from([0xff])]);
  f.write(overview, broken);
  f.write("wiki/sources/2025-05-02-new.md", "Updated\n");
  const result = f.run("scale", "rebuild-index", f.root);
  assert.notEqual(result.status, 0);
  assert.deepEqual(fs.readFileSync(f.at(overview)), broken);
  assert.equal(f.read("index.md"), index);
  assert.ok(!fs.existsSync(f.at("wiki/indexes/sources-2025-Q2.md")));
});

test("cleanup skips linked evidence and refuses an inbox redirected outside the wiki", (t) => {
  const f = fixture(t, { "inbox/input.md": "Source material.\n" });
  const outside = path.join(f.tmp, "outside");
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, "input.md"), "Source material.\n");
  const link = (name) => fs.symlinkSync(outside, f.at(name), process.platform === "win32" ? "junction" : "dir");
  link("inbox/linked");
  assert.equal(f.scale("clean-inbox").removable_count, 1);
  fs.renameSync(f.at("inbox"), f.at("initial"));
  link("inbox");
  const result = f.run("scale", "clean-inbox", f.root, "--apply");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /symlink_refused/);
  assert.equal(fs.readFileSync(path.join(outside, "input.md"), "utf8"), "Source material.\n");
});

function stage(f, title) {
  return review.stage(f.root, {
    target: "wiki/synthesis/缓存.md", title, body: "# " + title + "\n研究内容。\n",
    packet: search(f.root, { mode: "raw", query: "Source" }),
  });
}

test("rebuild-index preserves the managed Review pair across repeated adoption and compaction", (t) => {
  const f = fixture(t);
  const first = stage(f, "First");
  review.adopt(f.root, first.id);
  review.compact(f.root);
  const original = f.read("index.md");
  f.scale("rebuild-index");
  assert.ok(f.read("index.md").includes(original));
  const second = stage(f, "Second");
  review.adopt(f.root, second.id);
  f.scale("rebuild-index");
  const index = f.read("index.md");
  assert.equal(index.split(first.target).length - 1, 1);
  assert.ok(index.includes("Second") && index.includes(second.id));
  assert.ok(!index.includes(first.id));
});

test("scale refuses locked or pending publication before altering navigation, shards or logs", (t) => {
  const f = fixture(t, { "log.md": "## 2020-01-01 old\n\n## 2026-12-01 recent\n" });
  const item = stage(f, "Interrupted");
  const index = f.read("index.md"), log = f.read("log.md");
  function checkBlocked(reason) {
    for (const cmd of ["rebuild-index", "archive-log"]) {
      const result = f.run("scale", cmd, f.root);
      assert.notEqual(result.status, 0, cmd);
      assert.match(result.stderr, reason);
      assert.equal(f.read("index.md"), index);
      assert.equal(f.read("log.md"), log);
      assert.ok(!fs.existsSync(f.at("wiki/indexes")));
      assert.ok(!fs.existsSync(f.at("logs")));
    }
  }
  f.write(".wiki-review/lock", "{}");
  checkBlocked(/review_locked/);
  fs.unlinkSync(f.at(".wiki-review/lock"));
  assert.throws(() => review.adopt(f.root, item.id, {
    afterWrite(step) { if (step === 1) throw new Error("interrupted"); },
  }), /interrupted/);
  checkBlocked(/incomplete_publication/);
  assert.deepEqual(review.recover(f.root).recovered.map(x => x.id), [item.id]);
  assert.ok(f.read("index.md").includes(item.id));
});

test("quarterly rotation keeps preamble bytes and attaches Review markers to the correct date on retry", (t) => {
  const header = "# 日志\r\n用户前言   \r\n\r\n";
  const old = "<!-- review-adopt:candidate-0123456789abcdef01234567 -->\r\n## 2019-12-03 research | old\r\n旧内容\r\n";
  const f = fixture(t, {
    "log.md": header + old + "## 2020-05-01 ingest | May\r\n五月记录\r\n",
    "logs/log-2019-Q4.md": "# Older archive\r\n之前的记录  \r\n",
  });
  const item = stage(f, "New");
  review.adopt(f.root, item.id);
  const initial = f.read("log.md");
  const current = initial.slice(initial.indexOf("<!-- review-adopt:" + item.id));
  assert.ok(current.startsWith("<!-- review-adopt:"));
  const result = f.scale("archive-log");
  assert.equal(result.archived_entries, 2);
  assert.ok(f.read("log.md").startsWith(header));
  assert.ok(f.read("log.md").includes(current));
  assert.ok(!f.read("log.md").includes("2019-12-03"));
  assert.ok(!f.read("logs/log-2020-Q2.md").includes(item.id));
  const winter = f.read("logs/log-2019-Q4.md");
  assert.ok(winter.startsWith("# Older archive\r\n之前的记录  \r\n"));
  assert.ok(winter.includes(old));
  const spring = f.read("logs/log-2020-Q2.md");
  const log = f.read("log.md");
  // Replay from the state after the first quarter landed but before the root switch.
  f.write("log.md", initial);
  fs.unlinkSync(f.at("logs/log-2020-Q2.md"));
  f.scale("archive-log");
  f.scale("archive-log");
  assert.equal(f.read("logs/log-2019-Q4.md"), winter);
  assert.equal(f.read("logs/log-2020-Q2.md"), spring);
  assert.equal(f.read("log.md"), log);
});

test("clean-inbox prunes emptied inbox directories and archive-log ignores invalid calendar dates", (t) => {
  const f = fixture(t, {
    "raw/articles/same.md": "identical\n",
    "inbox/2026-12-01/nested/same.md": "identical\n",
    "inbox/2026-12-02/keep.md": "different\n",
    "log.md": "# Log\n\n## 2026-02-30 typo | not a real date\nignored typo\n\n## 2020-05-01 ingest | old\nold\n\n## 2026-12-10 ingest | recent\nrecent\n",
  });
  const res = f.scale("clean-inbox", "--apply");
  assert.equal(res.removable_count, 1);
  assert.equal(fs.existsSync(f.at("inbox/2026-12-01")), false, "empty date dir should be pruned");
  assert.equal(fs.existsSync(f.at("inbox/2026-12-02/keep.md")), true);

  const rot = f.scale("archive-log");
  assert.equal(rot.archived_entries, 1);
  assert.ok(f.read("log.md").includes("2026-02-30 typo"), "invalid calendar heading stays safely in preamble");
  assert.ok(f.read("logs/log-2020-Q2.md").includes("2020-05-01"));
});

test("rebuild-index --adopt-legacy migrates unmarked v3.8.0 shards in place while rejecting handwritten index", (t) => {
  const legacyIndex = "# 知识库索引（分层导航）\n\n## 概览\n\n- 素材总数：1\n";
  const legacyShard = "# 核心实体分卷索引（入链 ≥ 5）\n\n> 自动生成：2026-12-27 | 共 0 个核心实体 | 返回 [[index.md|知识库总导航]]\n";
  const f = fixture(t, {
    "index.md": legacyIndex,
    "wiki/indexes/entities-core.md": legacyShard,
    "wiki/sources/2026-12-20-demo.md": "# Demo\n",
  });
  f.scale("rebuild-index", "--adopt-legacy");
  const idx = f.read("index.md");
  assert.equal((idx.match(/知识库索引（分层导航）/g) || []).length, 1);
  assert.ok(idx.includes("<!-- llm-wiki:scale "));
  assert.equal(fs.existsSync(f.at("wiki/indexes/scale-entities-core.md")), false, "legacy shard upgraded in place");
  assert.ok(f.read("wiki/indexes/entities-core.md").includes("<!-- llm-wiki:scale "));

  const f2 = fixture(t, { "index.md": "# My Handwritten Index\n" });
  const refused = f2.run("scale", "rebuild-index", f2.root, "--adopt-legacy");
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /legacy_navigation_unrecognized/);
});
