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

import { esc, sectionHeadFor, skipRow, rowGroup, filled } from "../ui.js";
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
    handles: "Sets the strategy for your account, and the person to go to if anything isn't right." },
  { name: "Craig Noonan", role: "Senior Account Manager", email: "cnoonan@servicescalers.com", photo: "assets/team/craig.jpg",
    handles: "Your day-to-day contact. Weekly updates, the launch, and the first person to call for anything." },
  { name: "Emily Aldred", role: "Account Manager", email: "emily@servicescalers.com", photo: "assets/team/emily.jpg",
    handles: "Keeps the launch moving: access, Google Business Profile and Local Services Ads setup, and follow-ups." },
];

// Slack profile photos (b81), keyed by email so someone re-added by hand on
// an edited team still gets theirs. Only files under assets/team/ are ever
// used: rows come from share links, and a link must not pick the image.
const PHOTO_BY_EMAIL = {};
DEFAULT_TEAM.forEach((p) => { PHOTO_BY_EMAIL[p.email] = p.photo; });
const PHOTO_RE = /^assets\/team\/[a-z0-9-]+\.jpg$/;

function photoFor(p) {
  const own = String(p.photo || "");
  if (PHOTO_RE.test(own)) return own;
  return PHOTO_BY_EMAIL[String(p.email || "").trim().toLowerCase()] || "";
}

function defaultTeam() {
  return DEFAULT_TEAM.map((p) => ({ ...p }));
}

/** True once the AM has made the team this account's own. */
function edited(state) {
  return Array.isArray(getField(state, ID, "ours", null));
}

/** Rows with anything in them, in the order they were entered. */
function people(state) {
  const rows = edited(state) ? getRows(state, ID, "ours") : DEFAULT_TEAM;
  return rows.filter((r) => r && (filled(r.name) || filled(r.role)));
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function personCard(p) {
  return (
    '<div class="tm-card">' +
      (photoFor(p)
        ? '<img class="tm-av tm-photo" src="' + esc(photoFor(p)) + '" alt="" width="64" height="64">'
        : '<div class="tm-av" aria-hidden="true">' + esc(initials(p.name)) + "</div>") +
      "<div>" +
        '<div class="tm-name">' + (filled(p.name) ? esc(p.name) : '<span class="tm-tbc">Name to come</span>') + "</div>" +
        (filled(p.role) ? '<div class="tm-role">' + esc(p.role) + "</div>" : "") +
        (filled(p.email)
          ? '<a class="tm-mail" href="mailto:' + esc(String(p.email).trim()) + '">' + esc(String(p.email).trim()) + "</a>"
          : "") +
        (filled(p.handles) ? '<div class="tm-what">' + esc(p.handles) + "</div>" : "") +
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

    return (
      sectionHeadFor(this, ctx) +
      skipRow(ID, isSkipped(ctx.state, ID)) +

      '<div class="card">' +
        '<div class="mlabel">From Service Scalers</div>' +
        (shown.length
          ? '<div class="tm-grid">' + shown.map(personCard).join("") + "</div>"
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
              }) +
            "</div>" +
          "</div>"
        : "")
    );
  },

  status(ctx) {
    const list = people(ctx.state);
    if (!list.length) return "empty";
    return list.every((p) => filled(p.name)) ? "done" : "partial";
  },

  summary(ctx) {
    const list = people(ctx.state);
    if (!list.length) return null;
    return {
      rows: [],
      table: {
        head: ["who", "role", "email", "what they handle"],
        body: list.map((p) => [p.name || "To come", p.role || "", p.email || "", p.handles || ""]),
      },
    };
  },
};
