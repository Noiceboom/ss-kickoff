// ============================================================
// 15 — Meet the team
// ============================================================
//
// Who is on this account at Service Scalers, and what each of them does
// for the client. Kickoff only: on a sales call there is no team yet.
//
// Our three are the default team (b80), so the screen reads right with no
// typing. "Edit the team" copies them into rows the AM can change for this
// account: swap someone out, add a specialist, fix a title.
//
// b83: the client picks their account manager, Craig or Emily. The one
// picked is highlighted and moves up; the other's copy becomes "your backup
// when <lead> is out of office". Nobody picked: both read the same.

import { esc, sectionHeadFor, skipRow, rowGroup, chipGroup, filled } from "../ui.js";
import { isSkipped, getRows, getField } from "../state.js";

const ID = "team";

const COLS = [
  { key: "name", label: "Name", placeholder: "Emily Aldred", width: "160px" },
  { key: "role", label: "Role", placeholder: "Account Manager", width: "170px" },
  { key: "email", label: "Email", placeholder: "name@servicescalers.com", width: "220px" },
  { key: "handles", label: "What they handle for you", placeholder: "Your day-to-day contact and weekly updates" },
];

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
  return "Your backup when " + leadFirst + " is out of office.";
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

function defaultTeam() {
  return DEFAULT_TEAM.map((p) => ({ ...p }));
}

/** True once the AM has made the team this account's own. */
function edited(state) {
  return Array.isArray(getField(state, ID, "ours", null));
}

/**
 * Rows with anything in them. The picked account manager moves ahead of
 * the backup; everyone else keeps the order they were entered in.
 */
function people(state) {
  const rows = (edited(state) ? getRows(state, ID, "ours") : DEFAULT_TEAM)
    .filter((r) => r && (filled(r.name) || filled(r.role)));
  const lead = leadAm(state);
  if (!lead) return rows;
  const li = rows.findIndex((r) => amOf(r) === lead);
  const bi = rows.findIndex((r) => amOf(r) && amOf(r) !== lead);
  if (li > -1 && bi > -1 && bi < li) {
    const out = rows.slice();
    const [moved] = out.splice(li, 1);
    out.splice(bi, 0, moved);
    return out;
  }
  return rows;
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function personCard(p, lead) {
  const isLead = !!lead && amOf(p) === lead;
  const what = handlesFor(p, lead);
  return (
    '<div class="tm-card' + (isLead ? " tm-lead" : "") + '">' +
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
  lede: "The people working on your account, and who to go to for what.",
  skippable: true,
  notePrompt: "Who they want copied in, how they like to hear from us, anyone on their side we should know.",

  seeds: { ours: defaultTeam },

  render(ctx) {
    const rows = getRows(ctx.state, ID, "ours");
    const shown = people(ctx.state);
    const lead = leadAm(ctx.state);
    const choices = AMS.filter((a) => shown.some((p) => amOf(p) === a.key));

    return (
      sectionHeadFor(this, ctx) +
      skipRow(ID, isSkipped(ctx.state, ID)) +

      '<div class="card">' +
        '<div class="mlabel">From Service Scalers</div>' +
        (choices.length
          ? '<div style="margin-top:14px">' +
              chipGroup(ID, "am", "Who's your account manager?",
                lead, choices.map((a) => ({ value: a.key, label: a.first }))) +
            "</div>"
          : "") +
        (shown.length
          ? '<div class="tm-grid">' + shown.map((p) => personCard(p, lead)).join("") + "</div>"
          : '<div class="emptyrows" style="margin-top:14px">Nobody on the team yet. Add someone below.</div>') +
        (edited(ctx.state)
          ? ""
          : '<div style="margin-top:16px"><button class="btn ghost sm" data-seedrows="' + ID + '|ours">' +
              "Edit the team for this account</button></div>") +
      "</div>" +

      (edited(ctx.state)
        ? '<div class="card">' +
            '<div class="mlabel">Edit the team</div>' +
            '<div style="margin-top:14px">' +
              rowGroup(ID, "ours", COLS, rows, {
                addLabel: "Add someone",
                empty: "Nobody added. Remove the last row and the default team comes back.",
                help: "Leave Craig's and Emily's description blank and it follows who's picked as account manager.",
              }) +
            "</div>" +
          "</div>"
        : "")
    );
  },

  status(ctx) {
    const list = people(ctx.state);
    if (!list.length) return "empty";
    if (!list.every((p) => filled(p.name))) return "partial";
    // Offering a choice nobody made yet isn't finished.
    if (list.some((p) => amOf(p)) && !leadAm(ctx.state)) return "partial";
    return "done";
  },

  summary(ctx) {
    const list = people(ctx.state);
    if (!list.length) return null;
    const lead = leadAm(ctx.state);
    const leadRow = lead ? list.filter((p) => amOf(p) === lead)[0] : null;
    return {
      rows: leadRow ? [["Account manager", leadRow.name || ""]] : [],
      table: {
        head: ["who", "role", "email", "what they handle"],
        body: list.map((p) => [p.name || "To come", p.role || "", p.email || "", handlesFor(p, lead)]),
      },
    };
  },
};
