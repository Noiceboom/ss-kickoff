// ============================================================
// 00 — Intro & agenda
// ============================================================

import { esc, ICON } from "../ui.js";
import { sayer, DISCOVERY } from "../modes.js";
import { getField, setField } from "../state.js";

const ID = "intro";

/* ── what we provide ─────────────────────────────────── */
//
// Not client data — what Service Scalers does. Since b88 each service is
// picked on its own: `svc_<key>` holds "in" or "out" once someone clicks
// it, and an untouched service uses its default (everything in except
// Meta, which most clients don't take). The old per-bucket switches
// (`noPaid` and friends) still count, so a doc saved before b88 reads the
// same: a bucket switched off has every service out until one is clicked.

export const OFFER = [
  { key: "noPaid", name: "Paid", tag: "ready to call right now",
    blurb: "Ads at the top of Google the moment someone searches for a service you sell, in a city you serve.",
    items: [
      ["Google Ads", "Search campaigns built on the services and cities we rank today.", "gads"],
      ["Local Services Ads", "The Google Guaranteed spot above the ads. Pay per lead, not per click.", "lsa"],
      ["Meta", "Facebook and Instagram for offers, seasonal pushes and retargeting.", "meta", false],
    ] },
  { key: "noOrganic", name: "Organic", tag: "found without paying per click",
    blurb: "Rankings that keep compounding: the map pack and the results under the ads.",
    items: [
      ["SEO", "Service and city pages, technical fixes and content that ranks.", "seo"],
      ["Google Business Profile", "Categories, services, photos, posts and reviews to win the map pack.", "gbp"],
      ["AEO", "Show up when people ask AI for a pro: Google's AI Overviews, ChatGPT and the rest.", "aeo"],
    ] },
  { key: "noWebsite", name: "Website", tag: "turn the click into a call",
    blurb: "Paid and organic both send people somewhere. This is where a visitor decides to call.",
    items: [
      ["Website", "Service and city pages built to turn a visit into a call.", "web"],
      ["Designs", "Page designs in your brand, signed off before anything is built.", "designs"],
      ["Hosting", "Fast, secure hosting we look after, so the site stays up.", "hosting"],
    ] },
];

/** Is this service in the plan? `it` is an OFFER item: [name, what, key, default]. */
export function serviceOn(state, b, it) {
  const v = getField(state, ID, "svc_" + it[2], "");
  if (v === "in") return true;
  if (v === "out") return false;
  if (getField(state, ID, b.key, false)) return false;   // pre-b88 bucket switch
  return it[3] !== false;
}
/** The services in the plan from one bucket. */
export function servicesOn(state, b) { return b.items.filter((it) => serviceOn(state, b, it)); }

/**
 * A click on a service flips it; a click on a bucket's switch takes the
 * whole bucket out, or puts all of it back if none of it was in.
 */
export function toggleOffer(state, what, key) {
  if (what === "item") {
    const b = OFFER.find((x) => x.items.some((it) => it[2] === key));
    if (!b) return;
    const it = b.items.find((x) => x[2] === key);
    setField(state, ID, "svc_" + key, serviceOn(state, b, it) ? "out" : "in");
  } else {
    const b = OFFER.find((x) => x.key === key);
    if (!b) return;
    const v = servicesOn(state, b).length ? "out" : "in";
    for (const it of b.items) setField(state, ID, "svc_" + it[2], v);
    setField(state, ID, b.key, "");
  }
}

/* ── copy ─────────────────────────────────────────────── */
//
// The kickoff opens by telling a signed client what the session is for.
// The sales call opens in front of someone who has not decided anything
// yet, so it says what THIS call is and what they get out of it — and
// nothing at all about "the order we build them in", which presumes a
// build nobody has agreed to.

// The line under each headline. The kickoff's (b92) says what the call is
// for: everything we need to start winning, gathered in one go.
const KICKOFF_LEDE = "Today's mission: gather all the data, access and information we need to run up the score and fill your board. Everything we get on this call is one less thing standing between you and launch.";
const DISCOVERY_LEDE = "through the whole picture: where the business is now, where you want it to get to, who you're up against, and which services and areas actually matter. Nothing here is required — anything we don't get to, we just don't get to.";

