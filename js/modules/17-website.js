// ============================================================
// 17 — Website
// ============================================================
//
// What the new site has to carry over, change or add. Logins for the
// site, hosting and domain live on Access; logo, colours and photos on
// Brand; prices on Services. This screen asks only what none of them do.
//
// Shown when "Website" is in the plan on the intro's "What we're
// providing". Kickoff only (b110).

import { sectionHeadFor, skipRow, field, chipGroup, statusFor, filled, esc } from "../ui.js";
import { isSkipped, slot } from "../state.js";
import { OFFER, serviceOn } from "./00-intro.js";

const ID = "website";

const PLATFORM = [
  { value: "wordpress", label: "WordPress" },
  { value: "wix", label: "Wix" },
  { value: "squarespace", label: "Squarespace" },
  { value: "godaddy", label: "GoDaddy" },
  { value: "duda", label: "Duda" },
  { value: "webflow", label: "Webflow" },
  { value: "custom", label: "Custom" },
  { value: "unsure", label: "Not sure" },
];

const OWNS = [
  { value: "yes", label: "Yes, they own it" },
  { value: "agency", label: "Their web company owns it" },
  { value: "unsure", label: "Not sure" },
];

// Keys are persisted — renaming one orphans its "which one" answer.
const TOOLS = [
  { value: "chat", label: "Chat or chatbot", placeholder: "Podium, Birdeye, Tidio, an AI chatbot" },
  { value: "booking", label: "Online booking", placeholder: "ServiceTitan, Housecall Pro or Jobber booking, Calendly" },
  { value: "financing", label: "Financing", placeholder: "Synchrony, GreenSky, Wisetack" },
  { value: "reviews", label: "Reviews widget", placeholder: "Google reviews feed, Birdeye, NiceJob" },
  { value: "membership", label: "Membership sign-up", placeholder: "Maintenance plan, comfort club" },
  { value: "portal", label: "Customer portal / pay invoice", placeholder: "Link to the portal or payment page" },
  { value: "popups", label: "Pop-ups and specials", placeholder: "$50 off pop-up, seasonal tune-up banner" },
];

const PAGES = [
  { value: "careers", label: "Careers" },
  { value: "financing", label: "Financing" },
  { value: "membership", label: "Membership plan" },
  { value: "reviews", label: "Reviews" },
  { value: "specials", label: "Specials" },
  { value: "blog", label: "Blog" },
  { value: "about", label: "About and team" },
  { value: "areas", label: "Service areas" },
];

const SPANISH = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "later", label: "Later" },
];

const CORE = ["platform", "owns", "pages"];

const toolKey = (v) => "tool_" + v;

/** Is "Website" in this client's plan? */
export function websiteOn(state) {
  const b = OFFER.find((x) => x.key === "noWebsite");
  const it = b && b.items.find((x) => x[2] === "web");
  return !!(it && serviceOn(state, b, it));
}

const label = (list, val) => {
  const hit = list.find((o) => o.value === val);
  return hit ? hit.label : val || "";
};
const labels = (list, vals) => (Array.isArray(vals) ? vals : []).map((v) => label(list, v)).join(", ");

function card(title, body) {
  return '<div class="card"><div class="mlabel">' + title + "</div>" + body + "</div>";
}

