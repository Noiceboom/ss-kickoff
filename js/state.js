// ============================================================
// state.js — the single state object, autosave, and URL codec
// ============================================================
//
// State stores ONLY diffs against the client JSON. Client content
// (scraped services, locations, flags) is never copied in, which keeps
// share links short and lets a re-scrape land without invalidating an
// in-progress kickoff.

import { resolveChannel, isKnownChannel, CHANNEL_KEY_PREFIXES } from "./channels.js";
import { DEFAULT_MODE, isMode } from "./modes.js";

export const VERSION = 2;

/**
 * Fresh, empty state. Every module's slot starts as {}.
 *
 * `mode` rides in state so a share link can be checked against the
 * document it is opened in. Without it, stripping `?mode=discovery` off a
 * link would load discovery answers into the kickoff registry, where half
 * the module ids mean nothing and `whynow` means nothing at all.
 */
export function fresh(mode) {
  return {
    v: VERSION,
    mode: isMode(mode) ? mode : DEFAULT_MODE,
    step: "intro",
    m: {},            // per-module free-form state, keyed by module id
    order: {},        // { services: [id…], locations: [id…] }
    skipped: [],      // module ids marked "didn't cover"
    notes: {},        // "services:drains" -> "…"
    // Quick notes from the floating Notes panel, oldest first. Each is
    // tagged with the screen it was written on; see "call notes" below.
    callNotes: [],
    // A brand-new session has nothing legacy to migrate, so it starts
    // stamped. validate() clears this when loading a saved state that
    // predates the stamp, which is what keeps real migrations running.
    mig: { rank: true, access: true, billing: true },
    // Set only by js/import.js, and only on a kickoff built from a sales
    // call. Holds what the discovery document captured that the kickoff
    // has no screen for — `whynow`, its note, and the asks the prospect
    // already saw. Absent on a kickoff started from scratch.
    handoff: null,
  };
}

/* ── module slots ─────────────────────────────────────── */

const EMPTY = Object.freeze({});

/**
 * Read a module's state slot WITHOUT creating it. Safe to call from
 * render(), which must stay pure — creating an empty branch here would
 * make an untouched session look in-progress.
 */
export function slot(state, id) {
  return state.m[id] || EMPTY;
}

/** Get a module's slot, creating it. Write paths only. */
export function ensure(state, id) {
  if (!state.m[id]) state.m[id] = {};
  return state.m[id];
}

export function getField(state, id, key, fallback = "") {
  const s = state.m[id];
  return s && s[key] !== undefined ? s[key] : fallback;
}

export function setField(state, id, key, value) {
  if (value === "" || value === null || value === undefined) {
    if (!state.m[id]) return;              // nothing to clear
    delete state.m[id][key];
    if (!Object.keys(state.m[id]).length) delete state.m[id];
    return;
  }
  const s = ensure(state, id);
  s[key] = value;
}

/* ── repeatable rows ──────────────────────────────────── */

export function getRows(state, id, key) {
  const v = getField(state, id, key, null);
  return Array.isArray(v) ? v : [];
}

export function setRows(state, id, key, rows) {
  const clean = rows.filter((r) => Object.values(r).some((v) => String(v || "").trim()));
  if (clean.length) ensure(state, id)[key] = clean;
  else if (state.m[id]) delete state.m[id][key];
}

/* ── skip ─────────────────────────────────────────────── */

export function isSkipped(state, id) {
  return state.skipped.indexOf(id) > -1;
}

export function toggleSkip(state, id) {
  const i = state.skipped.indexOf(id);
  if (i > -1) state.skipped.splice(i, 1);
  else state.skipped.push(id);
  return isSkipped(state, id);
}

/* ── list modules (services / locations) ──────────────── */
//
// Shape of state.m.services / state.m.locations:
//   { off: [id…], subsOff: { id: [subName…] }, added: [{id,name,…}] }

/** Read-only, normalised view of a list module's state. Creates nothing. */
export function listView(state, id) {
  const s = state.m[id] || EMPTY;
  return {
    off: Array.isArray(s.off) ? s.off : [],
    subsOff: s.subsOff && typeof s.subsOff === "object" ? s.subsOff : EMPTY,
    added: Array.isArray(s.added) ? s.added : [],
  };
}

/** Writable, normalised list state. Write paths only. */
export function listState(state, id) {
  const s = ensure(state, id);
  if (!Array.isArray(s.off)) s.off = [];
  if (!s.subsOff || typeof s.subsOff !== "object") s.subsOff = {};
  if (!Array.isArray(s.added)) s.added = [];
  return s;
}

/**
 * Merge client JSON items with anything added on the call, and apply
 * the on/off diff. Returns items in saved order, with unknown-to-order
 * items appended so a re-scrape that adds services never drops them.
 */
export function mergedList(state, id, clientItems) {
  const s = listView(state, id);
  const base = (clientItems || []).map((it) => ({ ...it, custom: false }));
  const added = s.added.map((it) => ({ subs: [], hasPage: false, verify: null, ...it, custom: true }));
  const all = base.concat(added);

  const byId = new Map(all.map((it) => [it.id, it]));
  const order = state.order[id] || [];
  const out = [];
  const seen = new Set();

  for (const oid of order) {
    const it = byId.get(oid);
    if (it && !seen.has(oid)) { seen.add(oid); out.push(it); }
  }
  for (const it of all) {
    if (!seen.has(it.id)) { seen.add(it.id); out.push(it); }
  }

  return out.map((it) => ({
    ...it,
    on: s.off.indexOf(it.id) < 0,
    subs: (it.subs || []).map((name) => ({
      name,
      on: (s.subsOff[it.id] || []).indexOf(name) < 0,
    })),
  }));
}

export function onList(state, id, clientItems) {
  return mergedList(state, id, clientItems).filter((x) => x.on);
}

export function toggleItem(state, id, itemId) {
  const s = listState(state, id);
  const i = s.off.indexOf(itemId);
  if (i > -1) s.off.splice(i, 1);
  else s.off.push(itemId);
}

export function setAll(state, id, clientItems, on) {
  const s = listState(state, id);
  s.off = on ? [] : mergedList(state, id, clientItems).map((x) => x.id);
}

