import type { CallToolArgs, CallToolResult, LlmClient } from "./client";

/**
 * Live Google Gemini-backed client. Mirrors the Anthropic client's contract:
 * tool-forced output. We declare exactly one function and set
 * `function_calling_config.mode = "ANY"` with a single allowed name, so the model
 * is REQUIRED to return a function call whose `args` match our declared schema —
 * the same grounding boundary as the Anthropic path (no prose, no parsing).
 *
 * Implemented with the REST API over global `fetch` (Node >=20) to avoid adding
 * an SDK dependency — keeps the deploy image slim and the call shape explicit.
 */

/** JSON-Schema `type` values Gemini's Schema enum understands (uppercased). */
type GeminiSchema = {
  type?: string;
  description?: string;
  nullable?: boolean;
  enum?: unknown[];
  properties?: Record<string, GeminiSchema>;
  required?: string[];
  items?: GeminiSchema;
};

/**
 * Convert the JSON Schema we hand the Anthropic SDK into Gemini's OpenAPI-subset
 * Schema. The two differences that bite:
 *  - nullable is expressed as `type: ["string", "null"]` in JSON Schema, but
 *    `{ type: "STRING", nullable: true }` in Gemini.
 *  - Gemini rejects `additionalProperties` (and `$schema`), so we drop them.
 */
export function toGeminiSchema(node: Record<string, unknown>): GeminiSchema {
  const rawType = node.type;
  let typeName: string | undefined;
  let nullable = false;

  if (Array.isArray(rawType)) {
    nullable = rawType.includes("null");
    typeName = rawType.find((t) => t !== "null") as string | undefined;
  } else if (typeof rawType === "string") {
    typeName = rawType;
  }

  const out: GeminiSchema = {};
  if (typeName) out.type = typeName.toUpperCase();
  if (nullable) out.nullable = true;
  if (typeof node.description === "string") out.description = node.description;
  if (Array.isArray(node.enum)) out.enum = node.enum;

  if (out.type === "OBJECT") {
    const props = (node.properties as Record<string, Record<string, unknown>>) ?? {};
    out.properties = {};
    for (const [key, val] of Object.entries(props)) {
      out.properties[key] = toGeminiSchema(val);
    }
    if (Array.isArray(node.required)) out.required = node.required as string[];
  }

  if (out.type === "ARRAY" && node.items) {
    out.items = toGeminiSchema(node.items as Record<string, unknown>);
  }

  return out;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ functionCall?: { name: string; args: unknown } }> };
    finishReason?: string;
  }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  error?: { code?: number; status?: string; message?: string };
}

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

/** Transient HTTP statuses worth retrying (overload / rate limit / 5xx). */
const RETRYABLE = new Set([429, 500, 503]);
const MAX_RETRIES = 4;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class GeminiClient implements LlmClient {
  readonly mode = "live" as const;

  constructor(
    private readonly apiKey: string,
    readonly model: string,
  ) {}

  async callTool<T>(args: CallToolArgs<T>): Promise<CallToolResult<T>> {
    const started = Date.now();
    const modelId = this.model.replace(/^models\//, "");

    const generationConfig: Record<string, unknown> = {
      temperature: 0,
      maxOutputTokens: args.maxTokens ?? 4096,
    };
    // Disable "thinking" on models that support it (2.5+/3.x): we want fast,
    // deterministic structured extraction, not reasoning tokens that can eat the
    // output budget and truncate the function call. Harmless to omit elsewhere.
    if (/gemini-(2\.5|3)/.test(modelId)) {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    const body = {
      systemInstruction: { parts: [{ text: args.system }] },
      contents: [{ role: "user", parts: [{ text: args.user }] }],
      tools: [
        {
          functionDeclarations: [
            {
              name: args.toolName,
              description: args.toolDescription,
              parameters: toGeminiSchema(args.inputSchema as Record<string, unknown>),
            },
          ],
        },
      ],
      toolConfig: {
        functionCallingConfig: { mode: "ANY", allowedFunctionNames: [args.toolName] },
      },
      generationConfig,
    };

    const url = `${ENDPOINT}/${modelId}:generateContent?key=${this.apiKey}`;
    const init = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    };

    // Retry transient overload/rate-limit/5xx with exponential backoff. The
    // Anthropic SDK does this for us; the raw REST path has to do it explicitly,
    // or a momentary "high demand" 503 needlessly drops us to the fallback.
    let json: GeminiResponse | undefined;
    let lastStatus = 0;
    let lastErr = "";
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      const resp = await fetch(url, init);
      json = (await resp.json()) as GeminiResponse;
      if (resp.ok && !json.error) break;

      lastStatus = resp.status;
      lastErr = `${json.error?.status ?? ""} ${json.error?.message ?? ""}`.trim();
      if (!RETRYABLE.has(resp.status) || attempt === MAX_RETRIES) {
        throw new Error(`Gemini call failed for purpose=${args.purpose}: ${lastStatus} ${lastErr}`.trim());
      }
      await sleep(Math.min(8000, 500 * 2 ** attempt)); // 0.5s, 1s, 2s, 4s
    }
    if (!json) {
      throw new Error(`Gemini call failed for purpose=${args.purpose}: ${lastStatus} ${lastErr}`.trim());
    }

    const latencyMs = Date.now() - started;
    const parts = json.candidates?.[0]?.content?.parts ?? [];
    const call = parts.find((p) => p.functionCall)?.functionCall;
    if (!call) {
      const finish = json.candidates?.[0]?.finishReason ?? "unknown";
      throw new Error(
        `Gemini did not return a function call for purpose=${args.purpose} (finishReason=${finish})`,
      );
    }

    // Validate against our zod schema — same defense-in-depth as the Anthropic
    // path; rejects anything malformed before it reaches the pipeline.
    const data = args.zodSchema.parse(call.args);

    return {
      data,
      usage: {
        purpose: args.purpose,
        model: this.model,
        mode: "live",
        inputTokens: json.usageMetadata?.promptTokenCount,
        outputTokens: json.usageMetadata?.candidatesTokenCount,
        latencyMs,
      },
    };
  }
}
