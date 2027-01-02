// Regular Members and Regular Youth. Both use the same screens, but each keeps its own
// Firebase collection (hub/members and hub/youth), so one can never change the other.
import {
  state, db, ref, set, get, push, remove, $, view, esc, label, avatar, safeAvatar, can, isManager, card, head,
  openDialog, toast, fail, when,
} from "/hub/core.js";

const KINDS = {
  members: {
    title: "Regular Members", one: "Member", path: "hub/members", stats: "hub/stats/members",
    subtitle: "Classified member and officer information", add: "Add member", directory: "Member Directory",
    total: "Total Members", active: "Active Members",
  },
  youth: {
    title: "Regular Youth", one: "Youth Member", path: "hub/youth", stats: "hub/stats/youth",
    subtitle: "Classified youth member information · not part of Monthly Contribution", add: "Add Youth Member",
    directory: "Youth Member Directory", total: "Total Youth Members", active: "Active Youth Members",
  },
};

const FIELDS = {
  "Personal Information": [
    "avatarUrl@url", "callsign*", "username", "lastName*", "firstName*", "middleName", "suffix", "presentAddress",
    "postalCode", "city", "citizenship", "sex:Male|Female", "civilStatus:Single|Married|Widowed|Separated",
    "height", "weight", "dateOfBirth@date", "birthplace",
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
const titleOf = (key) => (key === "avatarUrl" ? "Avatar URL" : label(key));
const statusClass = (s) => (s === "Active" ? "pill-green" : s === "Call of Attention" ? "pill-amber" : "pill-grey");
const fullName = (m) => `${m.lastName || ""}, ${m.firstName || ""} ${m.middleName || ""} ${m.suffix || ""}`.trim();
const shortName = (m) => `${m.firstName || ""} ${m.lastName || ""}`.trim();
const searchText = (m) => Object.entries(m).filter(([k]) => k !== "avatarUrl" && k !== "id").map(([, v]) => v).join(" ").toLowerCase();

export function memberStats(list) {
  return {
    total: list.length,
    active: list.filter((m) => m.memberStatus === "Active").length,
    attention: list.filter((m) => m.memberStatus === "Call of Attention").length,
    officers: list.filter((m) => m.position === "Officer").length,
  };
}

async function publishStats(kind) {
  const summary = memberStats(state[kind]);
  const stored = (await get(ref(db, KINDS[kind].stats))).val() || {};
  if (Object.keys(summary).some((key) => stored[key] !== summary[key])) await set(ref(db, KINDS[kind].stats), summary);
}

// Keeps the name list used by Monthly Contribution, and the Dashboard totals, up to date.
// Only Regular Members go into the contribution name list.
export async function publishSummaries() {
  if (!isManager() || !can("members")) return;
  const roster = Object.fromEntries(
    state.members.map((m) => [m.id, { firstName: m.firstName || "", lastName: m.lastName || "", callsign: m.callsign || "" }]),
  );
  const flat = (r) =>
    JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k].firstName, r[k].lastName, r[k].callsign]));
  try {
    const current = (await get(ref(db, "hub/roster"))).val() || {};
    if (flat(current) !== flat(roster)) await set(ref(db, "hub/roster"), roster);
    await publishStats("members");
  } catch (error) {
    console.warn("Summary not updated.", error);
  }
}

export async function publishYouthSummary() {
  if (!isManager() || !can("youth")) return;
  try {
    await publishStats("youth");
  } catch (error) {
    console.warn("Summary not updated.", error);
  }
}

export const memberCards = (list, kind = "members") =>
  `<div class="people">${list
    .map(
      (m) => `<button type="button" class="person" data-profile="${esc(m.id)}" data-kind="${kind}">
        ${avatar(m.avatarUrl, shortName(m), 52)}
        <span><b>${esc(fullName(m))}</b><small>${esc(m.callsign)} · ${esc(m.position)}${kind === "youth" ? " · Youth" : ""}</small></span>
        <span class="pill ${statusClass(m.memberStatus)}">${esc(m.memberStatus)}</span>
      </button>`,
    )
    .join("")}</div>`;