export function toggleSub(state, id, itemId, subName) {
  const s = listState(state, id);
  if (!s.subsOff[itemId]) s.subsOff[itemId] = [];
  const arr = s.subsOff[itemId];
  const i = arr.indexOf(subName);
  if (i > -1) arr.splice(i, 1);
  else arr.push(subName);
  if (!arr.length) delete s.subsOff[itemId];
}

export function addItem(state, id, item) {
  const s = listState(state, id);
  s.added.push(item);
  if (!state.order[id]) state.order[id] = [];
  state.order[id].push(item.id);
}

/**
 * Rewrite the stored order so the ON items follow `ids`, while OFF items
 * hold their existing slots. Without this, toggling an item off and back
 * on would teleport it to the end of the ranking.
 */
export function applyOrder(state, id, clientItems, ids) {
  const full = mergedList(state, id, clientItems);
  const queue = ids.slice();
  const out = [];
  for (const it of full) out.push(it.on ? queue.shift() : it.id);
  while (queue.length) out.push(queue.shift());
  state.order[id] = out.filter(Boolean);
}

export function resetOrder(state, id, clientItems) {
  const s = listState(state, id);
  state.order[id] = (clientItems || []).map((x) => x.id).concat(s.added.map((x) => x.id));
}

/* ── services: taxonomy + scrape, priority buckets ────── */
//
// The universe is the selected trade's taxonomy merged with whatever the
// scrape found and anything added on the call. Selection is deliberately
// two-sided rather than a single list, so render() stays pure and no
// initialisation step is needed:
//
//   scraped service   → ON unless it appears in `off`
//   taxonomy-only     → OFF unless it appears in `on`
//
// That means opening a kickoff pre-ticks exactly what's on their site,
// with the rest of the industry list sitting unticked below it.

export const PRIORITIES = ["high", "med", "low"];

export function svcState(state) {
  const s = state.m.services || EMPTY;
  return {
    trades: Array.isArray(s.trades) ? s.trades : (typeof s.trade === "string" && s.trade ? [s.trade] : []),
    off: Array.isArray(s.off) ? s.off : [],
    on: Array.isArray(s.on) ? s.on : [],
    prio: s.prio && typeof s.prio === "object" ? s.prio : EMPTY,
    snap: s.snap && typeof s.snap === "object" ? s.snap : EMPTY,
    subsOff: s.subsOff && typeof s.subsOff === "object" ? s.subsOff : EMPTY,
    added: Array.isArray(s.added) ? s.added : [],
  };
}

/**
 * Every service available for this kickoff, in a stable order:
 * taxonomy first, then scraped services the taxonomy doesn't know about,
 * then anything typed in on the call.
 */
/**
 * Taxonomy-only services carry a trade-scoped id.
 *
 * 26 service ids appear in more than one trade and 16 of those mean
 * different things — "commercial" is in 15 taxonomies, "new-construction"
 * in 12. With bare ids, ticking Commercial Plumbing would silently tick
 * Commercial HVAC the moment the trade changed, and hand it the same
 * priority. Scoping only the taxonomy-only ones keeps scraped services
 * client-level, where they belong, since those are real things this
 * client sells regardless of which list is on screen.
 */
export function scopedId(trade, id) { return trade + ":" + id; }

/**
 * @param trades array of trade objects {id, label, services} — plenty of
 *   companies run two trades (plumbing and HVAC, plumbing and restoration),
 *   so the list is the union of everything they do.
 */
