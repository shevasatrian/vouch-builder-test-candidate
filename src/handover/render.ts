import type { Handover, HandoverItem, SectionKey } from "../types";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const SECTION_META: Record<SectionKey, { title: string; cls: string }> = {
  onFire: { title: "🔥 On fire — act first", cls: "on-fire" },
  flagged: { title: "⚑ Flagged — verify before acting", cls: "flagged" },
  pending: { title: "⏳ Pending — needs action today", cls: "pending" },
  fyi: { title: "ℹ️ FYI — handled / informational", cls: "fyi" },
};

const ORDER: SectionKey[] = ["onFire", "flagged", "pending", "fyi"];

function classificationBadge(item: HandoverItem): string {
  if (item.classification === "new_tonight") return `<span class="badge new">new tonight</span>`;
  if (item.classification === "newly_resolved") return `<span class="badge resolved">resolved overnight</span>`;
  const txt = item.ageShifts > 1 ? `carried ${item.ageShifts} nights` : "carried over";
  return `<span class="badge carried">${txt}</span>`;
}

function renderItem(item: HandoverItem): string {
  const badges = [classificationBadge(item)];
  if (item.stale) badges.push(`<span class="badge stale">stale</span>`);
  for (const f of item.flags) {
    if (f === "quarantined") badges.push(`<span class="badge quarantine">quarantined</span>`);
    else if (f.startsWith("incomplete:")) badges.push(`<span class="badge incomplete">${esc(f)}</span>`);
  }

  const detail = item.detail ? `<p class="detail">${esc(item.detail)}</p>` : "";
  const warnings = item.groundingWarnings?.length
    ? `<p class="warn">⚠ unverified: ${esc(item.groundingWarnings.join("; "))}</p>`
    : "";
  const cites = `<p class="cites">sources: ${item.citations.map((c) => `<code>${esc(c)}</code>`).join(" ")}</p>`;

  return `
    <li class="item">
      <div class="headline">${esc(item.headline)}</div>
      <div class="badges">${badges.join(" ")}</div>
      ${detail}
      ${warnings}
      ${cites}
    </li>`;
}

function renderSection(key: SectionKey, items: HandoverItem[]): string {
  if (items.length === 0) return "";
  const meta = SECTION_META[key];
  return `
    <section class="section ${meta.cls}">
      <h2>${meta.title} <span class="count">${items.length}</span></h2>
      <ul>${items.map(renderItem).join("")}</ul>
    </section>`;
}

/** Render the handover as a self-contained, action-first HTML page. */
export function renderHtml(h: Handover): string {
  const { meta } = h;
  const body = ORDER.map((k) => renderSection(k, h.sections[k])).join("");
  const allClear = ORDER.every((k) => h.sections[k].length === 0);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Night handover — ${esc(meta.hotelId)} — ${esc(meta.morningDate)}</title>
<style>
  :root { color-scheme: light dark; }
  body { font: 15px/1.5 system-ui, -apple-system, Segoe UI, Roboto, sans-serif; max-width: 860px; margin: 0 auto; padding: 24px; }
  header { border-bottom: 2px solid #888; padding-bottom: 10px; margin-bottom: 18px; }
  h1 { font-size: 1.25rem; margin: 0 0 4px; }
  .summary { font-weight: 600; margin: 6px 0; }
  .meta { color: #777; font-size: 0.8rem; }
  .section { margin: 18px 0; padding: 8px 0; }
  .section h2 { font-size: 1.05rem; margin: 0 0 8px; }
  .count { color:#888; font-weight: normal; font-size: 0.85rem; }
  .on-fire h2 { color: #c0392b; }
  .flagged h2 { color: #b9770e; }
  ul { list-style: none; padding: 0; margin: 0; }
  .item { border-left: 3px solid #ccc; padding: 8px 12px; margin: 8px 0; background: rgba(127,127,127,0.06); border-radius: 0 6px 6px 0; }
  .on-fire .item { border-left-color: #c0392b; }
  .flagged .item { border-left-color: #b9770e; }
  .pending .item { border-left-color: #2980b9; }
  .fyi .item { border-left-color: #7f8c8d; }
  .headline { font-weight: 600; }
  .detail { margin: 4px 0; color: #555; }
  .warn { margin: 4px 0; color: #b9770e; font-weight: 600; font-size: 0.85rem; }
  .cites { margin: 4px 0 0; font-size: 0.75rem; color: #999; }
  .cites code { background: rgba(127,127,127,0.15); padding: 0 4px; border-radius: 3px; }
  .badges { margin: 4px 0; }
  .badge { display: inline-block; font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.03em; padding: 1px 6px; border-radius: 10px; margin-right: 4px; background: #ddd; color: #333; }
  .badge.new { background: #d6eaff; }
  .badge.carried { background: #ffe8cc; }
  .badge.resolved { background: #d7f5dd; }
  .badge.stale { background: #f0d0d0; }
  .badge.quarantine { background: #e74c3c; color: #fff; }
  .badge.incomplete { background: #f3e2b3; }
  .all-clear { color: #777; font-style: italic; }
</style>
</head>
<body>
  <header>
    <h1>Night-shift handover — ${esc(meta.hotelId)}</h1>
    <p class="summary">${esc(h.summary)}</p>
    <p class="meta">
      Morning of ${esc(meta.morningDate)} · covers shift ${esc(meta.shiftKey)} ·
      ${meta.counts.threads} items · ${meta.counts.contradictions} contradiction(s) ·
      ${meta.counts.quarantined} quarantined · grounding warnings: ${meta.counts.groundingWarnings} ·
      mode: ${esc(meta.llmMode)} · id ${esc(meta.correlationId)}
    </p>
  </header>
  ${allClear ? `<p class="all-clear">No open, flagged, or new items for this shift.</p>` : body}
  <footer class="meta">Every line is grounded in source events (shown as "sources"). Generated ${esc(meta.generatedAt)}.</footer>
</body>
</html>`;
}
