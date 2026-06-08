import type { CallToolArgs, CallToolResult, LlmClient } from "./client";

export type MockResponder = (user: string) => unknown;

/**
 * Offline client used when no ANTHROPIC_API_KEY is set (LLM_MODE=mock). It does
 * NOT parse anything — it returns registered fixtures keyed by `purpose`. This
 * exists so the deterministic pipeline, tests, and a local demo can run without
 * network access or a key. It is NOT the production path: the live client uses
 * the model on arbitrary, unseen text.
 *
 * A purpose with no registered responder returns `{}` (the caller's zod schema
 * then decides whether that's acceptable — generation tolerates it and falls
 * back to deterministic phrasing).
 */
export class MockLlmClient implements LlmClient {
  readonly mode = "mock" as const;
  readonly model = "mock";

  constructor(private readonly responders: Record<string, MockResponder> = {}) {}

  async callTool<T>(args: CallToolArgs<T>): Promise<CallToolResult<T>> {
    const responder = this.responders[args.purpose];
    const raw = responder ? responder(args.user) : {};
    const data = args.zodSchema.parse(raw);
    return {
      data,
      usage: { purpose: args.purpose, model: "mock", mode: "mock", latencyMs: 0 },
    };
  }
}
