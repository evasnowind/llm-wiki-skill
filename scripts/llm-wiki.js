#!/usr/bin/env node
"use strict";

/**
 * llm-wiki 统一 CLI 入口（零外部依赖，跨平台路由）
 *
 * 用法：
 *   node scripts/llm-wiki.js search <kb_root> --mode wiki|raw --query "<关键词>" [--json]
 *   node scripts/llm-wiki.js verify <kb_root> --packet <file> [--json]
 *   node scripts/llm-wiki.js review <add|list|show|dismiss|stage|adopt|cancel|supersede|history|compact|recover> ...
 *   node scripts/llm-wiki.js markdown <inspect|capture|scan|stage> ...
 *   node scripts/llm-wiki.js freshness <check|track> ...
 *   node scripts/llm-wiki.js scale <rebuild-index|check-entity|distill-triggers|archive-log|clean-inbox> ...
 *   node scripts/llm-wiki.js archive <export|verify|restore> ...
 *   node scripts/llm-wiki.js lint <kb_root> [--strict] [--json]
 *   node scripts/llm-wiki.js graph <kb_root>
 */

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const SCRIPTS_DIR = __dirname;
const PYTHON_VERSION_CHECK = "import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)";

function printHelp() {
  process.stdout.write(
`llm-wiki unified CLI

Usage:
  node scripts/llm-wiki.js <command> [args...]

Commands:
  search     Multi-signal local search (delegates to query-cli.js search)
  verify     Verify an evidence packet (delegates to query-cli.js verify)
  review     Manage Review issues/candidates (delegates to review-cli.js)
  markdown   Capture/scan/stage local Markdown sources (delegates to markdown-cli.js)
  freshness  Check source freshness and impact (delegates to freshness-cli.js)
  scale      Large-KB governance: rebuild-index, check-entity, distill-triggers, archive-log, clean-inbox
  archive    Export/verify/restore portable ZIP archives (delegates to archive.py)
  lint       Run read-only link/index/image/signal lint (delegates to lint-runner.sh)
  graph      Build graph-data.json and offline knowledge-graph.html
  help       Show this help message
`
  );
}

function isValidPython(cmd, prefixArgs = []) {
  const res = spawnSync(cmd, [...prefixArgs, "-c", PYTHON_VERSION_CHECK], { stdio: "ignore" });
  return !res.error && res.status === 0;
}

function findPython() {
  const candidates = [];
  if (process.env.PYTHON_CMD) candidates.push([process.env.PYTHON_CMD, []]);
  if (process.platform === "win32") {
    candidates.push(["python", []], ["py", ["-3"]], ["python3", []]);
  } else {
    candidates.push(["python3", []], ["python", []]);
  }
  for (const [cmd, prefixArgs] of candidates) {
    if (isValidPython(cmd, prefixArgs)) return { cmd, prefixArgs };
  }
  process.stderr.write("ERROR: Python 3.8+ not found in PATH\n");
  process.exit(1);
}

function findBash() {
  const candidates = [];
  if (process.env.LLM_WIKI_BASH) candidates.push(process.env.LLM_WIKI_BASH);
  if (process.platform === "win32") {
    const programFiles = process.env.ProgramFiles || "C:\\Program Files";
    const programFilesX86 = process.env["ProgramFiles(x86)"];
    const localAppData = process.env.LOCALAPPDATA;
    const winPaths = [
      path.join(programFiles, "Git", "bin", "bash.exe"),
      path.join(programFiles, "Git", "usr", "bin", "bash.exe"),
      programFilesX86 && path.join(programFilesX86, "Git", "bin", "bash.exe"),
      localAppData && path.join(localAppData, "Programs", "Git", "bin", "bash.exe"),
      "C:\\Program Files\\Git\\bin\\bash.exe",
    ].filter(Boolean);
    for (const p of winPaths) {
      if (fs.existsSync(p)) candidates.push(p);
    }
  }
  candidates.push("bash");
  for (const cmd of candidates) {
    const res = spawnSync(cmd, ["--version"], { stdio: "ignore" });
    if (!res.error && res.status === 0) return cmd;
  }
  process.stderr.write("ERROR: bash (or Git Bash on Windows) not found\n");
  process.exit(1);
}

function run(cmd, args, extraEnv) {
  const options = { stdio: "inherit" };
  if (extraEnv) options.env = { ...process.env, ...extraEnv };
  const res = spawnSync(cmd, args, options);
  if (res.error) {
    process.stderr.write(`ERROR: failed to execute ${cmd}: ${res.error.message}\n`);
    process.exit(1);
  }
  process.exit(res.status == null ? 1 : res.status);
}

function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === "-h" || command === "--help" || command === "help") {
    printHelp();
    process.exit(0);
  }

  switch (command) {
    case "search":
    case "verify":
      return run(process.execPath, [path.join(SCRIPTS_DIR, "query-cli.js"), command, ...rest]);
    case "review":
      return run(process.execPath, [path.join(SCRIPTS_DIR, "review-cli.js"), ...rest]);
    case "markdown":
      return run(process.execPath, [path.join(SCRIPTS_DIR, "markdown-cli.js"), ...rest]);
    case "freshness":
      return run(process.execPath, [path.join(SCRIPTS_DIR, "freshness-cli.js"), ...rest]);
    case "scale": {
      const py = findPython();
      return run(py.cmd, [...py.prefixArgs, path.join(SCRIPTS_DIR, "wiki-scale.py"), ...rest], {
        PYTHONIOENCODING: process.env.PYTHONIOENCODING || "utf-8",
      });
    }
    case "archive": {
      const py = findPython();
      return run(py.cmd, [...py.prefixArgs, path.join(SCRIPTS_DIR, "archive.py"), ...rest], {
        PYTHONIOENCODING: process.env.PYTHONIOENCODING || "utf-8",
      });
    }
    case "lint":
      return run(findBash(), [path.join(SCRIPTS_DIR, "lint-runner.sh"), ...rest]);
    case "graph": {
      const kbRoot = rest[0];
      if (!kbRoot) {
        process.stderr.write("Usage: node scripts/llm-wiki.js graph <kb_root>\n");
        process.exit(1);
      }
      const bash = findBash();
      const r1 = spawnSync(bash, [path.join(SCRIPTS_DIR, "build-graph-data.sh"), kbRoot], { stdio: "inherit" });
      if (r1.status !== 0) process.exit(r1.status == null ? 1 : r1.status);
      return run(bash, [path.join(SCRIPTS_DIR, "build-graph-html.sh"), kbRoot]);
    }
    default:
      process.stderr.write(`ERROR: unknown command "${command}". Run with --help for usage.\n`);
      process.exit(1);
  }
}

main();
