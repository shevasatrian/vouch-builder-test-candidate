import { randomUUID } from "node:crypto";
import { config } from "./config";
import { fallbackPhrase, generatePhrasing } from "./handover/generate";
import { validateGrounding } from "./handover/validateGrounding";
import { normalizeStructuredEvents } from "./ingest/loadEvents";
import { parseNightLog } from "./ingest/parseNightLog";
import type { LlmClient } from "./llm/client";
import type { Logger } from "./logging/logger";
import { requestLogger } from "./logging/logger";
import { assignSection, defaultMorning } from "./reconcile/sections";
import { localDate, shiftForMorning } from "./reconcile/shift";
import { buildThreads } from "./reconcile/threads";
import type {
  Classification,
  Handover,
  HandoverItem,
  HandoverRequest,
  LlmCallMeta,
  NormalizedEvent,
  SectionKey,
} from "./types";

const EMPTY_BY_CLASS: Record<Classification, number> = {
  new_tonight: 0,
  still_open: 0,
  newly_resolved: 0,
};

/** Find the first ISO date (YYYY-MM-DD) in free text, if any. */
function isoDateIn(text: string): string | null {
  return /(\d{4}-\d{2}-\d{2})/.exec(text)?.[1] ?? null;
}

export async function generateHandover(
  input: HandoverRequest,
  client: LlmClient,
): Promise<Handover> {
  const correlationId = randomUUID();
  const hotelId = input.hotelId ?? input.hotel?.id ?? "unknown";

  const structured = normalizeStructuredEvents(input.events);

  // Resolve the morning being reported (and thus the shift it covers) up front.
  const morningDate =
    input.morningDate ??
    defaultMorning(structured) ??
    localDate(new Date().toISOString());
  const targetShift = shiftForMorning(morningDate);

  const log: Logger = requestLogger({ correlationId, hotelId, morningDate, shiftKey: targetShift });
  log.info(
    { structuredEvents: structured.length, nightLogs: input.nightLogs.length, llmMode: client.mode },
    "Handover request received",
  );

  // --- Parse night logs (LLM touchpoint #1), tolerating per-log failure. ---
  const llmCalls: LlmCallMeta[] = [];
  const nightLogEvents: NormalizedEvent[] = [];
  let nightLogRejected = 0;

  for (const nl of input.nightLogs) {
    const shiftDate = nl.shiftDate ?? isoDateIn(nl.text) ?? shiftForMorning(morningDate);
    try {
      const res = await parseNightLog(client, nl.text, shiftDate, log);
      nightLogEvents.push(...res.events);
      nightLogRejected += res.rejected;
      llmCalls.push(res.usage);
    } catch (err) {
      log.error({ err, shiftDate }, "Night-log parse failed — continuing with structured events only");
    }
  }

  const allEvents = [...structured, ...nightLogEvents];

  // --- Reconcile (deterministic). ---
  const threads = buildThreads(allEvents, morningDate);
  log.info({ threads: threads.length }, "Reconciled issue threads");

  // --- Phrase (LLM touchpoint #2), with deterministic fallback. ---
  let phrasing = new Map<string, { headline: string; detail?: string }>();
  if (threads.length > 0) {
    try {
      const res = await generatePhrasing(client, threads, morningDate, log);
      phrasing = res.phrasing;
      llmCalls.push(res.usage);
    } catch (err) {
      log.error({ err }, "Phrasing generation failed — using deterministic fallback");
    }
  }

  // --- Assemble items (sections + citations attached deterministically). ---
  const rawItems: HandoverItem[] = threads.map((t) => {
    const phrase = phrasing.get(t.threadId) ?? fallbackPhrase(t);
    const section: SectionKey = assignSection(t);
    return {
      threadId: t.threadId,
      section,
      classification: t.classification,
      room: t.room,
      category: t.category,
      headline: phrase.headline,
      detail: phrase.detail,
      citations: t.events.map((e) => e.id), // grounded by construction
      ageShifts: t.ageShifts,
      stale: t.stale,
      flags: t.flags,
    };
  });

  // --- Validate grounding (prose specifics must trace to cited sources). ---
  const { items, warnings } = validateGrounding(rawItems, allEvents);

  const sections: Record<SectionKey, HandoverItem[]> = { onFire: [], pending: [], fyi: [], flagged: [] };
  const byClassification = { ...EMPTY_BY_CLASS };
  let quarantined = 0;
  for (const item of items) {
    sections[item.section].push(item);
    byClassification[item.classification] += 1;
    if (item.flags.includes("quarantined")) quarantined += 1;
  }

  const contradictions = threads.reduce((n, t) => n + (t.contradictions.length ? 1 : 0), 0);

  const summary = buildSummary(hotelId, morningDate, sections);

  log.info(
    {
      counts: {
        threads: threads.length,
        onFire: sections.onFire.length,
        pending: sections.pending.length,
        fyi: sections.fyi.length,
        flagged: sections.flagged.length,
        contradictions,
        quarantined,
        groundingWarnings: warnings,
        nightLogRejected,
      },
    },
    "Handover assembled",
  );

  return {
    meta: {
      correlationId,
      hotelId,
      morningDate,
      shiftKey: targetShift,
      generatedAt: new Date().toISOString(),
      llmMode: client.mode,
      counts: {
        structuredEvents: structured.length,
        nightLogEntriesParsed: nightLogEvents.length,
        nightLogEntriesRejected: nightLogRejected,
        threads: threads.length,
        byClassification,
        contradictions,
        quarantined,
        groundingWarnings: warnings,
      },
      llmCalls,
    },
    summary,
    sections,
  };
}

function buildSummary(
  hotelId: string,
  morningDate: string,
  sections: Record<SectionKey, HandoverItem[]>,
): string {
  const parts = [
    `${sections.onFire.length} on fire`,
    `${sections.pending.length} pending`,
    `${sections.flagged.length} flagged for review`,
    `${sections.fyi.length} FYI`,
  ];
  return `${hotelId} — handover for the morning of ${morningDate}: ${parts.join(", ")}.`;
}
