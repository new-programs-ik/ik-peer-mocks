import OpenAI from "openai";

// The model used by all agents. Single config constant — swap here to change it
// everywhere. Defaults to the cheap, fast model per the brief (Section 4).
export const MODEL = "gpt-4o-mini";

let client: OpenAI | null = null;

// Lazily create a single OpenAI client from the server-side key. The key is
// NEVER exposed to the browser (no NEXT_PUBLIC_) and never committed.
export function getOpenAI(): OpenAI {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "OPENAI_API_KEY is not set. Add it to .env.local (server-side only — " +
        "never use NEXT_PUBLIC_, and never commit it).",
    );
  }
  if (!client) {
    client = new OpenAI({ apiKey });
  }
  return client;
}
