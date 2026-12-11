// ============================================================
// 16 — Ads
// ============================================================
//
// The basics the paid team needs before anything can launch: a budget per
// channel, plus the handful of questions that block a build if nobody asks
// them on the call (offers, jobs to avoid, the CRM for conversion
// tracking, LSA verification).
//
// Only the channels switched on in "What we're providing" on the intro
// show a card. Kickoff only (b102).

import { sectionHeadFor, skipRow, field, chipGroup, slider, statusFor, filled, money, esc } from "../ui.js";
import { isSkipped, slot, getField, setField, servicesByPriority, locationsByPriority } from "../state.js";
import { getTrade } from "../trades/index.js";
import { activeTrades } from "./05-services.js";
import { OFFER, serviceOn } from "./00-intro.js";

const ID = "ads";

const BUDGET = { min: 0, max: 50000, curve: 2.4, mode: "money", unit: "/mo", start: 3000 };

const CRM = [
  { value: "servicetitan", label: "ServiceTitan" },
  { value: "housecall", label: "Housecall Pro" },
  { value: "jobber", label: "Jobber" },
  { value: "other", label: "Something else" },
  { value: "none", label: "Pen and paper" },
];
const GADS_LEADS = [
  { value: "calls", label: "Calls only" },
  { value: "both", label: "Calls and forms" },
];
const GADS_HOURS = [
  { value: "open", label: "Only when someone answers" },
  { value: "always", label: "24/7" },
];
const LSA_PROFILE = [
  { value: "verified", label: "Yes, verified" },
  { value: "pending", label: "Started, not verified" },
  { value: "no", label: "No" },
  { value: "unsure", label: "Not sure" },
];
const LSA_DOCS = [
  { value: "ready", label: "Ready to upload" },
  { value: "find", label: "Need to dig them out" },
];
const META_DEST = [
  { value: "form", label: "Facebook instant form" },
  { value: "site", label: "Their website" },
  { value: "unsure", label: "Our call" },
];
const META_SPEED = [
  { value: "5min", label: "Within 5 minutes" },
  { value: "hour", label: "Within the hour" },
  { value: "day", label: "Same day" },
];

// [service key from the intro, label, budget key]
const CHANNELS = [
  ["gads", "Google Ads", "budgetGads"],
  ["lsa", "Local Services Ads", "budgetLsa"],
  ["meta", "Meta", "budgetMeta"],
];

/** The paid channels switched on for this client. */
export function adChannels(state) {
  const paid = OFFER.find((b) => b.key === "noPaid");
  return CHANNELS.filter(([key]) => {
    const it = paid.items.find((x) => x[2] === key);
    return it && serviceOn(state, paid, it);
  });
}

const label = (list, val) => {
  const hit = list.find((o) => o.value === val);
  return hit ? hit.label : val || "";
};

/* ── b105: when Google Ads runs, day by day ──────────── */

export const DAYS = [
  ["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"],
  ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"],
];
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri"];
const ALL_DAY = ["00:00", "23:59"];

const from = (d) => "run_" + d + "_from";
const to = (d) => "run_" + d + "_to";
const off = (d) => "run_" + d + "_off";

/** "08:00" → "8am", "17:30" → "5:30pm". */
function clock(t) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t || "");
  if (!m) return t || "";   // anything that isn't a clock time reads out as typed
  let h = Number(m[1]);
  const min = m[2];
  const pm = h >= 12;
  h = h % 12 || 12;
  return h + (min === "00" ? "" : ":" + min) + (pm ? "pm" : "am");
}

/** One day as words, or "" when nothing was set. */
function dayText(s, d) {
  if (s[off(d)]) return "off";
  const a = s[from(d)], b = s[to(d)];
  if (!filled(a) && !filled(b)) return "";
  if (a === ALL_DAY[0] && b === ALL_DAY[1]) return "all day";
  return (clock(a) || "?") + "–" + (clock(b) || "?");
}

/** "Mon–Fri 8am–5pm · Sat 9am–1pm · Sun off" */
export function scheduleText(s) {
  const per = DAYS.map(([d]) => dayText(s, d));
  if (!per.some(Boolean)) return "";
  if (per.every((x) => x === "all day")) return "24/7";
  const out = [];
  let i = 0;
  while (i < 7) {
    let j = i;
    while (j + 1 < 7 && per[j + 1] === per[i]) j++;
    if (per[i]) {
      const a = DAYS[i][1].slice(0, 3), b = DAYS[j][1].slice(0, 3);
      out.push((i === j ? a : a + "–" + b) + " " + per[i]);
    }
    i = j + 1;
  }
  return out.join(" · ");
}

