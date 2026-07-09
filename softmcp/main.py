"""softmcp - MCP server for MCPBridge.

All feature data (currently: tasks) is scoped to a *session*. A session has a
random UUID, a friendly unique name, and flags (default / archived). Tools that
touch feature data accept an optional `session` argument (UUID or name); when
omitted they operate on the default session.
"""

import json
import os
import uuid
from datetime import datetime, timezone

import aiosqlite
from fastmcp import FastMCP

mcp = FastMCP("softmcp")

DB_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "mcpbridge.db")
SETTINGS_PATH = os.path.join(os.path.dirname(__file__), "settings.json")

EXPORT_VERSION = 1

DEFAULT_SETTINGS = {
    # Session lifecycle management is a UI (softnext) concern; expose those
    # tools over MCP only when this flag is flipped on.
    "expose_session_admin_tools": False,
}


def load_settings() -> dict:
    try:
        with open(SETTINGS_PATH, encoding="utf-8") as f:
            return {**DEFAULT_SETTINGS, **json.load(f)}
    except (FileNotFoundError, json.JSONDecodeError):
        return dict(DEFAULT_SETTINGS)


SETTINGS = load_settings()


def session_admin_tool(fn):
    """Register a session-admin function as an MCP tool only when enabled in settings.json."""
    if SETTINGS["expose_session_admin_tools"]:
        return mcp.tool()(fn)
    return fn


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


async def get_db() -> aiosqlite.Connection:
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    db = await aiosqlite.connect(DB_PATH)
    db.row_factory = aiosqlite.Row
    await db.execute("PRAGMA journal_mode=WAL")
    await ensure_schema(db)
    return db


async def ensure_schema(db: aiosqlite.Connection) -> None:
    await db.execute("""
        CREATE TABLE IF NOT EXISTS sessions (
            id TEXT PRIMARY KEY,
            name TEXT UNIQUE NOT NULL,
            is_default INTEGER NOT NULL DEFAULT 0,
            archived INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
    """)
    await db.execute("""
        CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT DEFAULT '',
            status TEXT DEFAULT 'pending',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
    """)
    await db.execute("""
        CREATE TABLE IF NOT EXISTS outputs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL,
            kind TEXT NOT NULL,
            title TEXT DEFAULT '',
            content TEXT DEFAULT '',
            items TEXT DEFAULT '[]',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
    """)
    await db.execute("""
        CREATE TABLE IF NOT EXISTS kb_entries (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            title TEXT DEFAULT '',
            content TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
    """)
    cursor = await db.execute("SELECT id FROM sessions WHERE is_default = 1")
    row = await cursor.fetchone()
    if row is None:
        default_id = str(uuid.uuid4())
        ts = now()
        await db.execute(
            "INSERT INTO sessions (id, name, is_default, archived, created_at, updated_at) VALUES (?, 'default', 1, 0, ?, ?)",
            (default_id, ts, ts),
        )
    else:
        default_id = row["id"]
    # Migration: tasks created before sessions existed lack session_id.
    cursor = await db.execute("PRAGMA table_info(tasks)")
    columns = [r["name"] for r in await cursor.fetchall()]
    if "session_id" not in columns:
        await db.execute("ALTER TABLE tasks ADD COLUMN session_id TEXT")
    await db.execute("UPDATE tasks SET session_id = ? WHERE session_id IS NULL", (default_id,))
    await db.commit()


async def resolve_session(db: aiosqlite.Connection, session: str = "") -> dict:
    """Find a session by UUID or name; empty string means the default session."""
    if session:
        cursor = await db.execute("SELECT * FROM sessions WHERE id = ? OR name = ?", (session, session))
    else:
        cursor = await db.execute("SELECT * FROM sessions WHERE is_default = 1")
    row = await cursor.fetchone()
    if row is None:
        raise ValueError(f"Session not found: {session or '(default)'}")
    return dict(row)


