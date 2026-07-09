# Current Progress

## Status: Session system + softoutput feature complete; both projects build and pass smoke tests

## What's Done

### softkb feature (see context-feature-softkb.md)
- `kb_entries` table (session-scoped, TEXT UUID primary key — refs point at these ids)
- UI `/kb`: title + textarea form generates UUID on save; cards show UUID, collapsed preview, **Copy ref** / **Copy content** / inline **Edit** / **Delete**
- Ref snippet format: `<kb-ref>call read_kb tool with kb_id="<uuid>" to get: <title></kb-ref>`
- MCP tools: `read_kb(kb_id)` (global, no session) + `list_kb(session="")`; KB writing is UI-only by design
- Serialization keeps ids on export; import preserves them unless taken (clone regenerates) — refs survive backup/restore
- Session delete purges kb_entries in both delete paths

### softoutput feature (see context-feature-softoutput.md)
- `outputs` table (session-scoped): kind = `commands` (items JSON: [{comment, command}]) or `message` (content text)
- 4 MCP tools, all exposed by default: `output_command` (single command), `output_command_group` (multi-step with per-step comments), `output_message` (email/slack/CR drafts), `append_output_message` (chunked writing for long messages — the UC4 compromise; partial *read* deferred by design)
- `/outputs` page: cards with per-command copy buttons, "Copy all" for groups, collapse/expand for long messages (>600 chars), per-card delete, 4s polling so MCP-pushed outputs appear live
- Registered in both feature registries (export/import/clone work); session delete also purges outputs
- New docs convention: per-feature specs live in `context-feature-<name>.md`, indexed from context.md

### Session system (the major overhaul)
- `sessions` table: UUID id, unique friendly name, is_default, archived flags
- All feature data (tasks) now carries a `session_id`; idempotent schema migration moved pre-session rows into an auto-created `default` session
- Sessions can be: created, renamed, cloned (with all feature data), archived/unarchived, set as default, exported to JSON, imported from JSON, deleted
- Feature serialization registry on both sides (`FEATURES` in `softmcp/main.py` and `softnext/src/lib/features.ts`) — export/import/clone all go through it; **new features must register there**
- **Standing design rule (see context.md): every future feature is session-scoped, registers in both feature registries, and its MCP tools take an optional `session` param (UUID or name, default session when omitted)**

### softmcp (FastMCP server)
- Exposes 5 tools by default: `list_sessions` + 4 task tools (create_task/list_tasks take optional `session`; update/delete by globally-unique task id)
- 8 session-admin tools (create/rename/set_default/archive/clone/delete/export/import_session) are feature-flagged OFF via `softmcp/settings.json` (`expose_session_admin_tools`) — session lifecycle is a UI concern per user direction; flip the flag + restart server to expose them
- Smoke-tested: migration, export round-trip, clone, and tool visibility in both flag states verified

### softnext (Next.js frontend)
- `src/components/AppShell.tsx` — left sidebar feature menu (Tasks) + top bar with session dropdown and "Manage sessions" link; wraps everything via layout.tsx
- `src/lib/session-context.tsx` — active session React context, persisted in localStorage (key `mcpbridge.activeSessionId`), falls back to DB default
- `/sessions` page — create, switch, rename (inline), clone, archive, set default, export (download), import (file upload), delete; shows UUID + default/archived/active badges
- `/` Tasks page — scoped to the active session
- API: `/api/sessions` (GET/POST), `/api/sessions/[id]` (PATCH/DELETE), `[id]/clone`, `[id]/export` (attachment download), `import`, plus session-scoped `/api/tasks`
- `next build` passes, all routes registered

### MCP registration
- Registered in Claude Code as `softmcp` (project-scoped, added via `claude mcp add` from the mcpbridge root)
- **NOTE: after this overhaul the running MCP server process still has the old 4-tool code. Reconnect/restart the softmcp server (e.g. /mcp → reconnect, or restart session) to pick up the 13 new tools.**

## What's NOT Done Yet
- Frontend has no error toasts beyond the sessions page banner; tasks page silently ignores failures
- No real-time sync between UI and MCP writes (manual refresh / user action only)
- No auth
- No tests beyond ad-hoc smoke scripts
- Import does not validate `version` field (accepts any shape with `features`)
- MCP end-to-end of the new session tools not yet exercised via a real MCP client

## How to Run
```bash
cd softmcp && uv run fastmcp run main.py   # MCP server
cd softnext && npm run dev                  # Web frontend
```

## Key Decisions
- SQLite as the communication layer; WAL mode both sides
- Session resolution accepts UUID **or** name everywhere
- Frontend "active session" (localStorage) is independent of the DB-stored MCP "default session"
- Export JSON shape: `{version, exported_at, session:{id,name,created_at}, features:{<name>: rows}}` — rows exclude ids/session_id
- Duplicate session names auto-suffixed `(2)`, `(3)`, ...
