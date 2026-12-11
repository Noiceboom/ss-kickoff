// ============================================================
// app.js — boot, client load, routing, and ALL event delegation
// ============================================================

import * as S from "./state.js";
import { esc, ICON, pageNote, sliderValue, sliderPos, snapNice, formatSlider } from "./ui.js";
import * as rank from "./rank.js";
import { registryFor } from "./modules/index.js";
import { toggleOffer } from "./modules/00-intro.js";
import { modeFromSearch, modeFromEntry, variant, DEFAULT_MODE, DISCOVERY } from "./modes.js";
import { importPayload } from "./import.js";
import { resolveTrade } from "./trades/index.js";
import * as places from "./places.js";
import * as assets from "./assets.js";
import { readTranscript, readExtract } from "./transcript.js";

/* ── constants ────────────────────────────────────────── */

// Bump on every deploy. Shown in the header so a stale browser cache is
// visible at a glance instead of looking like the change never shipped.
export { BUILD } from "./build.js";
import { BUILD } from "./build.js";

// Every data fetch is anchored HERE, not at the page. /discovery/ is a
// real page one directory down, so "clients/x.json" resolves under it and
// 404s — quietly, into the template fallback, so the doc still loads and
// simply has no client in it. import.meta.url is the one path that does
// not care where the page lives.
export const ROOT = new URL("../", import.meta.url).href;

const SLUG_RE = /^[a-z0-9-]{1,40}$/;
const FRAGMENT_LIMIT = 6000;      // practical URL ceiling before we refuse to share
const SAVE_DEBOUNCE = 400;
const MAX_STR = 4000;             // per-string cap when validating a decoded fragment