async def unique_session_name(db: aiosqlite.Connection, base: str) -> str:
    name = base
    n = 2
    while True:
        cursor = await db.execute("SELECT 1 FROM sessions WHERE name = ?", (name,))
        if await cursor.fetchone() is None:
            return name
        name = f"{base} ({n})"
        n += 1


async def insert_session(db: aiosqlite.Connection, name: str) -> dict:
    session_id = str(uuid.uuid4())
    ts = now()
    name = await unique_session_name(db, name)
    await db.execute(
        "INSERT INTO sessions (id, name, is_default, archived, created_at, updated_at) VALUES (?, ?, 0, 0, ?, ?)",
        (session_id, name, ts, ts),
    )
    return {"id": session_id, "name": name, "is_default": 0, "archived": 0, "created_at": ts, "updated_at": ts}


# --- Feature serialization registry ---------------------------------------
# Every feature registers an exporter and importer so sessions can be
# exported/imported/cloned uniformly. New features must add themselves here.

async def _export_tasks(db: aiosqlite.Connection, session_id: str) -> list:
    cursor = await db.execute(
        "SELECT title, description, status, created_at, updated_at FROM tasks WHERE session_id = ? ORDER BY id",
        (session_id,),
    )
    return [dict(r) for r in await cursor.fetchall()]


async def _import_tasks(db: aiosqlite.Connection, session_id: str, rows: list) -> None:
    for r in rows:
        await db.execute(
            "INSERT INTO tasks (session_id, title, description, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            (
                session_id,
                r.get("title", ""),
                r.get("description", ""),
                r.get("status", "pending"),
                r.get("created_at", now()),
                r.get("updated_at", now()),
            ),
        )


async def _export_outputs(db: aiosqlite.Connection, session_id: str) -> list:
    cursor = await db.execute(
        "SELECT kind, title, content, items, created_at, updated_at FROM outputs WHERE session_id = ? ORDER BY id",
        (session_id,),
    )
    return [dict(r) for r in await cursor.fetchall()]


async def _import_outputs(db: aiosqlite.Connection, session_id: str, rows: list) -> None:
    for r in rows:
        await db.execute(
            "INSERT INTO outputs (session_id, kind, title, content, items, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (
                session_id,
                r.get("kind", "message"),
                r.get("title", ""),
                r.get("content", ""),
                r.get("items", "[]"),
                r.get("created_at", now()),
                r.get("updated_at", now()),
            ),
        )


async def _export_kb(db: aiosqlite.Connection, session_id: str) -> list:
    # KB ids are kept in the export: prompt refs point at these UUIDs.
    cursor = await db.execute(
        "SELECT id, title, content, created_at, updated_at FROM kb_entries WHERE session_id = ? ORDER BY created_at",
        (session_id,),
    )
    return [dict(r) for r in await cursor.fetchall()]


async def _import_kb(db: aiosqlite.Connection, session_id: str, rows: list) -> None:
    for r in rows:
        kb_id = r.get("id") or str(uuid.uuid4())
        cursor = await db.execute("SELECT 1 FROM kb_entries WHERE id = ?", (kb_id,))
        if await cursor.fetchone() is not None:
            kb_id = str(uuid.uuid4())
        await db.execute(
            "INSERT INTO kb_entries (id, session_id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            (
                kb_id,
                session_id,
                r.get("title", ""),
                r.get("content", ""),
                r.get("created_at", now()),
                r.get("updated_at", now()),
            ),
        )


FEATURES = {
    "tasks": (_export_tasks, _import_tasks),
    "outputs": (_export_outputs, _import_outputs),
    "kb": (_export_kb, _import_kb),
}


async def build_export(db: aiosqlite.Connection, session: dict) -> dict:
    features = {}
    for name, (exporter, _) in FEATURES.items():
        features[name] = await exporter(db, session["id"])
    return {
        "version": EXPORT_VERSION,
        "exported_at": now(),
        "session": {"id": session["id"], "name": session["name"], "created_at": session["created_at"]},
        "features": features,
    }


