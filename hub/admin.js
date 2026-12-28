// User Management and Access Control. Only the Super Administrator can read or write these paths.
import { MODULES, ROLES, DEFAULTS, SUPER_UID, allowed } from "/hub/access.js";
import { state, db, ref, update, $, $$, view, esc, avatar, toast, fail, head, card, icon, when } from "/hub/core.js";

let picked = null;
let draft = null;
let term = "";

function accounts() {
  const ids = new Set(
    [state.hubRoles, state.hubRequests, state.directory, state.hubPerms].flatMap((o) => Object.keys(o || {})),
  );
  ids.add(SUPER_UID);
  return [...ids]
    .map((uid) => {
      const d = state.directory[uid] || {};
      const r = state.hubRequests[uid] || {};
      const role = uid === SUPER_UID ? "super" : ROLES[state.hubRoles[uid]] ? state.hubRoles[uid] : null;
      return {
        uid,
        role,
        name: d.name || r.name || r.email || (role ? "Account without sign-in yet" : "Unknown account"),
        email: d.email || r.email || (uid === SUPER_UID ? "drin.wx@929fire.org" : "Has not opened the Hub yet"),
        avatar: d.avatar || "",
        requested: r.at,
      };
    })
    .sort((a, b) => (a.role === null) - (b.role === null) || a.name.localeCompare(b.name));
}

const badge = (role) =>
  role === "super"
    ? '<span class="pill pill-red">Super Admin</span>'
    : role
      ? `<span class="pill ${role === "admin" ? "pill-red" : role === "officer" ? "pill-amber" : "pill-grey"}">${ROLES[role]}</span>`
      : '<span class="pill pill-wait">Awaiting approval</span>';

function list() {
  const all = accounts();
  $("#ustats").innerHTML =
    card("Accounts", all.length, "", "members") +
    card("Admins", all.filter((a) => a.role === "admin").length, "", "users") +
    card("Officers", all.filter((a) => a.role === "officer").length, "amber", "security") +
    card("Awaiting approval", all.filter((a) => !a.role).length, "red", "calendar");
  const q = term.toLowerCase();
  $("#ulist").innerHTML =
    all
      .filter((a) => `${a.name} ${a.email} ${a.role || "pending"}`.toLowerCase().includes(q))
      .map(
        (a) => `<button type="button" class="person${a.uid === picked ? " on" : ""}" data-uid="${esc(a.uid)}">
          ${avatar(a.avatar, a.name, 42)}<span><b>${esc(a.name)}</b><small>${esc(a.email)}</small></span>${badge(a.role)}</button>`,
      )
      .join("") || '<p class="empty">No accounts match.</p>';
  $$("#ulist [data-uid]").forEach(
    (b) =>
      (b.onclick = () => {
        if (draft?.changed && !confirm("Discard unsaved changes?")) return;
        picked = b.dataset.uid;
        draft = null;
        list();
        editor();
        if (matchMedia("(max-width: 900px)").matches) $("#uedit").scrollIntoView({ behavior: "smooth" });
      }),
  );
}

