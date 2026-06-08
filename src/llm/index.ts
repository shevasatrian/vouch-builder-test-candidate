import type { Config } from "../config";
import { logger } from "../logging/logger";
import { AnthropicClient } from "./anthropic";
import type { LlmClient } from "./client";
import { mockResponders } from "./fixtures";
import { MockLlmClient } from "./mock";

/** Pick the LLM client based on config. Falls back to mock if live is unusable. */
export function makeLlmClient(config: Config): LlmClient {
  if (config.llmMode === "live") {
    if (!config.anthropicApiKey) {
      logger.warn("LLM_MODE=live but ANTHROPIC_API_KEY is missing — falling back to mock");
      return new MockLlmClient(mockResponders);
    }
    logger.info({ model: config.model }, "Using live Anthropic client");
    return new AnthropicClient(config.anthropicApiKey, config.model);
  }
  logger.info("Using mock LLM client (offline fixtures)");
  return new MockLlmClient(mockResponders);
}