export const COPY = {
  eyebrow: {
    kickoff: "Kickoff call",
    discovery: "Discovery call &middot; working session",
  },
  // b86: the kickoff opens like a ride about to launch.
  headline: {
    kickoff: "Please keep your arms and legs <span class=\"g\">inside the vehicle</span> at all times.",
    discovery: "Before we pitch anything, <span class=\"g\">we understand the business.</span>",
  },
  agendaLabel: { kickoff: "The order we'll go in", discovery: "What we'll cover" },
  agendaSub: {
    kickoff: "One stop at a time, top to bottom. The page list on the left follows the same order.",
    discovery: "Roughly in this order. Nothing here is required.",
  },
  scrapedLabel: {
    kickoff: "What we pulled off their site",
    discovery: "What we pulled off your site",
  },
  // The kickoff's version names the gap as work already agreed — "the gap
  // we're ordering today". Nobody has agreed to anything on a sales call,
  // and saying so out loud in front of a prospect assumes the sale.
  gapLine: {
    kickoff: "of their %TOTAL% cities are listed with no page behind them. That's the gap we're ordering today &mdash; <strong style=\"color:var(--char)\">which city gets a real page first, and which service it leads with.</strong>",
    discovery: "of your %TOTAL% cities are listed with no page behind them &mdash; named on the site, with nothing for someone searching in that city to actually land on. <strong style=\"color:var(--char)\">That gap is most of what we&rsquo;d be talking about.</strong>",
  },
  offerLabel: { kickoff: "What we're providing", discovery: "What we provide" },
  offerAside: {
    kickoff: "Click a service to take it in or out for this client.",
    discovery: "Which of these fits the business is part of what we're working out today.",
  },
};

export default {
  id: ID,
  nav: "Intro",
  title: "Please keep your arms and legs inside the vehicle at all times.",
  lede: "",
  skippable: false,
  notePrompt:
    "How they found us, what they're worried about, anything they led with before we started.",
  // Draws its guest (Meet the team) inside the page rather than under it.
  placesGuests: true,

  discovery: {
    title: "Before we pitch anything, we understand the business.",
    notePrompt: "Anything from the first few minutes worth keeping.",
  },

  render(ctx) {
    const { client, modules } = ctx;
    const t = sayer(COPY, ctx.mode);
    const c = client.client;
    const svc = client.services.length;
    const subs = client.services.reduce((n, s) => n + (s.subs || []).length, 0);
    const loc = client.locations.length;
    const pages = client.locations.filter((l) => l.hasPage).length;

    const who = c.name
      ? esc(c.name) + (c.market ? " &mdash; " + esc(c.market) : "")
      : "this client";

    // Every screen between this one and the readout, in the order we walk them.
    const agendaMods = modules.filter((m) => !m.embedIn).slice(1, -1);

    // The site-stats card is the sales call's only (b79): on the kickoff
    // the client has seen it already, and the services and cities screens
    // carry the same numbers where they're actually worked on.
    const scraped = ctx.mode !== DISCOVERY ? "" : svc || loc
      ? '<div class="card">' +
          '<div class="mlabel">' + t("scrapedLabel") + "</div>" +
          '<div class="kpis" style="margin-top:14px">' +
            kpi(svc, "Services in the menu", "var(--orange)") +
            kpi(svc + subs, "Incl. sub-services", "var(--orange)") +
            kpi(loc, "Cities listed", "var(--orange)") +
            kpi(pages, "Cities with a real page", pages ? "var(--ok)" : "var(--faint)") +
          "</div>" +
          (loc
            ? '<div style="margin-top:24px;padding-top:20px;border-top:1px solid var(--line);font-size:15px;color:var(--green-text)">' +
              (loc - pages) + " " + t("gapLine").replace("%TOTAL%", String(loc)) + "</div>"
            : "") +
        "</div>"
      : '<div class="card"><div class="mlabel">No site data loaded</div>' +
        '<p class="lede" style="margin-top:10px">Open this with <code>?c=client-slug</code> once the client file exists, ' +
        "or add services and cities by hand on screens 05 and 07. Everything else works either way.</p></div>";

    // The team is drawn here, not as a screen of its own (b86): see
    // `embedIn` on 15-team.js. The sales call has no team module, so
    // nothing is drawn there.
    const team = modules.filter((m) => m.embedIn === ID).map((m) => m.render({ ...ctx, embedded: true })).join("");

    const lede = ctx.mode === DISCOVERY ? "We're running " + who + " " + DISCOVERY_LEDE : esc(KICKOFF_LEDE);

    return (
      '<div class="khero">' +
        '<div class="eyebrow">' + t("eyebrow") + (c.name ? " &middot; " + esc(c.name) : "") + "</div>" +
        "<h1>" + t("headline") + "</h1>" +
        (lede ? "<p>" + lede + "</p>" : "") +
      "</div>" +
      team +
      orderPanel(agendaMods, t) +
      offerSection(ctx, t) +
      handoffCard(ctx) +
      scraped
    );
  },

  status() { return "done"; },

  summary(ctx) {
    const on = [], off = [];
    for (const b of OFFER) for (const it of b.items) (serviceOn(ctx.state, b, it) ? on : off).push(it[0]);
    const rows = [["What we're providing", on.length ? on.join(", ") : "Nothing selected"]];
    if (off.length) rows.push(["Not included", off.join(", ")]);
    return { rows };
  },
};

/**
 * The three buckets. Each service in them is a button (`data-offer`,
 * handled by toggleOffer above); the switch on the card does the bucket.
 */
