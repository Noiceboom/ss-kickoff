// ============================================================
// 14 — Next steps: the road to launch
// ============================================================
//
// The last thing the client sees before the call ends. The AM walks it
// top to bottom: book the launch call, the week between now and launch,
// what we build for each service in their plan, their homework, goodbye.
//
// b111 rebuilt this screen. It used to open on revenue now → revenue
// goal with the funnel and a leads-by-channel plan; all of that is gone.
// Nothing here is typed twice: services come from the intro cards,
// budgets and schedule from Ads, tools from Website, homework from every
// screen's open items plus the client tasks taken in the Notes panel.
//
// Kickoff only. A sales call ends on a proposal, not a launch.

import { sectionHeadFor, rowGroup, filled, money, esc, ICON } from "../ui.js";
import { getRows, setField, isSkipped, callNotes, servicesByPriority } from "../state.js";
import { OFFER, servicesOn } from "./00-intro.js";
import { getTrade } from "../trades/index.js";
import { activeTrades } from "./05-services.js";

const ID = "nextsteps";

const ASKS_SHOWN = 5;

const CALENDAR = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" ' +
  'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/>' +
  '<path d="M16 2v4M8 2v4M3 10h18"/></svg>';

const ASK_COLS = [
  { key: "ask", label: "What we need", type: "longtext", placeholder: "Send us your logo and a few job photos" },
];

const PLAN_COLS = [
  { key: "what", label: "What happens", type: "longtext", placeholder: "We get access to everything you've got" },
  { key: "you", label: "From you", type: "longtext", placeholder: "Click the access link we send", width: "260px" },
];

/* ── the launch call ──────────────────────────────────── */

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function parseDay(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || "");
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}
function isoDay(d) {
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}
function clock(t) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t || "");
  if (!m) return t || "";
  let h = Number(m[1]);
  const pm = h >= 12;
  h = h % 12 || 12;
  return h + (m[2] === "00" ? "" : ":" + m[2]) + (pm ? "pm" : "am");
}

/** "Thursday, Dec 18 at 1pm"; anything that isn't a date reads out as typed. */
export function launchText(s) {
  const d = parseDay(s && s.launchDate);
  const day = d ? DAY[d.getDay()] + ", " + MONTH[d.getMonth()] + " " + d.getDate() : (s && s.launchDate) || "";
  if (!day) return "";
  return day + (filled(s.launchTime) ? " at " + clock(s.launchTime) : "");
}

