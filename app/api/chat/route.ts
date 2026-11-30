// app/api/chat/route.ts
import { GoogleGenAI } from "@google/genai";

// If this model is retired, check AI Studio for the current Flash model name.
const MODEL = process.env.GEMINI_MODEL //?? "gemini-3.8-flash";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

type ChatMessage = { role: "user" | "assistant"; content: string };

export async function POST(req: Request) {
  const { messages, temperature } = (await req.json()) as {
    messages: ChatMessage[];
    temperature?: number;
  };

  // Gemini uses "model" instead of "assistant"
  const contents = messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      console.log("read stream");
      // Real SSE format: "data: <json>\n\n" per event
      const send = (obj: unknown) => // send an event to the client 
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));

      const MODELS = [
        MODEL,
        process.env.GEMINI_FALLBACK_MODEL, // e.g. a Flash-Lite model, check AI Studio for the name
      ].filter(Boolean) as string[];

      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

      try {
        let sentText = false;
        let lastError: unknown;

        outer: for (const model of MODELS) {
          for (let attempt = 0; attempt < 3; attempt++) { //
            try {
              const response = await ai.models.generateContentStream({
                model,
                contents,
                config: { temperature, abortSignal: req.signal },
              });
              console.log('read stream');

              for await (const chunk of response) {
                if (chunk.text) {
                  sentText = true;
                  send({ type: "text", text: chunk.text });
                }
                if (chunk.usageMetadata) {
                  send({
                    type: "usage",
                    promptTokens: chunk.usageMetadata.promptTokenCount ?? 0,
                    outputTokens: chunk.usageMetadata.candidatesTokenCount ?? 0,
                  });
                }
              }
              send({ type: "done" });
              break outer; // success
            } catch (err) {
              lastError = err;
              if (req.signal.aborted || sentText) throw err; // don't retry user stops or half-sent replies
              await sleep(1000 * 2 ** attempt); // wait 1s, 2s, 4s
            }
          }
        }

        if (lastError && !req.signal.aborted && !sentText) throw lastError;
      } catch (err) {
        if (!req.signal.aborted) {
          send({ type: "error", message: err instanceof Error ? err.message : "Unknown error" });
        }
      } finally {
        try { controller.close(); } catch { }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