async def apply_import(db: aiosqlite.Connection, target_session_id: str, features: dict) -> dict:
    counts = {}
    for name, (_, importer) in FEATURES.items():
        data = features.get(name)
        if data:
            await importer(db, target_session_id, data)
            counts[name] = len(data) if isinstance(data, list) else 1
    return counts


# --- Session tools ----------------------------------------------------------

@session_admin_tool
async def create_session(name: str) -> dict:
    """Create a new session with a friendly name. Returns the session with its generated UUID."""
    db = await get_db()
    try:
        session = await insert_session(db, name)
        await db.commit()
        return session
    finally:
        await db.close()


@mcp.tool()
async def list_sessions(include_archived: bool = False) -> list[dict]:
    """List sessions. The default session has is_default=1. Archived sessions are hidden unless include_archived is true."""
    db = await get_db()
    try:
        if include_archived:
            cursor = await db.execute("SELECT * FROM sessions ORDER BY created_at")
        else:
            cursor = await db.execute("SELECT * FROM sessions WHERE archived = 0 ORDER BY created_at")
        return [dict(r) for r in await cursor.fetchall()]
    finally:
        await db.close()


@session_admin_tool
async def rename_session(session: str, new_name: str) -> dict:
    """Rename a session. `session` is a UUID or current name."""
    db = await get_db()
    try:
        s = await resolve_session(db, session)
        new_name = await unique_session_name(db, new_name)
        await db.execute("UPDATE sessions SET name = ?, updated_at = ? WHERE id = ?", (new_name, now(), s["id"]))
        await db.commit()
        return {**s, "name": new_name}
    finally:
        await db.close()


@session_admin_tool
async def set_default_session(session: str) -> dict:
    """Set a session as the default. Tools called without a session argument operate on the default session."""
    db = await get_db()
    try:
        s = await resolve_session(db, session)
        if s["archived"]:
            return {"error": "Cannot set an archived session as default. Unarchive it first."}
        await db.execute("UPDATE sessions SET is_default = 0")
        await db.execute("UPDATE sessions SET is_default = 1, updated_at = ? WHERE id = ?", (now(), s["id"]))
        await db.commit()
        return {**s, "is_default": 1}
    finally:
        await db.close()


@session_admin_tool
async def archive_session(session: str, archived: bool = True) -> dict:
    """Archive (or unarchive with archived=false) a session. The default session cannot be archived."""
    db = await get_db()
    try:
        s = await resolve_session(db, session)
        if archived and s["is_default"]:
            return {"error": "Cannot archive the default session. Set another session as default first."}
        await db.execute("UPDATE sessions SET archived = ?, updated_at = ? WHERE id = ?", (1 if archived else 0, now(), s["id"]))
        await db.commit()
        return {**s, "archived": 1 if archived else 0}
    finally:
        await db.close()


@session_admin_tool
async def clone_session(session: str, new_name: str = "") -> dict:
    """Clone a session and all its feature data into a new session. `session` is a UUID or name."""
    db = await get_db()
    try:
        src = await resolve_session(db, session)
        clone = await insert_session(db, new_name or f"{src['name']} (copy)")
        export = await build_export(db, src)
        counts = await apply_import(db, clone["id"], export["features"])
        await db.commit()
        return {**clone, "copied": counts}
    finally:
        await db.close()


@session_admin_tool
async def delete_session(session: str) -> dict:
    """Permanently delete a session and all its feature data. The default session cannot be deleted."""
    db = await get_db()
    try:
        s = await resolve_session(db, session)
        if s["is_default"]:
            return {"error": "Cannot delete the default session. Set another session as default first."}
        await db.execute("DELETE FROM tasks WHERE session_id = ?", (s["id"],))
        await db.execute("DELETE FROM outputs WHERE session_id = ?", (s["id"],))
        await db.execute("DELETE FROM kb_entries WHERE session_id = ?", (s["id"],))
        await db.execute("DELETE FROM sessions WHERE id = ?", (s["id"],))
        await db.commit()
        return {"deleted": s["id"], "name": s["name"]}
    finally:
        await db.close()


