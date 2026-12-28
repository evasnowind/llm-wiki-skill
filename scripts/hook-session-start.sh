#!/bin/bash
# SessionStart hook: 会话开始时注入 wiki 上下文（只触发一次）

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
# shellcheck disable=SC1091
source "$SCRIPT_DIR/shared-config.sh"

WIKI_PATH=""

# 与 SKILL.md 通用前置检查保持一致：优先检测当前工作目录，再回退全局 ~/.llm-wiki-path
if [ -f .wiki-schema.md ]; then
  WIKI_PATH="$(pwd)"
elif [ -f "$HOME/.llm-wiki-path" ]; then
  WIKI_PATH="$(cat "$HOME/.llm-wiki-path")"
fi

if [ -z "$WIKI_PATH" ] || [ ! -f "$WIKI_PATH/.wiki-schema.md" ]; then
  printf '{}\n'
  exit 0
fi

require_python_cmd

"$PYTHON_CMD" - "$WIKI_PATH" <<'PY'
import json
import os
import sys

# 防御性：即使上游 shared-config.sh 未设置 PYTHONIOENCODING，
# 此处也强制 stdout 为 UTF-8，避免 Agent 接到 gbk 字节
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

wiki_path = os.path.realpath(sys.argv[1])
has_agents = os.path.isfile(os.path.join(wiki_path, "AGENTS.md"))
has_overview = os.path.isfile(os.path.join(wiki_path, "wiki", "overview.md"))

hints = []
if has_agents:
    hints.append(f"{wiki_path}/AGENTS.md")
if has_overview:
    hints.append(f"{wiki_path}/wiki/overview.md")
hints.append(f"{wiki_path}/index.md")

message = (
    f"[llm-wiki] 检测到知识库: {'、'.join(hints)}。"
    "回答问题时优先查阅 AGENTS.md / overview.md 并使用 query-cli.js 检索（避免整读超大 index.md）。"
)

print(json.dumps({
    "hookSpecificOutput": {
        "hookEventName": "SessionStart",
        "additionalContext": message,
    }
}, ensure_ascii=False))
PY
