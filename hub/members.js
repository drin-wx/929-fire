import {
  state, db, ref, set, get, push, remove, $, view, esc, label, avatar, can, isManager, card, head,
  openDialog, toast, fail, when,
} from "/hub/core.js";

const FIELDS = {
  "Personal Information": [
    "callsign*", "username", "lastName*", "firstName*", "middleName", "suffix", "presentAddress", "postalCode",
    "city", "citizenship", "sex:Male|Female", "civilStatus:Single|Married|Widowed|Separated", "height", "weight",
    "dateOfBirth@date", "birthplace",
  ],
  "Emergency Contact Information": [
    "emergencyContactName", "emergencyContactAddress", "emergencyContactPhoneNumber@tel",
    "emergencyContactRelationship",
  ],
  "Organization Information": [
    "position*:Officer|Member", "appointment", "memberStatus*:Active|Call of Attention|Not Active|Non-Member",
    "memberNumber", "authorityId",
  ],
};
const parse = (spec) => {
  const [, key, required, type, options] = spec.match(/^(\w+)(\*?)(?:@(\w+))?(?::(.+))?$/);
  return { key, required, type, options };
};
const statusClass = (s) => (s === "Active" ? "pill-green" : s === "Call of Attention" ? "pill-amber" : "pill-grey");
const fullName = (m) => `${m.lastName || ""}, ${m.firstName || ""} ${m.middleName || ""} ${m.suffix || ""}`.trim();

let term = "";
let sortBy = "lastName";
let status = "";

export function memberStats(list) {
  return {
    total: list.length,
    active: list.filter((m) => m.memberStatus === "Active").length,
    attention: list.filter((m) => m.memberStatus === "Call of Attention").length,
    officers: list.filter((m) => m.position === "Officer").length,
  };
}

// Keeps the name list used by Monthly Contribution, and the Dashboard totals, up to date.
export async function publishSummaries() {
  if (!isManager() || !can("members")) return;
  const roster = Object.fromEntries(
    state.members.map((m) => [m.id, { firstName: m.firstName || "", lastName: m.lastName || "", callsign: m.callsign || "" }]),
  );
  const flat = (r) =>
    JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k].firstName, r[k].lastName, r[k].callsign]));
  const summary = memberStats(state.members);
  try {
    const current = (await get(ref(db, "hub/roster"))).val() || {};
    if (flat(current) !== flat(roster)) await set(ref(db, "hub/roster"), roster);
    const stored = (await get(ref(db, "hub/stats/members"))).val() || {};
    if (Object.keys(summary).some((key) => stored[key] !== summary[key]))
      await set(ref(db, "hub/stats/members"), summary);
  } catch (error) {
    console.warn("Summary not updated.", error);
  }
}

export const memberCards = (list) =>
  `<div class="people">${list
    .map(
      (m) => `<button type="button" class="person" data-profile="${esc(m.id)}">
        ${avatar("", `${m.firstName} ${m.lastName}`, 46)}
        <span><b>${esc(fullName(m))}</b><small>${esc(m.callsign)} · ${esc(m.position)}</small></span>
        <span class="pill ${statusClass(m.memberStatus)}">${esc(m.memberStatus)}</span>
      </button>`,
    )
    .join("")}</div>`;

export function showProfile(id) {
  const m = state.members.find((x) => x.id === id);
  if (!m) return;
  const dialog = openDialog(`
    <div class="profile">${avatar("", `${m.firstName} ${m.lastName}`, 72)}
      <div><h2>${esc(fullName(m))}</h2><p>${esc(m.callsign)} · ${esc(m.position)} <span class="pill ${statusClass(m.memberStatus)}">${esc(m.memberStatus)}</span></p></div></div>
    ${Object.entries(FIELDS)
      .map(
        ([title, fields]) =>
          `<h3>${title}</h3><dl class="facts">${fields.map(parse).map(({ key }) => `<div><dt>${label(key)}</dt><dd>${esc(m[key]) || "—"}</dd></div>`).join("")}</dl>`,
      )
      .join("")}
    ${m.updatedAt ? `<p class="hint">Last updated ${esc(when(m.updatedAt))} by ${esc(m.updatedBy)}</p>` : ""}
    <div class="row end">${isManager() ? '<button type="button" class="b alt" data-delete>Delete</button><button type="button" class="b" data-edit>Edit</button>' : ""}<button type="button" class="b alt" data-close>Close</button></div>`);
  dialog.querySelector("[data-edit]")?.addEventListener("click", () => memberForm(m));
  dialog.querySelector("[data-delete]")?.addEventListener("click", async () => {
    if (!confirm(`Delete the record of ${fullName(m)}? This cannot be undone.`)) return;
    try {
      await remove(ref(db, `hub/members/${m.id}`));
      dialog.close();
      toast("Member deleted.");
    } catch (error) {
      fail(error);
    }
  });
}