@session_admin_tool
async def export_session(session: str = "") -> dict:
    """Export a session's entire feature data as JSON. Omit `session` to export the default session."""
    db = await get_db()
    try:
        s = await resolve_session(db, session)
        return await build_export(db, s)
    finally:
        await db.close()


@session_admin_tool
async def import_session(data: str, name: str = "") -> dict:
    """Import a previously exported session JSON (pass the JSON as a string). Creates a new session; `name` overrides the imported name."""
    db = await get_db()
    try:
        payload = json.loads(data)
        base_name = name or payload.get("session", {}).get("name", "imported")
        session = await insert_session(db, base_name)
        counts = await apply_import(db, session["id"], payload.get("features", {}))
        await db.commit()
        return {**session, "imported": counts}
    finally:
        await db.close()


# --- Task tools (session-scoped) --------------------------------------------

@mcp.tool()
async def create_task(title: str, description: str = "", session: str = "") -> dict:
    """Create a new task. `session` is an optional session UUID or name; omit to use the default session."""
    db = await get_db()
    try:
        s = await resolve_session(db, session)
        ts = now()
        cursor = await db.execute(
            "INSERT INTO tasks (session_id, title, description, status, created_at, updated_at) VALUES (?, ?, ?, 'pending', ?, ?)",
            (s["id"], title, description, ts, ts),
        )
        await db.commit()
        return {"id": cursor.lastrowid, "title": title, "status": "pending", "session": s["name"]}
    finally:
        await db.close()


@mcp.tool()
async def list_tasks(status: str = "", session: str = "") -> list[dict]:
    """List tasks in a session, optionally filtered by status (pending/in_progress/done). `session` is an optional session UUID or name; omit to use the default session."""
    db = await get_db()
    try:
        s = await resolve_session(db, session)
        if status:
            cursor = await db.execute(
                "SELECT * FROM tasks WHERE session_id = ? AND status = ? ORDER BY created_at DESC", (s["id"], status)
            )
        else:
            cursor = await db.execute("SELECT * FROM tasks WHERE session_id = ? ORDER BY created_at DESC", (s["id"],))
        return [dict(r) for r in await cursor.fetchall()]
    finally:
        await db.close()


@mcp.tool()
async def update_task(task_id: int, title: str = "", description: str = "", status: str = "") -> dict:
    """Update a task's title, description, or status (pending/in_progress/done). Task IDs are globally unique so no session argument is needed."""
    db = await get_db()
    try:
        updates = []
        params: list = []
        if title:
            updates.append("title = ?")
            params.append(title)
        if description:
            updates.append("description = ?")
            params.append(description)
        if status:
            updates.append("status = ?")
            params.append(status)
        if not updates:
            return {"error": "No fields to update"}
        updates.append("updated_at = ?")
        params.append(now())
        params.append(task_id)
        await db.execute(f"UPDATE tasks SET {', '.join(updates)} WHERE id = ?", params)
        await db.commit()
        cursor = await db.execute("SELECT * FROM tasks WHERE id = ?", (task_id,))
        row = await cursor.fetchone()
        if not row:
            return {"error": "Task not found"}
        return dict(row)
    finally:
        await db.close()


@mcp.tool()
async def delete_task(task_id: int) -> dict:
    """Delete a task by ID. Task IDs are globally unique so no session argument is needed."""
    db = await get_db()
    try:
        cursor = await db.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
        await db.commit()
        if cursor.rowcount == 0:
            return {"error": "Task not found"}
        return {"deleted": task_id}
    finally:
        await db.close()


# --- Output tools (feature: softoutput, session-scoped) ---------------------

async def _insert_output(db: aiosqlite.Connection, session_id: str, kind: str, title: str, content: str, items: list) -> int:
    ts = now()
    cursor = await db.execute(
        "INSERT INTO outputs (session_id, kind, title, content, items, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (session_id, kind, title, content, json.dumps(items), ts, ts),
    )
    return cursor.lastrowid


