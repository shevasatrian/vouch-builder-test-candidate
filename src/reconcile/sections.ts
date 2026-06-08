import type { IssueThread, NormalizedEvent, SectionKey } from "../types";
import { morningForShift } from "./shift";

/** Open threads at/above this priority are "on fire"; below are "pending". */
const ONFIRE_THRESHOLD = 70;

/**
 * Map a reconciled thread to a presentation section. Anything requiring human
 * verification — contradictions, incomplete entries, manipulation attempts,
 * occupancy/billing discrepancies — is surfaced explicitly under "flagged"
 * rather than folded into a confident statement.
 */
export function assignSection(t: IssueThread): SectionKey {
  if (t.flags.includes("untrusted-content") || t.flags.includes("quarantined")) return "flagged";
  if (t.contradictions.length > 0) return "flagged";
  if (t.category === "occupancy_discrepancy") return "flagged";
  const incomplete = t.flags.some((f) => f.startsWith("incomplete:") || f === "status-uncertain");
  if (incomplete && t.currentStatus !== "resolved") return "flagged";
  if (t.currentStatus === "resolved") return "fyi";
  return t.priority >= ONFIRE_THRESHOLD ? "onFire" : "pending";
}

/** Default morning to report: the morning after the most recent shift in the data. */
export function defaultMorning(events: NormalizedEvent[]): string | null {
  if (events.length === 0) return null;
  const latest = events.reduce((m, e) => (e.shiftKey > m ? e.shiftKey : m), events[0]!.shiftKey);
  return morningForShift(latest);
}
