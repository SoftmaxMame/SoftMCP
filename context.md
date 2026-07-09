# MCPBridge Project

## Overview
MCPBridge is a full-stack application where a **FastMCP server** (`softmcp`) exposes AI-callable tools and a **Next.js frontend** (`softnext`) provides a web UI. Both communicate through a **shared SQLite database** at `data/mcpbridge.db`.

```
softnext (Next.js)  <-->  SQLite (data/mcpbridge.db)  <-->  softmcp (FastMCP)
   [Web UI]                  [Shared State]                 [MCP Tools]
```

### Why SQLite as the bridge?
- Zero infrastructure: no message broker or REST glue between the two processes
- Next.js API routes use `better-sqlite3` (synchronous); FastMCP uses `aiosqlite` (async)
- WAL mode enabled on both sides for safe concurrent access

## Context files convention
This file holds the general architecture and cross-cutting rules. Each non-trivial feature gets its own sub-context file named `context-feature-<name>.md` with its use cases, schema, tools, and UI spec. Current sub-contexts:

| File | Feature |
|------|---------|
| `context-feature-softoutput.md` | softoutput — LLM pushes copyable commands/messages to the web UI |
| `context-feature-softkb.md` | softkb — user-saved KB snippets with UUID refs the LLM dereferences via `read_kb` |

(The tasks feature predates this convention and is small; it stays documented inline below.)

## Core concept: Sessions

**Every feature's data is scoped to a session.** This is a standing design rule: all current and future features must be session-aware.

A session has:
- `id` — random UUID (generated on creation)
- `name` — friendly, unique (auto-deduplicated with a `(2)` suffix on collision)
- `is_default` — exactly one session is the default at any time
- `archived` — archived sessions are hidden from normal listings and cannot be default

Session capabilities:
- **Switch** — the frontend has a session switcher in the top bar; the chosen session is remembered in localStorage
- **Rename** — friendly name can change; UUID never changes
- **Clone** — copies the session and all its feature data into a new session (new UUID)
- **Archive / unarchive** — soft-hide without deleting (default session cannot be archived)
- **Set default** — MCP tools called without a session argument operate on the default session
- **Export** — download the session's entire feature data as JSON
- **Import** — create a new session from an exported JSON
- **Delete** — permanent, removes all feature data (default session cannot be deleted)

### MCP session convention
Feature tools take an **optional `session` parameter** accepting a UUID **or** a name. When omitted, the tool operates on the **default session**. Tool descriptions mention this so LLMs are session-aware. Tools operating on globally-unique row IDs (e.g. `update_task(task_id)`) don't need a session argument.

**Session lifecycle management is a UI (softnext) concern, not an MCP concern.** Over MCP, only `list_sessions` is exposed by default — enough for an LLM to discover sessions and pass one to feature tools. The other session-admin tools (create/rename/clone/archive/delete/export/import/set_default) exist in `main.py` but are hidden behind a feature flag: `softmcp/settings.json` → `"expose_session_admin_tools": true` re-exposes them (restart the server after changing).

### Feature serialization contract
Every feature registers an exporter/importer in a **feature registry** so session export/import/clone works uniformly:

- **softmcp**: `FEATURES` dict in `main.py` — `{"feature_name": (export_fn, import_fn)}`
  - `export_fn(db, session_id) -> list/dict` (JSON-serializable, no session_id or row ids)
  - `import_fn(db, session_id, data)` (inserts data into the target session)
- **softnext**: `FEATURES` record in `src/lib/features.ts` — implements `FeatureSerializer` (`exportData` / `importData`)

Export JSON shape:
```json
{
  "version": 1,
  "exported_at": "<ISO timestamp>",
  "session": { "id": "...", "name": "...", "created_at": "..." },
  "features": { "tasks": [ ... ] }
}
```

**When adding a new feature:** add a table with a `session_id` column, register it in both feature registries, add MCP tools with the optional `session` parameter, and add it to the frontend sidebar. Data that isn't feasible to serialize is handled case by case with the developer.

## Components

### `softmcp/` — FastMCP Server (Python 3.10+, uv, fastmcp, aiosqlite)
Entry point `main.py`. Exposed tools (default):
- `list_sessions` — the only session tool exposed over MCP by default
- Tasks: `create_task`, `list_tasks` (optional `session` param), `update_task`, `delete_task` (by global ID)
- Outputs (see `context-feature-softoutput.md`): `output_command`, `output_command_group`, `output_message`, `append_output_message`
- KB (see `context-feature-softkb.md`): `read_kb` (by UUID, no session), `list_kb` (optional `session`)

Hidden behind `settings.json` flag `expose_session_admin_tools`: `create_session`, `rename_session`, `set_default_session`, `archive_session`, `clone_session`, `delete_session`, `export_session`, `import_session`

### `softnext/` — Next.js Frontend (App Router, TypeScript, Tailwind)
- `src/lib/db.ts` — DB connection, schema init/migration, session helpers
- `src/lib/features.ts` — feature registry + export/import/clone logic
- `src/lib/session-context.tsx` — React context for the active session (persisted to localStorage)
- `src/components/AppShell.tsx` — left sidebar (feature menu) + top bar (session switcher)
- Pages: `/` (Tasks feature), `/outputs` (softoutput feature), `/kb` (softkb feature), `/sessions` (session management)
- API: `/api/sessions` (+ `[id]`, `[id]/clone`, `[id]/export`, `import`), `/api/tasks` (+ `[id]`), `/api/outputs` (+ `[id]`), `/api/kb` (+ `[id]`)

### `data/` — Shared SQLite DB (auto-created on first run by either side)

## Database Schema

### `sessions`
| Column     | Type    | Notes                              |
|------------|---------|------------------------------------|
| id         | TEXT PK | UUID                               |
| name       | TEXT    | UNIQUE, friendly name              |
| is_default | INTEGER | exactly one row = 1                |
| archived   | INTEGER | 0/1                                |
| created_at | TEXT    | ISO 8601                           |
| updated_at | TEXT    | ISO 8601                           |

### `tasks` (feature: tasks)
| Column      | Type    | Notes                                |
|-------------|---------|--------------------------------------|
| id          | INTEGER | PK autoincrement (globally unique)   |
| session_id  | TEXT    | FK -> sessions.id                    |
| title       | TEXT    | required                             |
| description | TEXT    | optional                             |
| status      | TEXT    | pending / in_progress / done         |
| created_at  | TEXT    | ISO 8601                             |
| updated_at  | TEXT    | ISO 8601                             |

## Running

```bash
# Terminal 1: MCP server
cd softmcp && uv run fastmcp run main.py

# Terminal 2: Next.js dev server
cd softnext && npm run dev
```

The MCP server is registered in Claude Code as `softmcp` (project-scoped config).

## Development Notes
- Schema init is idempotent and runs on every connection from either side; it also migrates pre-session task rows into the default session
- A `default` session is auto-created if no default exists
- Frontend "active session" is a client-side concept (localStorage); the MCP "default session" is stored in the DB — switching in the UI does not change the MCP default
