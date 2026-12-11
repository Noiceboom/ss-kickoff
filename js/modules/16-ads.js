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

import { sectionHeadFor, skipRow, field, chipGroup, slider, statusFor, filled, money } from "../ui.js";
import { isSkipped, slot } from "../state.js";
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
        field(ID, "launch", "When can we go live?", v("launch"), {
          placeholder: "As soon as access is in",
          help: "Any date that matters: a slow month coming, a promo, a new truck on the road.",
        }) +
        field(ID, "seasons", "Busy and slow months", v("seasons"), {
          placeholder: "Slammed June to August, dead in February",
          help: "Decides when budget goes up and down through the year.",
        }) +
      "</div>" +
      '<div class="fields one" style="margin-top:4px">' +
        field(ID, "offers", "Offers we can advertise", v("offers"), {
          type: "longtext", rows: 2,
          placeholder: "Free estimates, $79 service call, 0% financing, 10% off for seniors and veterans",
          help: "Only ones the office will honour when the phone rings.",
        }) +
        field(ID, "avoid", "Jobs or areas they don't want", v("avoid"), {
          type: "longtext", rows: 2,
          placeholder: "No small drain clears, no rentals, nothing past the river",
          help: "These become negative keywords and switched-off LSA job types. Cheaper to ask now than to pay for the clicks.",
        }) +
        field(ID, "leadsTo", "Where should leads go?", v("leadsTo"), {
          placeholder: "Calls to the office line, form leads texted to Mike and emailed to the office",
          help: "Who gets the call, the text and the email the moment a lead comes in.",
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
      chipGroup(ID, "gadsLeads", "Calls only, or forms too?", s.gadsLeads, GADS_LEADS, {
        help: "Forms bring more leads; some owners only want the phone to ring.",
      }) +
      chipGroup(ID, "gadsHours", "When should ads run?", s.gadsHours, GADS_HOURS, {
        help: "Ads that ring an unanswered phone at 9pm are wasted money.",
      })) : "";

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
    put("Go live", s.launch);
    put("Busy and slow months", s.seasons);
    put("Offers", s.offers);
    put("Jobs or areas to avoid", s.avoid);
    put("Leads go to", s.leadsTo);
    put("Books jobs in", label(CRM, s.crm));
    put("Google Ads phone", s.gadsPhone);
    put("Google Ads leads", label(GADS_LEADS, s.gadsLeads));
    put("Google Ads run", label(GADS_HOURS, s.gadsHours));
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