function offerSection(ctx, t) {
  const cards = OFFER.map((b, i) => {
    const onN = servicesOn(ctx.state, b).length;
    const all = onN === b.items.length, none = onN === 0;
    const items = b.items.map((it) => {
      const on = serviceOn(ctx.state, b, it);
      return '<li class="' + (on ? "" : "off") + '"><button type="button" class="offitem" data-offer="item|' + esc(it[2]) + '"' +
          ' aria-pressed="' + on + '" aria-label="' + esc(it[0]) + (on ? " is included. Take it out" : " is not included. Add it") + '">' +
          (on ? ON_MARK : OFF_MARK) +
          '<div><div class="n">' + esc(it[0]) + '</div><div class="w">' + esc(it[1]) + "</div></div>" +
        "</button></li>";
    }).join("");
    return (
      '<div class="offer' + (none ? " off" : "") + '">' +
        '<div class="offtop">' +
          '<span class="num">0' + (i + 1) + "</span>" +
          '<button type="button" class="offsw' + (!all && !none ? " part" : "") + '" data-offer="bucket|' + b.key + '"' +
            ' aria-label="' + esc(b.name) + (none ? ": nothing included. Include all of it" : ": take all of it out") + '">' +
            (all ? ICON.check + " Included" : none ? "Not included" : onN + " of " + b.items.length) +
          "</button>" +
        "</div>" +
        "<h3>" + esc(b.name) + "</h3>" +
        '<div class="volt tag">' + esc(b.tag) + "</div>" +
        '<p class="blurb">' + esc(b.blurb) + "</p>" +
        '<ul class="offlist">' + items + "</ul>" +
      "</div>"
    );
  }).join("");

  return (
    '<div class="offhead">' +
      '<div><div class="mlabel">' + t("offerLabel") + "</div>" +
        '<h2>Three ways we <span class="volt">bring in the calls</span></h2></div>' +
      '<p class="aside">' + t("offerAside") + "</p>" +
    "</div>" +
    '<div class="offgrid">' + cards + "</div>"
  );
}

const ON_MARK = '<svg class="mk" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="var(--orange)"/><path d="m7 12.5 3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const OFF_MARK = '<svg class="mk" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="none" stroke="var(--faint)" stroke-width="1.6"/><path d="M8 12h8" stroke="var(--faint)" stroke-width="2" stroke-linecap="round"/></svg>';

/** What the sales call captured that this document has no screen for. */
function handoffCard(ctx) {
  const h = ctx.state.handoff;
  if (!h) return "";
  const why = (h.fields && h.fields.whynow) || {};
  const rows = [
    ["What made them take the call", why.whyNow],
    ["What's not working", why.broken],
    ["Cost of standing still", why.costOfNothing],
    ["Who else decides", why.whoDecides],
    ["Process from here", why.process],
  ].filter((r) => String(r[1] || "").trim());
  const note = h.notes && h.notes.whynow;

  return (
    '<div class="card">' +
      '<div class="mlabel">' + ICON.doc + " From the sales call</div>" +
      '<div style="font-size:14px;color:var(--muted);margin-top:5px">' +
        "Captured on " + esc(String(h.capturedAt || "").slice(0, 10) || "the discovery call") +
        ". Read it before you start &mdash; they have already said all of this once." +
      "</div>" +
      (rows.length
        ? '<dl class="dl" style="margin-top:16px">' + rows.map((r) =>
            "<dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd>").join("") + "</dl>"
        : '<div style="margin-top:14px;font-size:15px;color:var(--muted)">Nothing was captured on the why-now screen.</div>') +
      (note
        ? '<div style="margin-top:20px;padding-left:14px;border-left:3px solid var(--gold)">' +
            '<div class="mlabel" style="color:var(--muted)">Notes from that call</div>' +
            '<div style="margin-top:6px;font-size:15px;line-height:1.6;white-space:pre-wrap">' +
              esc(note) + "</div></div>"
        : "") +
    "</div>"
  );
}

/**
 * The order of the call, called out (b86): every stop numbered the same
 * way as the page list, and each one a link to that page.
 */
function orderPanel(mods, t) {
  if (!mods.length) return "";
  const stops = mods.map((m, i) =>
    '<li><button type="button" class="stop" data-go="' + esc(m.id) + '">' +
      '<span class="sn">' + (i + 1 < 10 ? "0" : "") + (i + 1) + "</span>" +
      '<span class="sv">' + esc(m.nav) + "</span>" +
    "</button></li>"
  ).join("");
  return (
    '<div class="panel">' +
      '<div class="ph"><div><h2>' + t("agendaLabel") + "</h2><p>" + t("agendaSub") + "</p></div>" +
        '<span class="ptag">' + mods.length + " stops</span></div>" +
      '<ol class="stops">' + stops + "</ol>" +
    "</div>"
  );
}

function kpi(v, label, color) {
  return '<div class="kpi"><div class="v" style="color:' + color + '">' + v + "</div>" +
    '<div class="l">' + esc(label) + "</div></div>";
}
