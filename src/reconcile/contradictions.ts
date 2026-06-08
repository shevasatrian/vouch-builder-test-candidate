import type { NormalizedEvent } from "../types";

function byTime(a: NormalizedEvent, b: NormalizedEvent): number {
  return a.timestamp.localeCompare(b.timestamp);
}

/**
 * Detect conflicting facts within a single issue thread, and describe them
 * grounded in event ids. We must NOT confuse a normal progression
 * (open -> ... -> resolved) with a contradiction. The signal that matters is a
 * *regression*: a source claims the issue resolved/settled, but a later source
 * shows it still open or disputed — meaning "resolved" can't be trusted.
 */
export function detectContradictions(events: NormalizedEvent[]): string[] {
  const sorted = [...events].sort(byTime);
  const notes: string[] = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const cur = sorted[i];
    if (!cur || cur.status !== "resolved") continue;
    const laterOpen = sorted.slice(i + 1).find((e) => e.status !== "resolved");
    if (laterOpen) {
      notes.push(
        `${cur.id} reported this resolved/settled, but ${laterOpen.id} later reports it still open or disputed — do not assume it is closed.`,
      );
    }
  }

  // Surface entries the parser itself flagged as internally inconsistent.
  for (const e of sorted) {
    if (e.flags.includes("contradiction-candidate")) {
      notes.push(`${e.id} was flagged as conflicting with itself or with the system records.`);
    }
  }

  return [...new Set(notes)];
}
