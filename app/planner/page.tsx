// app/planner/page.tsx
"use client";

import { useEffect, useRef, useState } from "react";
import {
  BudgetCard,
  ConfirmCard,
  TaskCard,
  type BudgetProps,
  type ConfirmProps,
  type TaskProps,
} from "@/components/planner-cards";
import type { UiName } from "@/lib/ui-schemas";

// An assistant message is a list of blocks, in the order they arrived:
// text, card, text, card…
type Block =
  | { kind: "text"; text: string }
  | { kind: "ui"; name: UiName; props: unknown }
  | { kind: "ui_error"; name: string; message: string };

type Msg = {
  role: "user" | "assistant";
  blocks: Block[];
  usage?: { promptTokens: number; outputTokens: number };
};

const SUGGESTIONS = [
  "I earn 3200 EUR a month. Rent 950, groceries about 400, transport 80, subscriptions 45. I want to save 600. Plan my budget.",
  "Plan my week: dentist Tuesday 10am, finish the quarterly report by Thursday, gym 3 times, call mom, renew passport. Prioritize it.",
  "Help me plan a $2,000 budget for a one-week trip to Lisbon.",
];

// The model only sees text, so cards in the history are sent as a short text record.
function toModelText(m: Msg): string {
  return m.blocks
    .map((b) => {
      if (b.kind === "text") return b.text;
      if (b.kind === "ui") return `[Card shown to user — ${b.name}: ${JSON.stringify(b.props)}]`;
      return "";
    })
    .filter(Boolean)
    .join("\n");
}

export default function PlannerPage() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  const patchLast = (fn: (m: Msg) => Msg) =>
    setMessages((prev) => {
      if (prev.length === 0) return prev;
      const copy = [...prev];
      copy[copy.length - 1] = fn(copy[copy.length - 1]);
      return copy;
    });

  function handleEvent(evt: any) {
    if (evt.type === "text") {
      patchLast((m) => {
        const blocks = [...m.blocks];
        const last = blocks[blocks.length - 1];
        if (last?.kind === "text") {
          blocks[blocks.length - 1] = { ...last, text: last.text + evt.text };
        } else {
          blocks.push({ kind: "text", text: evt.text });
        }
        return { ...m, blocks };
      });
    } else if (evt.type === "ui") {
      patchLast((m) => ({
        ...m,
        blocks: [...m.blocks, { kind: "ui", name: evt.name, props: evt.props }],
      }));
    } else if (evt.type === "ui_error") {
      patchLast((m) => ({
        ...m,
        blocks: [...m.blocks, { kind: "ui_error", name: evt.name, message: evt.message }],
      }));
    } else if (evt.type === "usage") {
      patchLast((m) => ({
        ...m,
        usage: { promptTokens: evt.promptTokens, outputTokens: evt.outputTokens },
      }));
    } else if (evt.type === "error") {
      patchLast((m) => ({
        ...m,
        blocks: [...m.blocks, { kind: "text", text: `[Error: ${evt.message}]` }],
      }));
    }
  }

  async function send(raw: string) {
    const text = raw.trim();
    if (!text || loading) return;

    const history: Msg[] = [...messages, { role: "user", blocks: [{ kind: "text", text }] }];
    setMessages([...history, { role: "assistant", blocks: [] }]);
    setInput("");
    setLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch("/api/planner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history
            .map((m) => ({ role: m.role, content: toModelText(m) }))
            .filter((m) => m.content.trim()),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const body = await res.text();
        throw new Error(`HTTP ${res.status}: ${body.slice(0, 200)}`);
      }
      if (!res.body) throw new Error("No response body");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // SSE events are separated by a blank line; keep any half event in the buffer.
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const rawEvent of events) {
          const dataLine = rawEvent.split("\n").find((l) => l.startsWith("data: "));
          if (!dataLine) continue;
          handleEvent(JSON.parse(dataLine.slice(6)));
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        patchLast((m) => ({
          ...m,
          blocks: [...m.blocks, { kind: "text", text: `[${(err as Error).message}]` }],
        }));
      }
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  }

  // Cards call this to send a message back into the conversation.
  const onAction = (text: string) => send(text);

  function renderBlock(b: Block, key: string) {
    if (b.kind === "text") {
      return (
        <div key={key} style={{ whiteSpace: "pre-wrap" }}>
          {b.text}
        </div>
      );
    }
    if (b.kind === "ui_error") {
      return (
        <div key={key} style={{ fontSize: 12, color: "#991b1b" }}>
          Could not show “{b.name}”: {b.message}
        </div>
      );
    }
    // The registry: component name from the model -> React component
    switch (b.name) {
      case "show_budget":
        return <BudgetCard key={key} data={b.props as BudgetProps} onAction={onAction} />;
      case "show_tasks":
        return <TaskCard key={key} data={b.props as TaskProps} onAction={onAction} />;
      case "ask_confirmation":
        return <ConfirmCard key={key} data={b.props as ConfirmProps} onAction={onAction} />;
      default:
        return null;
    }
  }

  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: 16, fontFamily: "system-ui" }}>
      <h1 style={{ marginBottom: 4 }}>Task & budget planner</h1>
      <p style={{ opacity: 0.7, marginTop: 0 }}>
        Describe your money or your week. The assistant answers in text and shows interactive cards.
      </p>

      {messages.length === 0 && (
        <div style={{ display: "grid", gap: 8, marginBottom: 16 }}>
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              onClick={() => send(s)}
              style={{
                textAlign: "left",
                padding: 10,
                borderRadius: 8,
                border: "1px solid #cbd5e1",
                background: "white",
                cursor: "pointer",
              }}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 14, marginBottom: 16 }}>
        {messages.map((m, i) => {
          const isLast = i === messages.length - 1;
          const isUser = m.role === "user";
          return (
            <div
              key={i}
              style={{
                alignSelf: isUser ? "flex-end" : "stretch",
                background: isUser ? "#2563eb" : "transparent",
                color: isUser ? "white" : "inherit",
                padding: isUser ? "8px 12px" : 0,
                borderRadius: 12,
                maxWidth: isUser ? "85%" : "100%",
                display: "grid",
                gap: 10,
              }}
            >
              {m.blocks.map((b, j) => renderBlock(b, `${i}-${j}`))}
              {!isUser && m.blocks.length === 0 && loading && isLast && <span>…</span>}
              {!isUser && m.usage && (
                <div style={{ fontSize: 12, opacity: 0.5 }}>
                  {m.usage.promptTokens} in / {m.usage.outputTokens} out
                </div>
              )}
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        style={{ display: "flex", gap: 8 }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="e.g. I earn 2500, rent is 800…"
          style={{ flex: 1, padding: 10, borderRadius: 8, border: "1px solid #cbd5e1" }}
        />
        {loading ? (
          <button type="button" onClick={() => abortRef.current?.abort()}>
            Stop
          </button>
        ) : (
          <button type="submit">Send</button>
        )}
        {!loading && messages.length > 0 && (
          <button type="button" onClick={() => setMessages([])}>
            Clear
          </button>
        )}
      </form>
    </main>
  );
}