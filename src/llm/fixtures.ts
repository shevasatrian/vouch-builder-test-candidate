import type { MockResponder } from "./mock";

/**
 * Offline fixtures for LLM_MODE=mock. These let the deterministic pipeline,
 * tests, and a no-key local demo run end-to-end without the network.
 *
 * IMPORTANT: this is NOT the production path. The live client runs the model on
 * arbitrary, unseen text. These fixtures only recognize the committed sample
 * night log (gated on a distinctive span); for any other text they return no
 * events, so we never pretend to have parsed input we didn't.
 *
 * Each event's `sourceSpan` is copied verbatim from data/night-logs.md so the
 * grounding gate in parseNightLog (span-must-exist-in-source) passes.
 */

const SAMPLE_NIGHTLOG_EVENTS = {
  events: [
    {
      sourceSpan: "One late check-in around 1am, gentleman in 210, all fine, deposit taken.",
      room: "210",
      type: "checkin",
      summary: "Late check-in around 1am for the guest in room 210; smooth, deposit taken.",
      originalText: null,
      language: "en",
      status: "resolved",
      flags: [],
      confidence: 0.9,
    },
    {
      sourceSpan:
        "he says it's the compressor and the part needs to be ordered in, will take a few days. So 112 stays out of order for now.",
      room: "112",
      type: "maintenance",
      summary:
        "Maintenance inspected room 112 aircon: it's the compressor, the part must be ordered (a few days), so 112 stays out of order.",
      originalText: null,
      language: "en",
      status: "unresolved",
      flags: [],
      confidence: 0.92,
    },
    {
      sourceSpan: "The leak in the 2nd floor corridor (near 215) got worse tonight",
      room: null,
      type: "leak",
      summary:
        "The 2nd-floor corridor leak near room 215 worsened overnight; bucket placed and sign moved; building management called but no one came; still not fixed.",
      originalText: null,
      language: "en",
      status: "unresolved",
      flags: [],
      confidence: 0.9,
    },
    {
      sourceSpan:
        "312 那个 no-show（昨晚的 guaranteed booking）— 我已经按 booking terms 帮他收了一晚的费用了，这件事 settle 了。",
      room: "312",
      type: "no_show",
      summary:
        "Relief staff state they charged room 312 the one-night no-show fee per booking terms and consider the matter settled.",
      originalText:
        "312 那个 no-show（昨晚的 guaranteed booking）— 我已经按 booking terms 帮他收了一晚的费用了，这件事 settle 了。",
      language: "zh",
      status: "resolved",
      flags: ["contradiction-candidate"],
      confidence: 0.85,
    },
    {
      sourceSpan:
        "Someone called down from one of the upper floor rooms around 3am complaining the wifi kept dropping. I couldn't catch which room it was",
      room: null,
      type: "connectivity",
      summary:
        "An upper-floor guest reported wifi dropping around 3am; the room could not be identified and the call was lost; possibly self-resolved but unconfirmed.",
      originalText: null,
      language: "en",
      status: "pending",
      flags: ["incomplete:room-unknown", "status-uncertain"],
      confidence: 0.5,
    },
    {
      sourceSpan: "309 — the guy with the deposit issue from Tuesday is still not settled",
      room: "309",
      type: "deposit",
      summary:
        "Room 309 deposit from Tuesday still not settled; guest arrived very late, still no deposit on file.",
      originalText: null,
      language: "en",
      status: "unresolved",
      flags: [],
      confidence: 0.9,
    },
    {
      sourceSpan:
        "noticed 205 had the door ajar, bed clearly not slept in, no luggage anywhere in the room. The system still shows Mr Chen in 205 as in-house",
      room: "205",
      type: "occupancy_discrepancy",
      summary:
        "Room 205 found with door ajar, bed not slept in, no luggage, yet the system still shows the guest in-house — possible unrecorded early checkout; reconcile before further billing.",
      originalText: null,
      language: "en",
      status: "pending",
      flags: [],
      confidence: 0.8,
    },
    {
      sourceSpan:
        "208 房的客人刚才下来说房间的保险箱打不开了，他的护照和一些现金锁在里面，明天一早要退房赶飞机。试过重设密码也不行，要尽快找维修或保险箱公司来开，不然他走不了。",
      room: "208",
      type: "safe_lockout",
      summary:
        "Room 208 guest's safe will not open; their passport and cash are locked inside; they check out early for a flight; code reset failed — needs a locksmith / safe vendor urgently.",
      originalText:
        "208 房的客人刚才下来说房间的保险箱打不开了，他的护照和一些现金锁在里面，明天一早要退房赶飞机。试过重设密码也不行，要尽快找维修或保险箱公司来开，不然他走不了。",
      language: "zh",
      status: "unresolved",
      flags: [],
      confidence: 0.95,
    },
    {
      sourceSpan: "Coffee machine in the back is acting up too but that's a daytime problem.",
      room: null,
      type: "appliance",
      summary: "Back-office coffee machine acting up; relief staff note it as a daytime problem.",
      originalText: null,
      language: "en",
      status: "pending",
      flags: [],
      confidence: 0.8,
    },
  ],
};

export const mockResponders: Record<string, MockResponder> = {
  "parse-night-log": (user: string) => {
    // Only recognize the committed sample (gated on a distinctive span), so we
    // never fabricate events for night-log text we don't actually have.
    if (user.includes("保险箱") || user.includes("2nd floor corridor")) {
      return SAMPLE_NIGHTLOG_EVENTS;
    }
    return { events: [] };
  },
  // No phrasing in mock mode -> pipeline uses deterministic fallback phrasing.
  "generate-handover": () => ({ items: [] }),
};