function countdown(s, today) {
  const d = parseDay(s && s.launchDate);
  if (!d) return "";
  const t = today || new Date();
  const days = Math.round((d - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 86400000);
  return days > 1 ? days + " days from today" : days === 1 ? "Tomorrow" : days === 0 ? "Today" : "";
}

/* ── the journey ──────────────────────────────────────── */

const list = (a) => (a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a[0] || "");

/** Every service in the plan, in the order of the intro cards. */
function planned(ctx) {
  return OFFER.flatMap((b) => servicesOn(ctx.state, b).map((it) => ({ key: it[2], name: it[0] })));
}

/**
 * Kickoff to launch, one week. Built from the intro cards so a client who
 * didn't buy a website never hears about a website build. Edit the wording
 * here to change it for everyone; "Edit the journey" copies it into rows
 * for one client.
 */
function journey(ctx) {
  const s = ctx.state.m[ID] || {};
  const names = planned(ctx).map((x) => x.name);
  const when = launchText(s);
  return [
    { when: "Today", what: "Kickoff. We've got what we need to start.", you: "", done: true },
    { when: "Days 1–2", what: "We get into your accounts.", you: "Click the access link and approve the requests." },
    { when: "Days 2–5", what: "We build " + (names.length && names.length <= 4 ? list(names) : "everything in your plan") + ".",
      you: "Send us anything on your homework list." },
    { when: "Day 6", what: "We send it all over for you to check.", you: "Tell us what to change, or give us the thumbs up." },
    { when: when ? "Launch · " + when : "Launch day", what: "Launch call. We switch everything on together.",
      you: "Be on the call.", launch: true },
  ];
}

/** The rows the AM edited for this client, else the standard journey. */
function planFor(ctx) {
  const rows = getRows(ctx.state, ID, "plan").filter((r) => r && (r.what || r.you));
  return { rows: rows.length ? rows : journey(ctx), custom: rows.length > 0 };
}

/* ── what we do for each service ──────────────────────── */

// Keyed by the service key on the intro cards. Three lines each, in the
// order the work happens. Edit the wording here to change it for everyone.
const WORK = {
  gads: ["Build search campaigns around your top services and cities.",
    "Set up call and form tracking, so every lead is counted.",
    "Write the ads and get them approved by Google."],
  lsa: ["Set up or clean up your Local Services Ads profile.",
    "Walk you through Google's checks: license, insurance and background checks.",
    "Switch on the right job types, areas and budget."],
  meta: ["Build your Facebook and Instagram campaigns and audiences.",
    "Make the ads from your photos and offers.",
    "Connect the lead form so new leads reach you straight away."],
  seo: ["Map the keywords for every service and city you want.",
    "Fix the technical problems holding the site back.",
    "Plan and start the service and city pages."],
  gbp: ["Tune your Google Business Profile: categories, services, hours and photos.",
    "Start regular posts.",
    "Set up a simple way to ask every customer for a review."],
  aeo: ["Check what AI answers say about you today.",
    "Add the facts, FAQs and markup AI tools read.",
    "Get you named when people ask AI for a pro."],
  web: ["Plan the pages: every service and every city.",
    "Build the site and bring across what has to stay.",
    "Test every form, button and phone number before it goes live."],
  designs: ["Design the key pages in your brand.",
    "Send them to you to sign off before we build."],
  hosting: ["Move the site onto our hosting.",
    "Set up backups, security and uptime checks."],
};

const num = (v) => Number(String(v == null ? "" : v).replace(/[^0-9.]/g, "")) || 0;

/** One more line per service, from answers given earlier on the call. */
function detailFor(ctx, key) {
  const a = ctx.state.m.ads || {};
  const w = ctx.state.m.website || {};
  const budget = (k) => (num(a[k]) ? "Launch at " + money(num(a[k])) + " a month in ad spend." : "");
  if (key === "gads") {
    const objs = activeTrades(ctx).map(getTrade).filter(Boolean);
    const top = (servicesByPriority(ctx.state, ctx.client, objs).high || []).slice(0, 3).map((x) => x.name);
    return [top.length ? "Start with " + list(top) + "." : "", budget("budgetGads")].filter(Boolean);
  }
  if (key === "lsa") return [budget("budgetLsa")].filter(Boolean);
  if (key === "meta") return [budget("budgetMeta")].filter(Boolean);
  if (key === "web") {
    const picked = Array.isArray(w.tools) ? w.tools : [];
    const named = picked.map((t) => w["tool_" + t]).filter(filled);
    return [named.length ? "Carry over " + list(named) + "." : "", filled(w.keep) ? "Keep: " + w.keep : ""].filter(Boolean);
  }
  return [];
}

// b112: "What we're doing for you" is off the page and out of the readout
// for now. Flip this to true to bring the section back as it was.
export const SHOW_WORK = false;

/** [{ name, lines[] }] for every service in the plan. */
export function workFor(ctx) {
  return planned(ctx).map((x) => ({ key: x.key, name: x.name, lines: (WORK[x.key] || []).concat(detailFor(ctx, x.key)) }));
}

/* ── homework ─────────────────────────────────────────── */

/** Client tasks taken in the Notes panel during the call. */
function noteTasks(ctx) {
  return callNotes(ctx.state).filter((n) => n.kind === "task-client").map((n) => String(n.text || "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** Every open item written for the client, from the screens before this one. */
function autoAsks(ctx) {
  const asks = [];
  for (const m of ctx.modules) {
    if (m.id === ID) break;
    if (!m.summary || (m.skippable && isSkipped(ctx.state, m.id))) continue;
    try {
      const sum = m.summary(ctx);
      for (const o of (sum && sum.open) || []) if (o.ask && asks.indexOf(o.ask) < 0) asks.push(o.ask);
    } catch (e) { /* a broken screen must not take this one down */ }
  }
  return asks;
}

/** The asks the AM edited for this client, if any. */
function editedAsks(ctx) {
  return getRows(ctx.state, ID, "asks").map((r) => String((r && r.ask) || "").trim()).filter(Boolean);
}

/** Everything the client has to do, tasks from the notes first. */
export function homework(ctx) {
  const edited = editedAsks(ctx);
  const tasks = noteTasks(ctx);
  const rest = (edited.length ? edited : autoAsks(ctx)).filter((a) => tasks.indexOf(a) < 0);
  return { tasks, asks: rest, edited: edited.length > 0 };
}

export default {
  id: ID,
  nav: "Next steps",
  title: "The road to launch.",
  lede: "Walk this top to bottom to close the call: book the launch, show the week ahead " +
    "and what we need from them.",
  skippable: false,
  notePrompt: "Anything they asked for before launch, or anything to put in the follow-up email.",

  seeds: {
    plan: (ctx) => journey(ctx).map((r) => ({ what: r.what, you: r.you })),
    // what the AM sees is what gets frozen: the first five
    asks: (ctx) => autoAsks(ctx).slice(0, ASKS_SHOWN).map((ask) => ({ ask })),
  },

  render(ctx) {
    return (
      sectionHeadFor(this, ctx) +
      launchCard(ctx) +
      journeyCard(ctx) +
      (SHOW_WORK ? workCard(ctx) : "") +
      homeworkCard(ctx) +
      closer(ctx)
    );
  },

  /** "A week from today" on the launch card (app.js routes [data-act] here). */
  act(state, arg) {
    if (arg === "week") {
      const d = new Date();
      d.setDate(d.getDate() + 7);
      setField(state, ID, "launchDate", isoDay(d));
    }
  },

  derive(ctx) {
    const s = ctx.state.m[ID] || {};
    return {
      [ID + ":launchWhen"]: launchBig(s),
      [ID + ":launchIn"]: esc(countdown(s)),
      [ID + ":launchStep"]: esc(launchText(s) ? "Launch · " + launchText(s) : "Launch day"),
    };
  },

  status(ctx) {
    // Ready the moment it opens; booking the launch call is what finishes it.
    return filled((ctx.state.m[ID] || {}).launchDate) ? "done" : "partial";
  },

  summary(ctx) {
    const s = ctx.state.m[ID] || {};
    const rows = [];
    const put = (k, val) => { if (filled(val)) rows.push([k, val]); };

    put("Launch call", launchText(s));
    if (SHOW_WORK) for (const w of workFor(ctx)) put(w.name, w.lines.join(" "));

    const hw = homework(ctx);
    const all = hw.tasks.concat(hw.asks);
    if (all.length) put("Your homework", all.map((a, i) => (i + 1) + ". " + a).join("  "));

    const plan = planFor(ctx);
    const out = {
      rows,
      table: {
        head: ["when", "what happens", "from you"],
        body: plan.rows.map((r, i) => [r.when || "Step " + (i + 1), r.what || "", r.you || ""]),
      },
      open: [],
    };
    if (!filled(s.launchDate)) {
      out.open.push({ what: "Launch call", detail: "Not booked on the kickoff",
        ask: "Pick a day and time for your launch call." });
    }
    return out;
  },
};

/* ── blocks ───────────────────────────────────────────── */

function launchBig(s) {
  const t = launchText(s);
  return t ? esc(t) : "Not booked yet";
}

/** Book the launch call while everyone is still on this one. */
function launchCard(ctx) {
  const s = ctx.state.m[ID] || {};
  const live = (k, v) => '<span data-derived="' + ID + ":" + k + '">' + v + "</span>";
  const isDate = /^\d{4}-\d{2}-\d{2}$/.test(s.launchDate || "");
  return (
    '<div class="dark nshero nslaunch">' +
      '<div class="mlabel">Next step: schedule your launch</div>' +
      '<div class="nsbig gold" style="margin-top:10px">' + live("launchWhen", launchBig(s)) + "</div>" +
      '<div class="nscount">' + live("launchIn", esc(countdown(s))) + "</div>" +
      '<div class="nspick">' +
        '<label>Launch day<input type="date" data-f="' + ID + '|launchDate" value="' + esc(isDate ? s.launchDate : "") + '"></label>' +
        '<label>Time<input type="time" data-f="' + ID + '|launchTime" value="' + esc(s.launchTime || "") + '"></label>' +
        '<button class="btn xs" data-act="' + ID + '|week">' + CALENDAR + " A week from today</button>" +
      "</div>" +
      '<div class="nshint">Pick it now, while everyone&rsquo;s still here. The invite goes out with the follow-up email.</div>' +
    "</div>"
  );
}

function planList(plan) {
  return (
    '<ol class="nsplan nsroad">' + plan.map((r, i) =>
      '<li class="' + (r.done ? "done" : "") + (r.launch ? " launch" : "") + '">' +
        '<span class="k">' + (r.done ? "&#10003;" : i + 1) + "</span><div>" +
        (r.when
          ? '<div class="t">' + (r.launch ? '<span data-derived="' + ID + ':launchStep">' + esc(r.when) + "</span>" : esc(r.when)) + "</div>"
          : "") +
        '<div class="w">' + esc(r.what) + "</div>" +
        (r.you ? '<div class="y">From you: ' + esc(r.you) + "</div>" : "") +
      "</div></li>"
    ).join("") + "</ol>"
  );
}

function journeyCard(ctx) {
  const edited = getRows(ctx.state, ID, "plan");
  return (
    '<div class="card">' +
      '<div class="mlabel">The journey to launch</div>' +
      '<div style="font-size:14px;color:var(--muted);margin-top:5px">The next week, start to finish.</div>' +
      (edited.length
        ? '<div style="margin-top:14px">' +
            rowGroup(ID, "plan", PLAN_COLS, edited, { addLabel: "Add a step", empty: "Nothing planned yet." }) +
          "</div>" +
          '<div style="margin-top:10px"><button class="nsreset dark-on-light" data-clear="' + ID + '|plan">' +
            "Back to the standard journey</button></div>"
        : planList(journey(ctx)) +
          '<div style="margin-top:14px"><button class="btn ghost sm" data-seedrows="' + ID + '|plan">' +
            "Edit the journey for this client</button></div>") +
    "</div>"
  );
}

function workCard(ctx) {
  const work = workFor(ctx);
  return (
    '<div class="card">' +
      '<div class="mlabel">What we&rsquo;re doing for you</div>' +
      '<div style="font-size:14px;color:var(--muted);margin-top:5px">' +
        (work.length ? "One box for every service in your plan." : "No services are switched on in &ldquo;What we&rsquo;re providing&rdquo; on the intro.") +
      "</div>" +
      (work.length
        ? '<div class="nswork">' + work.map((w) =>
            '<div class="nssvc"><h3>' + esc(w.name) + "</h3><ul>" +
              w.lines.map((l) => "<li>" + esc(l) + "</li>").join("") +
            "</ul></div>").join("") + "</div>"
        : "") +
    "</div>"
  );
}

/**
 * The client's homework. Tasks typed in the Notes panel as "Task for
 * client" always show, first. Under them, the open items from every
 * earlier screen; "Edit these" or "Add one" freezes that part into rows.
 */
function homeworkCard(ctx) {
  const rows = getRows(ctx.state, ID, "asks");
  const tasks = noteTasks(ctx);
  const head =
    '<div class="card">' +
      '<div class="mlabel">Your homework</div>' +
      '<div style="font-size:14px;color:var(--muted);margin-top:5px">What we need from you to launch on time.</div>';

  const taskItems = tasks.map((a) =>
    '<li><span class="a">' + esc(a) + '</span><span class="tag">From today&rsquo;s notes</span></li>').join("");
  const taskList = tasks.length ? '<ol class="asklist nshw">' + taskItems + "</ol>" : "";

  if (rows.length) {
    return head + taskList +
      '<div style="margin-top:14px">' +
        rowGroup(ID, "asks", ASK_COLS, rows, { addLabel: "Add one", empty: "Nothing on the list." }) +
      "</div>" +
      '<div style="margin-top:10px"><button class="nsreset dark-on-light" data-clear="' + ID + '|asks">' +
        "Back to the automatic list</button></div>" +
    "</div>";
  }

  const asks = autoAsks(ctx).filter((a) => tasks.indexOf(a) < 0);
  // Five is what can be said out loud at the end of a call; the rest are
  // in the readout and go out with the email.
  const more = asks.length - ASKS_SHOWN;
  // One list, so the numbers run on: tasks from the notes, then the rest.
  return head +
    (asks.length || tasks.length
      ? '<ol class="asklist nshw">' + taskItems +
          asks.slice(0, ASKS_SHOWN).map((a) => '<li><span class="a">' + esc(a) + "</span></li>").join("") + "</ol>"
      : '<div style="margin-top:12px;font-size:15px;color:var(--muted)">Nothing outstanding. ' +
          "Add a &ldquo;Task for client&rdquo; in the Notes panel and it shows up here.</div>") +
    (more > 0
      ? '<div style="margin-top:8px;font-size:14px;color:var(--muted)">And ' + more + " more in the follow-up email.</div>"
      : "") +
    '<div style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap">' +
      (asks.length ? '<button class="btn ghost sm" data-seedrows="' + ID + '|asks">Edit these</button>' : "") +
      '<button class="btn ghost sm" data-seedrows="' + ID + '|asks|add">' + ICON.plus + " Add one</button>" +
    "</div>" +
  "</div>";
}

function closer(ctx) {
  const c = ctx.state.m.company || {};
  const to = filled(c.contactEmail)
    ? (filled(c.contactName) ? esc(c.contactName) + " at " : "") + esc(c.contactEmail)
    : filled(c.contactName) ? esc(c.contactName) : "";
  return (
    '<div class="nsbye">' +
      "<h2>Have an <span class=\"volt\">amazing day.</span></h2>" +
      "<p>We&rsquo;ll follow up by email with everything from today: the journey, your homework and the launch invite" +
        (to ? " &mdash; it goes to " + to : "") + ".</p>" +
    "</div>"
  );
}
