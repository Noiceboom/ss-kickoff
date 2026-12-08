// ============================================================
// 15 — Meet the team
// ============================================================
//
// Who is on this account at Service Scalers, and what each of them does
// for the client. Kickoff only: on a sales call there is no team yet.
//
// The people are rows the AM fills in (or a client file pre-fills), never
// a hard-coded roster: who's on an account changes, and a wrong name on a
// client-facing screen is worse than a blank one. The standard roles are a
// seed, filtered by what the intro says this client bought.

import { esc, sectionHeadFor, skipRow, rowGroup, filled } from "../ui.js";
import { isSkipped, getRows, getField } from "../state.js";

const ID = "team";

const COLS = [
  { key: "name", label: "Name", placeholder: "Emily", width: "170px" },
  { key: "role", label: "Role", placeholder: "Account manager", width: "200px" },
  { key: "handles", label: "What they handle for you", placeholder: "Your day-to-day contact and weekly updates" },
];

// `bucket` ties a role to an intro offer switch; null means every account.
export const STANDARD_ROLES = [
  { bucket: null, role: "Account manager",
    handles: "Your day-to-day contact. Weekly updates, and the first person to call for anything." },
  { bucket: "noPaid", role: "Paid ads",
    handles: "Google Ads, Local Services Ads and Meta: the build, budgets and weekly tuning." },
  { bucket: "noOrganic", role: "SEO & Google Business Profile",
    handles: "Rankings, the map pack, reviews and the content behind them." },
  { bucket: "noWebsite", role: "Websites",
    handles: "Designs, the build and hosting." },
];

function standardTeam(ctx) {
  return STANDARD_ROLES
    .filter((r) => !r.bucket || !getField(ctx.state, "intro", r.bucket, false))
    .map((r) => ({ name: "", role: r.role, handles: r.handles }));
}

/** Rows with anything in them, in the order they were entered. */
function people(state) {
  return getRows(state, ID, "ours").filter((r) => r && (filled(r.name) || filled(r.role)));
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function personCard(p) {
  return (
    '<div class="tm-card">' +
      '<div class="tm-av" aria-hidden="true">' + esc(initials(p.name)) + "</div>" +
      "<div>" +
        '<div class="tm-name">' + (filled(p.name) ? esc(p.name) : '<span class="tm-tbc">Name to come</span>') + "</div>" +
        (filled(p.role) ? '<div class="tm-role">' + esc(p.role) + "</div>" : "") +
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

  seeds: { ours: standardTeam },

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
          : '<div class="tm-grid">' + standardTeam(ctx).map(personCard).join("") + "</div>" +
            '<div style="margin-top:16px"><button class="btn ghost sm" data-seedrows="' + ID + '|ours">' +
              "Add the names for this account</button></div>") +
      "</div>" +

      (rows.length
        ? '<div class="card">' +
            '<div class="mlabel">Edit the team</div>' +
            '<div style="margin-top:14px">' +
              rowGroup(ID, "ours", COLS, rows, {
                addLabel: "Add someone",
                empty: "Nobody added yet.",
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
        head: ["who", "role", "what they handle"],
        body: list.map((p) => [p.name || "To come", p.role || "", p.handles || ""]),
      },
    };
  },
};