function memberForm(m = {}) {
  const id = m.id || push(ref(db, "hub/members")).key;
  const field = (spec) => {
    const { key, required, type, options } = parse(spec);
    const attributes = `name="${key}" ${required ? "required" : ""}`;
    const control = options
      ? `<select ${attributes}><option value=""></option>${options.split("|").map((o) => `<option ${m[key] === o ? "selected" : ""}>${o}</option>`).join("")}</select>`
      : `<input ${attributes} type="${type || "text"}" value="${esc(m[key])}">`;
    return `<label>${label(key)}${required}${control}</label>`;
  };
  const discard = (event) => {
    event?.preventDefault();
    if (confirm("Discard your changes?")) dialog.close();
  };
  const dialog = openDialog(
    `<form><h2>${m.id ? "Edit" : "Create"} Member</h2>${Object.entries(FIELDS)
      .map(([title, fields]) => `<h3>${title}</h3><div class="grid">${fields.map(field).join("")}</div>`)
      .join("")}<p role="status"></p><div class="row end"><button class="b">Save</button><button type="button" class="b alt" data-cancel>Cancel</button></div></form>`,
    discard,
  );
  const form = $("form", dialog);
  $("[data-cancel]", form).onclick = discard;
  form.onsubmit = async (event) => {
    event.preventDefault();
    const save = $("button", form);
    save.disabled = true;
    try {
      await set(ref(db, `hub/members/${id}`), {
        ...Object.fromEntries(new FormData(form)),
        updatedAt: Date.now(),
        updatedBy: state.user.email,
      });
      dialog.close();
      toast("Member saved.");
    } catch (error) {
      $("[role=status]", form).textContent = "Save failed.";
      save.disabled = false;
      fail(error);
    }
  };
}

function list() {
  const q = term.trim().toLowerCase();
  const found = state.members
    .filter((m) => (!q || Object.values(m).join(" ").toLowerCase().includes(q)) && (!status || m.memberStatus === status))
    .sort((a, b) => String(a[sortBy] || "").localeCompare(String(b[sortBy] || "")));
  const s = memberStats(state.members);
  $("#mstats").innerHTML =
    card("Total Members", s.total, "", "members") + card("Active Members", s.active, "green", "check") +
    card("Call of Attention", s.attention, "amber", "security") + card("Total Officers", s.officers, "", "user");
  $("#mlist").innerHTML = `<h3>Member Directory <small>${found.length} record${found.length === 1 ? "" : "s"}</small></h3>
    ${found.length ? memberCards(found) : '<p class="empty">No members found.</p>'}`;
  $("#mlist").querySelectorAll("[data-profile]").forEach((b) => (b.onclick = () => showProfile(b.dataset.profile)));
}

export const members = {
  render() {
    view.innerHTML = `
      ${head("Members", "Classified member and officer information", isManager() ? '<button type="button" class="b" id="mnew">Add member</button>' : "")}
      <div class="stats" id="mstats"></div>
      <section class="panel filters">
        <input id="q" type="search" placeholder="Search name, username, callsign, member number…" aria-label="Search members" value="${esc(term)}">
        <label class="inline">Status <select id="mstatus"><option value="">All</option>${["Active", "Call of Attention", "Not Active", "Non-Member"].map((s) => `<option ${s === status ? "selected" : ""}>${s}</option>`).join("")}</select></label>
        <label class="inline">Sort by <select id="msort"><option value="lastName">Name</option><option value="callsign" ${sortBy === "callsign" ? "selected" : ""}>Callsign</option></select></label>
      </section>
      <section class="panel" id="mlist"></section>`;
    $("#mnew")?.addEventListener("click", () => memberForm());
    $("#q").oninput = (e) => ((term = e.target.value), list());
    $("#mstatus").onchange = (e) => ((status = e.target.value), list());
    $("#msort").onchange = (e) => ((sortBy = e.target.value), list());
    list();
  },
  refresh(source) {
    if (source === "members" && $("#mlist")) list();
  },
};
