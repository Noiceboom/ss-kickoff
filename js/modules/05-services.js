// ============================================================
// 05 — Services: industry, selection, priority and build order
// ============================================================
//
// One screen does the whole job. Pick the trade, and the industry's full
// service list appears with whatever the scrape found already ticked —
// so this is a confirm-and-add exercise, not a blank page. Each selected
// service takes a High / Medium / Low priority, and the build order at
// the foot of the page assembles itself from those buckets, draggable
// within each one.
//
// The old separate "rank services" screen is gone: on a call, flipping
// between two screens to say "that one's important" was a step nobody
// needed.

import { sectionHeadFor, skipRow, field, chipGroup, upload, filled, esc, ICON } from "../ui.js";
import { humanSize, MAX_MB } from "../assets.js";
import { sayer } from "../modes.js";
import {
  isSkipped, slot, svcState, serviceUniverse, onServices,
  servicesByPriority, serviceOrder, getNote,
} from "../state.js";
import { TRADES, getTrade, resolveTrade } from "../trades/index.js";
import { noteBlock } from "../listgrid.js";

const ID = "services";

/* ── copy ─────────────────────────────────────────────── */
//
// The kickoff talks about the client in the third person because Sam is
// the only reader. On the sales call the client IS the reader, and
// "untick anything they don't actually do" read off a shared screen is a
// small, avoidable insult.

export const COPY = {
  lede: {
    kickoff: "Pick the trade, confirm what they actually do, then say how much each one matters. The build order at the bottom writes itself.",
    discovery: "Pick the trade, confirm what you actually do, then say how much each one matters to the business.",
  },
  pickerLede: {
    kickoff: "Loads each trade&rsquo;s full service list. Anything already on their site comes through ticked.",
    discovery: "Loads each trade&rsquo;s full service list. Anything already on your site comes through ticked.",
  },
  tradeHint: {
    kickoff: "Tick every trade they run — plenty do two.",
    discovery: "Tick every trade you run — plenty of companies run two.",
  },
  onSite: { kickoff: "On their site", discovery: "On your site" },
  gridLede: {
    kickoff: "Untick anything they don&rsquo;t actually do. Everything ticked needs a priority.",
    discovery: "Untick anything you don&rsquo;t actually do. Everything ticked needs a priority.",
  },
};

const BUCKETS = [
  { key: "high", label: "High", note: "Build these first" },
  { key: "med", label: "Medium", note: "Next wave" },
  { key: "low", label: "Low", note: "Eventually" },
];

/**
 * The trades in play: whatever was picked, else the one inferred from the
 * sales handoff. Plenty of companies run two — plumbing and HVAC, plumbing
 * and restoration — so this is a list.
 */
export function activeTrades(ctx) {
  // A stored array is authoritative even when empty — otherwise clearing
  // the last trade would resurrect the inferred one and it could never be
  // turned off.
  const s = ctx.state.m.services;
  if (s && Array.isArray(s.trades)) return s.trades;
  const inferred = resolveTrade((ctx.client.client || {}).trade);
  return inferred ? [inferred] : [];
}

function tradeObjects(ctx) {
  return activeTrades(ctx).map(getTrade).filter(Boolean);
}

/* ── industry ─────────────────────────────────────────── */

function industryCard(ctx) {
  const active = activeTrades(ctx);
  const stored = ctx.state.m.services && Array.isArray(ctx.state.m.services.trades);
  const inferred = !stored && active.length;
  const chips = TRADES.map((t) =>
    '<button class="chip' + (active.indexOf(t.id) > -1 ? " on" : "") + '" data-chip="' +
    ID + "|trades|" + esc(t.id) + '" data-multi="1">' + esc(t.label) + "</button>"
  ).join("");

  const note = inferred
    ? "Set from the sales handoff. Tap to change it, or add a second trade."
    : active.length > 1
      ? "Both service lists are loaded below, grouped by trade."
      : sayer(COPY, ctx.mode)("tradeHint");

  return (
    '<div class="card">' +
      '<div class="mlabel">Industry</div>' +
      '<div style="font-size:14px;color:var(--muted);margin-top:4px">' +
        sayer(COPY, ctx.mode)("pickerLede") +
      "</div>" +
      '<div class="chips" style="margin-top:18px">' + chips + "</div>" +
      '<div style="margin-top:14px;font-size:13.5px;color:var(--muted)">' + esc(note) + "</div>" +
    "</div>"
  );
}

