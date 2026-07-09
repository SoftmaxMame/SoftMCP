"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

export interface SessionInfo {
  id: string;
  name: string;
  is_default: number;
  archived: number;
  created_at: string;
  updated_at: string;
}

interface SessionContextValue {
  sessions: SessionInfo[];
  activeSession: SessionInfo | null;
  setActiveSessionId: (id: string) => void;
  refresh: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const STORAGE_KEY = "mcpbridge.activeSessionId";

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [activeSession, setActiveSession] = useState<SessionInfo | null>(null);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/sessions?archived=1");
    const all: SessionInfo[] = await res.json();
    setSessions(all);
    setActiveSession((current) => {
      const storedId = current?.id ?? localStorage.getItem(STORAGE_KEY);
      const stored = all.find((s) => s.id === storedId && !s.archived);
      return stored ?? all.find((s) => s.is_default) ?? all[0] ?? null;
    });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const setActiveSessionId = useCallback(
    (id: string) => {
      localStorage.setItem(STORAGE_KEY, id);
      setActiveSession(sessions.find((s) => s.id === id) ?? null);
    },
    [sessions]
  );

  return (
    <SessionContext.Provider value={{ sessions, activeSession, setActiveSessionId, refresh }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}
