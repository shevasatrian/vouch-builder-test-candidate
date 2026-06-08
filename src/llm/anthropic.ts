import Anthropic from "@anthropic-ai/sdk";
import type { CallToolArgs, CallToolResult, LlmClient } from "./client";

/**
 * Live Anthropic-backed client. Uses tool-forced output: we declare exactly one
 * tool and require the model to call it, so the response is guaranteed to be a
 * JSON object matching our declared schema. No prose, no prefill, no parsing of
 * free text.
 *
 * Note on Opus 4.x: temperature/top_p/top_k are not sent (removed on 4.7/4.8).
 */
export class AnthropicClient implements LlmClient {
  readonly mode = "live" as const;
  private readonly client: Anthropic;

  constructor(apiKey: string, readonly model: string) {
    this.client = new Anthropic({ apiKey });
  }

  async callTool<T>(args: CallToolArgs<T>): Promise<CallToolResult<T>> {
    const started = Date.now();
    const resp = await this.client.messages.create({
      model: this.model,
      max_tokens: args.maxTokens ?? 4096,
      system: args.system,
      tools: [
        {
          name: args.toolName,
          description: args.toolDescription,
          input_schema: args.inputSchema as Anthropic.Tool.InputSchema,
        },
      ],
      tool_choice: { type: "tool", name: args.toolName },
      messages: [{ role: "user", content: args.user }],
    });

    const latencyMs = Date.now() - started;
    const toolUse = resp.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    if (!toolUse) {
      throw new Error(`LLM did not return a tool_use block for purpose=${args.purpose}`);
    }

    // Validate against our zod schema — rejects anything malformed before it
    // reaches the deterministic pipeline.
    const data = args.zodSchema.parse(toolUse.input);

    return {
      data,
      usage: {
        purpose: args.purpose,
        model: this.model,
        mode: "live",
        inputTokens: resp.usage?.input_tokens,
        outputTokens: resp.usage?.output_tokens,
        latencyMs,
      },
    };
  }
}
