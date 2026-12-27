---
trigger: always_on
description: Consult the graphify knowledge graph at graphify-out/ for codebase and architecture questions.
---

## graphify

This project has a graphify knowledge graph at `graphify-out/`.

Rules (MANDATORY):
- Every codebase, symbol, dependency, test-coverage, or architecture lookup in this repo MUST go through `graphify` first whenever `graphify-out/graph.json` exists — before any raw file search, grep, or full-file read.
- Use the terse `file:line` commands for structural lookups: `def NAME`, `callers NAME` / `callees NAME` (add `--depth 3` for callers of callers), `chain FROM TO`, `importers FILE`, `tests NAME`, or `outline FILE`. Use `query "<question>"` (CLI) or `query_graph` (MCP) for broad cross-file questions, `path "<A>" "<B>"` / `shortest_path` for relationships, `explain "<concept>"` / `get_node` for focused concepts, and `section "<heading>"` / `get_section` for Markdown headings. Then read only the specific lines/files the graph points to.
- Fall back to direct file search/read only for literal strings, config values, comments, files excluded from the graph (e.g. `.sql` / `.xlsx` without optional extras), or to verify exact code lines immediately before editing.
- If `graphify` in `PATH` resolves to an older Python install (e.g. `Python311\Scripts\graphify.exe`), invoke `C:\Users\ADMIN\.local\bin\graphify.exe` (or the interpreter recorded in `graphify-out/.graphify_python`) directly.
- If `graphify-out/wiki/index.md` exists, navigate it instead of reading raw files.
- Read `graphify-out/GRAPH_REPORT.md` only for broad architecture review or when `query`/`path`/`explain` do not surface enough context.
- After modifying code files in this session, run `graphify update .` (via the same current binary) to keep the graph current (AST-only, no API cost).
