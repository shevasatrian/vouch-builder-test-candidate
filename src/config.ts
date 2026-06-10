/**
 * Runtime configuration. All knobs live here so the rest of the code reads as
 * intent, not env-plumbing.
 */

export type LlmMode = "live" | "mock";
export type LlmProvider = "anthropic" | "gemini";

export interface Config {
  port: number;
  logLevel: string;
  llmMode: LlmMode;
  /** Which live provider to use when llmMode is "live". */
  llmProvider: LlmProvider;
  anthropicApiKey: string | undefined;
  geminiApiKey: string | undefined;
  model: string;
  /**
   * A night shift runs ~23:00–07:00 and spans two calendar dates. We attribute
   * each event to the *evening the shift started*. These cutoffs (local hotel
   * time) decide which evening an event belongs to. See reconcile/shift.ts.
   */
  shift: {
    /** Events at/after this hour belong to the shift that started that evening. */
    eveningStartHour: number;
    /** Events before this hour belong to the *previous* evening's shift. */
    morningEndHour: number;
  };
  /** An open thread with no activity for more than this many shifts is "stale". */
  staleAfterShifts: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const anthropicApiKey = env.ANTHROPIC_API_KEY?.trim() || undefined;
  const geminiApiKey = env.GEMINI_API_KEY?.trim() || env.GOOGLE_API_KEY?.trim() || undefined;

  // Provider selection: explicit LLM_PROVIDER wins; otherwise prefer Gemini only
  // when it's the only key present, so existing Anthropic setups are unchanged.
  const explicitProvider = env.LLM_PROVIDER?.trim() as LlmProvider | undefined;
  const llmProvider: LlmProvider =
    explicitProvider ?? (geminiApiKey && !anthropicApiKey ? "gemini" : "anthropic");

  const providerKey = llmProvider === "gemini" ? geminiApiKey : anthropicApiKey;
  const explicitMode = env.LLM_MODE?.trim() as LlmMode | undefined;
  const llmMode: LlmMode = explicitMode ?? (providerKey ? "live" : "mock");

  const defaultModel = llmProvider === "gemini" ? "gemini-2.5-flash" : "claude-opus-4-8";

  return {
    port: Number(env.PORT) || 3000,
    logLevel: env.LOG_LEVEL?.trim() || "info",
    llmMode,
    llmProvider,
    anthropicApiKey,
    geminiApiKey,
    model: env.HANDOVER_MODEL?.trim() || defaultModel,
    shift: {
      eveningStartHour: 18,
      morningEndHour: 12,
    },
    staleAfterShifts: 2,
  };
}

export const config = loadConfig();
