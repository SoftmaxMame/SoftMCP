"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/lib/session-context";
import CopyButton from "@/components/CopyButton";

interface OutputItem {
  comment: string;
  command: string;
}

interface Output {
  id: number;
  kind: "commands" | "message";
  title: string;
  content: string;
  items: string;
  created_at: string;
  updated_at: string;
}

const COLLAPSE_THRESHOLD = 600;
const POLL_MS = 4000;

function CommandsCard({ output }: { output: Output }) {
  let items: OutputItem[] = [];
  try {
    items = JSON.parse(output.items);
  } catch {
    // malformed items JSON; render an empty card rather than crashing
  }
  const allCommands = items.map((i) => i.command).join("\n");

  return (
    <div className="space-y-3">
      {items.map((item, idx) => (
        <div key={idx}>
          {item.comment && <p className="text-sm text-zinc-500 mb-1">{items.length > 1 ? `${idx + 1}. ` : ""}{item.comment}</p>}
          <div className="flex items-start gap-2">
            <pre className="flex-1 overflow-x-auto bg-zinc-100 dark:bg-zinc-800 rounded-lg px-3 py-2 text-sm font-mono dark:text-zinc-100">
              {item.command}
            </pre>
            <CopyButton text={item.command} />
          </div>
        </div>
      ))}
      {items.length > 1 && (
        <div className="flex justify-end">
          <CopyButton text={allCommands} label="Copy all" />
        </div>
      )}
    </div>
  );
}

function MessageCard({ output }: { output: Output }) {
  const [expanded, setExpanded] = useState(false);
  const isLong = output.content.length > COLLAPSE_THRESHOLD;
  const shown = expanded || !isLong ? output.content : output.content.slice(0, COLLAPSE_THRESHOLD) + "…";

  return (
    <div>
      <div className="flex items-start gap-2">
        <pre className="flex-1 whitespace-pre-wrap break-words bg-zinc-100 dark:bg-zinc-800 rounded-lg px-3 py-2 text-sm dark:text-zinc-100 select-text">
          {shown}
        </pre>
        <CopyButton text={output.content} />
      </div>
      {isLong && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="mt-2 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white underline underline-offset-4"
        >
          {expanded ? "Collapse" : `Expand (${output.content.length.toLocaleString()} chars)`}
        </button>
      )}
    </div>
  );
}

export default function OutputsPage() {
  const { activeSession } = useSession();
  const [outputs, setOutputs] = useState<Output[]>([]);

  const fetchOutputs = useCallback(async () => {
    if (!activeSession) return;
    const res = await fetch(`/api/outputs?session=${encodeURIComponent(activeSession.id)}`);
    if (res.ok) setOutputs(await res.json());
  }, [activeSession]);

  useEffect(() => {
    fetchOutputs();
    const timer = setInterval(fetchOutputs, POLL_MS);
    return () => clearInterval(timer);
  }, [fetchOutputs]);

  const deleteOutput = async (id: number) => {
    await fetch(`/api/outputs/${id}`, { method: "DELETE" });
    fetchOutputs();
  };

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-3xl font-bold mb-2 dark:text-white">Outputs</h1>
      <p className="text-zinc-500 mb-8">
        Commands and messages an LLM sent here for easy copying. Session:{" "}
        <span className="font-medium">{activeSession?.name ?? "loading..."}</span>
      </p>

      <div className="space-y-4">
        {outputs.map((output) => (
          <div key={output.id} className="border rounded-lg p-4 bg-white dark:bg-zinc-900 dark:border-zinc-700">
            <div className="flex items-center gap-2 mb-3">
              <span
                className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                  output.kind === "commands" ? "bg-purple-100 text-purple-800" : "bg-blue-100 text-blue-800"
                }`}
              >
                {output.kind === "commands" ? "commands" : "message"}
              </span>
              {output.title && <span className="font-medium dark:text-white">{output.title}</span>}
              <span className="text-xs text-zinc-400 ml-auto">
                {new Date(output.created_at).toLocaleString()}
              </span>
              <button
                onClick={() => deleteOutput(output.id)}
                className="text-zinc-400 hover:text-red-500 text-lg leading-none"
                title="Delete"
              >
                &times;
              </button>
            </div>
            {output.kind === "commands" ? <CommandsCard output={output} /> : <MessageCard output={output} />}
          </div>
        ))}
        {outputs.length === 0 && (
          <p className="text-center text-zinc-400 py-8">
            Nothing here yet. Ask your LLM for a command or a message draft and it will appear here.
          </p>
        )}
      </div>
    </div>
  );
}