/* ── service tiles ────────────────────────────────────── */

function tile(ctx, it) {
  const note = getNote(ctx.state, ID, it.id);
  const openMap = ctx.transient.notes || {};
  const badges =
    (it.source === "added" ? '<span class="badge b-ver">Added on call</span>' : "") +
    (it.source === "both" || it.source === "scrape"
      ? '<span class="badge b-page">' + sayer(COPY, ctx.mode)("onSite") + "</span>" : "") +
    (it.subs.length ? '<span class="badge b-sub">' + it.subs.filter((s) => s.on).length + " / " + it.subs.length + "</span>" : "");

  const detail = it.on
    ? '<div class="tiledetail">' +
        '<div class="seg">' +
          BUCKETS.map((b) =>
            '<button class="segbtn ' + b.key + (it.prio === b.key ? " on" : "") + '" ' +
            'data-chip="' + ID + "|prio_" + esc(it.id) + "|" + b.key + '" data-multi="0">' +
            esc(b.label) + "</button>"
          ).join("") +
        "</div>" +
        (it.subs.length
          ? '<div class="subs" style="border-top:none;padding-top:10px;margin-top:10px">' +
            it.subs.map((s) =>
              '<button class="chip sm' + (s.on ? " on" : " strike") + '" data-sub="' +
              ID + "|" + esc(it.id) + "|" + esc(s.name) + '">' + esc(s.name) + "</button>"
            ).join("") + "</div>"
          : "") +
        noteBlock(ID + ":" + it.id, note, "Margin, who runs it, anything to flag…", openMap) +
      "</div>"
    : "";

  return (
    '<div class="tile' + (it.on ? " on" : "") + '" data-filter-item data-card="' + ID + "|" + esc(it.id) + '" ' +
      'data-filter-text="' + esc(it.name + " " + it.subs.map((s) => s.name).join(" ")) + '">' +
      '<button class="tilebtn" data-svc="' + esc(it.id) + "|" + (it.source === "trade" ? "1" : "0") + '">' +
        '<span class="box">' +
          '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" ' +
          'stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' +
        "</span>" +
        '<span class="nm">' + esc(it.name) +
          (badges ? '<span class="tilebadges">' + badges + "</span>" : "") +
        "</span>" +
      "</button>" + detail +
    "</div>"
  );
}

function groupedGrid(ctx, all) {
  const trades = tradeObjects(ctx);
  if (trades.length < 2) {
    return '<div class="pickgrid" style="margin-top:18px">' + all.map((it) => tile(ctx, it)).join("") + "</div>";
  }
  // With two trades the list runs to 50-odd services; grouping is the
  // difference between scanning it and scrolling past it.
  const groups = trades.map((t) => ({ label: t.label, items: all.filter((x) => x.tradeId === t.id) }));
  const loose = all.filter((x) => !x.tradeId);
  if (loose.length) groups.push({ label: "From their site", items: loose });

  return groups.filter((g) => g.items.length).map((g) => {
    const on = g.items.filter((x) => x.on).length;
    return '<div class="pickcat" data-filter-cat>' + esc(g.label) +
      '<span style="color:var(--faint);margin-left:8px">' + on + " / " + g.items.length + "</span></div>" +
      '<div class="pickgrid">' + g.items.map((it) => tile(ctx, it)).join("") + "</div>";
  }).join("");
}