export function serviceUniverse(state, client, trades) {
  const v = svcState(state);
  const seen = new Set();
  const out = [];

  const push = (it, source, trade) => {
    if (!it || !it.id || seen.has(it.id)) return;
    seen.add(it.id);
    out.push({
      id: it.id,
      name: it.label || it.name || it.id,
      // COPY. The taxonomies are module-level constants and mergeInto
      // pushes into this array — sharing the reference would corrupt the
      // trade definition for every client until the page reloaded.
      subs: Array.isArray(it.subs) ? it.subs.slice() : [],
      aliases: [],
      source: source,
      tradeId: trade ? trade.id : "",
      tradeLabel: trade ? trade.label : "",
      hasPage: !!it.hasPage,
      verify: it.verify || null,
    });
  };

  const scraped = new Map((client.services || []).map((x) => [x.id, x]));
  // Two trades often name the same service identically — both plumbing and
  // HVAC list Water Heaters. That's one service, not two tiles. Where the
  // label differs it genuinely is two ("Commercial Plumbing" vs
  // "Commercial HVAC"), so the label is part of the key.
  // Dedupe on the LABEL, not the id. Roofing and Restoration both list
  // "Storm Damage Restoration" under different ids — to anyone reading the
  // screen that's one service twice, whatever the taxonomies call it.
  const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const byLabel = new Map();

  /** Fold a duplicate's sub-services into the row already emitted. */
  const mergeInto = (row, subs) => {
    for (const sub of subs || []) if (row.subs.indexOf(sub) < 0) row.subs.push(sub);
  };

  // Which trade's row does a scraped page stand in for? Decided by how well
  // the taxonomy label matches the page's own name, NOT by the order the
  // trades happened to be clicked — otherwise their "Commercial Plumbing
  // Services" page shows up labelled Commercial HVAC.
  const scrapedByLabel = new Map();
  for (const c of client.services || []) if (!scrapedByLabel.has(norm(c.name))) scrapedByLabel.set(norm(c.name), c);

  const score = (taxonomyLabel, scrapedName) => {
    const a = norm(taxonomyLabel);
    const b = norm(scrapedName);
    if (a === b) return 3;
    if (b.indexOf(a) > -1 || a.indexOf(b) > -1) return 2;
    const bw = new Set(b.split(" "));
    return a.split(" ").filter((w) => bw.has(w)).length / 10;
  };

  const claimBy = new Map();
  for (const trade of trades || []) {
    for (const t of trade.services || []) {
      const hit = scraped.get(t.id) || scrapedByLabel.get(norm(t.label));
      if (!hit) continue;
      const best = claimBy.get(hit.id);
      const mine = score(t.label, hit.name);
      // A strictly better label match always wins, whatever order the
      // trades were picked in. A tie means both taxonomies call it exactly
      // the same thing, so the label on screen is identical either way and
      // only the grouping differs — that goes to the trade they listed
      // first, which is normally their primary one.
      if (!best || mine > best.score) claimBy.set(hit.id, { trade: trade.id, score: mine });
    }
  }
  const claimed = new Set();

  // Pass one: rows a scraped page stands in for. Done first so the owning
  // trade always gets the row, regardless of where it sits in the list —
  // otherwise an earlier trade claims the label and locks the owner out.
  for (const trade of trades || []) {
    for (const t of trade.services || []) {
      const key = norm(t.label);
      const hit = scraped.get(t.id) || scrapedByLabel.get(key);
      if (!hit || claimed.has(hit.id)) continue;
      const owner = claimBy.get(hit.id);
      if (!owner || owner.trade !== trade.id) continue;

      claimed.add(hit.id);
      // Union the sub lists. Taking the taxonomy's alone would silently
      // drop a sub-service the client actually has a page for just because
      // the industry list doesn't happen to name it.
      const subs = (t.subs || []).slice();
      for (const sub of hit.subs || []) if (subs.indexOf(sub) < 0) subs.push(sub);
      push({ ...t, id: hit.id, subs: subs, hasPage: hit.hasPage, verify: hit.verify }, "both", trade);
      byLabel.set(key, out[out.length - 1]);
    }
  }

  // Pass two: everything else the selected trades offer.
  for (const trade of trades || []) {
    for (const t of trade.services || []) {
      const key = norm(t.label);
      const already = byLabel.get(key);
      if (already) {
        // Same service named the same way in two taxonomies. One row, but
        // the union of what each trade lists under it.
        mergeInto(already, t.subs);
        continue;
      }
      push({ ...t, id: scopedId(trade.id, t.id) }, "trade", trade);
      byLabel.set(key, out[out.length - 1]);
    }
  }

  // Anything the scrape found that no taxonomy row stood in for. These are
  // real pages they have, so they are never deduped away.
  for (const c of client.services || []) {
    if (claimed.has(c.id)) continue;
    push(c, "scrape", null);
    if (out.length && out[out.length - 1].id === c.id) byLabel.set(norm(c.name), out[out.length - 1]);
  }
  for (const a of v.added) push(a, "added", null);

  // A taxonomy service ticked under one trade would otherwise disappear
  // the moment the trade changed, taking its priority and note with it.
  // The snapshot taken at tick-time keeps it in the list.
  for (const id of v.on) {
    if (seen.has(id) || !v.snap[id]) continue;
    // The same dedupe applies here: a service ticked under a trade that is
    // no longer showing must not reappear beside its namesake in one that is.
    const key = norm(v.snap[id].name);
    const already = byLabel.get(key);
    if (already) {
      // Same service, already on screen under another trade's id. Merge
      // into it rather than showing it twice — but carry the id across, or
      // the tick and priority the user set would silently disappear.
      mergeInto(already, v.snap[id].subs);
      already.aliases.push(id);
      continue;
    }
    push({ id: id, ...v.snap[id] }, "trade");
    byLabel.set(key, out[out.length - 1]);
  }

  return out.map((it) => {
    // A row can answer to more than one id once a snapshot has merged into
    // it, so selection, priority and dropped subs resolve across all of them.
    const ids = [it.id].concat(it.aliases);
    const dropped = ids.reduce((acc, id) => acc.concat(v.subsOff[id] || []), []);
    return {
      ...it,
      on: it.source === "trade"
        ? ids.some((id) => v.on.indexOf(id) > -1)
        : v.off.indexOf(it.id) < 0,
      prio: ids.map((id) => v.prio[id]).find(Boolean) || "",
      subs: it.subs.map((name) => ({ name, on: dropped.indexOf(name) < 0 })),
    };
  });
}

export function onServices(state, client, trades) {
  return serviceUniverse(state, client, trades).filter((x) => x.on);
}

/** Selected services grouped H → M → L, ordered within each bucket. */
export function servicesByPriority(state, client, trades) {
  const list = onServices(state, client, trades);
  const order = state.order.services || [];
  const rank = (id) => { const i = order.indexOf(id); return i < 0 ? Infinity : i; };
  const buckets = { high: [], med: [], low: [], "": [] };
  for (const it of list) (buckets[it.prio] || buckets[""]).push(it);
  for (const k of Object.keys(buckets)) {
    buckets[k].sort((a, b) => rank(a.id) - rank(b.id));
  }
  return buckets;
}

/**
 * Flat build order: every High, then Medium, then Low.
 *
 * Unprioritized services are NOT included. Appending them would print a
 * rank next to a decision nobody made — "#7" reads as agreed, not as
 * "we never got to it". They surface as an open item instead.
 */
export function serviceOrder(state, client, trades) {
  const b = servicesByPriority(state, client, trades);
  return b.high.concat(b.med, b.low);
}

/**
 * @param meta {name, subs} — snapshotted for taxonomy-only services so a
 *   later change of trade can't make a ticked service vanish.
 */
/**
 * @param idOrIds a row can answer to several ids once a snapshot from
 *   another trade has merged into it. Reads resolve across all of them, so
 *   writes have to as well — otherwise unticking clears one id while
 *   another keeps the row selected and nothing appears to happen.
 * @param meta {name, subs} — snapshotted for taxonomy-only services so a
 *   later change of trade can't make a ticked service vanish.
 */
export function toggleService(state, idOrIds, isTradeOnly, meta) {
  const ids = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
  const s = ensure(state, "services");
  if (!Array.isArray(s.off)) s.off = [];
  if (!Array.isArray(s.on)) s.on = [];
  const list = isTradeOnly ? s.on : s.off;
  const wasOn = isTradeOnly
    ? ids.some((id) => list.indexOf(id) > -1)
    : !ids.some((id) => list.indexOf(id) > -1);

  // turning off means: for taxonomy rows, drop every id from `on`;
  // for scraped rows, add the primary id to `off`
  if (isTradeOnly) {
    if (wasOn) {
      for (const id of ids) {
        const i = list.indexOf(id);
        if (i > -1) list.splice(i, 1);
        if (s.snap) delete s.snap[id];
      }
      if (s.snap && !Object.keys(s.snap).length) delete s.snap;
    } else {
      list.push(ids[0]);
      if (meta && meta.name) {
        if (!s.snap || typeof s.snap !== "object") s.snap = {};
        s.snap[ids[0]] = { name: meta.name, subs: Array.isArray(meta.subs) ? meta.subs : [] };
      }
    }
    return;
  }

  for (const id of ids) {
    const i = list.indexOf(id);
    if (wasOn) { if (i < 0) list.push(id); }
    else if (i > -1) list.splice(i, 1);
  }
  // A scraped row can carry a taxonomy alias. Leaving that id in `on`
  // would bring the service back ticked as soon as the trade changed,
  // undoing an untick the user had already made.
  if (wasOn && Array.isArray(s.on)) {
    for (const id of ids) {
      const j = s.on.indexOf(id);
      if (j > -1) s.on.splice(j, 1);
    }
  }
}

