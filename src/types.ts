import { z } from "zod";

/* ------------------------------------------------------------------ *
 * Input shapes (what arrives over the wire / in events.json)
 * ------------------------------------------------------------------ */

export const StatusSchema = z.enum(["resolved", "unresolved", "pending"]);
export type Status = z.infer<typeof StatusSchema>;

/** A structured front-desk event, as logged by the system. */
export const RawEventSchema = z.object({
  id: z.string(),
  timestamp: z.string(), // ISO 8601 with offset
  type: z.string(),
  room: z.string().nullable().optional(),
  guest: z.string().nullable().optional(),
  description: z.string(),
  // Tolerate unknown status strings rather than reject the whole batch.
  status: z.string(),
});
export type RawEvent = z.infer<typeof RawEventSchema>;

export const HotelSchema = z
  .object({
    id: z.string(),
    name: z.string().optional(),
    rooms: z.number().optional(),
    timezone: z.string().optional(),
  })
  .passthrough();
export type Hotel = z.infer<typeof HotelSchema>;

/** A free-text night log (one shift), e.g. relief staff prose. */
export const NightLogInputSchema = z.object({
  text: z.string(),
  /** YYYY-MM-DD of the evening the shift started. Optional — inferred if absent. */
  shiftDate: z.string().optional(),
});
export type NightLogInput = z.infer<typeof NightLogInputSchema>;

/** The request body for POST /handover. Input arrives as data, not a file. */
export const HandoverRequestSchema = z.object({
  hotelId: z.string().optional(),
  hotel: HotelSchema.optional(),
  /** The morning the manager is reading (YYYY-MM-DD). Defaults to latest shift + 1. */
  morningDate: z.string().optional(),
  /** Either a bare array of events, or the events.json shape — both accepted in the route. */
  events: z.array(RawEventSchema).default([]),
  nightLogs: z.array(NightLogInputSchema).default([]),
});
export type HandoverRequest = z.infer<typeof HandoverRequestSchema>;

/* ------------------------------------------------------------------ *
 * Normalized internal model
 * ------------------------------------------------------------------ */

export type Source = "structured" | "night-log";

/** One event, normalized into a common shape with provenance retained. */
export interface NormalizedEvent {
  id: string; // evt_0007 (structured) or nl_3 (night-log)
  source: Source;
  timestamp: string; // ISO 8601
  shiftKey: string; // YYYY-MM-DD of the shift's starting evening
  type: string;
  category: string; // normalized issue category (see reconcile/categorize)
  room: string | null;
  guest: string | null;
  description: string; // English summary
  status: Status;
  /** For night-log events: the verbatim source substring this was derived from. */
  sourceSpan?: string;
  /** Original-language text, when the source was not English. */
  originalText?: string;
  language?: string;
  /** Provenance / quality flags, e.g. "incomplete:room-unknown", "untrusted-content". */
  flags: string[];
  confidence?: number;
}

export type Classification = "new_tonight" | "still_open" | "newly_resolved";

/** A reconciled issue thread spanning one or more events across nights. */
export interface IssueThread {
  threadId: string;
  room: string | null;
  category: string;
  events: NormalizedEvent[]; // chronological
  firstShift: string;
  lastShift: string;
  currentStatus: Status;
  classification: Classification;
  /** Number of shifts from first activity to the requested morning's shift. */
  ageShifts: number;
  stale: boolean;
  priority: number;
  /** Human-readable contradiction notes, if conflicting facts were detected. */
  contradictions: string[];
  flags: string[];
}

/* ------------------------------------------------------------------ *
 * Output: the handover
 * ------------------------------------------------------------------ */

export type SectionKey = "onFire" | "pending" | "fyi" | "flagged";

export interface HandoverItem {
  threadId: string;
  section: SectionKey;
  classification: Classification;
  room: string | null;
  category: string;
  headline: string;
  detail?: string;
  /** Event ids this statement is grounded in. Always non-empty (by construction). */
  citations: string[];
  ageShifts: number;
  stale: boolean;
  flags: string[];
  /** Set when the grounding validator could not verify a specific in the prose. */
  groundingWarnings?: string[];
}

export interface HandoverMeta {
  correlationId: string;
  hotelId: string;
  morningDate: string;
  shiftKey: string; // the shift this handover covers
  generatedAt: string;
  llmMode: LlmModeMeta;
  counts: {
    structuredEvents: number;
    nightLogEntriesParsed: number;
    nightLogEntriesRejected: number;
    threads: number;
    byClassification: Record<Classification, number>;
    contradictions: number;
    quarantined: number;
    groundingWarnings: number;
  };
  llmCalls: LlmCallMeta[];
}

export interface LlmCallMeta {
  purpose: string;
  model: string;
  mode: LlmModeMeta;
  inputTokens?: number;
  outputTokens?: number;
  latencyMs: number;
}

export type LlmModeMeta = "live" | "mock";

export interface Handover {
  meta: HandoverMeta;
  summary: string;
  sections: Record<SectionKey, HandoverItem[]>;
}