@mcp.tool()
async def output_command(command: str, comment: str = "", title: str = "", session: str = "") -> dict:
    """Send a shell command to the web UI where the user can copy it with one click.
    Use this when the user asks for a command to run, instead of making them copy from the chat.
    `session` is an optional session UUID or name; omit to use the default session."""
    db = await get_db()
    try:
        s = await resolve_session(db, session)
        output_id = await _insert_output(db, s["id"], "commands", title, "", [{"comment": comment, "command": command}])
        await db.commit()
        return {"id": output_id, "session": s["name"]}
    finally:
        await db.close()


@mcp.tool()
async def output_command_group(title: str, commands: list[dict], session: str = "") -> dict:
    """Send a multi-step group of shell commands to the web UI; each step gets its own comment and copy button.
    `commands` is a list of {"comment": "...", "command": "..."} objects in run order.
    `session` is an optional session UUID or name; omit to use the default session."""
    db = await get_db()
    try:
        s = await resolve_session(db, session)
        items = [{"comment": str(c.get("comment", "")), "command": str(c.get("command", ""))} for c in commands]
        output_id = await _insert_output(db, s["id"], "commands", title, "", items)
        await db.commit()
        return {"id": output_id, "steps": len(items), "session": s["name"]}
    finally:
        await db.close()


@mcp.tool()
async def output_message(title: str, content: str, session: str = "") -> dict:
    """Send a text message (email draft, Slack message, CR description, etc.) to the web UI for one-click copying.
    For long messages, send the first part here and continue with append_output_message using the returned id.
    `session` is an optional session UUID or name; omit to use the default session."""
    db = await get_db()
    try:
        s = await resolve_session(db, session)
        output_id = await _insert_output(db, s["id"], "message", title, content, [])
        await db.commit()
        return {"id": output_id, "chars": len(content), "session": s["name"]}
    finally:
        await db.close()


@mcp.tool()
async def append_output_message(output_id: int, content: str) -> dict:
    """Append text to an existing message output; use this to write long messages across multiple calls.
    Output IDs are globally unique so no session argument is needed. Returns the new total length."""
    db = await get_db()
    try:
        cursor = await db.execute("SELECT content, kind FROM outputs WHERE id = ?", (output_id,))
        row = await cursor.fetchone()
        if row is None:
            return {"error": "Output not found"}
        if row["kind"] != "message":
            return {"error": "Can only append to message outputs"}
        new_content = row["content"] + content
        await db.execute("UPDATE outputs SET content = ?, updated_at = ? WHERE id = ?", (new_content, now(), output_id))
        await db.commit()
        return {"id": output_id, "chars": len(new_content)}
    finally:
        await db.close()


# --- KB tools (feature: softkb, session-scoped) ------------------------------

@mcp.tool()
async def read_kb(kb_id: str) -> dict:
    """Read a knowledge-base entry by its UUID. Prompts may contain refs like
    <kb-ref>call read_kb tool with kb_id="..." to get: title</kb-ref> — call this tool with that kb_id to fetch the content."""
    db = await get_db()
    try:
        cursor = await db.execute("SELECT id, title, content FROM kb_entries WHERE id = ?", (kb_id,))
        row = await cursor.fetchone()
        if row is None:
            return {"error": f"KB entry not found: {kb_id}"}
        return dict(row)
    finally:
        await db.close()


@mcp.tool()
async def list_kb(session: str = "") -> list[dict]:
    """List knowledge-base entries (id, title, size) in a session; content is fetched with read_kb.
    `session` is an optional session UUID or name; omit to use the default session."""
    db = await get_db()
    try:
        s = await resolve_session(db, session)
        cursor = await db.execute(
            "SELECT id, title, LENGTH(content) AS chars, created_at FROM kb_entries WHERE session_id = ? ORDER BY created_at DESC",
            (s["id"],),
        )
        return [dict(r) for r in await cursor.fetchall()]
    finally:
        await db.close()