function servicesCard(ctx) {
  const trades = tradeObjects(ctx);
  const all = serviceUniverse(ctx.state, ctx.client, tradeObjects(ctx));
  const on = all.filter((x) => x.on).length;
  const query = (ctx.transient[ID] || {}).filter || "";

  if (!all.length) {
    return (
      '<div class="card" style="text-align:center;color:var(--muted)">' +
      "Pick an industry above to load its service list, or add services by hand once you have." +
      "</div>"
    );
  }

  return (
    '<div class="card">' +
      '<div class="pickhead">' +
        "<div><h3>" + esc(trades.length ? trades.map((t) => t.label).join(" + ") + " services" : "Services") + "</h3>" +
          "<p>" + sayer(COPY, ctx.mode)("gridLede") + "</p></div>" +
        '<div class="pickcount"><span class="v' + (on ? "" : " zero") + '">' + on + "</span>" +
          '<span class="l">of ' + all.length + "</span></div>" +
      "</div>" +
      '<div class="pickfilter">' +
        '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" ' +
        'stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>' +
        '<input data-filter="' + ID + '|svc" autocomplete="off" value="' + esc(query) + '" ' +
          'placeholder="Filter ' + all.length + ' services&hellip;">' +
      "</div>" +
      groupedGrid(ctx, all) +
      '<div class="pickother">' +
        '<div class="mlabel">Something we missed</div>' +
        '<div class="newrow">' +
          '<input class="tin" data-newitem="' + ID + '" placeholder="Add a service and hit Enter…">' +
          '<button class="btn" data-additem="' + ID + '">Add service</button>' +
        "</div>" +
      "</div>" +
    "</div>"
  );
}

/* ── build order ──────────────────────────────────────── */

function orderRow(it, n) {
  return (
    '<div class="row" data-row-id="prio-' + esc(it.prio || "none") + "|" + esc(it.id) + '">' +
      '<button class="grip" data-grip="prio-' + esc(it.prio || "none") + "|" + esc(it.id) +
        '" tabindex="0" aria-label="Reorder ' + esc(it.name) + '">' + ICON.grip + "</button>" +
      '<div class="pos">' + n + "</div>" +
      '<div class="rname"><div class="n">' + esc(it.name) + "</div>" +
        '<div class="s">' + esc(it.subs.filter((s) => s.on).map((s) => s.name).join(" · ") || "Single page") + "</div></div>" +
    "</div>"
  );
}

function orderCard(ctx) {
  const b = servicesByPriority(ctx.state, ctx.client, tradeObjects(ctx));
  const total = b.high.length + b.med.length + b.low.length + b[""].length;
  if (!total) return "";

  let n = 0;
  const bucket = (cfg, items) => {
    if (!items.length) return "";
    const head =
      '<div class="tier"><span class="lab t-' + cfg.key + '">' + esc(cfg.label) + "</span>" +
      '<span class="r"></span><span class="c">' + esc(cfg.note) + " · " + items.length + "</span></div>";
    return head + items.map((it) => orderRow(it, ++n)).join("");
  };

  const unset = b[""].length
    ? '<div class="tier"><span class="lab t3">No priority yet</span><span class="r"></span>' +
      '<span class="c">' + b[""].length + " waiting</span></div>" +
      '<div class="excl">' + b[""].map((it) =>
        '<span class="chip sm" style="background:var(--body);color:var(--muted);border-color:var(--line);cursor:default">' +
        esc(it.name) + "</span>").join("") + "</div>"
    : "";

  return (
    '<div class="card">' +
      '<div class="mlabel">Build order</div>' +
      '<div style="font-size:14px;color:var(--muted);margin-top:4px">' +
        "Assembled from the priorities above. Drag within a band to settle what gets built first." +
      "</div>" +
      '<div style="margin-top:22px">' +
        BUCKETS.map((cfg) => bucket(cfg, b[cfg.key])).join("") + unset +
      "</div>" +
    "</div>"
  );
}

/* ── module ───────────────────────────────────────────── */

/* ── b109: will they show prices? ──────────────────────── */

const PRICING = [
  { value: "yes", label: "Yes, show prices" },
  { value: "from", label: "“Starting at” only" },
  { value: "no", label: "No pricing" },
  { value: "unsure", label: "Needs to think" },
];