export default {
  id: ID,
  nav: "Website",
  title: "What does the website need?",
  lede: "What stays, what changes and what has to come across from the old site. Logins are on Access; " +
    "logo, colours and photos are on Brand.",
  skippable: true,
  notePrompt: "Anything about the old site, the web company or the new build the team should hear.",

  render(ctx) {
    const s = slot(ctx.state, ID);
    const v = (k) => (s[k] !== undefined ? s[k] : "");

    if (!websiteOn(ctx.state)) {
      return (
        sectionHeadFor(this, ctx) +
        '<div class="card"><div style="font-size:15px;color:var(--muted)">' +
          "A website isn&rsquo;t in the plan. Switch on Website in &ldquo;What we&rsquo;re providing&rdquo; " +
          "on the intro and these questions appear here." +
        "</div></div>"
      );
    }

    const picked = Array.isArray(s.tools) ? s.tools : [];

    const now = card("The site they have now",
      chipGroup(ID, "platform", "What's it built on?", s.platform, PLATFORM, {
        help: "Look at the footer or ask the web company if the owner doesn't know.",
      }) +
      chipGroup(ID, "owns", "Do they own it?", s.owns, OWNS, {
        help: "Some web companies own the site, or even the domain, and the client only rents it. " +
          "Find out now: getting it handed over can take weeks.",
      }));

    const keep = card("Keep or change",
      '<div class="fields one" style="margin-top:16px">' +
        field(ID, "keep", "What has to stay?", v("keep"), {
          type: "longtext", rows: 3,
          placeholder: "The About page story, the photo of the first truck, the warranty wording",
          help: "Pages, wording, photos or a section the owner is proud of.",
        }) +
        field(ID, "change", "What do they want changed?", v("change"), {
          type: "longtext", rows: 3,
          placeholder: "Looks dated, hard to use on a phone, customers can't find the phone number",
          help: "What they hate, or what customers complain about.",
        }) +
      "</div>");

    const tools = card("Tools on the site",
      chipGroup(ID, "tools", "Which of these do they use?", picked, TOOLS, {
        multi: true,
        help: "Tap each one they use and name it, so we carry it over or install it on the new site.",
      }) +
      (picked.length
        ? '<div class="fields two" style="margin-top:6px">' +
            TOOLS.filter((t) => picked.indexOf(t.value) > -1).map((t) =>
              field(ID, toolKey(t.value), t.label + ": which one?", v(toolKey(t.value)), { placeholder: t.placeholder })
            ).join("") +
          "</div>"
        : "") +
      '<div class="fields one" style="margin-top:4px">' +
        field(ID, "embeds", "Anything else on the site", v("embeds"), {
          placeholder: "YouTube video on the home page, BBB badge, Google Map",
          help: "Anything else that's embedded and has to come across.",
        }) +
      "</div>");

    const must = card("Must-haves on the new site",
      chipGroup(ID, "pages", "Pages they need", s.pages, PAGES, {
        multi: true,
        help: "On top of the service and city pages we build anyway.",
      }) +
      '<div class="fields one" style="margin-top:4px">' +
        field(ID, "badges", "Licenses and badges to show", v("badges"), {
          type: "longtext", rows: 2,
          placeholder: "License #MPL-12345, BBB A+, NATE certified, Carrier Factory Authorized Dealer, veteran-owned",
          help: "License numbers too: some states require them on the site.",
        }) +
      "</div>" +
      chipGroup(ID, "spanish", "A Spanish version?", s.spanish, SPANISH));

    return (
      sectionHeadFor(this, ctx) +
      skipRow(ID, isSkipped(ctx.state, ID)) +
      now + keep + tools + must
    );
  },

  status(ctx) {
    if (!websiteOn(ctx.state)) return "done";
    return statusFor(ctx.state.m[ID], CORE);
  },

  summary(ctx) {
    const s = ctx.state.m[ID] || {};
    if (!Object.keys(s).length) return null;

    const rows = [];
    const put = (k, val) => { if (filled(val)) rows.push([k, val]); };
    put("Built on", label(PLATFORM, s.platform));
    put("Who owns it", label(OWNS, s.owns));
    put("Keep", s.keep);
    put("Change", s.change);
    put("Pages they need", labels(PAGES, s.pages));
    put("Licenses and badges", s.badges);
    put("Spanish version", label(SPANISH, s.spanish));
    put("Also on the site", s.embeds);

    const picked = Array.isArray(s.tools) ? s.tools : [];
    const body = TOOLS.filter((t) => picked.indexOf(t.value) > -1)
      .map((t) => [t.label, s[toolKey(t.value)] || "Not named yet"]);

    const open = [];
    if (s.owns === "agency") {
      open.push({ what: "Website ownership", detail: "Their web company owns the site. Transfer or admin access has to be sorted before the build",
        ask: "Ask your web company to transfer the website and domain to you, or give us admin access." });
    } else if (s.owns === "unsure") {
      open.push({ what: "Website ownership", detail: "Nobody knows who owns the site",
        ask: "Find out who owns your website and domain: you, or the company that built it." });
    }
    const unnamed = TOOLS.filter((t) => picked.indexOf(t.value) > -1 && !filled(s[toolKey(t.value)]));
    if (unnamed.length) {
      open.push({ what: "Website tools", detail: "Not named yet: " + unnamed.map((t) => t.label).join(", "),
        ask: "Tell us which " + unnamed.map((t) => t.label.toLowerCase()).join(", ") + " you use on your website." });
    }

    const out = { rows, open };
    if (body.length) out.table = { head: ["tool", "which one"], body };
    return out;
  },
};
