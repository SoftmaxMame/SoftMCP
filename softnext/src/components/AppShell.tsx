"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SessionProvider, useSession } from "@/lib/session-context";

const FEATURES = [
  { name: "Tasks", path: "/" },
  { name: "Outputs", path: "/outputs" },
  { name: "KB", path: "/kb" },
];

function TopBar() {
  const { sessions, activeSession, setActiveSessionId } = useSession();
  const active = sessions.filter((s) => !s.archived);

  return (
    <header className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 px-6 py-3 bg-white dark:bg-zinc-900">
      <span className="font-semibold text-lg dark:text-white">MCPBridge</span>
      <div className="flex items-center gap-3">
        <label className="text-sm text-zinc-500">Session:</label>
        <select
          value={activeSession?.id ?? ""}
          onChange={(e) => setActiveSessionId(e.target.value)}
          className="border rounded-lg px-3 py-1.5 text-sm bg-white dark:bg-zinc-800 dark:border-zinc-700 dark:text-white"
        >
          {active.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {s.is_default ? " (default)" : ""}
            </option>
          ))}
        </select>
        <Link
          href="/sessions"
          className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-white underline underline-offset-4"
        >
          Manage sessions
        </Link>
      </div>
    </header>
  );
}

function Sidebar() {
  const pathname = usePathname();
  return (
    <nav className="w-48 shrink-0 border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
      <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wide mb-3">Features</p>
      <ul className="space-y-1">
        {FEATURES.map((f) => (
          <li key={f.path}>
            <Link
              href={f.path}
              className={`block rounded-lg px-3 py-2 text-sm ${
                pathname === f.path
                  ? "bg-zinc-900 text-white dark:bg-white dark:text-black font-medium"
                  : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              {f.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <div className="flex flex-col min-h-screen bg-zinc-50 dark:bg-zinc-950">
        <TopBar />
        <div className="flex flex-1">
          <Sidebar />
          <main className="flex-1 p-8">{children}</main>
        </div>
      </div>
    </SessionProvider>
  );
}
