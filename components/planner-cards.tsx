// components/planner-cards.tsx
"use client";

import { useState } from "react";
import type { z } from "zod";
import type {
  BudgetCardSchema,
  ConfirmCardSchema,
  TaskCardSchema,
} from "@/lib/ui-schemas";

export type BudgetProps = z.infer<typeof BudgetCardSchema>;
export type TaskProps = z.infer<typeof TaskCardSchema>;
export type ConfirmProps = z.infer<typeof ConfirmCardSchema>;

type BudgetItem = BudgetProps["items"][number];
type TaskItem = TaskProps["tasks"][number] & { done: boolean };

// Cards can talk back to the conversation by calling onAction with a message.
type Action = (text: string) => void;

const card: React.CSSProperties = {
  border: "1px solid #e2e8f0",
  borderRadius: 12,
  padding: 16,
  background: "white",
  color: "#0f172a",
  width: "100%",
  boxSizing: "border-box",
  fontSize: 14,
};

const field: React.CSSProperties = {
  // Explicit colors so inputs stay readable when the OS is in dark mode
  background: "white",
  color: "#0f172a",
  padding: "4px 6px",
  borderRadius: 6,
  border: "1px solid #cbd5e1",
  font: "inherit",
  boxSizing: "border-box",
};

const KIND_COLOR = { income: "#f59e0b", expense: "#3b82f6", saving: "#16a34a" } as const;

/* ------------------------------ Budget card ------------------------------ */

