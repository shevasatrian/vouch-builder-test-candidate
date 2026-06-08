import { describe, expect, it } from "vitest";
import { normalizeStructuredEvents } from "../src/ingest/loadEvents";
import { buildThreads } from "../src/reconcile/threads";
import type { IssueThread, RawEvent } from "../src/types";

const RAW: RawEvent[] = [
  // Aircon opened on shift 2026-05-25, never resolved -> carries over.
  { id: "e1", timestamp: "2026-05-26T00:20:00+08:00", type: "maintenance", room: "112", description: "Aircon not cooling", status: "unresolved" },
  // Corridor leak opened shift 05-26, resolved on shift 05-28.
  { id: "e2", timestamp: "2026-05-27T01:40:00+08:00", type: "facilities", room: null, description: "Water leak near 215", status: "unresolved" },
  { id: "e3", timestamp: "2026-05-29T00:10:00+08:00", type: "facilities", room: null, description: "leak resolved by building mgmt", status: "resolved" },
  // Noise complaint that happens (and resolves) on the most recent shift 05-29.
  { id: "e4", timestamp: "2026-05-30T02:40:00+08:00", type: "complaint", room: "305", description: "Noise from 307, resolved", status: "resolved" },
];

function byCategory(threads: IssueThread[], category: string): IssueThread | undefined {
  return threads.find((t) => t.category === category);
}

describe("reconciliation classification", () => {
  it("morning 2026-05-30 (shift 05-29): aircon still open, leak dropped (resolved earlier), noise new tonight", () => {
    const events = normalizeStructuredEvents(RAW);
    const threads = buildThreads(events, "2026-05-30");

    const aircon = byCategory(threads, "aircon");
    expect(aircon?.classification).toBe("still_open");
    expect(aircon?.ageShifts).toBeGreaterThan(0);

    // Leak resolved on an earlier shift -> must not be re-reported.
    expect(byCategory(threads, "leak")).toBeUndefined();

    const noise = byCategory(threads, "complaint");
    expect(noise?.classification).toBe("new_tonight");
    expect(noise?.currentStatus).toBe("resolved");
  });

  it("morning 2026-05-29 (shift 05-28): leak is newly resolved, future events excluded", () => {
    const events = normalizeStructuredEvents(RAW);
    const threads = buildThreads(events, "2026-05-29");

    const leak = byCategory(threads, "leak");
    expect(leak?.classification).toBe("newly_resolved");

    // e4 happens on shift 05-29, which is the future relative to this morning.
    expect(byCategory(threads, "complaint")).toBeUndefined();
  });
});
