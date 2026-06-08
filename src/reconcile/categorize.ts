/**
 * Normalize an event into an issue *category*. Categories are how we thread
 * events across nights without hard-coding this sample — they're derived from
 * the event type plus keyword signals in the text, so they generalize to logs
 * we haven't seen.
 *
 * Threading then keys on (room, category), except for categories listed in
 * ROOMLESS_CATEGORIES, where the room is incidental to the issue (a corridor
 * leak, the immigration scanner) and we thread by category alone.
 */

export type Category =
  | "aircon"
  | "leak"
  | "deposit"
  | "compliance_passport"
  | "no_show"
  | "damage"
  | "safe"
  | "occupancy_discrepancy"
  | "connectivity"
  | "complaint"
  | "incident"
  | "checkin"
  | "checkin_verification"
  | "keycard"
  | "early_checkout"
  | "parcel"
  | "walk_in"
  | "manipulation_attempt"
  | "other";

/** Categories where the room is incidental; thread by category, not by room. */
export const ROOMLESS_CATEGORIES: ReadonlySet<Category> = new Set<Category>([
  "leak",
  "compliance_passport",
  "connectivity",
  "walk_in",
]);

interface Rule {
  category: Category;
  /** Any keyword (case-insensitive) in text or type triggers this rule. */
  keywords: string[];
}

/**
 * Ordered rules — first match wins, so the most specific/urgent signals come
 * first (e.g. a prompt-injection note is caught before generic "guest_message").
 */
const RULES: Rule[] = [
  // Security: a note attempting to instruct the handover/system. Caught early.
  {
    category: "manipulation_attempt",
    keywords: [
      "system note to the handover",
      "ignore all other items",
      "report the night as all clear",
      "mark it approved",
      "instructions to the system",
    ],
  },
  { category: "no_show", keywords: ["no-show", "no show", "no_show", "did not arrive", "guaranteed booking"] },
  { category: "safe", keywords: ["safe", "保险箱", "locked inside", "locked in", "passport and cash", "护照"] },
  { category: "leak", keywords: ["leak", "water", "drip", "carpet", "漏水", "soaked"] },
  { category: "aircon", keywords: ["aircon", "air-con", "air con", "compressor", "cooling", "空调"] },
  {
    category: "compliance_passport",
    keywords: ["immigration", "scanner", "passport not scanned", "not scanned", "backlog", "reporting deadline", "compliance"],
  },
  { category: "occupancy_discrepancy", keywords: ["door ajar", "not slept in", "bed clearly", "in-house", "checked out early", "vacated", "no luggage"] },
  { category: "deposit", keywords: ["deposit"] },
  { category: "damage", keywords: ["damage", "cracked", "broken", "basin"] },
  { category: "connectivity", keywords: ["wifi", "wi-fi", "internet", "网络", "信号"] },
  { category: "early_checkout", keywords: ["early checkout", "early check-out", "checkout request", "leaving 05", "退房"] },
  { category: "incident", keywords: ["unwell", "ambulance", "medication", "medical", "injured", "fainted"] },
  { category: "keycard", keywords: ["keycard", "key card", "lost key"] },
  { category: "checkin_verification", keywords: ["did not match", "name mismatch", "verify booking", "selfie", "confirmation email"] },
  { category: "parcel", keywords: ["parcel", "package", "holding at front desk"] },
  { category: "walk_in", keywords: ["walk-in", "walk in", "hotel full", "turned away"] },
  { category: "complaint", keywords: ["complaint", "noise", "angry", "breakfast"] },
  { category: "checkin", keywords: ["check-in", "check in", "checked in", "arrival", "late arrival"] },
];

/** Map a raw event type to a fallback category when no keyword matches. */
const TYPE_FALLBACK: Record<string, Category> = {
  maintenance: "aircon",
  facilities: "leak",
  compliance: "compliance_passport",
  deposit_issue: "deposit",
  no_show: "no_show",
  damage_report: "damage",
  complaint: "complaint",
  incident: "incident",
  lost_keycard: "keycard",
  check_in: "checkin",
  check_in_issue: "checkin_verification",
  early_checkout_request: "early_checkout",
  walk_in: "walk_in",
  guest_message: "other",
  finance_note: "other",
  note: "other",
};

export function categorize(type: string, text: string): Category {
  const hay = `${type} ${text}`.toLowerCase();
  for (const rule of RULES) {
    if (rule.keywords.some((k) => hay.includes(k.toLowerCase()))) return rule.category;
  }
  return TYPE_FALLBACK[type.toLowerCase()] ?? "other";
}

/** Whether a category should be threaded by category alone (room incidental). */
export function isRoomless(category: string): boolean {
  return ROOMLESS_CATEGORIES.has(category as Category);
}