export function showProfile(id, kind = "members") {
  const info = KINDS[kind];
  const m = state[kind].find((x) => x.id === id);
  if (!m) return;
  const dialog = openDialog(`
    <div class="profile">${avatar(m.avatarUrl, shortName(m), 88)}
      <div><h2>${esc(fullName(m))}</h2><p>${esc(m.callsign)} · ${esc(m.position)} <span class="pill ${statusClass(m.memberStatus)}">${esc(m.memberStatus)}</span></p></div></div>
    ${Object.entries(FIELDS)
      .map(
        ([title, fields]) =>
          `<h3>${title}</h3><dl class="facts">${fields.map(parse).filter((f) => f.key !== "avatarUrl").map(({ key }) => `<div><dt>${titleOf(key)}</dt><dd>${esc(m[key]) || "—"}</dd></div>`).join("")}</dl>`,
      )
      .join("")}
    ${m.updatedAt ? `<p class="hint">Last updated ${esc(when(m.updatedAt))} by ${esc(m.updatedBy)}</p>` : ""}
    <div class="row end dialog-actions">${isManager() ? '<button type="button" class="b alt" data-delete>Delete</button><button type="button" class="b" data-edit>Edit</button>' : ""}<button type="button" class="b alt" data-close>Close</button></div>`);
  dialog.scrollTop = 0;
  dialog.querySelector("[data-edit]")?.addEventListener("click", () => memberForm(kind, m));
  dialog.querySelector("[data-delete]")?.addEventListener("click", async () => {
    if (!confirm(`Delete the record of ${fullName(m)}? This cannot be undone.`)) return;
    try {
      await remove(ref(db, `${info.path}/${m.id}`));
      dialog.close();
      toast(`${info.one} deleted.`);
    } catch (error) {
      fail(error);
    }
  });
}

function memberForm(kind, m = {}) {
  const info = KINDS[kind];
  const id = m.id || push(ref(db, info.path)).key;
  let changed = false;
  const field = (spec) => {
    const { key, required, type, options } = parse(spec);
    if (key === "avatarUrl")
      return `<div class="wide avatar-field"><span id="av-preview"></span><label>Avatar URL<input name="avatarUrl" type="url" inputmode="url" maxlength="1000" placeholder="https://example.com/photo.jpg" value="${esc(m.avatarUrl)}"><small class="hint" id="av-note" role="status"></small></label></div>`;
    const attributes = `name="${key}" ${required ? "required" : ""}`;
    const control = options
      ? `<select ${attributes}><option value=""></option>${options.split("|").map((o) => `<option ${m[key] === o ? "selected" : ""}>${o}</option>`).join("")}</select>`
      : `<input ${attributes} type="${type || "text"}" value="${esc(m[key])}" maxlength="200">`;
    return `<label>${titleOf(key)}${required ? " <em>required</em>" : ""}${control}</label>`;
  };
  const discard = (event) => {
    event?.preventDefault();
    if (!changed || confirm("Discard your changes?")) dialog.close();
  };
  const dialog = openDialog(
    `<form><h2>${m.id ? "Edit" : "Add"} ${info.one}</h2>${Object.entries(FIELDS)
      .map(([title, fields]) => `<h3>${title}</h3><div class="grid roomy">${fields.map(field).join("")}</div>`)
      .join("")}<p role="status" class="form-status"></p><div class="row end dialog-actions"><button class="b">Save</button><button type="button" class="b alt" data-cancel>Cancel</button></div></form>`,
    discard,
  );
  dialog.scrollTop = 0;
  const form = $("form", dialog);
  const url = form.elements.avatarUrl;
  const preview = () => {
    const value = url.value.trim();
    const note = $("#av-note", form);
    $("#av-preview", form).innerHTML = avatar(value, shortName(Object.fromEntries(new FormData(form))), 84);
    note.textContent = !value
      ? "Optional. Without a picture, initials are shown."
      : !safeAvatar(value)
        ? "Use an address that starts with https://"
        : "";
    const image = $("#av-preview img", form);
    image?.addEventListener("error", () => (note.textContent = "That address does not load as a picture. Initials will be shown."));
  };
  preview();
  url.oninput = preview;
  form.oninput = (event) => {
    changed = true;
    if (event.target !== url && !safeAvatar(url.value.trim())) preview();
  };
  $("[data-cancel]", form).onclick = discard;
  form.onsubmit = async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    data.avatarUrl = data.avatarUrl.trim();
    if (data.avatarUrl && !safeAvatar(data.avatarUrl)) {
      $(".form-status", form).textContent = "The avatar address must start with https://";
      return url.focus();
    }
    const save = $("button", form);
    save.disabled = true;
    try {
      await set(ref(db, `${info.path}/${id}`), { ...data, updatedAt: Date.now(), updatedBy: state.user.email });
      dialog.close();
      toast(`${info.one} saved.`);
    } catch (error) {
      $(".form-status", form).textContent = "Save failed.";
      save.disabled = false;
      fail(error);
    }
  };
}

