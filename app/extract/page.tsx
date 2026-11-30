// app/extract/page.tsx
"use client";

import { useMemo, useRef, useState } from "react";
import { z } from "zod";
import { FORMS, FORM_TYPES, type FormType } from "@/lib/schema";

const SAMPLES: Record<FormType, string> = { // Sample text for each form type, to pre-fill the textarea.
  contact:
    "met sarah okafor at the expo today, she's head of ops @ Brightwave Logistics. cell 555-0142, sarah.okafor (at) brightwave.io - wants a demo next month",
  event:
    "Hey! Lunch with Marco and Dana on Friday Dec 4th around 12:30, probably till 2. The new Thai place on Elm St. Dana can't do dairy.",
  ticket:
    "Hi, I got charged twice for my November plan and now I can't log in at all!! I clicked 'forgot password' but no email arrives. Please fix ASAP. - Tom Reyes tom.reyes@example.com",
};

type Field = {
  key: string;
  kind: "text" | "list" | "enum";
  options?: string[];
  description?: string;
  nullable: boolean;
};

// Read the JSON Schema that Zod generates and decide which input each field needs.
function fieldsFromSchema(schema: z.ZodType): Field[] {
  const js = z.toJSONSchema(schema) as any;
  return Object.entries<any>(js.properties ?? {}).map(([key, prop]) => {
    // Zod writes nullable fields as type: ["string", "null"] (or sometimes anyOf), so handle both.
    const variants: any[] = prop.anyOf ?? [prop];
    const nullable = variants.some(
      (v) => v.type === "null" || (Array.isArray(v.type) && v.type.includes("null"))
    );
    const main = variants.find((v) => v.type !== "null") ?? prop;
    const mainType = Array.isArray(main.type)
      ? main.type.find((t: string) => t !== "null")
      : main.type;
    if (main.enum) {
      return { key, kind: "enum", options: main.enum, description: prop.description, nullable };
    }
    if (mainType === "array") {
      return { key, kind: "list", description: prop.description, nullable };
    }
    return { key, kind: "text", description: prop.description, nullable };
  });
}

