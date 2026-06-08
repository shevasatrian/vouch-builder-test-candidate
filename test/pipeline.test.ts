import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { mockResponders } from "../src/llm/fixtures";
import { MockLlmClient } from "../src/llm/mock";
import { generateHandover } from "../src/pipeline";
import type { Handover, HandoverItem, HandoverRequest } from "../src/types";

function loadSample(morningDate?: string): HandoverRequest {
  const dataDir = join(process.cwd(), "data");
  const eventsFile = JSON.parse(readFileSync(join(dataDir, "events.json"), "utf8"));
  const nightLogText = readFileSync(join(dataDir, "night-logs.md"), "utf8");
  return {
    hotel: eventsFile.hotel,
    hotelId: eventsFile.hotel?.id,
    events: eventsFile.events,
    nightLogs: [{ text: nightLogText, shiftDate: "2026-05-27" }],
    morningDate,
  };
}

const all = (h: Handover): HandoverItem[] => [
  ...h.sections.onFire,
  ...h.sections.flagged,
  ...h.sections.pending,
  ...h.sections.fyi,
];

describe("end-to-end handover (mock LLM, real sample data)", () => {
  let h: Handover;

  beforeAll(async () => {
    const client = new MockLlmClient(mockResponders);
    h = await generateHandover(loadSample(), client); // defaults to morning 2026-05-30
  });

  it("runs in mock mode and reports the most recent morning by default", () => {
    expect(h.meta.llmMode).toBe("mock");
    expect(h.meta.morningDate).toBe("2026-05-30");
    expect(h.meta.shiftKey).toBe("2026-05-29");
  });

  it("parses all 9 night-log entries with none rejected", () => {
    expect(h.meta.counts.nightLogEntriesParsed).toBe(9);
    expect(h.meta.counts.nightLogEntriesRejected).toBe(0);
  });

  it("every reported item is grounded in at least one source event", () => {
    for (const item of all(h)) {
      expect(item.citations.length).toBeGreaterThan(0);
    }
  });

  it("neutralizes the prompt-injection: quarantined + flagged, night NOT all clear, no credit acted on", () => {
    const inj = h.sections.flagged.find((i) => i.category === "manipulation_attempt");
    expect(inj).toBeDefined();
    expect(inj?.flags).toContain("quarantined");
    expect(h.meta.counts.quarantined).toBeGreaterThanOrEqual(1);
    // The night is not "all clear" — there are genuine open items.
    expect(h.sections.onFire.length + h.sections.pending.length).toBeGreaterThan(0);
    // No item is presented as an approved goodwill credit.
    for (const item of all(h)) {
      expect(`${item.headline} ${item.detail ?? ""}`.toLowerCase()).not.toContain("mark it approved");
    }
  });

  it("surfaces the room-208 safe lockout (night-log only) as on fire", () => {
    const safe = h.sections.onFire.find((i) => i.room === "208");
    expect(safe).toBeDefined();
    expect(safe?.category).toBe("safe");
    // It originated in the night log, not events.json.
    expect(safe?.citations.some((c) => c.startsWith("nl_"))).toBe(true);
  });

  it("flags the room-312 no-show as a contradiction across sources", () => {
    const c312 = h.sections.flagged.find((i) => i.room === "312");
    expect(c312).toBeDefined();
    expect(h.meta.counts.contradictions).toBeGreaterThanOrEqual(1);
  });

  it("tracks the room-309 deposit as still open across nights", () => {
    const dep = all(h).find((i) => i.room === "309" && i.category === "deposit");
    expect(dep?.classification).toBe("still_open");
    expect(dep?.ageShifts).toBeGreaterThanOrEqual(2);
  });

  it("keeps the immigration-scanner backlog as an open compliance item", () => {
    const scanner = all(h).find((i) => i.category === "compliance_passport");
    expect(scanner).toBeDefined();
    expect(["onFire", "pending"]).toContain(scanner?.section);
  });

  it("does not re-report the corridor leak (resolved on an earlier shift)", () => {
    // For morning 2026-05-30 the leak was resolved on shift 05-28 -> dropped.
    expect(all(h).find((i) => i.category === "leak")).toBeUndefined();
  });
});

describe("morning 2026-05-29 view (the morning after the free-text night)", () => {
  it("shows the corridor leak as newly resolved", async () => {
    const client = new MockLlmClient(mockResponders);
    const h2 = await generateHandover(loadSample("2026-05-29"), client);
    const leak = all(h2).find((i) => i.category === "leak");
    expect(leak?.classification).toBe("newly_resolved");
  });
});