function setDay(state, d, a, b) {
  setField(state, ID, from(d), a);
  setField(state, ID, to(d), b);
  setField(state, ID, off(d), "");
}

function schedule(s, state) {
  const theirs = [getField(state, "company", "hoursWeekday"), getField(state, "company", "hoursWeekend")];
  const note = filled(theirs[0]) || filled(theirs[1])
    ? '<div class="help" style="margin-top:6px">Their hours on the Company page: ' +
        (filled(theirs[0]) ? "Mon–Fri " + esc(theirs[0]) : "") +
        (filled(theirs[0]) && filled(theirs[1]) ? " · " : "") +
        (filled(theirs[1]) ? "Sat–Sun " + esc(theirs[1]) : "") + "</div>"
    : "";
  const rows = DAYS.map(([d, name]) => {
    const isOff = !!s[off(d)];
    const dis = isOff ? " disabled" : "";
    return (
      '<div class="schedrow' + (isOff ? " off" : "") + '">' +
        '<span class="sd">' + name + "</span>" +
        '<input type="time" data-f="ads|' + from(d) + '" value="' + esc(s[from(d)] || "") + '"' + dis +
          ' aria-label="' + name + ' start">' +
        '<span class="st">to</span>' +
        '<input type="time" data-f="ads|' + to(d) + '" value="' + esc(s[to(d)] || "") + '"' + dis +
          ' aria-label="' + name + ' end">' +
        '<button class="tog' + (isOff ? "" : " on") + '" data-act="ads|day_' + d + '" aria-pressed="' + (!isOff) + '">' +
          '<span class="sw"></span><span class="lbl">' + (isOff ? "Off" : "Running") + "</span></button>" +
      "</div>"
    );
  }).join("");
  const preset = (arg, lab) => '<button class="btn ghost sm" data-act="ads|' + arg + '">' + lab + "</button>";
  return (
    '<div class="f wide" style="margin-top:6px">' +
      "<label>When should ads run?</label>" +
      '<div class="schedpresets">' +
        preset("weekdays", "Mon–Fri 8am–5pm") +
        preset("everyday", "Every day 7am–9pm") +
        preset("always", "24/7") +
        preset("copymon", "Copy Monday to weekdays") +
        preset("clear", "Clear") +
      "</div>" +
      '<div class="sched">' + rows + "</div>" +
      '<div class="help">In their time zone. Ads that ring an unanswered phone at 9pm are wasted money, so match this to when someone actually picks up.</div>' +
      note +
    "</div>"
  );
}

/* ── b106: busy, slow or normal, month by month ─────── */

export const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_NAME = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const SEASON_NEXT = { "": "busy", busy: "slow", slow: "" };
const seasonKey = (m) => "season_" + m;

function seasonsPicker(s) {
  const tiles = MONTHS.map((m, i) => {
    const st = s[seasonKey(m)] || "";
    return '<button class="mon' + (st ? " " + st : "") + '" data-act="ads|month_' + m + '" aria-label="' +
      MONTH_NAME[i] + ": " + (st || "normal") + '">' +
      '<span class="mn">' + MONTH_NAME[i] + '</span><span class="ms">' + (st || "normal") + "</span></button>";
  }).join("");
  return (
    '<div class="f wide" style="margin-top:4px">' +
      "<label>Busy and slow months</label>" +
      '<div class="months">' + tiles + "</div>" +
      '<div class="help">Click a month to cycle it: normal, busy, slow. Decides when budget goes up and down through the year.</div>' +
    "</div>"
  );
}

/** "Jun–Aug" style runs of consecutive months with the same setting. */
function monthRuns(s, want) {
  const out = [];
  let i = 0;
  while (i < 12) {
    if ((s[seasonKey(MONTHS[i])] || "") !== want) { i++; continue; }
    let j = i;
    while (j + 1 < 12 && (s[seasonKey(MONTHS[j + 1])] || "") === want) j++;
    out.push(i === j ? MONTH_NAME[i] : MONTH_NAME[i] + "–" + MONTH_NAME[j]);
    i = j + 1;
  }
  return out.join(", ");
}

/** "2027-01-05" → "Jan 5, 2027"; anything else reads out as typed. */
function niceDate(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || "");
  if (!m) return v || "";
  return MONTH_NAME[Number(m[2]) - 1] + " " + Number(m[3]) + ", " + m[1];
}

/* ── b107: which services and cities stay out of the ads ── */
//
// Every service ticked on Services and every city on Cities, as chips.
// Low priority starts out of the ads; a click flips any one. Only the
// flips are stored ("in" / "out"), so changing a priority later still
// moves anything nobody has touched.

