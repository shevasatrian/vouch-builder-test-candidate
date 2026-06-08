import type { HandoverItem, NormalizedEvent } from "../types";

/**
 * Grounding validation — the last gate before a statement reaches the manager.
 *
 * Citations are attached from each thread's own event ids, so they are valid by
 * construction; we assert that (and that they're non-empty) defensively. The
 * real work here is catching the one thing structure can't prevent: the model's
 * *prose* introducing a specific (a room number or a money amount) that isn't in
 * the cited source events. Any such specific is reported as a groundingWarning
 * and the item is marked so the UI can show it as unverified rather than fact.
 */

function citedText(item: HandoverItem, byId: Map<string, NormalizedEvent>): string {
  const parts: string[] = [];
  for (const id of item.citations) {
    const e = byId.get(id);
    if (e) parts.push(e.description, e.originalText ?? "", e.sourceSpan ?? "");
  }
  return parts.join(" ").toLowerCase();
}

const ROOM_RE = /\broom\s*(\d{2,4})\b|\b(\d{3})\b/gi;
const MONEY_RE = /\b(?:sgd|usd|rm|\$)\s?(\d[\d,]*)/gi;

function extract(re: RegExp, text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(re)) {
    const val = (m[1] ?? m[2])?.replace(/,/g, "");
    if (val) out.add(val);
  }
  return out;
}

export interface GroundingResult {
  items: HandoverItem[];
  warnings: number;
}

/**
 * Validate every item against its cited source events. Returns items annotated
 * with groundingWarnings; the caller logs and the renderer flags them.
 */
export function validateGrounding(
  items: HandoverItem[],
  events: NormalizedEvent[],
): GroundingResult {
  const byId = new Map(events.map((e) => [e.id, e]));
  let warnings = 0;

  const validated = items.map((item) => {
    const issues: string[] = [];

    if (item.citations.length === 0) {
      issues.push("no citations — statement is not grounded in any source event");
    } else {
      const unknown = item.citations.filter((id) => !byId.has(id));
      if (unknown.length) issues.push(`unknown citation(s): ${unknown.join(", ")}`);
    }

    const prose = `${item.headline} ${item.detail ?? ""}`;
    const source = citedText(item, byId);

    // Room numbers in the prose must exist in cited sources (skip the item's own room).
    for (const room of extract(ROOM_RE, prose)) {
      if (room === (item.room ?? "")) continue;
      if (!source.includes(room)) issues.push(`room "${room}" in the text is not in the cited source`);
    }
    // Currency amounts in the prose must exist in cited sources.
    for (const amt of extract(MONEY_RE, prose)) {
      if (!source.replace(/,/g, "").includes(amt)) {
        issues.push(`amount "${amt}" in the text is not in the cited source`);
      }
    }

    if (issues.length === 0) return item;
    warnings += 1;
    return { ...item, groundingWarnings: issues };
  });

  return { items: validated, warnings };
}
