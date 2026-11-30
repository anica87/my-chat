// lib/schemas.ts
// One Zod schema per form type. The same schema is used to:
//  1. tell Gemini what JSON shape to return (via z.toJSONSchema)
//  2. validate the model's answer on the server
//  3. type the form on the client
import { z } from "zod";

export const ContactSchema = z.object({
  fullName: z.string().describe("Person's full name"),
  email: z.string().nullable().describe("Email address, or null if not in the text"),
  phone: z.string().nullable().describe("Phone number as written, or null if not in the text"),
  company: z.string().nullable().describe("Company or organization, or null if not in the text"),
  jobTitle: z.string().nullable().describe("Job title, or null if not in the text"),
  notes: z.string().nullable().describe("Anything else useful, or null"),
});

export const EventSchema = z.object({
  title: z.string().describe("Short event title"),
  date: z.string().nullable().describe("Date in YYYY-MM-DD format, or null if unknown"),
  startTime: z.string().nullable().describe("Start time in 24h HH:MM format, or null if unknown"),
  endTime: z.string().nullable().describe("End time in 24h HH:MM format, or null if unknown"),
  location: z.string().nullable().describe("Place or link, or null if unknown"),
  attendees: z.array(z.string()).describe("Names or emails of people mentioned; empty array if none"),
  description: z.string().nullable().describe("One or two sentence summary, or null"),
});

export const TicketSchema = z.object({
  summary: z.string().describe("One-line summary of the problem"),
  category: z
    .enum(["bug", "billing", "account", "feature_request", "other"])
    .describe("Best matching category"),
  priority: z.enum(["low", "medium", "high", "urgent"]).describe("Priority based on the text"),
  customerName: z.string().nullable().describe("Customer name, or null if not in the text"),
  customerEmail: z.string().nullable().describe("Customer email, or null if not in the text"),
  stepsToReproduce: z.array(z.string()).describe("Steps the customer described; empty array if none"),
});

export const FORMS = {
  contact: {
    label: "Contact",
    schema: ContactSchema,
    hint: "Extract the contact details of the person described in the text.",
  },
  event: {
    label: "Calendar event",
    schema: EventSchema,
    hint: "Extract the calendar event described in the text.",
  },
  ticket: {
    label: "Support ticket",
    schema: TicketSchema,
    hint: "Turn the customer message into a support ticket.",
  },
} as const;

export type FormType = keyof typeof FORMS; // "contact" | "event" | "ticket" union type of the keys of FORMS
export const FORM_TYPES = Object.keys(FORMS) as FormType[]; // ["contact", "event", "ticket"] array of the keys of FORMS type assertion (cast),

export function isFormType(value: unknown): value is FormType { //export function isFormType(value: unknown): value is FormType, if function returns true, then value is of type FormType, otherwise it is not tr

  return typeof value === "string" && value in FORMS; 
}
