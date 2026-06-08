import type { ZodType } from "zod";
import type { LlmCallMeta } from "../types";

/**
 * A single, narrow LLM capability: "given this data, return JSON matching this
 * schema." We implement it with *tool-forced* output (a single tool the model
 * is required to call) — the most portable way to force valid JSON across SDK
 * versions and models, and a natural grounding boundary: the model can only
 * ever return the fields we declared.
 */
export interface CallToolArgs<T> {
  /** Stable label for logging/metrics, e.g. "parse-night-log". */
  purpose: string;
  system: string;
  user: string;
  toolName: string;
  toolDescription: string;
  /** JSON Schema for the tool input. */
  inputSchema: Record<string, unknown>;
  /** Zod schema to validate the returned input against (defense in depth). */
  zodSchema: ZodType<T>;
  maxTokens?: number;
}

export interface CallToolResult<T> {
  data: T;
  usage: LlmCallMeta;
}

export interface LlmClient {
  readonly mode: "live" | "mock";
  readonly model: string;
  callTool<T>(args: CallToolArgs<T>): Promise<CallToolResult<T>>;
}
