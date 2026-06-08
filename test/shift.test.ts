import { describe, expect, it } from "vitest";
import { morningForShift, shiftForMorning, shiftKey, shiftsBetween } from "../src/reconcile/shift";

describe("shiftKey", () => {
  it("attributes early-morning events to the previous evening's shift", () => {
    expect(shiftKey("2026-05-28T02:30:00+08:00")).toBe("2026-05-27");
  });

  it("attributes late-evening events to that evening's shift", () => {
    expect(shiftKey("2026-05-27T23:30:00+08:00")).toBe("2026-05-27");
  });

  it("attributes a just-after-midnight event to the prior evening", () => {
    expect(shiftKey("2026-05-27T00:15:00+08:00")).toBe("2026-05-26");
  });

  it("reads the wall-clock hour from the timestamp's own offset", () => {
    // 23:14 local is evening regardless of server zone.
    expect(shiftKey("2026-05-25T23:14:00+08:00")).toBe("2026-05-25");
  });
});

describe("morning <-> shift mapping", () => {
  it("morning of D covers shift D-1", () => {
    expect(shiftForMorning("2026-05-30")).toBe("2026-05-29");
    expect(morningForShift("2026-05-29")).toBe("2026-05-30");
  });

  it("counts shifts between dates", () => {
    expect(shiftsBetween("2026-05-27", "2026-05-29")).toBe(2);
    expect(shiftsBetween("2026-05-29", "2026-05-29")).toBe(0);
  });
});
