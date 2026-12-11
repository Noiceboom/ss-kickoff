// ============================================================
// 15 — Meet the team
// ============================================================
//
// Who is on this account at Service Scalers, and what each of them does
// for the client. Kickoff only: on a sales call there is no team yet.
//
// A fixed team (b84): Sam, Craig and Emily. No editing on the call, no
// skip: the screen is three cards, and the client clicks the card of the
// account manager they want. The one picked is highlighted and moves up;
// the other's copy becomes "your point of contact when <lead> is out of office".
// Nobody picked: both read the same. Click it again to unpick.
//
// Rows saved by the b80-b83 "Edit the team" editor (`team.ours`) are
// ignored, so a browser that edited the team then still shows this one.

import { esc, filled } from "../ui.js";
import { getField } from "../state.js";

const ID = "team";

export const DEFAULT_TEAM = [
  { name: "Sam Preston", role: "CEO", email: "sam@servicescalers.com", photo: "assets/team/sam.jpg",
    handles: "Founded Service Scalers." },
  // Craig's and Emily's copy is left blank on purpose: it comes from who is
  // picked as account manager (see handlesFor). Typed copy always wins.
  { name: "Craig Noonan", role: "Account Manager", email: "cnoonan@servicescalers.com", photo: "assets/team/craig.jpg",
    handles: "" },
  { name: "Emily Aldred", role: "Account Manager", email: "emily@servicescalers.com", photo: "assets/team/emily.jpg",
    handles: "" },
];

// The two account managers a client can choose between. `key` is what is
// stored in `team.am`, so it must never change.
export const AMS = [
  { key: "craig", first: "Craig", email: "cnoonan@servicescalers.com" },
  { key: "emily", first: "Emily", email: "emily@servicescalers.com" },
];

export const AM_COPY = "Your day-to-day contact. Weekly updates, the launch, and the first person to call for anything.";
export function backupCopy(leadFirst) {
  return "Your point of contact when " + leadFirst + " is out of office. Fully up to speed on your account.";
}

// Slack profile photos (b81), keyed by email so someone re-added by hand on
// an edited team still gets theirs. Only files under assets/team/ are ever
// used: rows come from share links, and a link must not pick the image.
const PHOTO_BY_EMAIL = {};
DEFAULT_TEAM.forEach((p) => { PHOTO_BY_EMAIL[p.email] = p.photo; });
const PHOTO_RE = /^assets\/team\/[a-z0-9-]+\.jpg$/;

function emailOf(p) {
  return String((p && p.email) || "").trim().toLowerCase();
}

function photoFor(p) {
  const own = String(p.photo || "");
  if (PHOTO_RE.test(own)) return own;
  return PHOTO_BY_EMAIL[emailOf(p)] || "";
}

/** Which of the two account managers this person is, if either. */
function amOf(p) {
  const hit = AMS.filter((a) => a.email === emailOf(p))[0];
  return hit ? hit.key : "";
}

/** The account manager picked for this client, or "" if nobody yet. */
function leadAm(state) {
  const v = getField(state, ID, "am", "");
  return AMS.some((a) => a.key === v) ? v : "";
}

/** Typed copy wins; an account manager's copy follows who was picked. */
function handlesFor(p, lead) {
  if (filled(p.handles)) return String(p.handles);
  const me = amOf(p);
  if (!me) return "";
  if (!lead || lead === me) return AM_COPY;
  return backupCopy(AMS.filter((a) => a.key === lead)[0].first);
}

/** The team, account manager ahead of the backup once one is picked. */
function people(state) {
  const rows = DEFAULT_TEAM.slice();
  const lead = leadAm(state);
  if (!lead) return rows;
  const li = rows.findIndex((r) => amOf(r) === lead);
  const bi = rows.findIndex((r) => amOf(r) && amOf(r) !== lead);
  if (li > -1 && bi > -1 && bi < li) {
    const [moved] = rows.splice(li, 1);
    rows.splice(bi, 0, moved);
  }
  return rows;
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function personCard(p, lead) {
  const me = amOf(p);
  const isLead = !!lead && me === lead;
  const what = handlesFor(p, lead);
  return (
    (me
      ? '<div class="tm-card tm-pick' + (isLead ? " tm-lead" : "") + '" role="button" tabindex="0"' +
          ' aria-pressed="' + isLead + '" data-chip="' + ID + "|am|" + me + '" data-multi="0"' +
          ' aria-label="' + esc((isLead ? "Your account manager: " : "Choose ") + p.name) + '">'
      : '<div class="tm-card">') +
      (photoFor(p)
        ? '<img class="tm-av tm-photo" src="' + esc(photoFor(p)) + '" alt="" width="64" height="64">'
        : '<div class="tm-av" aria-hidden="true">' + esc(initials(p.name)) + "</div>") +
      "<div>" +
        (isLead ? '<div class="tm-badge">Your account manager</div>' : "") +
        '<div class="tm-name">' + (filled(p.name) ? esc(p.name) : '<span class="tm-tbc">Name to come</span>') + "</div>" +
        (filled(p.role) ? '<div class="tm-role">' + esc(p.role) + "</div>" : "") +
        (filled(p.email)
          ? '<a class="tm-mail" href="mailto:' + esc(String(p.email).trim()) + '">' + esc(String(p.email).trim()) + "</a>"
          : "") +
        (what ? '<div class="tm-what">' + esc(what) + "</div>" : "") +
      "</div>" +
    "</div>"
  );
}

export default {
  id: ID,
  nav: "Meet the team",
  title: "Meet the team.",
  lede: "",
  skippable: false,
  // b86: drawn on the intro page, not as a screen of its own. Keeps its id
  // and state (`team.am`), so the readout and exports are unchanged.
  embedIn: "intro",

  render(ctx) {
    const lead = leadAm(ctx.state);
    return (
      '<div class="panel">' +
        '<div class="ph"><div><h2>Meet the team</h2></div><span class="ptag">Service Scalers</span></div>' +
        '<div class="tm-grid">' + people(ctx.state).map((p) => personCard(p, lead)).join("") + "</div>" +
      "</div>"
    );
  },

  status(ctx) {
    return leadAm(ctx.state) ? "done" : "partial";
  },

  summary(ctx) {
    const list = people(ctx.state);
    const lead = leadAm(ctx.state);
    const leadRow = lead ? list.filter((p) => amOf(p) === lead)[0] : null;
    return {
      rows: leadRow ? [["Account manager", leadRow.name]] : [],
      table: {
        head: ["who", "role", "email", "what they handle"],
        body: list.map((p) => [p.name, p.role, p.email, handlesFor(p, lead)]),
      },
    };
  },
};
