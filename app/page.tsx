// app/page.tsx
"use client";

import { useRef, useState } from "react";

type Message = {
  role: "user" | "assistant";
  content: string;
  promptTokens?: number; // exact, from the API (once it arrives)
  outputTokens?: number; // exact, from the API (once it arrives)
};

// Fill in from the Gemini pricing page (USD per 1M tokens) for the model you use.
// On the free tier you pay nothing, but this shows what it would cost.
const PRICE_PER_M_INPUT = 0.3;
const PRICE_PER_M_OUTPUT = 2.5;

// Rough fallback when the API hasn't sent exact numbers yet (or the reply was stopped)
const estimateTokens = (text: string) => Math.ceil(text.length / 4);

function usageFor(m: Message) {
  const outputExact = m.outputTokens !== undefined;
  const output = m.outputTokens ?? estimateTokens(m.content);
  const input = m.promptTokens ?? 0;
  const cost =
    (input / 1_000_000) * PRICE_PER_M_INPUT +
    (output / 1_000_000) * PRICE_PER_M_OUTPUT;
  return { input, output, cost, exact: outputExact };
}

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [temperature, setTemperature] = useState(1);
  const abortRef = useRef<AbortController | null>(null);

  const updateLast = (fn: (m: Message) => Message) => // Update the last message in the list, e.g. to append text as it streams in.
    setMessages((prev) => {
      if (prev.length === 0) return prev;
      const copy = [...prev];
      copy[copy.length - 1] = fn(copy[copy.length - 1]);
      return copy;
    });

  type Event = { type: "text"; text: string } | { type: "usage"; promptTokens: number; outputTokens: number } | { type: "error"; message: string };

  function handleEvent(evt: Event) {
    if (evt.type === "text") {
      updateLast((m) => ({ ...m, content: m.content + evt.text }));
    } else if (evt.type === "usage") {
      updateLast((m) => ({
        ...m,
        promptTokens: evt.promptTokens,
        outputTokens: evt.outputTokens,
      }));
    } else if (evt.type === "error") {
      updateLast((m) => ({ ...m, content: m.content + `\n[Error: ${evt.message}]` }));
    }
  }

  async function send() {
    const text = input.trim();
    if (!text || loading) return;

    const history: Message[] = [...messages, { role: "user", content: text }];
    // Empty assistant message that gets filled in as tokens arrive
    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history.map(({ role, content }) => ({ role, content })),
          temperature,
        }),
        signal: controller.signal,
      });

      if (!res.body) throw new Error("No response body");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // SSE events are separated by a blank line. A network chunk can hold
        // several events or half of one, so keep the leftover in the buffer.
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const raw of events) {
          const dataLine = raw
            .split("\n")
            .find((l) => l.startsWith("data: "));
          if (!dataLine) continue;
          handleEvent(JSON.parse(dataLine.slice(6)));
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        updateLast((m) => ({ ...m, content: m.content + "\n[Request failed]" }));
      }
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  // Context used = what the last request sent + what the model answered
  const lastAssistant = [...messages].reverse().find(
    (m) => m.role === "assistant" && m.promptTokens !== undefined
  );
  const contextTokens = lastAssistant
    ? (lastAssistant.promptTokens ?? 0) + (lastAssistant.outputTokens ?? 0)
    : 0;

  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: 16, fontFamily: "system-ui" }}>
      <h1>Streaming Chat</h1>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 16,
          marginBottom: 16,
          fontSize: 14,
        }}
      >
        <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
          Temperature: {temperature.toFixed(1)}
          <input
            type="range"
            min={0}
            max={2}
            step={0.1}
            value={temperature}
            onChange={(e) => setTemperature(Number(e.target.value))}
            disabled={loading}
          />
        </label>
        <span style={{ opacity: 0.7 }}>Context: {contextTokens} tokens</span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 16 }}>
        {messages.map((m, i) => {
          const isLast = i === messages.length - 1;
          const u = m.role === "assistant" ? usageFor(m) : null;
          return (
            <div
              key={i}
              style={{
                alignSelf: m.role === "user" ? "flex-end" : "flex-start",
                background: m.role === "user" ? "#2563eb" : "#f1f5f9",
                color: m.role === "user" ? "white" : "black",
                padding: "8px 12px",
                borderRadius: 12,
                maxWidth: "85%",
                whiteSpace: "pre-wrap",
              }}
            >
              {m.content || (loading && isLast ? "…" : "")}
              {u && m.content && (
                <div style={{ fontSize: 12, opacity: 0.6, marginTop: 6 }}>
                  {u.input > 0 ? `${u.input} in / ` : ""}
                  {u.exact ? "" : "~"}
                  {u.output} out · {u.exact ? "" : "~"}${u.cost.toFixed(5)}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        style={{ display: "flex", gap: 8 }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type a message…"
          style={{ flex: 1, padding: 10, borderRadius: 8, border: "1px solid #cbd5e1" }}
        />
        {loading ? (
          <button type="button" onClick={stop}>Stop</button>
        ) : (
          <button type="submit">Send</button>
        )}
      </form>
    </main>
  );
}