function pricingCard(ctx) {
  const s = slot(ctx.state, ID);
  return (
    '<div class="card">' +
      '<div class="mlabel">Pricing</div>' +
      chipGroup(ID, "pricingOk", "Are they willing to put prices on their services?", s.pricingOk, PRICING, {
        help: "Prices on the site and in ads put off tyre-kickers and lift the leads that do call. “Starting at” is the usual middle ground.",
      }) +
      '<div class="fields one" style="margin-top:16px">' +
        upload(ID, "pricingFile", "Pricing guide", s.pricingFile, {
          accept: ".pdf,.xls,.xlsx,.csv,.doc,.docx,image/*",
          cta: "Choose the pricing guide",
          hint: "PDF, spreadsheet or photo · up to " + MAX_MB + "MB",
          sizeLabel: s.pricingFile ? humanSize(s.pricingFile.size) : "",
          help: "Held on this machine only. It does not travel with the share link, so add a link too if others need it.",
        }) +
        field(ID, "pricingLink", "Or a link to it", s.pricingLink || "", {
          placeholder: "https://drive.google.com/…",
          help: "Google Drive, Dropbox, their price book in ServiceTitan.",
        }) +
      "</div>" +
    "</div>"
  );
}

export default {
  id: ID,
  nav: "Services",
  title: "Is this everything you sell?",
  lede: COPY.lede.kickoff,
  discovery: {
    lede: COPY.lede.discovery,
    notePrompt: "Anything about specific jobs worth keeping — margins, crews, work you'd rather not take.",
  },
  skippable: true,
  notePrompt:
    "What they said about specific jobs — margins, which crew does what, work they'd rather not take.",

  render(ctx) {
    return (
      sectionHeadFor(this, ctx) +
      skipRow(ID, isSkipped(ctx.state, ID)) +
      industryCard(ctx) +
      servicesCard(ctx) +
      orderCard(ctx) +
      (ctx.mode === "discovery" ? "" : pricingCard(ctx))
    );
  },

  /**
   * The ids currently in one priority bucket, in display order. app.js
   * uses this to reorder within a band without needing to know how the
   * buckets are assembled.
   */
  /** The trades currently in play, inferred ones included. */
  trades(ctx) { return activeTrades(ctx); },

  /**
   * Every id a row answers to. A snapshot merged in from another trade
   * leaves the row responding to more than one, and writes must hit all
   * of them or the change appears to do nothing.
   */
  idsFor(ctx, id) {
    const hit = serviceUniverse(ctx.state, ctx.client, tradeObjects(ctx)).find((x) => x.id === id);
    return hit ? [hit.id].concat(hit.aliases || []) : [id];
  },

  /** Name and subs for one service, so app.js can snapshot it on tick. */
  serviceMeta(ctx, id) {
    const hit = serviceUniverse(ctx.state, ctx.client, tradeObjects(ctx)).find((x) => x.id === id);
    return hit ? { name: hit.name, subs: hit.subs.map((s) => s.name) } : null;
  },

  bucketIds(ctx, bucketKey) {
    const b = servicesByPriority(ctx.state, ctx.client, tradeObjects(ctx));
    const key = bucketKey === "none" ? "" : bucketKey;
    return (b[key] || []).map((x) => x.id);
  },

  status(ctx) {
    if (!activeTrades(ctx).length) return "empty";
    const on = onServices(ctx.state, ctx.client, tradeObjects(ctx));
    if (!on.length) return "partial";
    return on.every((x) => x.prio) ? "done" : "partial";
  },

  summary(ctx) {
    const trades = tradeObjects(ctx);
    const all = serviceUniverse(ctx.state, ctx.client, tradeObjects(ctx));
    if (!all.length) return null;

    const ordered = serviceOrder(ctx.state, ctx.client, tradeObjects(ctx));
    const b = servicesByPriority(ctx.state, ctx.client, tradeObjects(ctx));
    const off = all.filter((x) => !x.on && x.source !== "trade");

    const rows = [];
    if (trades.length) rows.push(["Industry", trades.map((t) => t.label).join(" + ")]);
    const selected = all.filter((x) => x.on);
    rows.push(["Services selected", selected.length + " of " + all.length]);
    if (b.high.length) rows.push(["High priority", b.high.map((x) => x.name).join(", ")]);
    if (b.med.length) rows.push(["Medium priority", b.med.map((x) => x.name).join(", ")]);
    if (b.low.length) rows.push(["Low priority", b.low.map((x) => x.name).join(", ")]);
    if (off.length) rows.push(["Dropped", off.map((x) => x.name).join(", ")]);

    // From everything selected, not just what's been prioritized — a
    // dropped sub is a decision about the service, not about its rank.
    const droppedSubs = selected
      .filter((x) => x.subs.some((s) => !s.on))
      .map((x) => x.name + " — " + x.subs.filter((s) => !s.on).map((s) => s.name).join(", "));
    if (droppedSubs.length) rows.push(["Sub-services dropped", droppedSubs.join(" · ")]);

    // Every selected service that has no priority yet, by name, uncapped.
    // This used to exist only inside an open item trimmed to six names and
    // an ellipsis, so a client with ten unranked services lost four of
    // them from every readout.
    if (b[""].length) rows.push(["Selected, not yet prioritised", b[""].map((x) => x.name).join(", ")]);
    const added = selected.filter((x) => x.source === "added");
    if (added.length) rows.push(["Added on the call", added.map((x) => x.name).join(", ")]);

    const sv = ctx.state.m[ID] || {};
    const pick = PRICING.find((o) => o.value === sv.pricingOk);
    if (pick) rows.push(["Pricing", pick.label]);
    if (sv.pricingFile) rows.push(["Pricing guide", sv.pricingFile.name + " (" + humanSize(sv.pricingFile.size) + ")"]);
    if (filled(sv.pricingLink)) rows.push(["Pricing guide link", sv.pricingLink]);

    const open = [];
    if ((sv.pricingOk === "yes" || sv.pricingOk === "from") && !sv.pricingFile && !filled(sv.pricingLink)) {
      open.push({ what: "Pricing guide", detail: "Happy to show prices, but we don't have them yet",
        ask: "Send us your pricing guide or price list so we can add prices to your services." });
    }
    if (!trades.length) open.push({ what: "Industry", detail: "No trade picked — the service list is whatever the scrape found" });
    if (b[""].length) {
      open.push({
        what: "Services with no priority",
        detail: b[""].length + " selected but unranked: " + b[""].map((x) => x.name).join(", "),
      });
    }
    if (!b.high.length && ordered.length) {
      open.push({ what: "Nothing marked High", detail: "Nobody said what gets built first" });
    }

    // Internal only. The readout's client document renders a screen's rows
    // and tables verbatim, so anything in there is something the client
    // reads. A note typed against a service is Sam's shorthand, not theirs.
    const unranked = selected.filter((x) => !x.prio);
    const noteOf = (x) => [x.id].concat(x.aliases || [])
      .map((id) => getNote(ctx.state, ID, id)).find((n) => n && n.trim()) || "";
    const internal = {
      table: {
        head: ["rank", "service", "priority", "sub-services kept", "sub-services dropped", "on their site", "note"],
        body: ordered.concat(unranked).map((it) => [
          ordered.indexOf(it) > -1 ? String(ordered.indexOf(it) + 1) : "",
          it.name,
          it.prio || "not yet",
          it.subs.filter((s) => s.on).map((s) => s.name).join("; "),
          it.subs.filter((s) => !s.on).map((s) => s.name).join("; "),
          it.source === "both" || it.source === "scrape" ? "yes" : (it.source === "added" ? "added on call" : "no"),
          noteOf(it),
        ]),
      },
      notes: selected.filter((x) => noteOf(x)).map((x) => [x.name, noteOf(x)]),
    };

    return {
      rows,
      open,
      internal,
      unranked: { title: "Also in scope", items: unranked.map((x) => x.name) },
      list: {
        title: "Services in build order",
        items: ordered.map((it, i) => ({
          n: i + 1,
          name: it.name,
          meta: (it.prio ? it.prio.toUpperCase() : "unranked") +
            (it.subs.filter((s) => s.on).length ? " · " + it.subs.filter((s) => s.on).length + " subs" : ""),
        })),
      },
      table: {
        head: ["type", "rank", "name", "priority", "subs kept"],
        body: ordered.map((it, i) => [
          "service", String(i + 1), it.name, it.prio || "unranked",
          it.subs.filter((s) => s.on).map((s) => s.name).join("; "),
        ]),
      },
    };
  },
};