const PRIO_ORDER = ["high", "med", "", "low"];
const xKey = (kind, id) => "noads_" + kind + "_" + id;

function adPool(ctx) {
  const objs = activeTrades(ctx).map(getTrade).filter(Boolean);
  const sb = servicesByPriority(ctx.state, ctx.client, objs);
  const near = (ctx.transient.locations || {}).nearby || [];
  const lb = locationsByPriority(ctx.state, ctx.client, near);
  const flat = (b) => PRIO_ORDER.flatMap((k) => (b[k] || []).map((it) => ({ id: it.id, name: it.name, prio: it.prio || "" })));
  return { s: flat(sb), c: flat(lb) };
}

export function inAds(adsState, kind, it) {
  const v = (adsState || {})[xKey(kind, it.id)];
  if (v === "in") return true;
  if (v === "out") return false;
  return it.prio !== "low";
}

export function adsLeftOut(ctx) {
  const s = ctx.state.m[ID] || {};
  const p = adPool(ctx);
  return {
    s: p.s.filter((it) => !inAds(s, "s", it)).map((it) => it.name),
    c: p.c.filter((it) => !inAds(s, "c", it)).map((it) => it.name),
  };
}

function exclusions(ctx) {
  const s = ctx.state.m[ID] || {};
  const p = adPool(ctx);
  const group = (kind, list, title, empty) => {
    if (!list.length) return '<div class="adxhead">' + title + '</div><div class="help">' + empty + "</div>";
    const out = list.filter((it) => !inAds(s, kind, it)).length;
    return (
      '<div class="adxhead">' + title + ' <span>' + (list.length - out) + " in ads" +
        (out ? " · " + out + " left out" : "") + "</span></div>" +
      '<div class="adx">' +
        list.map((it) => {
          const on = inAds(s, kind, it);
          const tier = it.prio === "high" ? " hi" : it.prio === "med" ? " md" : "";
          return '<button class="adxc' + (on ? " in" + tier : " out") + '" data-act="ads|x_' + kind + "_" + (on ? "out" : "in") + "_" + esc(it.id) + '" aria-pressed="' + on + '"' +
            ' title="' + (on ? "In the ads. Click to leave out" : "Left out of the ads. Click to put back") + '">' +
            '<span class="ic">' + (on ? "&#10003;" : "&times;") + '</span><span class="nm">' + esc(it.name) + "</span>" +
            (it.prio === "low" ? '<span class="lp">low</span>' : "") + "</button>";
        }).join("") +
      "</div>"
    );
  };
  return (
    '<div class="f wide" style="margin-top:8px">' +
      "<label>Jobs or areas they don't want in ads</label>" +
      '<div class="help" style="margin-top:2px">Everything from the Services and Cities pages. Low priority starts out of the ads; click any one to flip it.</div>' +
      '<div class="adxlegend">' +
        '<span><i style="background:var(--orange)"></i>High priority</span>' +
        '<span><i style="background:#fbd5c3"></i>Medium</span>' +
        '<span><i style="background:var(--soft-orange);border:1px solid #f3b79f"></i>Unranked</span>' +
        '<span><i style="background:#f1ede4;border:1px dashed #d9d2c3"></i>Left out</span>' +
      "</div>" +
      group("s", p.s, "Services", "Tick services on the Services page and they show up here.") +
      group("c", p.c, "Cities", "Add cities on the Cities page and they show up here.") +
    "</div>"
  );
}

function card(title, body) {
  return '<div class="card"><div class="mlabel">' + title + "</div>" + body + "</div>";
}

