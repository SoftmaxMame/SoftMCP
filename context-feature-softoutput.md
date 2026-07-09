# Feature: softoutput

LLM-to-user text delivery. An LLM calls MCP tools to push commands or long-form messages to the softnext UI, where the user copies them with one click instead of copy-pasting from a terminal screen.

## Use cases
1. **Single command** — user asks "what command do I run to do X"; LLM sends the command; UI shows it with a copy button.
2. **Command group** — multi-step procedures; each step has a comment explaining what it does, its own copy button, and the steps are grouped in one card in run order.
3. **Long-form message** — email / Slack / CR drafts when the user has no email MCP etc.; UI shows the text, one-click copy of the whole thing, and the text is freely selectable for partial copying.
4. **Long content handling** — a message may be too long for one LLM tool call, and must not clutter the UI:
   - *Writing*: `output_message` creates the message and returns its `id`; `append_output_message(output_id, content)` appends further chunks (fs_write-style partial write).
   - *Reading back / partial read*: **deferred by design** — the LLM authored the content, so it rarely needs to re-read it. Revisit if a real need shows up.
   - *UI*: messages longer than a threshold render collapsed with an Expand/Collapse toggle, so one huge message never dominates the screen.

## Schema: `outputs` table
| Column     | Type    | Notes                                              |
|------------|---------|----------------------------------------------------|
| id         | INTEGER | PK autoincrement (globally unique)                 |
| session_id | TEXT    | FK -> sessions.id                                  |
| kind       | TEXT    | `commands` or `message`                            |
| title      | TEXT    | optional heading shown on the card                 |
| content    | TEXT    | message text (empty for `commands`)                |
| items      | TEXT    | JSON `[{"comment": str, "command": str}]` (empty `[]` for `message`) |
| created_at | TEXT    | ISO 8601                                           |
| updated_at | TEXT    | ISO 8601                                           |

A single command (use case 1) is stored as `kind=commands` with one item — the UI treats single and group uniformly.

## MCP tools (all exposed by default)
- `output_command(command, comment="", title="", session="")` — use case 1
- `output_command_group(title, commands, session="")` — use case 2; `commands` = list of `{"comment", "command"}` in run order
- `output_message(title, content, session="")` — use case 3; returns `id` for appending
- `append_output_message(output_id, content)` — use case 4; append a chunk to an existing message (no session arg; output ids are globally unique)

Per the project convention, `session` accepts a UUID or name and defaults to the default session.

## softnext UI (`/outputs`, sidebar entry "Outputs")
- Cards newest-first, scoped to the active session; polls every 4s so MCP-pushed outputs appear without manual refresh
- `commands` card: title, then per step: comment + code block + copy button; multi-step cards also get "Copy all" (commands joined by newlines)
- `message` card: title, selectable pre-wrapped text, whole-message copy button, collapsed when long
- Per-card delete
- API: `GET /api/outputs?session=` and `DELETE /api/outputs/[id]`

## Serialization
Registered in both feature registries as `outputs`; export rows carry `kind, title, content, items, created_at, updated_at` (no ids), import re-inserts into the target session.