export default function ExtractPage() {
  const [formType, setFormType] = useState<FormType>("contact");
  const [text, setText] = useState(SAMPLES.contact);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<Record<string, any> | null>(null);
  const [meta, setMeta] = useState<string>("");
  const [error, setError] = useState<{ message: string; raw?: string; detail?: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const form = FORMS[formType];
  const fields = useMemo(() => fieldsFromSchema(form.schema), [form]);

  // Re-validate whatever is currently in the form, so edits are checked too.
  const validation = useMemo(() => (data ? form.schema.safeParse(data) : null), [data, form]);

  function changeType(next: FormType) {
    setFormType(next);
    setText(SAMPLES[next]);
    setData(null);
    setError(null);
    setMeta("");
  }

  async function extract() {
    if (!text.trim() || loading) return;
    setLoading(true);
    setError(null);
    setData(null);
    setMeta("");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, formType }),
        signal: controller.signal,
      });
      const json = await res.json();

      if (json.ok) {
        setData(json.data);
        setMeta(
          `${json.attempts === 1 ? "valid on first try" : "needed 1 repair retry"} · ` +
            `${json.usage.promptTokens} in / ${json.usage.outputTokens} out · ${json.ms} ms`
        );
      } else {
        setError({ message: json.error, raw: json.raw, detail: json.validationError });
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError({ message: (err as Error).message || "Request failed" });
      }
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  }

  function setField(key: string, value: unknown) {
    setData((d) => (d ? { ...d, [key]: value } : d));
  }

  const input: React.CSSProperties = {
    width: "100%",
    padding: 8,
    borderRadius: 6,
    border: "1px solid #cbd5e1",
    boxSizing: "border-box",
    font: "inherit",
  };

  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: 16, fontFamily: "system-ui" }}>
      <h1>Form auto-filler</h1>
      <p style={{ opacity: 0.7, marginTop: 0 }}>
        Paste messy text, pick a form, and the model fills it in as validated JSON.
      </p>

      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        {FORM_TYPES.map((t) => (
          <button
            key={t}
            onClick={() => changeType(t)}
            disabled={loading}
            style={{
              padding: "6px 12px",
              borderRadius: 999,
              border: "1px solid #cbd5e1",
              background: t === formType ? "#2563eb" : "white",
              color: t === formType ? "white" : "black",
              cursor: "pointer",
            }}
          >
            {FORMS[t].label}
          </button>
        ))}
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        placeholder="Paste messy text here…"
        style={{ ...input, resize: "vertical" }}
      />

      <div style={{ display: "flex", gap: 8, margin: "12px 0" }}>
        {loading ? (
          <button onClick={() => abortRef.current?.abort()}>Cancel</button>
        ) : (
          <button onClick={extract} disabled={!text.trim()}>
            Extract
          </button>
        )}
        {loading && <span style={{ alignSelf: "center", opacity: 0.7 }}>Extracting…</span>}
      </div>

      {error && (
        <div style={{ background: "#fef2f2", color: "#991b1b", padding: 12, borderRadius: 8, marginBottom: 12 }}>
          <strong>{error.message}</strong>
          {error.detail && <pre style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>{error.detail}</pre>}
          {error.raw && (
            <details>
              <summary>Raw model output</summary>
              <pre style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>{error.raw}</pre>
            </details>
          )}
        </div>
      )}

      {data && (
        <section style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
            <strong>{form.label}</strong>
            <span style={{ fontSize: 12, opacity: 0.6 }}>{meta}</span>
          </div>

          <div style={{ display: "grid", gap: 12 }}>
            {fields.map((f) => {
              const value = data[f.key];
              return (
                <label key={f.key} style={{ display: "grid", gap: 4, fontSize: 14 }}>
                  <span>
                    {f.key}
                    {f.description && (
                      <span style={{ opacity: 0.5, fontSize: 12 }}> — {f.description}</span>
                    )}
                  </span>

                  {f.kind === "enum" && (
                    <select
                      value={value ?? ""}
                      onChange={(e) => setField(f.key, e.target.value)}
                      style={input}
                    >
                      {f.options!.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  )}

                  {f.kind === "list" && (
                    <textarea
                      rows={3}
                      value={Array.isArray(value) ? value.join("\n") : ""}
                      placeholder="One item per line"
                      onChange={(e) =>
                        setField(
                          f.key,
                          e.target.value.split("\n").filter((l) => l.trim() !== "")
                        )
                      }
                      style={input}
                    />
                  )}

                  {f.kind === "text" && (
                    <input
                      value={value ?? ""}
                      placeholder={f.nullable ? "(not found in text)" : ""}
                      onChange={(e) =>
                        setField(f.key, e.target.value === "" && f.nullable ? null : e.target.value)
                      }
                      style={input}
                    />
                  )}
                </label>
              );
            })}
          </div>

          <div style={{ marginTop: 16, fontSize: 13 }}>
            {validation?.success ? (
              <span style={{ color: "#166534" }}>✓ Matches schema</span>
            ) : (
              <span style={{ color: "#991b1b" }}>
                ✗ Does not match schema
                <pre style={{ whiteSpace: "pre-wrap" }}>
                  {validation && !validation.success ? z.prettifyError(validation.error) : ""}
                </pre>
              </span>
            )}
          </div>

          <details style={{ marginTop: 8 }}>
            <summary>JSON</summary>
            <pre style={{ background: "#f1f5f9", padding: 12, borderRadius: 8, overflow: "auto", fontSize: 12 }}>
              {JSON.stringify(data, null, 2)}
            </pre>
            <button onClick={() => navigator.clipboard.writeText(JSON.stringify(data, null, 2))}>
              Copy JSON
            </button>
          </details>
        </section>
      )}
    </main>
  );
}
