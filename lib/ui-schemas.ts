// lib/ui-schemas.ts
// The "allowlist" of components the model may show. Each one has a Zod schema that is used to:
//  1. describe the component to the model as a tool (via z.toJSONSchema)
//  2. validate the model's arguments on the server
//  3. type the props of the React component
import { z } from "zod";

export const BudgetCardSchema = z.object({
  title: z.string().describe("Card title, e.g. 'Monthly budget'"),
  currency: z
    .string()
    .describe("Currency symbol or code shown before amounts, e.g. '$', '€' or 'RSD '"),
  items: z
    .array(
      z.object({
        category: z.string().describe("Short category name, e.g. 'Rent'"),
        amount: z.number().min(0).describe("Amount for the whole period, never negative"),
        kind: z.enum(["income", "expense", "saving"]).describe("Type of line"),
      })
    )
    .min(1)
    .describe("Every income, expense and saving line of the plan"),
  note: z.string().optional().describe("One short tip or assumption you made"),
});

export const TaskCardSchema = z.object({
  title: z.string().describe("Card title, e.g. 'This week'"),
  tasks: z
    .array(
      z.object({
        title: z.string().describe("Short, actionable task"),
        priority: z.enum(["low", "medium", "high"]),
        due: z.string().optional().describe("Due date or day, e.g. '2026-12-04' or 'Thursday'"),
        estimateMinutes: z.number().int().min(1).optional().describe("Rough time needed in minutes"),
      })
    )
    .min(1),
});

export const ConfirmCardSchema = z.object({
  title: z.string().describe("Short title of the proposed action"),
  message: z.string().describe("One or two sentences explaining what will happen"),
  confirmLabel: z.string().optional().describe("Label of the approve button, default 'Approve'"),
  rejectLabel: z.string().optional().describe("Label of the reject button, default 'Reject'"),
});

export const UI_TOOLS = {
  show_budget: {
    description:
      "Show an interactive budget card (editable table plus a bar chart) with the user's income, expenses and savings. Use it whenever you propose or revise a budget.",
    schema: BudgetCardSchema,
  },
  show_tasks: {
    description:
      "Show an interactive task list with priorities and checkboxes. Use it whenever you propose or revise a plan of tasks.",
    schema: TaskCardSchema,
  },
  ask_confirmation: {
    description:
      "Show an approve/reject card. Use it before the user commits to a plan or a significant change, so they can confirm it.",
    schema: ConfirmCardSchema,
  },
} as const;

export type UiName = keyof typeof UI_TOOLS;

export function isUiName(value: unknown): value is UiName {
  return typeof value === "string" && value in UI_TOOLS;
}

// JSON Schema for a tool, without the "$schema" meta key the model API doesn't need.
export function toolJsonSchema(name: UiName): Record<string, unknown> {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(UI_TOOLS[name].schema) as Record<
    string,
    unknown
  >;
  return rest;
}