function editor() {
  const box = $("#uedit");
  const a = accounts().find((x) => x.uid === picked);
  if (!a) {
    box.innerHTML = `<div class="empty">${icon("users", "big")}<p>Select an account to manage its role and module access.</p></div>`;
    return;
  }
  const who = `<div class="profile">${avatar(a.avatar, a.name, 64)}<div><h2>${esc(a.name)}</h2><p>${esc(a.email)}</p>${badge(a.role)}</div></div>`;
  if (a.role === "super") {
    box.innerHTML = `${who}<p class="hint">The Super Administrator always has every module. This account cannot be changed.</p>`;
    return;
  }
  if (!draft) {
    const stored = state.hubPerms[a.uid] || {};
    draft = {
      changed: false,
      role: a.role || "",
      perms: Object.fromEntries(Object.keys(MODULES).map((m) => [m, allowed("user", stored, m)])),
    };
    if (!a.role) draft.perms = { ...DEFAULTS };
  }
  box.innerHTML = `${who}
    ${a.role ? "" : `<p class="notice">This account is waiting for approval${a.requested ? ` since ${esc(when(a.requested))}` : ""}. Choose a role and save to approve it.</p>`}
    <label>Role<select id="urole"><option value="">No access (not verified)</option>${Object.entries(ROLES).map(([v, t]) => `<option value="${v}" ${draft.role === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    <p class="hint">Admin: also edits member and contribution records. Officer: also deletes documents and logistics items. User / Member: uses the enabled modules. None of them can manage accounts.</p>
    <div class="row between"><h3>Module access</h3><span><button type="button" class="link" data-all="1">All on</button> <button type="button" class="link" data-all="0">All off</button></span></div>
    <div class="perm-grid">${Object.entries(MODULES)
      .map(
        ([key, title]) =>
          `<label class="switch"><span>${icon(key)}<b>${title}</b></span><input type="checkbox" role="switch" data-perm="${key}" ${draft.perms[key] ? "checked" : ""}></label>`,
      )
      .join("")}</div>
    <div class="save-bar"><span id="dirty">${draft.changed ? "Unsaved changes" : ""}</span><button type="button" class="b" id="usave">Save changes</button></div>`;
  const touch = () => {
    draft.changed = true;
    $("#dirty").textContent = "Unsaved changes";
  };
  $("#urole").onchange = (e) => ((draft.role = e.target.value), touch());
  $$("[data-perm]").forEach((i) => (i.onchange = () => ((draft.perms[i.dataset.perm] = i.checked), touch())));
  $$("[data-all]").forEach(
    (b) =>
      (b.onclick = () => {
        Object.keys(draft.perms).forEach((k) => (draft.perms[k] = b.dataset.all === "1"));
        draft.changed = true;
        editor();
      }),
  );
  $("#usave").onclick = async (event) => {
    const uid = a.uid;
    const role = draft.role || null;
    if (!role && a.role && !confirm(`Remove all Hub access for ${a.name}?`)) return;
    event.target.disabled = true;
    const changes = { [`hubRoles/${uid}`]: role, [`hubPerms/${uid}`]: draft.perms };
    if (role) changes[`hubRequests/${uid}`] = null;
    try {
      await update(ref(db), changes);
      draft = null;
      toast("Access saved. It applies immediately.");
      list();
      editor();
    } catch (error) {
      event.target.disabled = false;
      fail(error);
    }
  };
}

export const users = {
  render() {
    draft = null;
    view.innerHTML = `
      ${head("User Management", "Roles and module access · Super Administrator only")}
      <div class="stats" id="ustats"></div>
      <div class="admin-layout">
        <section class="panel">
          <input id="uq" type="search" placeholder="Search accounts" aria-label="Search accounts" value="${esc(term)}">
          <div class="account-list" id="ulist"></div>
          <details class="add-account"><summary>Add an account by its Firebase UID</summary>
            <p class="hint">Only needed if someone is not listed. Copy the UID from Firebase Console › Authentication.</p>
            <form id="uadd" class="row"><input name="uid" required pattern="[A-Za-z0-9]{20,128}" placeholder="User UID" aria-label="User UID"><button class="b alt">Open</button></form>
          </details>
        </section>
        <section class="panel" id="uedit"></section>
      </div>`;
    $("#uq").oninput = (e) => ((term = e.target.value), list());
    $("#uadd").onsubmit = (event) => {
      event.preventDefault();
      const uid = event.target.elements.uid.value.trim();
      // Listed for this visit; it is stored once you save a role.
      state.directory = { ...state.directory, [uid]: state.directory[uid] };
      state.hubPerms = { ...state.hubPerms, [uid]: state.hubPerms[uid] || {} };
      picked = uid;
      draft = null;
      list();
      editor();
    };
    list();
    editor();
  },
  refresh(source) {
    if (!["hubRoles", "hubPerms", "hubRequests", "directory"].includes(source) || !$("#ulist")) return;
    list();
    if (!draft?.changed) {
      draft = null;
      editor();
    }
  },
};
