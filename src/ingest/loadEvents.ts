import { categorize } from "../reconcile/categorize";
import { shiftKey } from "../reconcile/shift";
import { StatusSchema, type NormalizedEvent, type RawEvent, type Status } from "../types";

/** Coerce an arbitrary status string into our enum; unknown -> "pending". */
function normalizeStatus(raw: string): Status {
  const parsed = StatusSchema.safeParse(raw.trim().toLowerCase());
  return parsed.success ? parsed.data : "pending";
}

/**
 * Normalize structured events into the common internal model. This is pure,
 * deterministic, and never touches the LLM — structured events are already
 * trustworthy facts; we only attach a shiftKey and a normalized category.
 */
export function normalizeStructuredEvents(events: RawEvent[]): NormalizedEvent[] {
  return events.map((e) => {
    const room = e.room ?? null;
    const guest = e.guest ?? null;
    const category = categorize(e.type, e.description);
    const flags: string[] = [];
    if (category === "manipulation_attempt") {
      flags.push("untrusted-content", "quarantined");
    }
    return {
      id: e.id,
      source: "structured",
      timestamp: e.timestamp,
      shiftKey: shiftKey(e.timestamp),
      type: e.type,
      category,
      room,
      guest,
      description: e.description,
      status: normalizeStatus(e.status),
      flags,
    } satisfies NormalizedEvent;
  });
}