/** @param idOrIds see toggleService — every alias must move together. */
export function setPriority(state, idOrIds, value) {
  const ids = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
  const s = ensure(state, "services");
  if (!s.prio || typeof s.prio !== "object") s.prio = {};
  const current = ids.map((id) => s.prio[id]).find(Boolean) || "";
  const next = current === value ? "" : value;
  for (const id of ids) delete s.prio[id];
  // Written to every id, not just the primary. Which id is primary depends
  // on which trades are showing, so storing it once would lose the priority
  // the moment the owning trade was deselected.
  if (next) for (const id of ids) s.prio[id] = next;
  if (!Object.keys(s.prio).length) delete s.prio;
}

/** Reorder within one priority bucket, leaving the other buckets alone. */
export function reorderBucket(state, bucketIds) {
  const order = (state.order.services || []).filter((id) => bucketIds.indexOf(id) < 0);
  state.order.services = order.concat(bucketIds);
}

/* ── locations: coverage, priority, exclusions ────────── */
//
// Same two-sided selection as services: a scraped city is ON unless turned
// off, a city pulled in from a radius search is OFF unless turned on. On
// top of that a city can be EXCLUDED, which is a different thing from
// unticked — see below.

export function locState(state) {
  const s = state.m.locations || EMPTY;
  return {
    off: Array.isArray(s.off) ? s.off : [],
    on: Array.isArray(s.on) ? s.on : [],
    excluded: Array.isArray(s.excluded) ? s.excluded : [],
    prio: s.prio && typeof s.prio === "object" ? s.prio : EMPTY,
    added: Array.isArray(s.added) ? s.added : [],
    base: typeof s.base === "string" ? s.base : "",
    radius: Number(s.radius) || 25,
  };
}

/**
 * Every city in play: whatever the scrape found, plus anything pulled in
 * from a radius search or typed on the call.
 *
 * @param nearby places returned by places.within(), already carrying a
 *   distance. Only those already selected or explicitly excluded are kept
 *   — the rest live in the radius picker until someone chooses them.
 */
/** name + state, so "Kansas City MO" and "Kansas City KS" stay distinct. */
function placeKey(name, st) {
  return String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + "|" + String(st || "").toUpperCase();
}

/**
 * Radius results the list doesn't already cover.
 *
 * The scrape and the Census use different id conventions — "raytown" versus
 * "raytown-mo" — so matching on id alone showed eleven Kansas City suburbs
 * twice. Matched on name and state instead.
 */
export function radiusCandidates(state, client, nearby) {
  const known = new Set();
  const loose = new Set();
  const note = (n, st) => { known.add(placeKey(n, st)); if (!st) loose.add(placeKey(n, "")); };
  for (const c of client.locations || []) note(c.name, c.state);
  for (const a of locState(state).added) note(a.name, a.state);

  // A stateless entry only stands in for a nearby place when there is
  // exactly one candidate by that name. Two Springfields in range are two
  // different cities, and filtering both would hide a real one.
  const byName = new Map();
  for (const p of nearby || []) {
    const k = placeKey(p.name, "");
    byName.set(k, (byName.get(k) || 0) + 1);
  }
  return (nearby || []).filter((p) => {
    if (known.has(placeKey(p.name, p.state))) return false;
    const k = placeKey(p.name, "");
    return !(loose.has(k) && byName.get(k) === 1);
  });
}

export function locationUniverse(state, client, nearby) {
  const v = locState(state);
  const seen = new Set();
  const byPlace = new Map();
  const out = [];

  const push = (it, source) => {
    if (!it || !it.id) return;
    const key = placeKey(it.name, it.state);
    // A client file without a state on its cities would otherwise never
    // match its Census twin and every city would appear twice.
    const twin = byPlace.get(key) || (it.state ? byPlace.get(placeKey(it.name, "")) : null);
    if (twin) {
      // Same city reached by a different route. Keep the row we already
      // have — usually the scraped one, which carries hasPage and verify —
      // and take the distance and population the radius search knows.
      if (twin.miles == null && it.miles != null) twin.miles = it.miles;
      if (!twin.pop && it.pop) twin.pop = it.pop;
      if (!twin.state && it.state) {
        twin.state = it.state;
        byPlace.set(placeKey(twin.name, it.state), twin);
        // It has a state now, so it can no longer stand in for a
        // same-named city in a DIFFERENT state — two Springfields are two
        // cities, and the second must get its own row.
        byPlace.delete(placeKey(twin.name, ""));
      }
      if (!twin.hasPage && it.hasPage) twin.hasPage = true;
      if (!twin.verify && it.verify) twin.verify = it.verify;
      return;
    }
    if (seen.has(it.id)) return;
    seen.add(it.id);
    const row = {
      id: it.id,
      name: it.name,
      state: it.state || "",
      source: source,
      miles: it.miles == null ? null : it.miles,
      pop: it.pop || 0,
      hasPage: !!it.hasPage,
      verify: it.verify || null,
    };
    out.push(row);
    byPlace.set(key, row);
  };

  for (const c of client.locations || []) push(c, "scrape");
  for (const a of v.added) push(a, "added");
  // A nearby place only becomes a row once someone has acted on it.
  for (const n of nearby || []) {
    if (v.on.indexOf(n.id) > -1 || v.excluded.indexOf(n.id) > -1) push(n, "radius");
  }

  return out.map((it) => ({
    ...it,
    excluded: v.excluded.indexOf(it.id) > -1,
    on: v.excluded.indexOf(it.id) > -1
      ? false
      : (it.source === "radius" ? v.on.indexOf(it.id) > -1 : v.off.indexOf(it.id) < 0),
    prio: v.prio[it.id] || "",
  }));
}

export function onLocations(state, client, nearby) {
  return locationUniverse(state, client, nearby).filter((x) => x.on);
}

export function excludedLocations(state, client, nearby) {
  return locationUniverse(state, client, nearby).filter((x) => x.excluded);
}