export default {
  id: ID,
  nav: "Ads",
  title: "What do the ads need?",
  lede: "A budget for each channel and the few answers that stop a launch if nobody asks. " +
    "Only the channels in this client's plan show up here.",
  skippable: true,
  notePrompt: "Anything about money, timing or leads the ad team should hear before they build.",

  render(ctx) {
    const s = slot(ctx.state, ID);
    const v = (k) => (s[k] !== undefined ? s[k] : "");
    const on = adChannels(ctx.state).map((c) => c[0]);

    const none = !on.length
      ? '<div class="card"><div style="font-size:15px;color:var(--muted)">' +
          "No paid channels are in the plan. Switch on Google Ads, Local Services Ads or Meta in " +
          "&ldquo;What we&rsquo;re providing&rdquo; on the intro and their questions appear here." +
        "</div></div>"
      : "";

    const basics = card("The basics, for every channel",
      '<div class="fields two" style="margin-top:16px">' +
        field(ID, "launch", "When can we go live?", /^\d{4}-\d{2}-\d{2}$/.test(v("launch")) ? v("launch") : "", {
          type: "date",
          help: "Pick the target date. Leave it blank for as soon as access is in.",
        }) +
      "</div>" +
      seasonsPicker(s) +
      '<div class="fields one" style="margin-top:4px">' +
        field(ID, "offers", "Offers we can advertise", v("offers"), {
          type: "longtext", rows: 2,
          placeholder: "Free estimates, $79 service call, 0% financing, 10% off for seniors and veterans",
          help: "Only ones the office will honour when the phone rings.",
        }) +
      "</div>" +
      exclusions(ctx) +
      '<div class="fields one" style="margin-top:4px">' +
        field(ID, "avoid", "Anything else to keep out of ads", v("avoid"), {
          type: "longtext", rows: 2,
          placeholder: "No rentals, no commercial, nothing past the river",
          help: "These become negative keywords and switched-off LSA job types. Cheaper to ask now than to pay for the clicks.",
        }) +
      "</div>" +
      chipGroup(ID, "crm", "What do they book jobs in?", s.crm, CRM, {
        help: "We send booked jobs back to Google from here so the ads learn which leads turn into money.",
      }));

    const gads = on.includes("gads") ? card("Google Ads",
      '<div class="fields sliders" style="margin-top:22px">' +
        slider(ID, "budgetGads", "Monthly budget", v("budgetGads"), {
          ...BUDGET, help: "Ad spend paid to Google, not our fee.",
        }) +
      "</div>" +
      '<div class="fields two" style="margin-top:4px">' +
        field(ID, "gadsPhone", "Phone number for Google Ads", v("gadsPhone"), {
          type: "phone", placeholder: "(555) 555-0123",
          help: "The line that should ring when someone calls from an ad. We put a tracking number in front of it.",
        }) +
      "</div>" +
      schedule(s, ctx.state)) : "";

    const lsa = on.includes("lsa") ? card("Local Services Ads",
      '<div class="fields sliders" style="margin-top:22px">' +
        slider(ID, "budgetLsa", "Monthly budget", v("budgetLsa"), {
          ...BUDGET, start: 1500, help: "Paid per lead to Google. Google sets this weekly; we'll split it.",
        }) +
      "</div>" +
      '<div class="fields two" style="margin-top:4px">' +
        field(ID, "lsaPhone", "Phone number for LSA", v("lsaPhone"), {
          type: "phone", placeholder: "(555) 555-0123",
          help: "The line LSA calls ring through to. Google gives each LSA profile its own forwarding number.",
        }) +
      "</div>" +
      chipGroup(ID, "lsaProfile", "Do they already have an LSA profile?", s.lsaProfile, LSA_PROFILE, {
        help: "An old, half-finished profile can block a new one. Find out before we start.",
      }) +
      chipGroup(ID, "lsaDocs", "Business license and insurance", s.lsaDocs, LSA_DOCS, {
        help: "Google won't verify the business without both.",
      }) +
      '<div class="fields two" style="margin-top:4px">' +
        field(ID, "lsaChecks", "Who needs a background check?", v("lsaChecks"), {
          placeholder: "Owner + 4 techs",
          help: "Google checks the owner and every tech who goes into homes. It can take a couple of weeks, so start it this week.",
        }) +
        field(ID, "lsaReplies", "Who answers LSA messages and books the job?", v("lsaReplies"), {
          placeholder: "Office manager, Jen",
          help: "Fast replies push them up the LSA rankings.",
        }) +
      "</div>") : "";

    const meta = on.includes("meta") ? card("Meta",
      '<div class="fields sliders" style="margin-top:22px">' +
        slider(ID, "budgetMeta", "Monthly budget", v("budgetMeta"), {
          ...BUDGET, start: 1500, help: "Ad spend paid to Meta, not our fee.",
        }) +
      "</div>" +
      chipGroup(ID, "metaDest", "Where should Facebook leads land?", s.metaDest, META_DEST, {
        help: "Instant forms bring more leads; the website brings better ones.",
      }) +
      chipGroup(ID, "metaSpeed", "How fast can someone call them back?", s.metaSpeed, META_SPEED, {
        help: "Facebook leads go cold fast. Within 5 minutes books far more of them.",
      })) : "";

    return (
      sectionHeadFor(this, ctx) +
      skipRow(ID, isSkipped(ctx.state, ID)) +
      none + (on.length ? basics : "") + gads + lsa + meta
    );
  },

  /** Preset buttons on the schedule (app.js routes [data-act] here). */
  act(state, arg) {
    if (arg.indexOf("x_") === 0) {
      // x_<s|c>_<in|out>_<id>: the button carries what it should become
      const m = /^x_([sc])_(in|out)_(.+)$/.exec(arg);
      if (m) setField(state, ID, xKey(m[1], m[3]), m[2]);
    } else if (arg.indexOf("month_") === 0) {
      const k = seasonKey(arg.slice(6));
      setField(state, ID, k, SEASON_NEXT[(state.m[ID] || {})[k] || ""]);
    } else if (arg.indexOf("day_") === 0) {
      const d = arg.slice(4);
      setField(state, ID, off(d), (state.m[ID] || {})[off(d)] ? "" : true);
    } else if (arg === "weekdays") {
      for (const d of WEEKDAYS) setDay(state, d, "08:00", "17:00");
      for (const d of ["sat", "sun"]) { setField(state, ID, from(d), ""); setField(state, ID, to(d), ""); setField(state, ID, off(d), true); }
    } else if (arg === "everyday") {
      for (const [d] of DAYS) setDay(state, d, "07:00", "21:00");
    } else if (arg === "always") {
      for (const [d] of DAYS) setDay(state, d, ALL_DAY[0], ALL_DAY[1]);
    } else if (arg === "copymon") {
      const s = state.m[ID] || {};
      for (const d of WEEKDAYS.slice(1)) {
        setField(state, ID, from(d), s[from("mon")] || "");
        setField(state, ID, to(d), s[to("mon")] || "");
        setField(state, ID, off(d), s[off("mon")] ? true : "");
      }
    } else if (arg === "clear") {
      for (const [d] of DAYS) { setField(state, ID, from(d), ""); setField(state, ID, to(d), ""); setField(state, ID, off(d), ""); }
    }
  },

  status(ctx) {
    const keys = adChannels(ctx.state).map((c) => c[2]);
    if (!keys.length) return "done";
    return statusFor(ctx.state.m[ID], keys.concat(["offers", "crm"]));
  },

  summary(ctx) {
    const s = ctx.state.m[ID] || {};
    if (!Object.keys(s).length) return null;
    const on = adChannels(ctx.state);

    const rows = [];
    const put = (k, val) => { if (filled(val)) rows.push([k, val]); };

    const total = on.reduce((n, c) => n + (Number(String(s[c[2]] || "").replace(/[^0-9.]/g, "")) || 0), 0);
    put("Total ad budget", total ? money(total) + " a month" : "");
    put("Go live", niceDate(s.launch));
    put("Busy months", monthRuns(s, "busy"));
    put("Slow months", monthRuns(s, "slow"));
    put("Busy and slow months", s.seasons);   // pre-b106 free text
    const left = adsLeftOut(ctx);
    put("Services left out of ads", left.s.join(", "));
    put("Cities left out of ads", left.c.join(", "));
    put("Offers", s.offers);
    put("Also keep out of ads", s.avoid);
    put("Leads go to", s.leadsTo);
    put("Books jobs in", label(CRM, s.crm));
    put("Google Ads phone", s.gadsPhone);
    put("Google Ads run", scheduleText(s) || label(GADS_HOURS, s.gadsHours));
    put("Google Ads leads", label(GADS_LEADS, s.gadsLeads));   // pre-b105 docs
    put("LSA phone", s.lsaPhone);
    put("LSA profile", label(LSA_PROFILE, s.lsaProfile));
    put("License and insurance", label(LSA_DOCS, s.lsaDocs));
    put("Background checks", s.lsaChecks);
    put("Answers LSA messages", s.lsaReplies);
    put("Facebook leads land on", label(META_DEST, s.metaDest));
    put("Facebook call-back speed", label(META_SPEED, s.metaSpeed));

    const body = CHANNELS
      .filter((c) => filled(s[c[2]]))
      .map((c) => [c[1], money(s[c[2]]) + " /mo"]);
    const out = { rows, open: [] };
    if (body.length) out.table = { head: ["channel", "monthly budget"], body };

    for (const c of on) {
      if (!filled(s[c[2]])) {
        out.open.push({ what: c[1] + " budget", detail: "No monthly budget set",
          ask: "Confirm your monthly " + c[1] + " budget." });
      }
    }
    if (on.some((c) => c[0] === "lsa")) {
      if (s.lsaDocs === "find") {
        out.open.push({ what: "LSA documents", detail: "License and insurance still to find",
          ask: "Send us your business license and proof of insurance for Google's verification." });
      }
      if (!filled(s.lsaChecks)) {
        out.open.push({ what: "LSA background checks", detail: "Nobody named for Google's background checks",
          ask: "Tell us who needs a Google background check: the owner and every tech who goes into homes." });
      }
    }
    return out;
  },
};