function directoryPage(kind) {
  const info = KINDS[kind];
  let term = "";
  let sortBy = "lastName";
  let status = "";

  function list() {
    const q = term.trim().toLowerCase();
    const all = state[kind];
    const found = all
      .filter((m) => (!q || searchText(m).includes(q)) && (!status || m.memberStatus === status))
      .sort((a, b) => String(a[sortBy] || "").localeCompare(String(b[sortBy] || "")));
    const s = memberStats(all);
    $("#mstats").innerHTML =
      card(info.total, s.total, "", kind) + card(info.active, s.active, "green", "check") +
      card("Call of Attention", s.attention, "amber", "security") +
      (kind === "members" ? card("Total Officers", s.officers, "", "user") : "");
    $("#mlist").innerHTML = `<h3>${info.directory} <small>${found.length} record${found.length === 1 ? "" : "s"}</small></h3>
      ${found.length ? memberCards(found, kind) : `<p class="empty">${all.length ? "Nothing matches your search." : "No records yet."}</p>`}`;
    $("#mlist").querySelectorAll("[data-profile]").forEach((b) => (b.onclick = () => showProfile(b.dataset.profile, kind)));
  }

  return {
    render() {
      view.innerHTML = `
        ${head(info.title, info.subtitle, isManager() ? `<button type="button" class="b" id="mnew">${info.add}</button>` : "")}
        <div class="stats" id="mstats"></div>
        <section class="panel filters">
          <input id="q" type="search" placeholder="Search name, callsign, member number…" aria-label="Search ${info.title}" value="${esc(term)}">
          <label class="inline">Status <select id="mstatus"><option value="">All</option>${["Active", "Call of Attention", "Not Active", "Non-Member"].map((s) => `<option ${s === status ? "selected" : ""}>${s}</option>`).join("")}</select></label>
          <label class="inline">Sort by <select id="msort"><option value="lastName">Name</option><option value="callsign" ${sortBy === "callsign" ? "selected" : ""}>Callsign</option></select></label>
        </section>
        <section class="panel" id="mlist"></section>`;
      $("#mnew")?.addEventListener("click", () => memberForm(kind));
      $("#q").oninput = (e) => ((term = e.target.value), list());
      $("#mstatus").onchange = (e) => ((status = e.target.value), list());
      $("#msort").onchange = (e) => ((sortBy = e.target.value), list());
      list();
    },
    refresh(source) {
      if (source === kind && $("#mlist")) list();
    },
  };
}

export const members = directoryPage("members");
export const youth = directoryPage("youth");