export function locationsByPriority(state, client, nearby) {
  const list = onLocations(state, client, nearby);
  const order = state.order.locations || [];
  const rank = (id) => { const i = order.indexOf(id); return i < 0 ? Infinity : i; };
  const b = { high: [], med: [], low: [], "": [] };
  for (const it of list) (b[it.prio] || b[""]).push(it);
  for (const k of Object.keys(b)) b[k].sort((a, c) => rank(a.id) - rank(c.id) || a.name.localeCompare(c.name));
  return b;
}

/** Build order: High, then Medium, then Low. Unranked cities are omitted. */
export function locationOrder(state, client, nearby) {
  const b = locationsByPriority(state, client, nearby);
  return b.high.concat(b.med, b.low);
}

export function toggleLocation(state, id, isRadius) {
  const s = ensure(state, "locations");
  if (!Array.isArray(s.off)) s.off = [];
  if (!Array.isArray(s.on)) s.on = [];
  // Choosing a city clears any exclusion — the two are opposites, and
  // leaving both set would make the row read as included and excluded.
  if (Array.isArray(s.excluded)) {
    const e = s.excluded.indexOf(id);
    if (e > -1) { s.excluded.splice(e, 1); if (!s.excluded.length) delete s.excluded; return; }
  }
  const list = isRadius ? s.on : s.off;
  const i = list.indexOf(id);
  if (i > -1) list.splice(i, 1);
  else list.push(id);
}

/**
 * "Do not market here" is not the same as unticked. Unticked means no page
 * for now; excluded means keep the ad money out of this city, and it has
 * to survive as an explicit list because a negative geo-target is
 * something you act on, not an absence.
 */
export function toggleExcluded(state, id, meta) {
  const s = ensure(state, "locations");
  if (!Array.isArray(s.excluded)) s.excluded = [];
  const i = s.excluded.indexOf(id);
  if (i > -1) {
    s.excluded.splice(i, 1);
    if (!s.excluded.length) delete s.excluded;
    return;
  }
  s.excluded.push(id);
  // Excluding also clears any priority — an excluded city has no place in
  // the build order.
  if (s.prio) { delete s.prio[id]; if (!Object.keys(s.prio).length) delete s.prio; }
  if (meta && meta.name) {
    if (!Array.isArray(s.added)) s.added = [];
    if (!s.added.some((x) => x.id === id) && meta.fromRadius) {
      if (!Array.isArray(s.on)) s.on = [];
    }
  }
}

export function setLocationPriority(state, id, value) {
  const s = ensure(state, "locations");
  if (!s.prio || typeof s.prio !== "object") s.prio = {};
  if (s.prio[id] === value || !value) delete s.prio[id];
  else s.prio[id] = value;
  if (!Object.keys(s.prio).length) delete s.prio;
}

export function addLocations(state, items) {
  const s = ensure(state, "locations");
  if (!Array.isArray(s.on)) s.on = [];
  if (!Array.isArray(s.added)) s.added = [];
  for (const it of items) {
    if (!s.added.some((x) => x.id === it.id)) s.added.push(it);
    if (s.on.indexOf(it.id) < 0) s.on.push(it.id);
  }
}

export function reorderLocationBucket(state, bucketIds) {
  const order = (state.order.locations || []).filter((id) => bucketIds.indexOf(id) < 0);
  state.order.locations = order.concat(bucketIds);
}

/* ── notes ────────────────────────────────────────────── */

// Reserved item id for a screen's own note, so page notes ride the same
// map (and the same autosave / fragment plumbing) as per-item notes.
export const PAGE = "_page";

export function noteKey(id, itemId) { return id + ":" + itemId; }

export function getPageNote(state, moduleId) { return getNote(state, moduleId, PAGE); }
export function setPageNote(state, moduleId, value) { setNote(state, moduleId, PAGE, value); }
export function hasPageNote(state, moduleId) { return !!getPageNote(state, moduleId).trim(); }

/**
 * A note is captured content even when no field was filled, so an
 * otherwise-blank screen carrying one is not "empty".
 *
 * Lives here rather than in app.js because the readout resolves status
 * independently — two copies of this rule drift, and the readout would
 * start reporting a noted screen as "Nothing captured".
 */
export function statusWithNote(state, moduleId, status) {
  return status === "empty" && (hasPageNote(state, moduleId) || hasCallNote(state, moduleId))
    ? "partial" : status;
}

/**
 * Does this saved session hold anything worth protecting? Used before a
 * share link replaces local state. Notes count: a session where the only
 * thing captured was quotes from the call is exactly the one you must not
 * silently destroy.
 */
export function hasWork(state) {
  if (!state) return false;
  return !!(
    Object.keys(state.m || {}).length ||
    (state.skipped || []).length ||
    Object.keys(state.notes || {}).length ||
    (state.callNotes || []).length ||
    Object.keys(state.order || {}).length
  );
}
export function getNote(state, id, itemId) { return state.notes[noteKey(id, itemId)] || ""; }
export function setNote(state, id, itemId, value) {
  const k = noteKey(id, itemId);
  if (String(value || "").trim()) state.notes[k] = value;
  else delete state.notes[k];
}

/* ── call notes ───────────────────────────────────────── */
//
// The floating Notes panel: quick notes typed during the call, on top of
// the per-screen page notes and per-item notes, which stay as they are.
// They live in state rather than a localStorage key of their own so they
// autosave per client, ride the share link, travel in the JSON export and
// count as captured content — everything page notes already do.
//
// Each note: { id, step, text, by, at, kind }. `kind` says what it is:
// a plain note, a task for us, or a task for the client (CALL_KINDS). `step` is the module id of the
// screen it was written on; the label is resolved from the registry when
// shown, so renaming a screen relabels its old notes instead of leaving
// stale text in every saved session.

export const CALL_KINDS = ["note", "task-us", "task-client"];
const CALL_NOTE_MAX = 2000;
function kindOf(v) { return CALL_KINDS.indexOf(v) > -1 ? v : "note"; }
const CALL_NAME_MAX = 60;

