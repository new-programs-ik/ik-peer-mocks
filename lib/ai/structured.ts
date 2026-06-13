import { z } from "zod";
import { getOpenAI } from "./client.ts";

export type Usage = { prompt: number; completion: number; total: number };

// Calls the OpenAI Chat Completions API in JSON mode, parses the response, and
// validates it against the provided zod schema. On a parse/validation failure
// it retries ONCE. Token usage is logged per call. Returns { data, usage } on
// success, or throws a clear error after the retry also fails.
//
// Callers that must never block (our agents) should catch the throw and use a
// deterministic fallback.
export async function callStructured<T>({
  system,
  user,
  schema,
  model,
  maxOutputTokens = 700,
}: {
  system: string;
  user: string;
  schema: z.ZodType<T>;
  model: string;
  maxOutputTokens?: number;
}): Promise<{ data: T; usage: Usage }> {
  const openai = getOpenAI();
  let lastError: unknown;

  // attempt 1 + one retry = 2 tries total
  for (let attempt = 1; attempt <= 2; attempt++) {
    const response = await openai.chat.completions.create({
      model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      response_format: { type: "json_object" },
      temperature: 0.2,
      max_tokens: maxOutputTokens,
    });

    const usage: Usage = {
      prompt: response.usage?.prompt_tokens ?? 0,
      completion: response.usage?.completion_tokens ?? 0,
      total: response.usage?.total_tokens ?? 0,
    };
    console.log(
      `[ai] model=${model} attempt=${attempt} tokens: prompt=${usage.prompt} ` +
        `completion=${usage.completion} total=${usage.total}`,
    );

    const content = response.choices[0]?.message?.content ?? "";
    try {
      const parsed = JSON.parse(content);
      const data = schema.parse(parsed);
      return { data, usage };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[ai] parse/validation failed on attempt ${attempt}: ${msg}`);
    }
  }

  const msg = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`callStructured failed after retry: ${msg}`);
}
