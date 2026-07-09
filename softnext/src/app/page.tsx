"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/lib/session-context";

interface Task {
  id: number;
  title: string;
  description: string;
  status: "pending" | "in_progress" | "done";
  created_at: string;
  updated_at: string;
}

const STATUS_COLORS: Record<string, string> = {
  pending: "bg-yellow-100 text-yellow-800",
  in_progress: "bg-blue-100 text-blue-800",
  done: "bg-green-100 text-green-800",
};

export default function TasksPage() {
  const { activeSession } = useSession();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  const fetchTasks = useCallback(async () => {
    if (!activeSession) return;
    const res = await fetch(`/api/tasks?session=${encodeURIComponent(activeSession.id)}`);
    setTasks(await res.json());
  }, [activeSession]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !activeSession) return;
    await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, description, session: activeSession.id }),
    });
    setTitle("");
    setDescription("");
    fetchTasks();
  };

  const cycleStatus = async (task: Task) => {
    const next = { pending: "in_progress", in_progress: "done", done: "pending" } as const;
    await fetch(`/api/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next[task.status] }),
    });
    fetchTasks();
  };

  const deleteTask = async (id: number) => {
    await fetch(`/api/tasks/${id}`, { method: "DELETE" });
    fetchTasks();
  };

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-3xl font-bold mb-2 dark:text-white">Tasks</h1>
      <p className="text-zinc-500 mb-8">
        Session: <span className="font-medium">{activeSession?.name ?? "loading..."}</span>
      </p>

      <form onSubmit={addTask} className="mb-8 flex flex-col gap-3">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Task title"
          className="border rounded-lg px-4 py-2 dark:bg-zinc-900 dark:border-zinc-700 dark:text-white"
        />
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Description (optional)"
          className="border rounded-lg px-4 py-2 dark:bg-zinc-900 dark:border-zinc-700 dark:text-white"
        />
        <button
          type="submit"
          className="bg-zinc-900 text-white rounded-lg px-4 py-2 hover:bg-zinc-700 dark:bg-white dark:text-black dark:hover:bg-zinc-200"
        >
          Add Task
        </button>
      </form>

      <div className="space-y-3">
        {tasks.map((task) => (
          <div key={task.id} className="flex items-center gap-3 border rounded-lg p-4 bg-white dark:bg-zinc-900 dark:border-zinc-700">
            <button
              onClick={() => cycleStatus(task)}
              className={`px-3 py-1 rounded-full text-xs font-medium ${STATUS_COLORS[task.status]}`}
            >
              {task.status.replace("_", " ")}
            </button>
            <div className="flex-1 min-w-0">
              <p className="font-medium dark:text-white truncate">{task.title}</p>
              {task.description && <p className="text-sm text-zinc-500 truncate">{task.description}</p>}
            </div>
            <button onClick={() => deleteTask(task.id)} className="text-zinc-400 hover:text-red-500 text-lg">
              &times;
            </button>
          </div>
        ))}
        {tasks.length === 0 && (
          <p className="text-center text-zinc-400 py-8">
            No tasks in this session. Add one above or create via MCP tools.
          </p>
        )}
      </div>
    </div>
  );
}