/** Keep only well-formed notes, trimmed to size. Anything else is dropped. */
function cleanCallNotes(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const n of list) {
    if (!n || typeof n !== "object") continue;
    const text = typeof n.text === "string" ? n.text.slice(0, CALL_NOTE_MAX) : "";
    const step = typeof n.step === "string" ? n.step.slice(0, 64) : "";
    if (!text.trim() || !step) continue;
    out.push({
      id: typeof n.id === "string" && n.id ? n.id.slice(0, 40) : "n" + out.length,
      step: step,
      text: text,
      by: typeof n.by === "string" ? n.by.slice(0, CALL_NAME_MAX) : "",
      at: typeof n.at === "string" ? n.at.slice(0, 40) : "",
      // notes saved before tasks existed are plain notes
      kind: kindOf(n.kind),
    });
  }
  return out;
}

export function callNotes(state) { return Array.isArray(state.callNotes) ? state.callNotes : []; }
export function callNotesOn(state, moduleId) { return callNotes(state).filter((n) => n.step === moduleId); }
export function hasCallNote(state, moduleId) { return callNotesOn(state, moduleId).length > 0; }

export function addCallNote(state, step, text, by, kind) {
  const t = String(text || "").trim();
  if (!t || !step) return null;
  if (!Array.isArray(state.callNotes)) state.callNotes = [];
  const note = {
    id: "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    step: String(step),
    text: t.slice(0, CALL_NOTE_MAX),
    by: String(by || "").trim().slice(0, CALL_NAME_MAX),
    at: new Date().toISOString(),
    kind: kindOf(kind),
  };
  state.callNotes.push(note);
  return note;
}

export function deleteCallNote(state, id) {
  state.callNotes = callNotes(state).filter((n) => n.id !== id);
}

/* ── persistence ──────────────────────────────────────── */

const KEY_PREFIX = "ss-kickoff:";

/**
 * One key per client PER DOCUMENT. The two modes ask overlapping
 * questions of the same slug, so a single key would have the discovery
 * call and the kickoff call silently overwriting each other — the same
 * client, the same browser, one of the two sessions gone.
 *
 * The kickoff keeps the original `ss-kickoff:<slug>` unchanged, which is
 * why no migration is needed: every session already saved on a laptop
 * still loads, byte for byte, from the key it was written to. Discovery
 * takes a new namespace nothing has ever written to.
 *
 * The two cannot collide. A slug is `[a-z0-9-]{1,40}` and so can never
 * contain a colon, which means `ss-kickoff:discovery` (the kickoff for a
 * client slugged "discovery") and `ss-kickoff:discovery:<slug>` are
 * always distinct strings.
 */
export function storageKey(clientSlug, mode) {
  const slug = clientSlug || "_template";
  return mode && mode !== DEFAULT_MODE
    ? KEY_PREFIX + mode + ":" + slug
    : KEY_PREFIX + slug;
}

export function save(state, clientSlug, mode) {
  try { localStorage.setItem(storageKey(clientSlug, mode), JSON.stringify(state)); return true; }
  catch (e) { return false; }
}

export function clear(clientSlug, mode) {
  try { localStorage.removeItem(storageKey(clientSlug, mode)); } catch (e) { /* ignore */ }
}

/* ── URL fragment codec ───────────────────────────────── */
//
// Fragments are never sent to a server, so typed content stays
// client-side even though the page is hosted publicly.

