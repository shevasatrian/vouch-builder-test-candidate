import { config } from "../config";

/**
 * A night shift runs ~23:00–07:00 and therefore spans two calendar dates. We
 * attribute every event to the *evening the shift started*, identified by that
 * evening's date (YYYY-MM-DD). This is the unit we reconcile across.
 *
 *   - An event at 23:30 on 27 May  -> shift "2026-05-27"
 *   - An event at 02:30 on 28 May  -> shift "2026-05-27" (same overnight shift)
 *   - An event at 14:00 (daytime)  -> attributed to the *upcoming* evening's
 *     shift (rare for a night-desk feed; chosen so daytime prep lands on the
 *     night that will act on it).
 *
 * We read the wall-clock hour from the timestamp's own offset (the hotel's
 * local time), not the server's zone.
 */

/** Hour-of-day (0–23) in the timestamp's own UTC offset. */
export function localHour(iso: string): number {
  // ISO with offset, e.g. 2026-05-28T02:30:00+08:00. The literal HH before any
  // offset is already local wall-clock, so read it directly and robustly.
  const m = /T(\d{2}):/.exec(iso);
  if (m && m[1] !== undefined) return Number(m[1]);
  // Fallback: derive from Date (UTC) — only hit for non-standard inputs.
  return new Date(iso).getUTCHours();
}

/** Local calendar date (YYYY-MM-DD) as written in the timestamp. */
export function localDate(iso: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(iso);
  if (m && m[1] !== undefined) return m[1];
  return new Date(iso).toISOString().slice(0, 10);
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Which shift (by starting-evening date) an event belongs to.
 *   hour >= eveningStartHour (18) -> that evening's shift
 *   hour <  morningEndHour   (12) -> previous evening's shift (early hours)
 *   otherwise (midday)            -> upcoming evening's shift (same date)
 */
export function shiftKey(iso: string): string {
  const hour = localHour(iso);
  const date = localDate(iso);
  if (hour < config.shift.morningEndHour) return addDays(date, -1);
  return date;
}

/** Number of shifts between two shift keys (b - a), by calendar day. */
export function shiftsBetween(a: string, b: string): number {
  const da = new Date(`${a}T00:00:00Z`).getTime();
  const db = new Date(`${b}T00:00:00Z`).getTime();
  return Math.round((db - da) / 86_400_000);
}

/** The shift a given morning is reading about: morning of D covers shift D-1. */
export function shiftForMorning(morningDate: string): string {
  return addDays(morningDate, -1);
}

/** The morning that reads about a given shift: shift D is read on morning D+1. */
export function morningForShift(shiftKey: string): string {
  return addDays(shiftKey, 1);
}
