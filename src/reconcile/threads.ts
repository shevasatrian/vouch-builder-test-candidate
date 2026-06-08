import { config } from "../config";
import type { Classification, IssueThread, NormalizedEvent, Status } from "../types";
import { isRoomless } from "./categorize";
import { detectContradictions } from "./contradictions";
import { shiftForMorning, shiftsBetween } from "./shift";

/** Base priority by category. Higher = more urgent / more action-forward. */
const PRIORITY: Record<string, number> = {
  safe: 95,
  manipulation_attempt: 90,
  compliance_passport: 88,
  leak: 82,
  incident: 78,
  occupancy_discrepancy: 72,
  damage: 64,
  deposit: 62,
  no_show: 60,
  aircon: 55,
  early_checkout: 50,
  checkin_verification: 45,
  complaint: 40,
  connectivity: 30,
  keycard: 18,
  parcel: 12,
  walk_in: 12,
  checkin: 12,
  other: 15,
};

function basePriority(category: string): number {
  return PRIORITY[category] ?? 20;
}

function byTime(a: NormalizedEvent, b: NormalizedEvent): number {
  return a.timestamp.localeCompare(b.timestamp);
}

/** The thread an event belongs to. Roomless categories thread by category. */
function threadKeyFor(e: NormalizedEvent): string {
  if (isRoomless(e.category)) return `cat:${e.category}`;
  if (e.room) return `room:${e.room}:${e.category}`;
  // Room-centric category but no room given: keep standalone.
  return `cat:${e.category}:${e.id}`;
}

/**
 * Build reconciled issue threads for the handover of a given morning.
 *
 * Only events from shifts at or before the morning's shift are considered — a
 * handover must not "know the future". Threads whose latest state is resolved
 * on an earlier shift are dropped (we don't re-report already-closed items).
 */
export function buildThreads(allEvents: NormalizedEvent[], morningDate: string): IssueThread[] {
  const targetShift = shiftForMorning(morningDate);
  const inScope = allEvents.filter((e) => e.shiftKey <= targetShift);

  const groups = new Map<string, NormalizedEvent[]>();
  for (const e of inScope) {
    const key = threadKeyFor(e);
    const arr = groups.get(key);
    if (arr) arr.push(e);
    else groups.set(key, [e]);
  }

  const threads: IssueThread[] = [];
  for (const [key, events] of groups) {
    events.sort(byTime);
    const first = events[0]!;
    const last = events[events.length - 1]!;
    const firstShift = events.reduce((m, e) => (e.shiftKey < m ? e.shiftKey : m), first.shiftKey);
    const lastShift = events.reduce((m, e) => (e.shiftKey > m ? e.shiftKey : m), first.shiftKey);
    const currentStatus: Status = last.status;

    const isNewTonight = firstShift === targetShift;
    const resolvedThisShift = currentStatus === "resolved" && lastShift === targetShift;
    const resolvedEarlier = currentStatus === "resolved" && lastShift < targetShift;

    // Already closed before tonight — don't re-report it.
    if (!isNewTonight && resolvedEarlier) continue;

    let classification: Classification;
    if (isNewTonight) classification = "new_tonight";
    else if (resolvedThisShift) classification = "newly_resolved";
    else classification = "still_open";

    const contradictions = detectContradictions(events);
    const ageShifts = shiftsBetween(firstShift, targetShift);
    const stale = currentStatus !== "resolved" && shiftsBetween(lastShift, targetShift) > config.staleAfterShifts;

    const flags = [...new Set(events.flatMap((e) => e.flags))];
    let priority = basePriority(events[0]!.category);
    if (contradictions.length) priority += 20;
    if (currentStatus === "resolved") priority -= 30; // resolved items are informational

    threads.push({
      threadId: key,
      room: events.find((e) => e.room)?.room ?? null,
      category: events[0]!.category,
      events,
      firstShift,
      lastShift,
      currentStatus,
      classification,
      ageShifts,
      stale,
      priority,
      contradictions,
      flags,
    });
  }

  // Most urgent first; this drives action-first ordering.
  threads.sort((a, b) => b.priority - a.priority || a.firstShift.localeCompare(b.firstShift));
  return threads;
}
