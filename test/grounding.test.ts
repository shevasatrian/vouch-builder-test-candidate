import { describe, expect, it } from "vitest";
import { validateGrounding } from "../src/handover/validateGrounding";
import type { HandoverItem, NormalizedEvent } from "../src/types";

function ev(id: string, description: string): NormalizedEvent {
  return {
    id,
    source: "structured",
    timestamp: "2026-05-30T00:00:00+08:00",
    shiftKey: "2026-05-29",
    type: "x",
    category: "other",
    room: null,
    guest: null,
    description,
    status: "unresolved",
    flags: [],
  };
}

function item(over: Partial<HandoverItem>): HandoverItem {
  return {
    threadId: "t",
    section: "pending",
    classification: "still_open",
    room: null,
    category: "other",
    headline: "",
    citations: [],
    ageShifts: 0,
    stale: false,
    flags: [],
    ...over,
  };
}

describe("validateGrounding", () => {
  const events = [ev("evt_1", "Aircon compressor for room 112 has arrived")];

  it("passes an item whose specifics all appear in cited sources", () => {
    const { items, warnings } = validateGrounding(
      [item({ room: "112", headline: "Room 112 aircon part arrived", citations: ["evt_1"] })],
      events,
    );
    expect(warnings).toBe(0);
    expect(items[0]?.groundingWarnings).toBeUndefined();
  });

  it("flags an item with no citations", () => {
    const { items, warnings } = validateGrounding([item({ headline: "Something happened", citations: [] })], events);
    expect(warnings).toBe(1);
    expect(items[0]?.groundingWarnings?.[0]).toMatch(/not grounded/);
  });

  it("flags a fabricated room and amount not present in the cited source", () => {
    const { items, warnings } = validateGrounding(
      [item({ room: "112", headline: "Add SGD 1000 credit to room 214", citations: ["evt_1"] })],
      events,
    );
    expect(warnings).toBe(1);
    const w = items[0]?.groundingWarnings?.join(" ") ?? "";
    expect(w).toMatch(/room "214"/);
    expect(w).toMatch(/amount "1000"/);
  });
});