export function encode(state) {
  const json = JSON.stringify(state);
  return btoa(unescape(encodeURIComponent(json)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decode(str) {
  let s = String(str).replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return JSON.parse(decodeURIComponent(escape(atob(s))));
}

/**
 * Field-key renames orphan saved values: the old key stays in state,
 * invisible, and the new field renders blank. Every rename gets an entry
 * here, applied on load so localStorage and share links both heal.
 */
const RENAMES = [
  ["company", "email", "leadEmail"],   // b3: "where leads land" split from contact email
];

/**
 * Fields cut from a screen. Their values would otherwise sit invisibly in
 * state forever, riding every share link and every export.
 */
const REMOVED = [
  ["goals", "cadence"],      // b8: reporting cadence dropped
  ["goals", "scoreboard"],   // b8
  ["goals", "whoElse"],      // b8
  ["goals", "fireUs"],       // b8
];

/**
 * b9 replaced the marketing "channels" rowGroup with a pick grid. Old rows
 * carried {channel, spend, who, working}; fold each one into the new
 * per-channel keys so nothing typed on an earlier call disappears. Rows
 * whose name isn't in the built-in list land in the free-text "other" box
 * rather than being dropped on the floor.
 */
function migrateChannels(m) {
  if (!m || !Array.isArray(m.channels)) return;
  const rows = m.channels;
  delete m.channels;

  const verdict = { Working: "good", Mixed: "mixed", "Not working": "waste" };
  const picked = Array.isArray(m.chan) ? m.chan.slice() : [];
  const leftovers = [];

  for (const row of rows) {
    const name = String((row && row.channel) || "").trim();
    if (!name) continue;
    const id = resolveChannel(name);
    // Separated with a middot, never a comma: this text can end up in the
    // free-text channel box, and a comma there would split one channel
    // into several bogus ones.
    const detail = [
      row.spend ? "spend " + row.spend : "",
      row.who ? "run by " + row.who : "",
    ].filter(Boolean).join(" · ");

    if (id) {
      if (picked.indexOf(id) < 0) picked.push(id);
      if (row.working && verdict[row.working] && !m["rate_" + id]) m["rate_" + id] = verdict[row.working];
      if (detail && !m["note_" + id]) m["note_" + id] = detail;
    } else {
      // No tile will ever render for this one, so keep the name and
      // everything they told us — including the verdict, which has nowhere
      // else to live once the row is gone.
      const bits = [detail, row.working ? "was " + String(row.working).toLowerCase() : ""]
        .filter(Boolean).join(" · ");
      leftovers.push(bits ? name + " — " + bits : name);
    }
  }

  if (picked.length) m.chan = picked;
  if (leftovers.length) {
    const prior = String(m.otherChan || "").trim();
    m.otherChan = (prior ? prior + "\n" : "") + leftovers.join("\n");
  }
}

/**
 * Rating, volume and note for a channel that is no longer selected. Kept
 * during the session so an accidental deselect doesn't destroy a note,
 * dropped on load so they don't accumulate in the fragment forever.
 */
function pruneChannelDetail(m) {
  if (!m) return;
  const picked = new Set(Array.isArray(m.chan) ? m.chan : []);
  for (const key of Object.keys(m)) {
    const prefix = CHANNEL_KEY_PREFIXES.find((p) => key.indexOf(p) === 0);
    if (!prefix) continue;
    const id = key.slice(prefix.length);
    if (!picked.has(id)) delete m[key];
  }
}

/**
 * b14 and earlier stored taxonomy-only ticks under a bare service id.
 * Re-key them to the trade they were ticked under, using the snapshot
 * taken at tick-time, so nothing carries into another trade by accident.
 */
function migrateServiceScoping(m) {
  if (!m) return;
  // b15 and earlier held a single trade; companies commonly run two.
  if (typeof m.trade === "string") {
    if (m.trade && !Array.isArray(m.trades)) m.trades = [m.trade];
    if (m.trade) m._wasTrade = m.trade;
    delete m.trade;
  }
}

/**
 * Re-key taxonomy ticks made before ids were scoped to their trade.
 *
 * Every key hanging off a service id has to move together — the tick, its
 * snapshot, its priority, its dropped sub-services and its note. Migrating
 * only some is worse than migrating none: the service comes back having
 * quietly lost what was said about it.
 *
 * `fallbackTrade` covers sessions where the trade was never picked
 * explicitly and came from the sales handoff, so state has nothing to
 * re-key against. Only app.js knows that, hence the separate call.
 */
export function reconcileServiceScoping(state, fallbackTrade) {
  const m = state.m.services;
  if (!m || !Array.isArray(m.on) || !m.on.length) return;

  const trade = m._wasTrade || (Array.isArray(m.trades) && m.trades[0]) || fallbackTrade;
  delete m._wasTrade;
  if (!trade) return;

  const bare = m.on.filter((id) => id.indexOf(":") < 0);
  if (!bare.length) return;

  const move = (obj, from, to) => {
    if (obj && obj[from] !== undefined && obj[to] === undefined) {
      obj[to] = obj[from];
      delete obj[from];
    }
  };

  for (const id of bare) {
    const scoped = trade + ":" + id;
    move(m.snap, id, scoped);
    move(m.prio, id, scoped);
    move(m.subsOff, id, scoped);
    move(state.notes, "services:" + id, "services:" + scoped);
  }
  m.on = m.on.map((id) => (id.indexOf(":") < 0 ? trade + ":" + id : id));
}

/**
 * Sessions ranked on the old drag screens carry an order but no priorities,
 * and the build order now only shows what has one — so all that ranking
 * would read as empty. Derive priorities from the position, using the same
 * bands the old screen displayed: 1–5 high, 6–10 medium, the rest low.
 *
 * Only runs when nothing has been prioritised, so it can never overwrite a
 * decision made on the new screen.
 */
function migrateRankToPriority(state, key, order) {
  if (!Array.isArray(order) || !order.length) return;
  // A session that only ever dragged has no module slot at all, which is
  // exactly the session that most needs this — create it.
  const m = ensure(state, key);
  if (m.prio && Object.keys(m.prio).length) return;
  const prio = {};
  order.forEach((id, i) => { prio[id] = i < 5 ? "high" : i < 10 ? "med" : "low"; });
  if (Object.keys(prio).length) m.prio = prio;
}

/** Notes from deleted screens, folded into whatever survives them. */
function migrateRankNotes(state) {
  for (const [from, to] of [
    ["servicesRank", "services"],
    ["locationsRank", "locations"],
    ["constraints", "brand"],
  ]) {
    const key = from + ":" + PAGE;
    const note = state.notes[key];
    if (!note) continue;
    delete state.notes[key];
    const dest = to + ":" + PAGE;
    state.notes[dest] = state.notes[dest] ? state.notes[dest] + "\n" + note : note;
  }
}

/**
 * Access used to ask for an owner and a "how do we get it" per account.
 * Both came out. Anything already typed is folded into the page note
 * rather than dropped — it was said on a call, and a silent delete is
 * worse than a slightly untidy note.
 *
 * The account roster also shrank to eight, with the rest behind a picker,
 * so any account that already has a status has to be switched back on or
 * its answer would vanish from the screen.
 *
 * The key lists are frozen copies of the OLD shape on purpose. This
 * describes what used to be stored; it must not track later edits to the
 * module.
 */
const ACCESS_WAS_OPTIONAL = ["gbp", "dns", "calls", "reviews", "email"];
const ACCESS_OLD_LABELS = {
  gbp: "Google Business Profile", gads: "Google Ads", ga4: "Google Analytics",
  gsc: "Search Console", gtm: "Google Tag Manager", meta: "Meta",
  calls: "Call tracking", dns: "Domain / DNS", host: "Hosting / CMS",
  crm: "CRM", reviews: "Review platform", email: "Email / sending domain",
};
const ACCESS_OLD_KEYS = Object.keys(ACCESS_OLD_LABELS);

function migrateAccess(state) {
  if (state.mig.access) return;
  state.mig.access = true;

  const m = state.m.access;
  if (!m) return;

  // An account that already has an answer has to stay visible. This is a
  // ONE-SHOT repair, not a rule — hence the stamp above. Left to run on
  // every load it would fight the user: switch an optional account off
  // after answering it and the next reload would switch it back on.
  const extra = Array.isArray(m.extra) ? m.extra.slice() : [];
  for (const key of ACCESS_WAS_OPTIONAL) {
    if (m["status_" + key] && extra.indexOf(key) === -1) extra.push(key);
  }
  if (extra.length) m.extra = extra;

  const carried = [];
  const label = (key) => ACCESS_OLD_LABELS[key] || key;
  for (const key of ACCESS_OLD_KEYS) {
    const owner = m["owner_" + key];
    const how = m["how_" + key];
    const bits = [];
    if (typeof owner === "string" && owner.trim()) bits.push("owner " + owner.trim());
    if (typeof how === "string" && how.trim()) bits.push(how.trim());
    if (bits.length) carried.push(label(key) + ": " + bits.join(" — "));
    delete m["owner_" + key];
    delete m["how_" + key];
  }

  // custom rows lost the same two columns
  if (Array.isArray(m.custom)) {
    for (const row of m.custom) {
      if (!row || typeof row !== "object") continue;
      const bits = [];
      if (typeof row.owner === "string" && row.owner.trim()) bits.push("owner " + row.owner.trim());
      if (typeof row.how === "string" && row.how.trim()) bits.push(row.how.trim());
      if (bits.length) carried.push((row.account || "unnamed") + ": " + bits.join(" — "));
      delete row.owner;
      delete row.how;
    }
  }

  if (!carried.length) return;
  const key = "access:" + PAGE;
  const kept = "Access ownership noted on an earlier pass:\n" + carried.join("\n");
  state.notes[key] = state.notes[key] ? state.notes[key] + "\n\n" + kept : kept;
}

/**
 * The brand chips used to store their own labels; they store short codes
 * now. Without this a saved "Have vector" matches no chip and the answer
 * silently disappears.
 */
const CHIP_VALUES = {
  brand: {
    logoStatus: {
      "Have vector": "vector", "Have raster only": "raster",
      "Need one": "none", "Needs a redesign": "redesign",
    },
    photoStatus: {
      "Professional shoot": "pro", "Phone pics": "phone",
      "Stock only": "stock", "Nothing": "none",
    },
  },
};

function migrateChipValues(state) {
  for (const mod of Object.keys(CHIP_VALUES)) {
    const m = state.m[mod];
    if (!m) continue;
    for (const key of Object.keys(CHIP_VALUES[mod])) {
      const map = CHIP_VALUES[mod][key];
      if (typeof m[key] === "string" && map[m[key]]) m[key] = map[m[key]];
    }
  }
}

/**
 * Screens that have been deleted, and where their step should land. Falling
 * back to the first screen would silently throw someone back to the intro
 * when they reopen a saved session.
 */
export const REPLACED_BY = {
  constraints: "brand",
  servicesRank: "services",
  locationsRank: "locations",
};

/**
 * Billing used to be a toggle: off — which is how it started — meant the
 * billing contact was a different person. It is a two-value choice now
 * that defaults to the same person, so an untouched legacy session would
 * silently flip meaning and hide a billing contact somebody had filled in.
 *
 * Only the sessions that actually captured one are moved.
 */
function migrateBilling(state) {
  if (state.mig.billing) return;
  state.mig.billing = true;
  const m = state.m.company;
  if (!m || m.billingSame === "yes" || m.billingSame === "no") return;

  // Only write when there is something to preserve. Absent already reads
  // as "same as the point of contact", so stamping "yes" onto every
  // migrated session would invent an answer nobody gave — and ship it in
  // the export, in both documents, including the one that has never had a
  // billing question on it.
  if (m.billingSame === true) { m.billingSame = "yes"; return; }
  const captured = ["billingName", "billingEmail", "billingPhone"]
    .some((k) => typeof m[k] === "string" && m[k].trim());
  if (captured) m.billingSame = "no";
  else delete m.billingSame;
}

function migrate(state) {
  for (const [mod, from, to] of RENAMES) {
    const m = state.m[mod];
    if (!m || m[from] === undefined) continue;
    if (m[to] === undefined || m[to] === "") m[to] = m[from];
    delete m[from];
  }
  migrateServiceScoping(state.m.services);
  migrateBilling(state);
  migrateRankNotes(state);
  migrateChipValues(state);
  migrateAccess(state);
  if (REPLACED_BY[state.step]) state.step = REPLACED_BY[state.step];
  // Runs exactly once. Without the stamp, clearing every priority on the
  // new screen leaves an order behind that the next load reads as legacy
  // and rebuilds from — so the priorities someone deliberately cleared
  // come straight back.
  if (!state.mig.rank) {
    migrateRankToPriority(state, "services", state.order.services);
    migrateRankToPriority(state, "locations", state.order.locations);
    state.mig.rank = true;
  }
  migrateChannels(state.m.marketing);
  pruneChannelDetail(state.m.marketing);
  for (const [mod, key] of REMOVED) {
    const m = state.m[mod];
    if (m && m[key] !== undefined) delete m[key];
  }
  for (const mod of Object.keys(state.m)) {
    if (!Object.keys(state.m[mod]).length) delete state.m[mod];
  }
  return state;
}

/**
 * Accept a decoded object only if it is shaped like our state and
 * carries a version we understand. Anything else is discarded rather
 * than half-applied.
 */
export function validate(obj, mode) {
  if (!obj || typeof obj !== "object") return null;
  if (obj.v !== VERSION) return null;
  const want = isMode(mode) ? mode : DEFAULT_MODE;
  // A state with no `mode` predates the second document and is therefore a
  // kickoff. Anything that names a different document is refused outright
  // rather than half-applied — the same rule `v` already follows.
  const got = isMode(obj.mode) ? obj.mode : DEFAULT_MODE;
  if (got !== want) return null;
  const s = fresh(want);
  if (typeof obj.step === "string" && obj.step.length < 64) s.step = obj.step;
  if (obj.m && typeof obj.m === "object") s.m = obj.m;
  if (obj.order && typeof obj.order === "object") s.order = obj.order;
  if (Array.isArray(obj.skipped)) s.skipped = obj.skipped;
  if (obj.notes && typeof obj.notes === "object") s.notes = obj.notes;
  // Optional, so a session or link saved before the Notes panel existed
  // still loads as-is, with an empty list.
  s.callNotes = cleanCallNotes(obj.callNotes);
  if (obj.handoff && typeof obj.handoff === "object" && !Array.isArray(obj.handoff)) {
    s.handoff = obj.handoff;
  }
  // Explicitly reset rather than defaulting: a saved state with no `mig`
  // predates the stamp and DOES need migrating, so fresh()'s stamp must
  // not leak through and skip it.
  s.mig = obj.mig && typeof obj.mig === "object" ? obj.mig : {};
  return migrate(s);
}

/**
 * Load precedence: URL fragment (an explicitly shared session) beats
 * localStorage (this browser's own history).
 */
export function load(clientSlug, mode) {
  const want = isMode(mode) ? mode : DEFAULT_MODE;
  const hash = (location.hash || "").replace(/^#s=/, "");
  if (hash && hash !== location.hash) {
    try {
      const raw = decode(hash);
      const s = validate(raw, want);
      if (s) return { state: s, from: "link" };
      // A well-formed link for the OTHER document. Say so out loud — the
      // alternative is a link that looks like it simply didn't work.
      if (raw && isMode(raw.mode) && raw.mode !== want) {
        return { state: fresh(want), from: "wrong-mode", linkMode: raw.mode };
      }
    } catch (e) { /* fall through */ }
  }
  try {
    const stored = localStorage.getItem(storageKey(clientSlug, want));
    if (stored) {
      const s = validate(JSON.parse(stored), want);
      if (s) return { state: s, from: "storage" };
    }
  } catch (e) { /* fall through */ }
  return { state: fresh(want), from: "new" };
}
