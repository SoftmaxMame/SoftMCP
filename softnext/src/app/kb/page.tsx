"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/lib/session-context";
import CopyButton from "@/components/CopyButton";

interface KbEntry {
  id: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
}

const PREVIEW_THRESHOLD = 300;

function kbRef(entry: KbEntry): string {
  return `<kb-ref>call read_kb tool with kb_id="${entry.id}" to get: ${entry.title || "content"}</kb-ref>`;
}

function EntryCard({
  entry,
  onSave,
  onDelete,
}: {
  entry: KbEntry;
  onSave: (id: string, title: string, content: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState(entry.title);
  const [content, setContent] = useState(entry.content);
  const isLong = entry.content.length > PREVIEW_THRESHOLD;
  const preview = expanded || !isLong ? entry.content : entry.content.slice(0, PREVIEW_THRESHOLD) + "…";

  const actionBtn =
    "text-xs px-2 py-1 rounded border border-zinc-300 dark:border-zinc-600 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800";

  if (editing) {
    return (
      <div className="border rounded-lg p-4 bg-white dark:bg-zinc-900 dark:border-zinc-700 space-y-3">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title (used as the hint in refs)"
          className="w-full border rounded-lg px-3 py-2 text-sm dark:bg-zinc-800 dark:border-zinc-600 dark:text-white"
        />
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={6}
          className="w-full border rounded-lg px-3 py-2 text-sm font-mono dark:bg-zinc-800 dark:border-zinc-600 dark:text-white"
        />
        <div className="flex gap-2">
          <button
            onClick={async () => {
              await onSave(entry.id, title, content);
              setEditing(false);
            }}
            className="text-xs px-3 py-1.5 rounded bg-zinc-900 text-white dark:bg-white dark:text-black"
          >
            Save
          </button>
          <button
            onClick={() => {
              setTitle(entry.title);
              setContent(entry.content);
              setEditing(false);
            }}
            className={actionBtn}
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="border rounded-lg p-4 bg-white dark:bg-zinc-900 dark:border-zinc-700">
      <div className="flex items-center gap-2 mb-1">
        <span className="font-medium dark:text-white">{entry.title || "(untitled)"}</span>
        <span className="text-xs text-zinc-400 ml-auto">{new Date(entry.created_at).toLocaleString()}</span>
        <button
          onClick={() => onDelete(entry.id)}
          className="text-zinc-400 hover:text-red-500 text-lg leading-none"
          title="Delete"
        >
          &times;
        </button>
      </div>
      <p className="text-xs text-zinc-400 font-mono mb-2">{entry.id}</p>
      <pre className="whitespace-pre-wrap break-words bg-zinc-100 dark:bg-zinc-800 rounded-lg px-3 py-2 text-sm dark:text-zinc-100 select-text mb-2">
        {preview}
      </pre>
      {isLong && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white underline underline-offset-4 mb-2 block"
        >
          {expanded ? "Collapse" : `Expand (${entry.content.length.toLocaleString()} chars)`}
        </button>
      )}
      <div className="flex flex-wrap gap-2">
        <CopyButton text={kbRef(entry)} label="Copy ref" />
        <CopyButton text={entry.content} label="Copy content" />
        <button onClick={() => setEditing(true)} className={actionBtn}>
          Edit
        </button>
      </div>
    </div>
  );
}

export default function KbPage() {
  const { activeSession } = useSession();
  const [entries, setEntries] = useState<KbEntry[]>([]);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");

  const fetchEntries = useCallback(async () => {
    if (!activeSession) return;
    const res = await fetch(`/api/kb?session=${encodeURIComponent(activeSession.id)}`);
    if (res.ok) setEntries(await res.json());
  }, [activeSession]);

  useEffect(() => {
    fetchEntries();
  }, [fetchEntries]);

  const addEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || !activeSession) return;
    await fetch("/api/kb", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: title.trim(), content, session: activeSession.id }),
    });
    setTitle("");
    setContent("");
    fetchEntries();
  };

  const saveEntry = async (id: string, newTitle: string, newContent: string) => {
    await fetch(`/api/kb/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: newTitle, content: newContent }),
    });
    fetchEntries();
  };

  const deleteEntry = async (id: string) => {
    await fetch(`/api/kb/${id}`, { method: "DELETE" });
    fetchEntries();
  };

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-3xl font-bold mb-2 dark:text-white">KB</h1>
      <p className="text-zinc-500 mb-8">
        Save reusable snippets, then paste a <span className="font-mono text-xs">&lt;kb-ref&gt;</span> into any
        prompt — the LLM fetches the content via the <span className="font-mono text-xs">read_kb</span> tool.
        Session: <span className="font-medium">{activeSession?.name ?? "loading..."}</span>
      </p>

      <form onSubmit={addEntry} className="mb-8 flex flex-col gap-3">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title (used as the hint in refs, optional)"
          className="border rounded-lg px-4 py-2 dark:bg-zinc-900 dark:border-zinc-700 dark:text-white"
        />
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Knowledge content — naming conventions, project descriptions, style guides..."
          rows={5}
          className="border rounded-lg px-4 py-2 font-mono text-sm dark:bg-zinc-900 dark:border-zinc-700 dark:text-white"
        />
        <button
          type="submit"
          className="bg-zinc-900 text-white rounded-lg px-4 py-2 hover:bg-zinc-700 dark:bg-white dark:text-black dark:hover:bg-zinc-200"
        >
          Save KB entry
        </button>
      </form>

      <div className="space-y-4">
        {entries.map((entry) => (
          <EntryCard key={entry.id} entry={entry} onSave={saveEntry} onDelete={deleteEntry} />
        ))}
        {entries.length === 0 && (
          <p className="text-center text-zinc-400 py-8">No KB entries in this session yet. Add one above.</p>
        )}
      </div>
    </div>
  );
}