export function BudgetCard({ data, onAction }: { data: BudgetProps; onAction: Action }) {
  const [items, setItems] = useState<BudgetItem[]>(() => data.items.map((i) => ({ ...i })));

  const total = (kind: BudgetItem["kind"]) =>
    items.filter((i) => i.kind === kind).reduce((sum, i) => sum + i.amount, 0);

  const income = total("income");
  const expenses = total("expense");
  const savings = total("saving");
  const remaining = income - expenses - savings;
  const scale = Math.max(income, expenses + savings, 1);
  const dirty = JSON.stringify(items) !== JSON.stringify(data.items);

  const fmt = (n: number) =>
    `${data.currency}${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

  const update = (index: number, patch: Partial<BudgetItem>) =>
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));

  function sendChanges() {
    const lines = items.map((i) => `- ${i.category} (${i.kind}): ${fmt(i.amount)}`).join("\n");
    onAction(
      `I changed the budget "${data.title}" to:\n${lines}\nUnallocated: ${fmt(remaining)}. Please review it and suggest improvements.`
    );
  }

  return (
    <section style={card}>
      <h3 style={{ margin: "0 0 12px" }}>{data.title}</h3>

      {/* Stacked bar: every expense and saving as a segment, relative to income */}
      <div
        role="img"
        aria-label="Budget breakdown"
        style={{
          display: "flex",
          height: 16,
          borderRadius: 8,
          overflow: "hidden",
          background: "#e2e8f0",
          marginBottom: 6,
        }}
      >
        {items
          .filter((i) => i.kind !== "income" && i.amount > 0)
          .map((i, idx) => (
            <div
              key={idx}
              title={`${i.category}: ${fmt(i.amount)}`}
              style={{
                width: `${(i.amount / scale) * 100}%`,
                background: KIND_COLOR[i.kind],
                borderRight: "1px solid white",
              }}
            />
          ))}
      </div>
      <div style={{ display: "flex", gap: 12, fontSize: 12, opacity: 0.75, marginBottom: 12 }}>
        <span>
          <span style={{ color: KIND_COLOR.expense }}>■</span> Expenses
        </span>
        <span>
          <span style={{ color: KIND_COLOR.saving }}>■</span> Savings
        </span>
        <span>
          <span style={{ color: "#cbd5e1" }}>■</span> Unallocated
        </span>
      </div>

      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ textAlign: "left", fontSize: 12, opacity: 0.6 }}>
            <th>Category</th>
            <th>Type</th>
            <th style={{ width: 110 }}>Amount</th>
            <th style={{ width: 48, textAlign: "right" }}>% inc.</th>
            <th style={{ width: 28 }} />
          </tr>
        </thead>
        <tbody>
          {items.map((item, idx) => (
            <tr key={idx}>
              <td style={{ padding: "3px 6px 3px 0" }}>
                <input
                  value={item.category}
                  onChange={(e) => update(idx, { category: e.target.value })}
                  style={{ ...field, width: "100%" }}
                />
              </td>
              <td style={{ padding: "3px 6px 3px 0" }}>
                <select
                  value={item.kind}
                  onChange={(e) => update(idx, { kind: e.target.value as BudgetItem["kind"] })}
                  style={{ ...field, color: KIND_COLOR[item.kind] }}
                >
                  <option value="income">income</option>
                  <option value="expense">expense</option>
                  <option value="saving">saving</option>
                </select>
              </td>
              <td style={{ padding: "3px 6px 3px 0" }}>
                <input
                  type="number"
                  min={0}
                  value={item.amount}
                  onChange={(e) => update(idx, { amount: Math.max(0, Number(e.target.value) || 0) })}
                  style={{ ...field, width: "100%" }}
                />
              </td>
              <td style={{ textAlign: "right", fontSize: 12, opacity: 0.7 }}>
                {item.kind !== "income" && income > 0
                  ? `${Math.round((item.amount / income) * 100)}%`
                  : ""}
              </td>
              <td>
                <button
                  aria-label={`Remove ${item.category}`}
                  onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                  style={{ border: "none", background: "none", cursor: "pointer", opacity: 0.5 }}
                >
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <button
        onClick={() =>
          setItems((prev) => [...prev, { category: "New expense", amount: 0, kind: "expense" }])
        }
        style={{ marginTop: 8 }}
      >
        + Add line
      </button>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
          marginTop: 12,
          paddingTop: 12,
          borderTop: "1px solid #e2e8f0",
        }}
      >
        <span>Income {fmt(income)}</span>
        <span>Expenses {fmt(expenses)}</span>
        <span>Savings {fmt(savings)}</span>
        <strong style={{ color: remaining < 0 ? "#dc2626" : "#16a34a" }}>
          {remaining < 0 ? `Over budget by ${fmt(-remaining)}` : `Unallocated ${fmt(remaining)}`}
        </strong>
      </div>

      {data.note && <p style={{ margin: "12px 0 0", fontSize: 13, opacity: 0.75 }}>💡 {data.note}</p>}

      {dirty && (
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button onClick={sendChanges}>Send my changes to the assistant</button>
          <button onClick={() => setItems(data.items.map((i) => ({ ...i })))}>Reset</button>
        </div>
      )}
    </section>
  );
}

/* ------------------------------- Task card ------------------------------- */

const PRIORITY_COLOR = { high: "#dc2626", medium: "#d97706", low: "#64748b" } as const;

export function TaskCard({ data, onAction }: { data: TaskProps; onAction: Action }) {
  const [tasks, setTasks] = useState<TaskItem[]>(() =>
    data.tasks.map((t) => ({ ...t, done: false }))
  );
  const [draft, setDraft] = useState("");

  const doneCount = tasks.filter((t) => t.done).length;
  const remaining = tasks.filter((t) => !t.done);

  function addTask() {
    const title = draft.trim();
    if (!title) return;
    setTasks((prev) => [...prev, { title, priority: "medium", done: false }]);
    setDraft("");
  }

  function replan() {
    const lines = remaining
      .map((t) => `- ${t.title} (${t.priority}${t.due ? `, due ${t.due}` : ""})`)
      .join("\n");
    onAction(`These tasks are still open from "${data.title}":\n${lines}\nPlease re-plan them.`);
  }

  return (
    <section style={card}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <h3 style={{ margin: 0 }}>{data.title}</h3>
        <span style={{ fontSize: 12, opacity: 0.6 }}>
          {doneCount}/{tasks.length} done
        </span>
      </div>

      <div style={{ height: 6, borderRadius: 3, background: "#e2e8f0", margin: "8px 0 12px" }}>
        <div
          style={{
            height: "100%",
            borderRadius: 3,
            width: `${tasks.length ? (doneCount / tasks.length) * 100 : 0}%`,
            background: "#16a34a",
          }}
        />
      </div>

      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6 }}>
        {tasks.map((t, idx) => (
          <li key={idx} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <input
              type="checkbox"
              checked={t.done}
              onChange={() =>
                setTasks((prev) => prev.map((x, i) => (i === idx ? { ...x, done: !x.done } : x)))
              }
            />
            <span
              style={{
                flex: 1,
                textDecoration: t.done ? "line-through" : "none",
                opacity: t.done ? 0.5 : 1,
              }}
            >
              {t.title}
            </span>
            {t.estimateMinutes && (
              <span style={{ fontSize: 12, opacity: 0.6 }}>{t.estimateMinutes} min</span>
            )}
            {t.due && <span style={{ fontSize: 12, opacity: 0.6 }}>{t.due}</span>}
            <span
              style={{
                fontSize: 11,
                padding: "1px 8px",
                borderRadius: 999,
                color: "white",
                background: PRIORITY_COLOR[t.priority],
              }}
            >
              {t.priority}
            </span>
          </li>
        ))}
      </ul>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          addTask();
        }}
        style={{ display: "flex", gap: 8, marginTop: 12 }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add a task…"
          style={{ ...field, flex: 1 }}
        />
        <button type="submit">Add</button>
      </form>

      {remaining.length > 0 && doneCount > 0 && (
        <button onClick={replan} style={{ marginTop: 12 }}>
          Re-plan the {remaining.length} open tasks with the assistant
        </button>
      )}
    </section>
  );
}

/* ----------------------------- Confirmation card ----------------------------- */

export function ConfirmCard({ data, onAction }: { data: ConfirmProps; onAction: Action }) {
  const [status, setStatus] = useState<"pending" | "approved" | "rejected">("pending");

  function decide(next: "approved" | "rejected") {
    setStatus(next);
    onAction(
      next === "approved"
        ? `Approved: ${data.title}. Please continue.`
        : `Rejected: ${data.title}. Please suggest an alternative.`
    );
  }

  return (
    <section style={{ ...card, borderColor: "#fcd34d", background: "#fffbeb" }}>
      <h3 style={{ margin: "0 0 4px" }}>{data.title}</h3>
      <p style={{ margin: "0 0 12px" }}>{data.message}</p>

      {status === "pending" ? (
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => decide("approved")}>{data.confirmLabel ?? "Approve"}</button>
          <button onClick={() => decide("rejected")}>{data.rejectLabel ?? "Reject"}</button>
        </div>
      ) : (
        <strong style={{ color: status === "approved" ? "#16a34a" : "#dc2626" }}>
          {status === "approved" ? "✓ Approved" : "✗ Rejected"}
        </strong>
      )}
    </section>
  );
}