// Never enough on its own — the constrained inputs in module 11 are the
// real control — but it catches a secret typed into the wrong box.
const SECRET_RE = /(pass(word|wd|phrase)|api[_-]?key|apikey|secret|auth[_-]?token|bearer\s|\bpin\b|sk-[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{12,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY)/i;

/* ── runtime ──────────────────────────────────────────── */

const R = {
  client: null,
  state: null,
  slug: "template",
  mode: DEFAULT_MODE,
  transient: {},        // never persisted, never encoded
  saveTimer: null,
  warnedSecret: 0,
  mismatch: [],
  wrongMode: "",       // a share link built in the other document
};

// Which document we are. Chosen once, at boot, before anything renders —
// every reference below reads these bindings rather than the registry
// module directly, so there is one switch and not eleven.
let MODULES = registryFor(DEFAULT_MODE);
let byId = new Map(MODULES.map((m) => [m.id, m]));

function useMode(mode) {
  R.mode = mode;
  MODULES = registryFor(mode);
  byId = new Map(MODULES.map((m) => [m.id, m]));
  document.documentElement.setAttribute("data-mode", mode);
  // The browser tab is on the shared screen too, and it is the one piece
  // of chrome no amount of care inside the page controls.
  document.title = mode === DISCOVERY
    ? "Service Scalers — Discovery"
    : "Service Scalers — Kickoff Doc";
}

/** This screen's label, in the words this document uses for it. */
function navOf(m) { return variant(m, R.mode, "nav"); }

// A module with `embedIn` is drawn inside another screen rather than as a
// step of its own: it keeps its id, its state and its place in the
// registry (so exports, imports and the readout are unchanged), but it
// gets no pill, no number and no Back/Next stop. Asking for it lands on
// the screen that hosts it.
function steps() { return MODULES.filter((m) => !m.embedIn); }
function moduleAt(id) {
  const m = byId.get(id);
  if (m && m.embedIn && byId.has(m.embedIn)) return byId.get(m.embedIn);
  return m || MODULES[0];
}
/** Two-digit screen number, derived from position in the registry. */
function pad(i) { return (i < 10 ? "0" : "") + i; }
function indexOf(id) { const i = steps().findIndex((m) => m.id === id); return i < 0 ? 0 : i; }

function ctx(num) {
  return {
    num: num == null ? pad(indexOf(R.state.step)) : num,
    state: R.state,
    client: R.client,
    transient: R.transient,
    slug: R.slug,
    mode: R.mode,
    mismatch: R.mismatch,
    modules: MODULES,
  };
}

/* ── client load ──────────────────────────────────────── */

function slugFromUrl() {
  const raw = new URLSearchParams(location.search).get("c") || "";
  return SLUG_RE.test(raw) ? raw : "template";
}

function emptyClient(slug) {
  return {
    slug: slug,
    client: { name: "", market: "", website: "", trade: "" },
    source: { scrapedAt: "", from: "", method: "manual" },
    services: [],
    locations: [],
  };
}

/** Accept only the closed schema. Anything else is dropped, not trusted. */
function sanitizeClient(raw, slug) {
  const out = emptyClient(slug);
  if (!raw || typeof raw !== "object") return out;
  const c = raw.client || {};
  out.slug = typeof raw.slug === "string" ? raw.slug.slice(0, 40) : slug;
  out.client = {
    name: str(c.name), market: str(c.market), website: str(c.website), trade: str(c.trade),
  };
  const s = raw.source || {};
  out.source = { scrapedAt: str(s.scrapedAt), from: str(s.from), method: str(s.method) };
  out.services = arr(raw.services).map((x) => ({
    id: str(x && x.id), name: str(x && x.name),
    subs: arr(x && x.subs).map(str).filter(Boolean),
    hasPage: !!(x && x.hasPage),
    verify: x && x.verify ? str(x.verify) : null,
  })).filter((x) => x.id && x.name);
  out.locations = arr(raw.locations).map((x) => ({
    id: str(x && x.id), name: str(x && x.name), state: str(x && x.state),
    hasPage: !!(x && x.hasPage),
    verify: x && x.verify ? str(x.verify) : null,
  })).filter((x) => x.id && x.name);
  return out;
}

function str(v) { return typeof v === "string" ? v.slice(0, MAX_STR) : ""; }
function arr(v) { return Array.isArray(v) ? v : []; }

async function loadClient(slug) {
  try {
    const res = await fetch(ROOT + "clients/" + slug + ".json", { cache: "no-store" });
    if (!res.ok) throw new Error(res.status);
    return sanitizeClient(await res.json(), slug);
  } catch (e) {
    if (slug !== "template") {
      try {
        const res = await fetch(ROOT + "clients/template.json", { cache: "no-store" });
        if (res.ok) {
          // Borrow the template's SHAPE, never its identity. sanitizeClient
          // prefers the file's own slug, so without this every client that
          // has no scrape yet answers to "template" — same header, same
          // download filename, same slug in the export. A folder of them
          // would be mutually indistinguishable.
          const c = sanitizeClient(await res.json(), slug);
          c.slug = slug;
          return c;
        }
      } catch (e2) { /* fall through */ }
    }
    return emptyClient(slug);
  }
}

/* ── stale-JSON reconciliation ────────────────────────── */
//
// Ids in saved state that no longer exist in the client JSON are
// PRESERVED, never pruned — loading an older JSON must not destroy data.

function findMismatch() {
  const out = [];
  [["services", R.client.services], ["locations", R.client.locations]].forEach(([key, items]) => {
    const known = new Set(items.map((x) => x.id));
    const slot = R.state.m[key];
    if (!slot) return;
    (slot.added || []).forEach((a) => known.add(a.id));
    (slot.off || []).forEach((id) => { if (!known.has(id)) out.push(key + " · " + id); });
    Object.keys(slot.subsOff || {}).forEach((id) => { if (!known.has(id)) out.push(key + " · " + id); });
  });
  return out;
}

/* ── list plumbing shared with rank.js ────────────────── */

function itemsFor(key) {
  return key === "services" ? R.client.services : R.client.locations;
}

/* ── save ─────────────────────────────────────────────── */

function markSaved() {
  const el = document.getElementById("saved");
  if (!el) return;
  el.textContent = "Saved";
  el.classList.add("on");
  clearTimeout(markSaved._t);
  markSaved._t = setTimeout(() => el.classList.remove("on"), 1400);
}

function queueSave() {
  clearTimeout(R.saveTimer);
  R.saveTimer = setTimeout(flushSave, SAVE_DEBOUNCE);
}

function flushSave() {
  clearTimeout(R.saveTimer);
  R.saveTimer = null;
  if (S.save(R.state, R.slug, R.mode)) markSaved();
  // Typing never re-renders the screen, which would otherwise leave the
  // progress dots stale until you navigated. The pill strip is its own
  // container, so refreshing it here can't disturb a focused field.
  if (document.getElementById("pills")) renderPills();
}

window.addEventListener("beforeunload", flushSave);
document.addEventListener("visibilitychange", () => { if (document.hidden) flushSave(); });

/* ── render ───────────────────────────────────────────── */

const DEFAULT_PROMPT = "Anything they said on this screen worth keeping.";

/**
 * b88: no screen has its own note box any more — the Notes button does
 * that job. Notes typed into the old boxes stay in the readout and export.
 */
function takesNote(m) { return false; }

function noteFor(m) {
  return pageNote(m.id, navOf(m), S.getPageNote(R.state, m.id),
    variant(m, R.mode, "notePrompt") || DEFAULT_PROMPT);
}

function statusOf(m) {
  if (m.skippable && S.isSkipped(R.state, m.id)) return "skipped";
  let st = "empty";
  try { st = m.status ? m.status(ctx()) : "empty"; } catch (e) { st = "empty"; }
  return S.statusWithNote(R.state, m.id, st);
}

function renderPills() {
  const cur = R.state.step;
  const el = document.getElementById("pills");
  el.innerHTML = steps().map((m, i) => {
    const st = statusOf(m);
    return '<button class="pill' + (m.id === cur ? " on" : "") + '" data-st="' + st +
      '" data-go="' + esc(m.id) + '"><b>' + (i < 10 ? "0" : "") + i + "</b>" +
      esc(navOf(m)) + '<span class="dot"></span></button>';
  }).join("");

  // How far through the call: the page you're on against the last page you
  // walk the client through (Next steps; the readout after it is ours).
  const list = steps();
  let end = list.findIndex((m) => m.id === "nextsteps");
  if (end < 0) end = Math.max(1, list.length - 2);
  const at = Math.min(end, Math.max(0, list.findIndex((m) => m.id === cur)));
  const pct = Math.round((at / end) * 100);
  const left = end - at;
  document.getElementById("pfill").style.width = pct + "%";
  document.getElementById("ppct").textContent = pct + "%";
  const prog = document.querySelector(".prog");
  if (prog) prog.title = left ? left + (left === 1 ? " page" : " pages") + " to go" : "Last page";

  // Bring the current page into view inside the list only. scrollIntoView
  // also scrolls the window, which fought the page's own scroll.
  const active = el.querySelector(".pill.on");
  if (active) {
    const across = el.scrollWidth > el.clientWidth;
    if (across) {
      const l = active.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft;
      if (l < el.scrollLeft || l + active.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollLeft = l - 16;
    } else {
      const t = active.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      if (t < el.scrollTop || t + active.offsetHeight > el.scrollTop + el.clientHeight) el.scrollTop = t - 16;
    }
  }
}

/** The sticky page list sits under the header, whatever height it wraps to. */
function measureHeader() {
  const h = document.querySelector("header");
  if (h) document.documentElement.style.setProperty("--headh", h.offsetHeight + "px");
}
window.addEventListener("resize", measureHeader);

function renderHeader() {
  const c = R.client.client;
  const name = c.name || (R.mode === DISCOVERY ? "New discovery call" : "New kickoff");
  const sub = [
    R.mode === DISCOVERY ? "Discovery" : "Kickoff",
    c.market,
    R.client.slug,
  ].filter(Boolean).join(" · ") + " · " + BUILD;
  document.getElementById("clientName").textContent = name;
  document.getElementById("clientSub").textContent = sub;
  measureHeader();
}

/** Capture focus so a re-render doesn't drop the caret. */
function captureFocus() {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const keyAttr = ["data-f", "data-row", "data-note"].find((a) => el.hasAttribute && el.hasAttribute(a));
  if (!keyAttr) return null;
  return {
    attr: keyAttr,
    val: el.getAttribute(keyAttr),
    start: el.selectionStart,
    end: el.selectionEnd,
  };
}

function restoreFocus(f) {
  if (!f) return;
  const el = document.querySelector("[" + f.attr + '="' + f.val.replace(/["\\]/g, "\\$&") + '"]');
  if (!el) return;
  el.focus();
  try { if (f.start != null) el.setSelectionRange(f.start, f.end); } catch (e) { /* non-text input */ }
}

function render() {
  const f = captureFocus();
  const m = moduleAt(R.state.step);
  // a session saved on a screen that is now embedded reopens on its host
  R.state.step = m.id;
  const i = indexOf(m.id);
  const skipped = !!(m.skippable && S.isSkipped(R.state, m.id));
  const mount = document.getElementById("mount");

  let body = "";
  try {
    body = m.render(ctx()) || "";
  } catch (e) {
    body = '<div class="card"><h3>This screen failed to render</h3><p class="lede">' +
      esc(String(e && e.message ? e.message : e)) + "</p></div>";
    if (window.console) console.error("[module:" + m.id + "]", e);
  }

  // Screens embedded in this one, each with its own note, under the host.
  // A host that wants them somewhere else (the readout) draws them itself.
  const guests = m.placesGuests ? "" : MODULES.filter((g) => g.embedIn === m.id).map((g) => {
    try {
      return '<div class="embedded">' + g.render({ ...ctx(), embedded: true }) +
        (takesNote(g) ? noteFor(g) : "") + "</div>";
    } catch (e) {
      if (window.console) console.error("[module:" + g.id + "]", e);
      return "";
    }
  }).join("");

  mount.className = "section" + (skipped ? " skipped" : "");
  mount.innerHTML =
    banner() +
    '<div class="body">' + body + "</div>" +
    (takesNote(m) ? noteFor(m) : "") +
    guests +
    navFor(i);

  renderPills();
  renderHeader();
  renderNotes();
  document.querySelectorAll("[data-slrange]").forEach(paintTrack);
  document.querySelectorAll("[data-filter]").forEach((el) => { if (el.value) applyFilter(el); });
  refreshPreviews();
  refreshDerived();
  restoreFocus(f);
}

function banner() {
  return wrongModeBanner() + mismatchBanner();
}

/**
 * The two documents encode into the same `#s=` fragment, so a discovery
 * link with `?mode=discovery` stripped off decodes cleanly and means
 * nothing here. state.js refuses it; this is the part that says so, since
 * a silently empty screen reads as "the link is broken".
 */
/**
 * Where a document lives, carrying the client and the fragment across.
 *
 * Built from ROOT and never from location.pathname. Each document now has
 * its own page, and /discovery/ declares its mode in how it loads the app
 * — so a "open it as the kickoff" link built from the current path points
 * back at /discovery/, loads as discovery again, and shows the same
 * banner. A dead end that looks like a broken link.
 */
function docUrl(mode) {
  const base = ROOT + (mode === DISCOVERY ? "discovery/" : "");
  return base + "?c=" + encodeURIComponent(R.slug) + location.hash;
}

function wrongModeBanner() {
  if (!R.wrongMode) return "";
  const other = R.wrongMode === DISCOVERY ? "discovery call" : "kickoff";
  return (
    '<div class="warn">' + ICON.warn + "<div><strong>That link is from the " + esc(other) +
    "</strong><br>It decoded fine, but it was captured in the other document, so nothing was " +
    "loaded rather than half of it. " +
    '<a href="' + esc(docUrl(R.wrongMode)) + '">Open it as the ' + esc(other) + "</a>.</div></div>"
  );
}

function mismatchBanner() {
  if (!R.mismatch.length) return "";
  return (
    '<div class="warn">' + ICON.warn + "<div><strong>Client data changed since this session was saved</strong><br>" +
    "These saved references no longer match the client file, so they may not show up: " +
    esc(R.mismatch.slice(0, 8).join(", ")) +
    (R.mismatch.length > 8 ? " and " + (R.mismatch.length - 8) + " more" : "") +
    ". Nothing was deleted.</div></div>"
  );
}

function navFor(i) {
  const list = steps();
  const prev = i > 0 ? list[i - 1] : null;
  const next = i < list.length - 1 ? list[i + 1] : null;
  let h = '<div class="navrow">';
  if (prev) h += '<button class="btn ghost" data-go="' + esc(prev.id) + '">Back</button>';
  if (next) h += '<button class="btn" data-go="' + esc(next.id) + '">' + esc(navOf(next)) + " " + ICON.next + "</button>";
  return h + "</div>";
}

function goto(id) {
  if (!byId.has(id)) return;
  flushSave();
  R.state.step = moduleAt(id).id;
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
  queueSave();
}

/* ── notes panel ─────────────────────────────────────── */
//
// The floating Notes button: quick notes during the call, tagged with the
// screen they were written on. The notes themselves are kickoff state
// (state.callNotes), so they autosave, ride the share link and export like
// every other answer. Only the typer's name lives in its own key — a
// per-browser convenience, not content.
//
// Only the kickoff page carries the markup; on the discovery page every
// one of these is a no-op.

const NT_NAME_KEY = "ss-kickoff:notes-name";
const NT = { filter: "all", kind: "note" };
const NT_KINDS = { note: "Note", "task-us": "Task for us", "task-client": "Task for client" };
const NT_ADD = { note: "Add note", "task-us": "Add task", "task-client": "Add task" };

function ntEl(id) { return document.getElementById(id); }
function ntIsOpen() { const p = ntEl("nt-panel"); return !!(p && !p.hidden); }

function ntLabel(step) {
  const m = byId.get(step);
  return m ? navOf(m) : step;
}

function ntStamp(n) {
  let when = "";
  if (n.at) {
    const d = new Date(n.at);
    when = isNaN(d) ? n.at
      : d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  }
  return [n.by, when].filter(Boolean).join(" \u00b7 ");
}

function ntShown() {
  const all = S.callNotes(R.state);
  return NT.filter === "here" ? all.filter((n) => n.step === R.state.step) : all;
}

/** Repaint the count, the "On <screen>" line and the list. Never the inputs. */
function renderNotes() {
  const panel = ntEl("nt-panel");
  if (!panel) return;
  const all = S.callNotes(R.state);
  const count = ntEl("nt-count");
  count.textContent = String(all.length);
  count.hidden = !all.length;
  ntEl("nt-ctx").textContent = "On " + ntLabel(R.state.step);
  panel.querySelectorAll("[data-ntf]").forEach((b) => {
    const on = b.getAttribute("data-ntf") === NT.filter;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
  });
  panel.querySelectorAll("[data-ntk]").forEach((b) => {
    const on = b.getAttribute("data-ntk") === NT.kind;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
  });
  const addBtn = ntEl("nt-add");
  if (addBtn) addBtn.textContent = NT_ADD[NT.kind] || "Add note";
  // newest first on screen; Copy puts them oldest first
  const list = ntShown().slice().reverse();
  ntEl("nt-list").innerHTML = list.length
    ? list.map((n) => {
        const st = ntStamp(n);
        // Jumps go through the existing data-go route. The fragment holds
        // the share link, so an href="#screen" would wipe the session.
        const tag = byId.has(n.step)
          ? '<button type="button" class="nt-pg" data-go="' + esc(n.step) + '" title="Go to this screen">' +
              esc(ntLabel(n.step)) + "</button>"
          : '<span class="nt-pg">' + esc(ntLabel(n.step)) + "</span>";
        const kind = NT_KINDS[n.kind] ? n.kind : "note";
        // "k-" prefixed: the stylesheet already has a .note class of its own
        return '<li class="k-' + esc(kind) + '"><div class="nt-top"><span class="nt-tags">' + tag +
          '<span class="nt-k k-' + esc(kind) + '">' + esc(NT_KINDS[kind]) + "</span></span>" +
          (st ? '<span class="nt-meta">' + esc(st) + "</span>" : "") + "</div>" +
          "<p>" + esc(n.text) + "</p>" +
          '<button type="button" class="nt-del" data-nt-del="' + esc(n.id) + '">Delete</button></li>';
      }).join("")
    : '<li class="nt-empty">' + (NT.filter === "here" ? "No notes on this screen yet." : "No notes yet.") + "</li>";
}

function ntOpen(open) {
  const panel = ntEl("nt-panel");
  const fab = ntEl("nt-fab");
  if (!panel || !fab) return;
  panel.hidden = !open;
  fab.setAttribute("aria-expanded", String(open));
  if (open) { renderNotes(); ntEl("nt-text").focus(); }
  else fab.focus();
}

function ntAdd() {
  const box = ntEl("nt-text");
  const nameEl = ntEl("nt-name");
  if (!box) return;
  const text = box.value.trim();
  if (!text) { box.focus(); return; }
  // Same guard as every other field: this doc never stores credentials.
  if (guardSecret(text)) { box.value = ""; box.focus(); return; }
  const name = guardSecret(nameEl.value) ? "" : nameEl.value;
  S.addCallNote(R.state, R.state.step, text, name, NT.kind);
  box.value = "";
  // Next steps lists client tasks as homework: redraw it if it's open.
  if (R.state.step === "nextsteps") render();
  renderNotes();
  renderPills();       // a noted screen counts as captured
  queueSave();
  box.focus();
}

function ntDelete(id) {
  if (!window.confirm("Delete this note?")) return;
  S.deleteCallNote(R.state, id);
  if (R.state.step === "nextsteps") render();
  renderNotes();
  renderPills();
  queueSave();
}

function ntCopy() {
  const shown = ntShown();
  if (!shown.length) { toast("No notes to copy"); return; }
  const c = R.client.client || {};
  const name = c.name || S.getField(R.state, "company", "businessName", "") || R.slug || "Client";
  const text = name + " \u00b7 Kickoff notes\n\n" +
    shown.map((n) => {
      const st = ntStamp(n);
      return "[" + ntLabel(n.step) + " \u00b7 " + (NT_KINDS[n.kind] || "Note") + "]" + (st ? " " + st : "") + "\n" + n.text;
    }).join("\n\n") + "\n";
  copy(text, "Notes copied — internal, not for the client");
}

/* ── toast ────────────────────────────────────────────── */

let toastTimer = null;
export function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), 2400);
}
window.ssToast = toast;

/* ── sliders ──────────────────────────────────────────── */
//
// Sliders write through the same no-re-render path as every other field.
// The two halves (track and typed readout) are kept in step by touching
// each other's DOM directly — replacing the markup mid-drag would drop
// the drag, and mid-type would drop the caret.

function scaleOf(range) {
  const parts = (range.getAttribute("data-scale") || "").split("|");
  return { min: +parts[0] || 0, max: +parts[1] || 100, curve: +parts[2] || 1, mode: parts[3] || "count" };
}

function paintTrack(range) {
  // WebKit can't fill a range track natively; the gradient stop is driven
  // from a custom property instead.
  const pct = (range.value / (range.max || 1000)) * 100;
  range.style.setProperty("--fill", pct + "%");
}

/** Mark a slider answered, so an untouched one never reads as a real number. */
function setSliderSet(name, isSet) {
  const wrap = document.querySelector('[data-slwrap="' + cssAttr(name) + '"]');
  if (wrap) wrap.classList.toggle("unset", !isSet);
}

function cssAttr(v) { return String(v).replace(/["\\]/g, "\\$&"); }

function onSliderDrag(range) {
  const name = range.getAttribute("data-slrange");
  const [mod, key] = name.split("|");
  const sc = scaleOf(range);
  const val = snapNice(sliderValue(+range.value, sc.min, sc.max, sc.curve), sc.mode);

  S.setField(R.state, mod, key, String(val));
  paintTrack(range);
  setSliderSet(name, true);

  const num = document.querySelector('[data-slnum="' + cssAttr(name) + '"]');
  if (num && document.activeElement !== num) num.value = formatSlider(val, sc.mode, sc.max);

  refreshDerived();
  queueSave();
}

/** Someone typed an exact figure — move the track to match. */
function onSliderType(num) {
  const name = num.getAttribute("data-slnum");
  const range = document.querySelector('[data-slrange="' + cssAttr(name) + '"]');
  if (!range) return;
  const sc = scaleOf(range);
  const raw = String(num.value).replace(/[^0-9.\-]/g, "");
  const has = raw !== "";
  if (has) {
    const clamped = Math.min(sc.max, Math.max(sc.min, Number(raw) || 0));
    range.value = sliderPos(clamped, sc.min, sc.max, sc.curve);
  }
  paintTrack(range);
  setSliderSet(name, has);
  refreshDerived();
}

/**
 * Recompute any live comparison lines the current screen declares.
 * Optional per module — most don't have one.
 */
function refreshDerived() {
  const m = moduleAt(R.state.step);
  if (!m || typeof m.derive !== "function") return;
  let out;
  try { out = m.derive(ctx()) || {}; } catch (e) { out = {}; }
  // Clear every line the module no longer produces. Leaving the last
  // computed value on screen after an input is cleared shows stale maths
  // that reads exactly like current maths.
  document.querySelectorAll("[data-derived]").forEach((el) => {
    // Never rebuild the box someone is typing in — it would drop the caret.
    if (el.contains(document.activeElement)) return;
    const k = el.getAttribute("data-derived");
    el.innerHTML = Object.prototype.hasOwnProperty.call(out, k) ? out[k] : "";
  });
}

/**
 * Live filter over a pick grid. Purely visual and never persisted, so it
 * hides nodes directly rather than re-rendering — typing in a search box
 * that rebuilds the DOM every keystroke loses the caret immediately.
 */
function applyFilter(input) {
  const q = String(input.value || "").trim().toLowerCase();

  // Selecting a result re-renders the grid. Without stashing the query
  // the box empties and all 34 tiles reappear, losing your place in the
  // list you were working through.
  const name = input.getAttribute("data-filter") || "";
  const mod = name.split("|")[0];
  if (mod) {
    if (!R.transient[mod]) R.transient[mod] = {};
    R.transient[mod].filter = input.value;
  }

  const scope = input.closest(".card") || document;

  scope.querySelectorAll("[data-filter-item]").forEach((el) => {
    const hay = (el.getAttribute("data-filter-text") || "").toLowerCase();
    el.classList.toggle("hide", q !== "" && hay.indexOf(q) < 0);
  });

  // a category heading with nothing left under it is noise
  scope.querySelectorAll("[data-filter-cat]").forEach((cat) => {
    const grid = cat.nextElementSibling;
    const any = grid && grid.querySelector("[data-filter-item]:not(.hide)");
    cat.classList.toggle("hide", !any);
    if (grid) grid.classList.toggle("hide", !any);
  });
}

/* ── input events — write only, NEVER re-render ───────── */

/**
 * Blocks anything that looks like a credential, every time. The throttle
 * only limits how often we toast — it must never stop the block, or the
 * guard would disarm itself after the first catch.
 */
function guardSecret(value) {
  if (!SECRET_RE.test(String(value))) return false;
  const now = Date.now();
  if (now - R.warnedSecret > 3000) {
    R.warnedSecret = now;
    toast("Not here — this doc never stores credentials");
  }
  return true;
}

document.addEventListener("input", (e) => {
  const el = e.target;
  if (!el || !el.getAttribute) return;

  // Notes panel. The note text is only read on "Add note"; the name is a
  // per-browser convenience, remembered on its own key.
  if (el.id === "nt-text") { if (guardSecret(el.value)) el.value = ""; return; }
  if (el.id === "nt-name") {
    if (guardSecret(el.value)) el.value = "";
    try { localStorage.setItem(NT_NAME_KEY, el.value); } catch (err) { /* private window */ }
    return;
  }

  if (el.getAttribute("data-slrange") && !el.getAttribute("data-scale-field")) { onSliderDrag(el); return; }

  const sc = el.getAttribute("data-scale-field");
  if (sc) {
    const [mod, key] = sc.split("|");
    S.setField(R.state, mod, key, el.value);
    const wrap = el.closest(".sc");
    if (wrap) {
      wrap.classList.remove("unset");
      const out = wrap.querySelector(".scval");
      if (out) out.textContent = scaleWord(el, wrap);
    }
    queueSave();
    return;
  }

  const f = el.getAttribute("data-f");
  if (f) {
    const [mod, key] = f.split("|");
    if (guardSecret(el.value)) { el.value = ""; S.setField(R.state, mod, key, ""); return; }
    // A module can settle its own state before a typed value lands.
    const owner = byId.get(mod);
    if (owner && typeof owner.beforeField === "function") owner.beforeField(ctx(), key);
    if (el.getAttribute("data-slnum")) {
      // Store the parsed number, not whatever was typed — "$180k" and
      // "180,000" must not reach the exports as literal strings, and a
      // value outside the scale must not leave the track pinned silently.
      const range = document.querySelector('[data-slrange="' + cssAttr(el.getAttribute("data-slnum")) + '"]');
      const raw = String(el.value).replace(/[^0-9.\-]/g, "");
      if (raw === "" || !isFinite(Number(raw))) {
        S.setField(R.state, mod, key, "");
      } else {
        const sc = range ? scaleOf(range) : { min: 0, max: Infinity };
        S.setField(R.state, mod, key, String(Math.min(sc.max, Math.max(sc.min, Number(raw)))));
      }
      onSliderType(el);
    } else {
      S.setField(R.state, mod, key, el.value);
    }
    // Typing a base city offers matches, debounced so it isn't searching
    // 7,000 places on every keystroke.
    if (f === "locations|base") {
      clearTimeout(R.baseTimer);
      R.baseTimer = setTimeout(suggestBase, 300);
    }
    refreshDerived();
    queueSave();
    return;
  }

  const rowAttr = el.getAttribute("data-row");
  if (rowAttr) {
    const [mod, key, idx, col] = rowAttr.split("|");
    const blocked = guardSecret(el.value);
    if (blocked) el.value = "";
    const rows = S.getRows(R.state, mod, key).slice();
    const i = Number(idx);
    while (rows.length <= i) rows.push({});
    rows[i] = { ...rows[i], [col]: blocked ? "" : el.value };
    S.ensure(R.state, mod)[key] = rows;
    queueSave();
    return;
  }

  if (el.getAttribute("data-filter") !== null) { applyFilter(el); return; }

  const note = el.getAttribute("data-note");
  if (note) {
    if (guardSecret(el.value)) { el.value = ""; return; }
    const bar = note.indexOf(":");
    S.setNote(R.state, note.slice(0, bar), note.slice(bar + 1), el.value);
    // Toggle the "captured" styling in place. A class change on an
    // ancestor is safe mid-typing; re-rendering the screen would not be.
    const box = el.closest(".pagenote");
    if (box) box.classList.toggle("has", !!el.value.trim());
    queueSave();
  }
});

// Tidy a typed readout on blur — never while typing, which would fight
// the caret as commas appear.
document.addEventListener("blur", (e) => {
  const el = e.target;
  if (!el || !el.getAttribute || !el.getAttribute("data-slnum")) return;
  const name = el.getAttribute("data-slnum");
  const [mod, key] = name.split("|");
  const range = document.querySelector('[data-slrange="' + cssAttr(name) + '"]');
  if (!range) return;
  const stored = S.getField(R.state, mod, key, "");
  const sc = scaleOf(range);
  el.value = stored === "" ? "" : formatSlider(Number(stored), sc.mode, sc.max);
}, true);

// selects fire change, not input
document.addEventListener("change", (e) => {
  const el = e.target;
  if (el && el.getAttribute && el.getAttribute("data-putfile")) { putFile(el); return; }
  if (el && el.getAttribute && el.getAttribute("data-loadjson")) { loadDiscovery(el); return; }
  if (!el || el.tagName !== "SELECT") return;
  if (el.getAttribute("data-f") || el.getAttribute("data-row")) {
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
});

/* ── click events — discrete actions, these DO re-render ─ */

document.addEventListener("click", (e) => {
  const t = e.target;
  if (!t || !t.closest) return;
  let el;

  if ((el = t.closest("[data-go]"))) { goto(el.getAttribute("data-go")); return; }

  // Notes panel
  if ((el = t.closest("[data-nt-toggle]"))) { ntOpen(!ntIsOpen()); return; }
  if ((el = t.closest("[data-nt-close]"))) { ntOpen(false); return; }
  if ((el = t.closest("[data-nt-add]"))) { ntAdd(); return; }
  if ((el = t.closest("[data-nt-del]"))) { ntDelete(el.getAttribute("data-nt-del")); return; }
  if ((el = t.closest("[data-nt-copy]"))) { ntCopy(); return; }
  if ((el = t.closest("[data-ntf]"))) { NT.filter = el.getAttribute("data-ntf"); renderNotes(); return; }
  if ((el = t.closest("[data-ntk]"))) {
    NT.kind = NT_KINDS[el.getAttribute("data-ntk")] ? el.getAttribute("data-ntk") : "note";
    renderNotes();
    const box = ntEl("nt-text"); if (box) box.focus();
    return;
  }

  if ((el = t.closest("[data-getfile]"))) {
    const [, key] = el.getAttribute("data-getfile").split("|");
    assets.download(assetScope(), key).then((ok) => { if (!ok) toast("That file isn't on this machine"); });
    return;
  }

  if ((el = t.closest("[data-delfile]"))) { dropFile(el.getAttribute("data-delfile")); return; }

  if ((el = t.closest("[data-skip]"))) {
    S.toggleSkip(R.state, el.getAttribute("data-skip"));
    render(); queueSave(); return;
  }

  if ((el = t.closest("[data-useprop]"))) {
    useProposal(el.getAttribute("data-useprop"));
    return;
  }

  if ((el = t.closest("[data-quote]"))) {
    const id = el.getAttribute("data-quote");
    const cur = S.getField(R.state, "transcript", "approved", []);
    const list = Array.isArray(cur) ? cur.slice() : [];
    const i = list.indexOf(id);
    if (i > -1) list.splice(i, 1); else list.push(id);
    S.setField(R.state, "transcript", "approved", list.length ? list : "");
    render(); queueSave(); return;
  }

  if ((el = t.closest("[data-copy]"))) {
    copy(el.getAttribute("data-copy"), "Copied");
    return;
  }

  // A link inside a clickable card (an email on a team card) is just a link.
  if (!t.closest("a[href]") && (el = t.closest("[data-chip]"))) {
    const [mod, key, val] = el.getAttribute("data-chip").split("|");
    if (mod === "services" && key === "trades") {
      // Seed from what's on screen, not from what's stored: the first
      // trade is usually inferred from the sales handoff and has never
      // been written down, so starting from state would silently drop it
      // the moment a second trade was added.
      const svcMod = moduleAt("services");
      const list = (svcMod.trades ? svcMod.trades(ctx()) : []).slice();
      const at = list.indexOf(val);
      if (at > -1) list.splice(at, 1);
      else list.push(val);
      S.ensure(R.state, "services").trades = list;
      render(); queueSave(); return;
    }
    if (mod === "services" && key.indexOf("prio_") === 0) {
      const pid = key.slice(5);
      const svc = moduleAt("services");
      S.setPriority(R.state, svc.idsFor ? svc.idsFor(ctx(), pid) : [pid], val);
      render(); queueSave(); return;
    }
    // A choice can invalidate other answers. Hiding them is not enough —
    // they stay in state and still reach the export.
    const owner = byId.get(mod);
    const clears = owner && owner.clears && owner.clears[key];
    if (clears && clears[val] && S.getField(R.state, mod, key) !== val) {
      for (const k of clears[val]) S.setField(R.state, mod, k, "");
    }

    const multi = el.getAttribute("data-multi") === "1";
    if (multi) {
      const cur = S.getField(R.state, mod, key, []);
      const list = Array.isArray(cur) ? cur.slice() : [];
      const i = list.indexOf(val);
      if (i > -1) list.splice(i, 1); else list.push(val);
      S.setField(R.state, mod, key, list.length ? list : "");
    } else {
      S.setField(R.state, mod, key, S.getField(R.state, mod, key) === val ? "" : val);
    }
    render(); queueSave(); return;
  }

  // b88: a service on the intro's "What we're providing" cards
  if ((el = t.closest("[data-offer]"))) {
    const [what, key] = el.getAttribute("data-offer").split("|");
    toggleOffer(R.state, what, key);
    render(); queueSave(); return;
  }

  // b105: a module-owned button (e.g. the Ads schedule presets)
  if ((el = t.closest("[data-act]"))) {
    const [mod, arg] = el.getAttribute("data-act").split("|");
    const owner = byId.get(mod);
    if (owner && owner.act) { owner.act(R.state, arg); render(); queueSave(); }
    return;
  }

  if ((el = t.closest("[data-toggle]"))) {
    const [mod, key] = el.getAttribute("data-toggle").split("|");
    S.setField(R.state, mod, key, S.getField(R.state, mod, key, false) ? "" : true);
    render(); queueSave(); return;
  }

  if ((el = t.closest("[data-status]"))) {
    const [mod, key, val] = el.getAttribute("data-status").split("|");
    S.setField(R.state, mod, key, S.getField(R.state, mod, key) === val ? "" : val);
    render(); queueSave(); return;
  }

  if ((el = t.closest("[data-addrow]"))) {
    const [mod, key] = el.getAttribute("data-addrow").split("|");
    const rows = S.getRows(R.state, mod, key).slice();
    rows.push({});
    S.ensure(R.state, mod)[key] = rows;
    render(); queueSave(); return;
  }

  // Several answers back to empty at once, e.g. overrides returning to
  // whatever another screen says.
  if ((el = t.closest("[data-clear]"))) {
    const [mod, keys] = el.getAttribute("data-clear").split("|");
    for (const k of keys.split(",")) S.setField(R.state, mod, k, "");
    render(); queueSave(); return;
  }

  // A module's default rows, copied in only when there are none — so a
  // stray click can never overwrite rows someone has already edited.
  if ((el = t.closest("[data-seedrows]"))) {
    // "mod|key|add" also appends an empty row, for an "add one" button
    // that starts from the seeded list rather than replacing it.
    const [mod, key, add] = el.getAttribute("data-seedrows").split("|");
    const owner = byId.get(mod);
    const seed = owner && owner.seeds && owner.seeds[key];
    const rows = typeof seed === "function" ? seed(ctx()) : seed;
    if (rows && !S.getRows(R.state, mod, key).length) {
      const next = rows.map((r) => ({ ...r }));
      if (add) next.push({});
      S.ensure(R.state, mod)[key] = next;
    }
    render(); queueSave(); return;
  }

  if ((el = t.closest("[data-delrow]"))) {
    const [mod, key, idx] = el.getAttribute("data-delrow").split("|");
    const rows = S.getRows(R.state, mod, key).slice();
    rows.splice(Number(idx), 1);
    if (rows.length) S.ensure(R.state, mod)[key] = rows;
    else if (R.state.m[mod]) delete R.state.m[mod][key];
    render(); queueSave(); return;
  }

  if ((el = t.closest("[data-tab]"))) {
    const [mod, name] = el.getAttribute("data-tab").split("|");
    if (!R.transient[mod]) R.transient[mod] = {};
    R.transient[mod].tab = name;
    render(); return;
  }

  // ── list grids ──
  if ((el = t.closest("[data-svc]"))) {
    const [id, tradeOnly] = el.getAttribute("data-svc").split("|");
    const mod = moduleAt("services");
    const meta = mod.serviceMeta ? mod.serviceMeta(ctx(), id) : null;
    const ids = mod.idsFor ? mod.idsFor(ctx(), id) : [id];
    S.toggleService(R.state, ids, tradeOnly === "1", meta);
    render(); queueSave(); return;
  }

  if ((el = t.closest("[data-loc]"))) {
    const [id, isRadius] = el.getAttribute("data-loc").split("|");
    S.toggleLocation(R.state, id, isRadius === "1");
    render(); queueSave(); return;
  }

  if ((el = t.closest("[data-locprio]"))) {
    const [id, val] = el.getAttribute("data-locprio").split("|");
    S.setLocationPriority(R.state, id, val);
    render(); queueSave(); return;
  }

  if ((el = t.closest("[data-barplace]"))) {
    const id = el.getAttribute("data-barplace");
    const hit = (R.transient.locations && R.transient.locations.nearby || []).find((p) => p.id === id);
    if (hit) S.addLocations(R.state, [{ id: hit.id, name: hit.name, state: hit.state, pop: hit.pop, miles: hit.miles }]);
    S.toggleExcluded(R.state, id);
    render(); queueSave(); return;
  }

  if ((el = t.closest("[data-addplace]"))) {
    const id = el.getAttribute("data-addplace");
    const hit = (R.transient.locations && R.transient.locations.nearby || []).find((p) => p.id === id);
    if (hit) S.addLocations(R.state, [{ id: hit.id, name: hit.name, state: hit.state, pop: hit.pop, miles: hit.miles }]);
    render(); queueSave(); return;
  }

  if ((el = t.closest("[data-addall]"))) {
    const how = el.getAttribute("data-addall");
    const t2 = R.transient.locations || {};
    // Candidates only — filtering by id would re-add cities the scrape
    // already covers under a different id and pick them as "the biggest".
    const chosen = new Set(S.locationUniverse(R.state, R.client, t2.nearby || []).map((x) => x.id));
    let pool = S.radiusCandidates(R.state, R.client, t2.nearby || [])
      .filter((p) => !chosen.has(p.id));
    if (how === "15") pool = pool.slice().sort((a, b) => b.pop - a.pop).slice(0, 15);
    else if (how === "near") pool = pool.slice(0, 10);
    S.addLocations(R.state, pool.map((p) => ({ id: p.id, name: p.name, state: p.state, pop: p.pop, miles: p.miles })));
    render(); queueSave(); toast("Added " + pool.length + " cities"); return;
  }

  if ((el = t.closest("[data-radius]"))) {
    S.ensure(R.state, "locations").radius = Number(el.getAttribute("data-radius"));
    runRadius(); return;
  }

  if ((el = t.closest("[data-pickbase]"))) {
    pickBase(el.getAttribute("data-pickbase"));
    return;
  }

  if ((el = t.closest("[data-item]"))) {
    const [key, id] = el.getAttribute("data-item").split("|");
    S.toggleItem(R.state, key, id);
    render(); queueSave(); return;
  }

  if ((el = t.closest("[data-sub]"))) {
    const raw = el.getAttribute("data-sub");
    const p1 = raw.indexOf("|"); const p2 = raw.indexOf("|", p1 + 1);
    S.toggleSub(R.state, raw.slice(0, p1), raw.slice(p1 + 1, p2), raw.slice(p2 + 1));
    render(); queueSave(); return;
  }

  if ((el = t.closest("[data-all]"))) {
    const [key, on] = el.getAttribute("data-all").split("|");
    S.setAll(R.state, key, itemsFor(key), on === "1");
    render(); queueSave(); toast(on === "1" ? "All on" : "All off"); return;
  }

  if ((el = t.closest("[data-only]"))) {
    const [key, st] = el.getAttribute("data-only").split("|");
    const list = S.listState(R.state, key);
    list.off = S.mergedList(R.state, key, itemsFor(key))
      .filter((x) => x.state !== st).map((x) => x.id);
    render(); queueSave(); return;
  }

  if ((el = t.closest("[data-additem]"))) {
    addItem(el.getAttribute("data-additem"));
    return;
  }

  if ((el = t.closest("[data-noteopen]"))) {
    const k = el.getAttribute("data-noteopen");
    if (!R.transient.notes) R.transient.notes = {};
    R.transient.notes[k] = !R.transient.notes[k];
    render();
    const ta = document.querySelector('[data-note="' + k.replace(/["\\]/g, "\\$&") + '"]');
    if (ta && !ta.hidden) ta.focus();
    return;
  }

  // ── rank ──
  if ((el = t.closest("[data-mv]"))) {
    const [key, id, d] = el.getAttribute("data-mv").split("|");
    rank.move(R.state, key, itemsFor(key), id, Number(d));
    render(); queueSave(); return;
  }

  if ((el = t.closest("[data-top]"))) {
    const [key, id] = el.getAttribute("data-top").split("|");
    rank.toTop(R.state, key, itemsFor(key), id);
    render(); queueSave(); return;
  }

  if ((el = t.closest("[data-reset]"))) {
    const key = el.getAttribute("data-reset");
    S.resetOrder(R.state, key, itemsFor(key));
    render(); queueSave(); toast("Order reset"); return;
  }

  // ── exports ──
  if ((el = t.closest("[data-action]"))) { doAction(el.getAttribute("data-action")); return; }
});

/**
 * Move `fromId` to `toId`'s slot. Priority buckets keep their own order
 * inside state.order.services; the locations list uses the shared rank
 * helpers. Returns false when the move isn't possible.
 */
function reorderFor(key, fromId, toId) {
  if (key.indexOf("locprio-") === 0) {
    const mod = moduleAt("locations");
    const ids = mod.bucketIds ? mod.bucketIds(ctx(), key.slice(8)) : [];
    const from = ids.indexOf(fromId);
    const to = ids.indexOf(toId);
    if (from < 0 || to < 0 || from === to) return false;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    S.reorderLocationBucket(R.state, ids);
    return true;
  }
  if (key.indexOf("prio-") === 0) {
    const mod = moduleAt("services");
    const items = mod.bucketIds ? mod.bucketIds(ctx(), key.slice(5)) : [];
    const from = items.indexOf(fromId);
    const to = items.indexOf(toId);
    if (from < 0 || to < 0 || from === to) return false;
    items.splice(to, 0, items.splice(from, 1)[0]);
    S.reorderBucket(R.state, items);
    return true;
  }
  return rank.moveTo(R.state, key, itemsFor(key), fromId, toId);
}

/**
 * The word under a bipolar scale, updated in place. Re-rendering mid-drag
 * would drop the drag.
 */
function scaleWord(range, wrap) {
  const ends = wrap.querySelectorAll(".slscale span");
  const left = ends[0] ? ends[0].textContent : "";
  const right = ends[1] ? ends[1].textContent : "";
  const v = Number(range.value);
  if (v <= 15) return left;
  if (v <= 40) return "Leans " + left.toLowerCase();
  if (v < 60) return "Right down the middle";
  if (v < 85) return "Leans " + right.toLowerCase();
  return right;
}

/* ── file uploads ─────────────────────────────────────── */
//
// Bytes go to IndexedDB; state keeps only the metadata. Preview URLs live
// in transient and are revoked on replacement, so a long call doesn't leak
// object URLs.

async function refreshPreviews() {
  const mod = moduleAt(R.state.step);
  if (mod.id !== "brand") return;
  const t = R.transient.brand || (R.transient.brand = {});
  let changed = false;
  for (const [field, urlKey] of [["logoFile", "logoUrl"], ["guideFile", "guideUrl"]]) {
    const meta = S.getField(R.state, "brand", field, null);
    if (!meta || !assets.isImage(meta.type)) {
      if (t[urlKey]) { URL.revokeObjectURL(t[urlKey]); delete t[urlKey]; changed = true; }
      // the cache marker has to go too, or re-uploading a file with the same
      // name after a removal is treated as already-shown and renders nothing
      delete t[urlKey + "For"];
      continue;
    }
    // Keyed on more than the name: replacing a logo with a different file
    // that happens to share its filename must still refresh the preview.
    const stamp = meta.name + "|" + meta.size + "|" + meta.at;
    if (t[urlKey + "For"] === stamp) continue;
    if (t[urlKey]) URL.revokeObjectURL(t[urlKey]);
    const hit = await assets.objectUrl(assetScope(), field);
    if (hit) { t[urlKey] = hit.url; t[urlKey + "For"] = stamp; changed = true; }
  }
  if (changed) render();
}

async function putFile(input) {
  const [mod, key] = input.getAttribute("data-putfile").split("|");
  const file = input.files && input.files[0];
  if (!file) return;
  try {
    // The two transcript files are read before they are stored. A file
    // that cannot be parsed must not leave metadata behind claiming a
    // transcript is attached when nothing usable came out of it.
    let parsed = null;
    if (mod === "transcript") parsed = await parseTranscriptFile(key, file);

    const meta = await assets.put(assetScope(), key, file);
    S.setField(R.state, mod, key, meta);
    if (parsed) for (const [k, v] of Object.entries(parsed.write)) S.setField(R.state, mod, k, v);

    render(); queueSave();
    toast(parsed ? parsed.toast : "Added " + file.name);
    if (parsed) for (const w of parsed.warnings || []) if (window.console) console.warn("[transcript]", w);
    refreshPreviews();
  } catch (e) {
    toast(e.message || "Could not read that file");
  }
}

/**
 * Read a recording or a read-out, and say plainly when it isn't one.
 * Throws rather than storing — see the caller.
 */
async function parseTranscriptFile(key, file) {
  let raw;
  try { raw = JSON.parse(await file.text()); }
  catch (e) { throw new Error("That file isn't valid JSON"); }

  if (key === "rec") {
    const sum = readTranscript(raw);
    return {
      write: { recSummary: sum },
      toast: sum.turns + " turns read" + (sum.speakers.length ? " from " + sum.speakers.length + " speakers" : ""),
    };
  }
  const known = new Set(MODULES.map((m) => m.id));
  const ex = readExtract(raw, known);
  return {
    // Approvals and applications are RESET. Quote ids are positional, so
    // a second read-out's q0 is a different sentence entirely: carrying
    // "q0 is approved" across means a quote nobody ever read gets printed
    // in the document the client receives.
    write: { extract: ex, approved: "", applied: "" },
    toast: ex.proposals.length + " answers and " + ex.quotes.length + " quotes read",
    warnings: ex.warnings,
  };
}

/* ── loading a sales call ─────────────────────────────── */
//
// Deliberately NOT silent. This replaces the whole kickoff, so it asks
// first — and it asks BEFORE reading the file, so a mis-clicked file
// costs nothing. The confirm carries the client name out of the payload
// rather than a generic "are you sure": picking last week's prospect by
// mistake is the actual failure mode, and a name is the only thing that
// catches it.
async function loadDiscovery(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  // Let the same file be picked again after a cancel or a failure —
  // without this the input keeps its value and the change never fires.
  const reset = () => { try { input.value = ""; } catch (e) { /* ignore */ } };

  let payload;
  try {
    payload = JSON.parse(await file.text());
  } catch (e) {
    toast("That file isn't valid JSON");
    reset();
    return;
  }

  let result;
  try {
    result = importPayload(payload);
  } catch (e) {
    toast(e.message || "Could not read that export");
    reset();
    return;
  }

  const who = result.name || result.slug || "that call";
  if (S.hasWork(R.state) && !window.confirm(
    "Load the sales call for " + who + "?\n\n" +
    "This replaces everything currently captured in this kickoff. " +
    "There is no undo."
  )) { reset(); return; }

  R.state = result.state;
  // Radius results are derived from the base city, which has just changed.
  R.transient = {};
  R.mismatch = findMismatch();
  render();
  flushSave();
  reset();

  for (const w of result.warnings) if (window.console) console.warn("[import]", w);
  toast(result.warnings.length
    ? "Loaded " + who + " — " + result.warnings.length + " warning(s) in the console"
    : "Loaded " + who);

  // The imported base city needs its radius search rerun, exactly as boot
  // does — otherwise the cities screen opens with an empty picker.
  if (S.getField(R.state, "locations", "base", "")) {
    suggestBase().then(() => {
      const t = locT();
      if (!t.base && t.matches && t.matches.length) { t.base = t.matches[0]; t.matches = []; runRadius(); }
    });
  }
}

/**
 * Removing a file also clears what reading it produced.
 *
 * Without this the read-out's proposals and approvals outlive the file
 * they came from: the card offers to download bytes that are gone, and
 * quotes nobody can trace stay ticked for the client document.
 */
const FILE_LEAVES_BEHIND = {
  "transcript|rec": ["recSummary"],
  "transcript|extractFile": ["extract", "approved", "applied"],
};

/**
 * Which document's files these are.
 *
 * Browser storage is scoped to an ORIGIN, and both documents live on one.
 * The file store keyed on the client slug alone, so the kickoff call's
 * recording and the sales call's recording for one client were the same
 * record: uploading the second silently replaced the first, while the
 * first document went on showing a file attached and offering to download
 * it. Only the transcript screen is in both documents, so only its files
 * were ever at risk — but that is the pair you would least want swapped.
 *
 * The kickoff keeps the bare slug so every file already stored stays where
 * it is; discovery is the one that moves.
 */
function assetScope() {
  return R.mode === DISCOVERY ? DISCOVERY + ":" + R.slug : R.slug;
}

async function dropFile(name) {
  const [mod, key] = name.split("|");
  await assets.remove(assetScope(), key);
  S.setField(R.state, mod, key, "");
  for (const also of FILE_LEAVES_BEHIND[name] || []) S.setField(R.state, mod, also, "");
  const t = R.transient.brand;
  if (t) {
    for (const k of Object.keys(t)) if (k.indexOf(key.replace("File", "")) === 0) delete t[k];
  }
  render(); queueSave();
}

/* ── radius search ────────────────────────────────────── */
//
// The place dataset is sharded by state and only fetched when this screen
// needs it, so the other eleven screens never pay for it. Results live in
// transient — they're derived from the base city and radius, both of which
// ARE saved, so a reload recomputes them rather than carrying 80 rows in
// the share link.

let baseSeq = 0;

function locT() {
  if (!R.transient.locations) R.transient.locations = {};
  return R.transient.locations;
}

/**
 * Matches for whatever has been typed. The base city is a NATIONAL
 * question — searching only the client's own region is why "Dallas" used
 * to offer Dallas Center, Iowa. When a state is named we also pull that
 * state's full list, which reaches places too small for the index.
 */
async function suggestBase() {
  const raw = S.getField(R.state, "locations", "base", "");
  const t = locT();
  const mine = ++baseSeq;
  const parsed = places.parseLocation(raw);
  if (String(parsed.city || "").trim().length < 2) { t.matches = []; render(); return; }

  let pool = await places.loadIndex();
  if (parsed.state) {
    const local = await places.loadRegion([parsed.state]);
    pool = pool.concat(local.filter((p) => p.state === parsed.state));
  }
  // A slower earlier lookup must not land on top of a newer one and show
  // matches for a city that has already been typed over.
  if (mine !== baseSeq) return;
  t.matches = places.search(pool, raw, 6).map((p) => ({ ...p, id: places.placeId(p) }));
  render();
}

async function pickBase(id) {
  const t = locT();
  const hit = (t.matches || []).find((m) => m.id === id);
  if (!hit) return;
  t.base = hit;
  t.matches = [];
  S.setField(R.state, "locations", "base", hit.name + ", " + hit.state);
  await runRadius();
}

async function runRadius() {
  const t = locT();
  if (!t.base) { render(); return; }
  // Around the BASE city's state, not the client's — the shop is what the
  // radius is drawn from.
  const all = await places.loadRegion([t.base.state]);
  const miles = S.getField(R.state, "locations", "radius", 25);
  t.nearby = places.within(all, t.base, Number(miles) || 25)
    .map((p) => ({ ...p, id: places.placeId(p) }));
  render();
  queueSave();
}

/* ── drag + keyboard reordering ───────────────────────── */

document.addEventListener("pointerdown", (e) => {
  const g = e.target.closest ? e.target.closest("[data-grip]") : null;
  if (!g) return;
  rank.startDrag(e, g, {
    state: R.state,
    itemsFor: itemsFor,
    reorder: reorderFor,
    rerender: render,
    commit: () => { render(); queueSave(); },
  });
});

document.addEventListener("keydown", (e) => {
  const a = document.activeElement;

  // Notes panel: Esc closes it and hands focus back to the button;
  // Cmd/Ctrl+Enter inside it adds the note rather than jumping to the
  // screen's own note box below.
  if (e.key === "Escape" && ntIsOpen()) { e.preventDefault(); ntOpen(false); return; }
  // A card that works as a choice (Meet the team) answers Enter and Space
  // the way a real button would.
  if ((e.key === "Enter" || e.key === " ") && a && a.getAttribute &&
      a.getAttribute("role") === "button" && a.hasAttribute("data-chip")) {
    e.preventDefault();
    a.click();
    return;
  }
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && a && (a.id === "nt-text" || a.id === "nt-name")) {
    e.preventDefault();
    ntAdd();
    return;
  }
  const g = a && a.closest ? a.closest("[data-grip]") : null;
  if (g && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
    e.preventDefault();
    const [key, id] = g.getAttribute("data-grip").split("|");
    if (key.indexOf("locprio-") === 0) {
      const mod = moduleAt("locations");
      const ids = mod.bucketIds ? mod.bucketIds(ctx(), key.slice(8)) : [];
      const i = ids.indexOf(id);
      const j = i + (e.key === "ArrowUp" ? -1 : 1);
      if (i >= 0 && j >= 0 && j < ids.length) {
        ids.splice(j, 0, ids.splice(i, 1)[0]);
        S.reorderLocationBucket(R.state, ids);
      }
    } else if (key.indexOf("prio-") === 0) {
      const mod = moduleAt("services");
      const ids = mod.bucketIds ? mod.bucketIds(ctx(), key.slice(5)) : [];
      const i = ids.indexOf(id);
      const j = i + (e.key === "ArrowUp" ? -1 : 1);
      if (i >= 0 && j >= 0 && j < ids.length) {
        ids.splice(j, 0, ids.splice(i, 1)[0]);
        S.reorderBucket(R.state, ids);
      }
    } else {
      rank.move(R.state, key, itemsFor(key), id, e.key === "ArrowUp" ? -1 : 1);
    }
    render(); queueSave();
    const again = document.querySelector('[data-grip="' + key + "|" + id + '"]');
    if (again) again.focus();
    return;
  }
  // Cmd/Ctrl+Enter — open the Notes panel from anywhere on the page (b88:
  // the per-screen note boxes are gone). Checked before the add-item
  // Enter below so the modifier isn't swallowed by "add a service".
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    ntOpen(true);
    return;
  }

  if (e.key === "Enter" && a && a.getAttribute && a.getAttribute("data-newitem")) {
    e.preventDefault();
    addItem(a.getAttribute("data-newitem"));
  }
});

/* ── add custom service / location ────────────────────── */

function addItem(key) {
  const inp = document.querySelector('[data-newitem="' + key + '"]');
  if (!inp) return;
  const name = (inp.value || "").trim();
  if (!name) { inp.focus(); return; }

  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item";
  const id = base + "-" + Math.random().toString(36).slice(2, 6);
  const item = key === "locations"
    ? { id, name, state: "", hasPage: false, verify: null, subs: [] }
    : { id, name, subs: [], hasPage: false, verify: null };

  S.addItem(R.state, key, item);
  inp.value = "";
  render();
  queueSave();
  toast('Added "' + name + '"');
  const card = document.querySelector('[data-card="' + key + "|" + id + '"]');
  if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
}

/**
 * Write one proposed answer — or every one that fills a blank — into the
 * screen it belongs to. "*blank" deliberately never overwrites: a bulk
 * action that could silently replace something typed is not one anybody
 * should reach for mid-call.
 */
function useProposal(tag) {
  const ex = S.getField(R.state, "transcript", "extract", null);
  if (!ex || !Array.isArray(ex.proposals)) return;
  const applied = (S.getField(R.state, "transcript", "applied", []) || []).slice();

  const take = (p) => {
    S.setField(R.state, p.mod, p.key, p.value);
    const t = p.mod + "." + p.key;
    if (applied.indexOf(t) < 0) applied.push(t);
  };

  if (tag === "*blank") {
    let n = 0;
    for (const p of ex.proposals) {
      if (applied.indexOf(p.mod + "." + p.key) > -1) continue;
      const now = (R.state.m[p.mod] || {})[p.key];
      if (now !== undefined && now !== null && String(now).trim() !== "") continue;
      take(p); n++;
    }
    toast(n ? "Filled " + n + " field" + (n > 1 ? "s" : "") : "Nothing left to fill");
  } else {
    const hit = ex.proposals.find((p) => p.mod + "." + p.key === tag);
    if (!hit) return;
    take(hit);
    toast("Used it");
  }

  S.setField(R.state, "transcript", "applied", applied);
  render(); queueSave();
}

/* ── exports ──────────────────────────────────────────── */

function fragment() { return "#s=" + S.encode(R.state); }

function copy(text, msg) {
  const done = () => toast(msg);
  const fallback = () => {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); done(); }
    catch (err) { toast("Copy failed — select it manually"); }
    document.body.removeChild(ta);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done, fallback);
  } else fallback();
}

function download(name, text, mime) {
  const blob = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function baseName() {
  return (R.client.slug || "client") + "-" + R.mode;
}

function doAction(name) {
  const m = moduleAt("readout");
  const api = m && m.exports ? m.exports(ctx()) : null;

  if (name === "link") {
    flushSave();
    const frag = fragment();
    if (frag.length > FRAGMENT_LIMIT) {
      toast("Too large to share — use the JSON export");
      return;
    }
    try { history.replaceState(null, "", frag); } catch (e) { /* ignore */ }
    copy(location.origin + location.pathname + location.search + frag, "Link copied — treat it as confidential");
    return;
  }
  if (name === "recap" && api) { copy(api.recap(), "Client recap copied"); return; }
  if (name === "brief" && api) { copy(api.brief(), "Internal brief copied"); return; }
  if (name === "json" && api) { download(baseName() + ".json", api.json(), "application/json"); toast("JSON downloaded"); return; }
  if (name === "md" && api) { download(baseName() + ".md", api.md(), "text/markdown;charset=utf-8"); toast("Markdown downloaded"); return; }
  if (name === "print") { window.print(); return; }
  if (name === "clear") {
    const what = R.mode === DISCOVERY ? "discovery call" : "kickoff";
    if (!window.confirm("Clear this " + what + " from this browser? The share link still works if you saved it.")) return;
    S.clear(R.slug, R.mode);
    R.state = S.fresh(R.mode);
    // radius results are derived from the base city, which has just gone
    R.transient = {};
    R.state.step = MODULES[0].id;
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* ignore */ }
    render();
    toast("Cleared");
  }
}

/* ── boot ─────────────────────────────────────────────── */

async function boot() {
  useMode(modeFromEntry(import.meta.url, location.search));
  R.slug = slugFromUrl();
  R.client = await loadClient(R.slug);

  const loaded = S.load(R.slug, R.mode);

  // A fragment must never silently overwrite an in-progress local session.
  if (loaded.from === "link") {
    let local = null;
    try {
      const raw = localStorage.getItem(S.storageKey(R.slug, R.mode));
      if (raw) local = S.validate(JSON.parse(raw), R.mode);
    } catch (e) { /* ignore */ }
    if (S.hasWork(local)) {
      const ok = window.confirm(
        "This link contains a saved session for " + R.slug + ", and you already have " +
        "an in-progress " + (R.mode === DISCOVERY ? "discovery call" : "kickoff") +
        " for this client in this browser.\n\n" +
        "OK — open the link (your local copy is replaced)\n" +
        "Cancel — keep what you have"
      );
      R.state = ok ? loaded.state : local;
    } else {
      R.state = loaded.state;
    }
  } else {
    R.state = loaded.state;
  }

  // A link built in the other document. It decoded fine and it is not
  // corrupt — it simply belongs somewhere else, and loading it here would
  // drop half its answers on the floor without saying so.
  if (loaded.from === "wrong-mode") R.wrongMode = loaded.linkMode;

  if (!byId.has(R.state.step)) R.state.step = MODULES[0].id;

  // Taxonomy ticks made before ids were scoped need the trade they were
  // made under. When it was never picked explicitly it came from the
  // sales handoff, which only the client file knows.
  S.reconcileServiceScoping(R.state, resolveTrade((R.client.client || {}).trade));
  R.mismatch = findMismatch();

  const ntName = ntEl("nt-name");
  if (ntName) { try { ntName.value = localStorage.getItem(NT_NAME_KEY) || ""; } catch (e) { /* private window */ } }

  render();
  document.getElementById("boot").remove();

  // base city and radius are saved; the result list is derived, so rebuild
  // it once rather than carrying 80 rows around in the share link
  if (S.getField(R.state, "locations", "base", "")) suggestBase().then(() => {
    const t = locT();
    if (!t.base && t.matches && t.matches.length) { t.base = t.matches[0]; t.matches = []; runRadius(); }
  });
}

boot().catch((e) => {
  if (window.console) console.error(e);
  const b = document.getElementById("boot");
  if (b) b.textContent = "Failed to start: " + (e && e.message ? e.message : e);
});
