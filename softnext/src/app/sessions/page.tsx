"use client";

import { useRef, useState } from "react";
import { useSession, SessionInfo } from "@/lib/session-context";

export default function SessionsPage() {
  const { sessions, activeSession, setActiveSessionId, refresh } = useSession();
  const [newName, setNewName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const call = async (fn: () => Promise<Response>) => {
    setError("");
    const res = await fn();
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? `Request failed (${res.status})`);
    }
    await refresh();
  };

  const createSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await call(() =>
      fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim() }),
      })
    );
    setNewName("");
  };

  const patch = (id: string, body: Record<string, unknown>) =>
    call(() =>
      fetch(`/api/sessions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    );

  const submitRename = async (id: string) => {
    if (renameValue.trim()) {
      await patch(id, { name: renameValue.trim() });
    }
    setRenamingId(null);
  };

  const importFile = async (file: File) => {
    const text = await file.text();
    await call(() =>
      fetch("/api/sessions/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: text,
      })
    );
  };

  const actionBtn =
    "text-xs px-2 py-1 rounded border border-zinc-300 dark:border-zinc-600 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800";

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-3xl font-bold mb-2 dark:text-white">Sessions</h1>
      <p className="text-zinc-500 mb-8">
        All feature data is scoped to a session. Switch, clone, archive, export, or import sessions here.
      </p>

      {error && (
        <div className="mb-4 rounded-lg bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-300 px-4 py-2 text-sm">
          {error}
        </div>
      )}

      <div className="flex gap-3 mb-8">
        <form onSubmit={createSession} className="flex gap-2 flex-1">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New session name"
            className="border rounded-lg px-4 py-2 flex-1 dark:bg-zinc-900 dark:border-zinc-700 dark:text-white"
          />
          <button
            type="submit"
            className="bg-zinc-900 text-white rounded-lg px-4 py-2 hover:bg-zinc-700 dark:bg-white dark:text-black dark:hover:bg-zinc-200"
          >
            Create
          </button>
        </form>
        <button onClick={() => fileInput.current?.click()} className="border rounded-lg px-4 py-2 text-zinc-600 dark:text-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800">
          Import JSON
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importFile(f);
            e.target.value = "";
          }}
        />
      </div>

      <div className="space-y-3">
        {sessions.map((s: SessionInfo) => (
          <div
            key={s.id}
            className={`border rounded-lg p-4 bg-white dark:bg-zinc-900 dark:border-zinc-700 ${
              s.archived ? "opacity-60" : ""
            }`}
          >
            <div className="flex items-center gap-3 mb-2">
              {renamingId === s.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitRename(s.id);
                  }}
                  className="flex gap-2 flex-1"
                >
                  <input
                    autoFocus
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onBlur={() => setRenamingId(null)}
                    className="border rounded px-2 py-1 text-sm flex-1 dark:bg-zinc-800 dark:border-zinc-600 dark:text-white"
                  />
                  <button type="submit" className={actionBtn} onMouseDown={(e) => e.preventDefault()}>
                    Save
                  </button>
                </form>
              ) : (
                <>
                  <span className="font-medium dark:text-white">{s.name}</span>
                  {s.is_default ? (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-800">default</span>
                  ) : null}
                  {s.archived ? (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-zinc-200 text-zinc-600">archived</span>
                  ) : null}
                  {activeSession?.id === s.id ? (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">active</span>
                  ) : null}
                </>
              )}
            </div>
            <p className="text-xs text-zinc-400 font-mono mb-3">{s.id}</p>
            <div className="flex flex-wrap gap-2">
              {!s.archived && activeSession?.id !== s.id && (
                <button onClick={() => setActiveSessionId(s.id)} className={actionBtn}>
                  Switch to
                </button>
              )}
              <button
                onClick={() => {
                  setRenamingId(s.id);
                  setRenameValue(s.name);
                }}
                className={actionBtn}
              >
                Rename
              </button>
              {!s.is_default && !s.archived && (
                <button onClick={() => patch(s.id, { is_default: true })} className={actionBtn}>
                  Set default
                </button>
              )}
              <button
                onClick={() => call(() => fetch(`/api/sessions/${s.id}/clone`, { method: "POST" }))}
                className={actionBtn}
              >
                Clone
              </button>
              {!s.is_default && (
                <button onClick={() => patch(s.id, { archived: !s.archived })} className={actionBtn}>
                  {s.archived ? "Unarchive" : "Archive"}
                </button>
              )}
              <a href={`/api/sessions/${s.id}/export`} className={actionBtn}>
                Export JSON
              </a>
              {!s.is_default && (
                <button
                  onClick={() => call(() => fetch(`/api/sessions/${s.id}`, { method: "DELETE" }))}
                  className={`${actionBtn} hover:text-red-500`}
                >
                  Delete
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
