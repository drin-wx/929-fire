import {
  updateProfile,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  state,
  auth,
  db,
  ref,
  set,
  push,
  remove,
  $,
  $$,
  view,
  esc,
  pref,
  savePref,
  toast,
  fail,
  avatar,
  me,
  isAdmin,
  download,
} from "/hub/core.js";
import { gate } from "/hub/access.js";

const peso = (n) => "₱" + n.toLocaleString("en-PH", { minimumFractionDigits: 2 });
const MONTHS = "January February March April May June July August September October November December".split(
  " ",
);
const input = (name, value, type = "text", extra = "") =>
  `<input name="${name}" type="${type}" value="${esc(value)}" ${extra}>`;
const label = (k) => k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
const card = (title, value, extra = "") =>
  `<div class="stat ${extra}"><span>${title}</span><strong>${value}</strong></div>`;

let month = 0;
let filter = "";
let drafts = {};
let editing = null;
let formDirty = false;
let search = "";

const record = (id) => state.contrib?.["2027"]?.[month + 1]?.[id] || {};
const calc = (r) => {
  const due = +r.due || 0;
  const paid = +r.paid || 0;
  const status = due && paid >= due ? "Fully Paid" : paid ? "Partially Paid" : "Unpaid";
  return { due, paid, balance: Math.max(due - paid, 0), status };
};
const PILL = { "Fully Paid": "pill-green", "Partially Paid": "pill-amber", Unpaid: "pill-red" };

export function audit(live) {
  if (!state.unlocked.audit) return gate("audit");
  if (live && view.contains(document.activeElement) && document.activeElement.matches("input, select"))
    return;
  const rows = Object.entries(state.roster)
    .map(([id, m]) => ({ id, ...m }))
    .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`))
    .map((m) => ({
      m,
      saved: record(m.id),
      ...calc(record(m.id)),
      values: drafts[month + "_" + m.id] || record(m.id),
    }));
  const count = (status) => rows.filter((x) => x.status === status).length;
  const shown = rows.filter((x) => !filter || x.status === filter);
  const locked = isAdmin() ? "" : "readonly";

  view.innerHTML = `
    <div class="page-head"><h1>Monthly Contribution Audit 2027</h1><span class="pill pill-red">Restricted</span>
      <button type="button" class="b alt" data-relock="audit">Lock</button></div>
    <div class="stats">
      ${card("Total Collections", peso(rows.reduce((t, x) => t + x.paid, 0)))}
      ${card("Fully Paid", count("Fully Paid"), "green")}
      ${card("Partially Paid", count("Partially Paid"), "amber")}
      ${card("Unpaid", count("Unpaid"), "red")}
      ${card("Outstanding", peso(rows.reduce((t, x) => t + x.balance, 0)))}
    </div>
    <section class="panel">
      <div class="row">
        <label class="inline">Month <select id="mo">${MONTHS.map((t, i) => `<option value="${i}" ${i === month ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        <label class="inline">Status <select id="fl"><option value="">All statuses</option>${Object.keys(PILL)
          .map((s) => `<option ${s === filter ? "selected" : ""}>${s}</option>`)
          .join("")}</select></label>
        <button type="button" class="b alt" id="csv">Export CSV</button>
      </div>
      ${rows.length ? "" : '<p class="hint">No members listed yet. An administrator needs to unlock Members once to prepare this list.</p>'}
      <div class="scroll"><table class="sheet">
        <tr>${["Member Name", "Callsign", "Amount ₱", "Paid ₱", "Balance", "Status", "Notes", ""].map((h) => `<th>${h}</th>`).join("")}</tr>
        ${
          shown
            .map(
              (
                x,
              ) => `<tr data-id="${esc(x.m.id)}"><td>${esc(x.m.lastName)}, ${esc(x.m.firstName)}</td><td>${esc(x.m.callsign)}</td>
              <td>${input("due", x.values.due, "number", `min="0" step="0.01" aria-label="Amount" ${locked}`)}</td>
              <td>${input("paid", x.values.paid, "number", `min="0" step="0.01" aria-label="Paid" ${locked}`)}</td>
              <td>${peso(x.balance)}</td><td><span class="pill ${PILL[x.status]}">${x.status}</span></td>
              <td>${input("notes", x.values.notes, "text", `aria-label="Notes" ${locked}`)}</td>
              <td>${isAdmin() ? '<button type="button" class="b">Save</button>' : ""}</td></tr>`,
            )
            .join("") || '<tr><td colspan="8">No members to show.</td></tr>'
        }
      </table></div>
    </section>`;

  const values = (tr) => Object.fromEntries($$("input", tr).map((i) => [i.name, i.value]));
  $("#mo").onchange = (e) => {
    month = +e.target.value;
    e.target.blur();
    audit();
  };
  $("#fl").onchange = (e) => {
    filter = e.target.value;
    e.target.blur();
    audit();
  };
  $$("tr[data-id]", view).forEach(
    (tr) => (tr.oninput = () => (drafts[month + "_" + tr.dataset.id] = values(tr))),
  );
  $$("tr[data-id] button", view).forEach(
    (button) =>
      (button.onclick = async () => {
        const tr = button.closest("tr");
        const v = values(tr);
        if (v.due < 0 || v.paid < 0) return toast("Amounts cannot be negative.", "warn");
        button.disabled = true;
        button.textContent = "Saving…";
        delete drafts[month + "_" + tr.dataset.id];
        try {
          await set(ref(db, `hub/contrib/2027/${month + 1}/${tr.dataset.id}`), v);
          toast("Contribution saved.");
          button.blur();
          audit();
        } catch (error) {
          button.disabled = false;
          button.textContent = "Save";
          fail(error);
        }
      }),
  );
  $("#csv").onclick = () => {
    const quote = (v) =>
      `"${String(v ?? "")
        .replace(/^[=+\-@]/, "'$&")
        .replace(/"/g, '""')}"`;
    const out = [
      ["Member", "Callsign", "Amount", "Paid", "Balance", "Status", "Notes"],
      ...shown.map((x) => [
        `${x.m.lastName}, ${x.m.firstName}`,
        x.m.callsign,
        x.due,
        x.paid,
        x.balance,
        x.status,
        x.saved.notes,
      ]),
    ];
    const csv = "\ufeff" + out.map((r) => r.map(quote).join(",")).join("\n");
    download(
      URL.createObjectURL(new Blob([csv], { type: "text/csv" })),
      `contributions-2027-${MONTHS[month]}.csv`,
    );
  };
}

const LOGISTICS = ["name", "description", "quantity", "location", "status", "usageNotes", "remarks"];
const STATUS = ["Available", "In Use", "Needs Attention"];
const STATUS_PILL = ["pill-green", "pill-amber", "pill-red"];

export function logistics(live) {
  if (live && formDirty) return logisticsTable();
  const r = state.logistics[editing] || {};
  const id = editing || push(ref(db, "hub/logistics")).key;
  const list = Object.values(state.logistics);
  view.innerHTML = `
    <div class="page-head"><h1>Logistics</h1></div>
    <div class="stats">${STATUS.map((s, i) =>
      card(
        s,
        list.filter((x) => x.status === s).reduce((t, x) => t + +x.quantity, 0),
        ["green", "amber", "red"][i],
      ),
    ).join("")}</div>
    <form class="panel" id="item">
      <h3>${editing ? "Edit item" : "Add item"}</h3>
      <div class="grid">${LOGISTICS.map(
        (k) =>
          `<label>${label(k)}${
            k === "status"
              ? `<select name="status">${STATUS.map((s) => `<option ${r.status === s ? "selected" : ""}>${s}</option>`).join("")}</select>`
              : input(
                  k,
                  r[k],
                  k === "quantity" ? "number" : "text",
                  k === "name" ? "required" : k === "quantity" ? 'required min="0"' : "",
                )
          }</label>`,
      ).join("")}</div>
      <div class="row end"><button class="b">${editing ? "Update" : "Add"}</button><button type="button" class="b alt" id="clr">Clear</button></div>
    </form>
    <section class="panel">
      <div class="row between"><h3>Inventory</h3><input id="lf" type="search" placeholder="Filter items" aria-label="Filter items" value="${esc(search)}"></div>
      <div id="items"></div>
    </section>`;
  formDirty = false;
  const form = $("#item");
  form.oninput = () => (formDirty = true);
  form.onsubmit = async (event) => {
    event.preventDefault();
    event.submitter.disabled = true;
    const data = Object.fromEntries(new FormData(form));
    formDirty = false;
    try {
      await set(ref(db, `hub/logistics/${id}`), data);
      editing = null;
      toast("Logistics record saved.");
      logistics();
    } catch (error) {
      formDirty = true;
      event.submitter.disabled = false;
      fail(error);
    }
  };
  $("#clr").onclick = () => {
    editing = null;
    logistics();
  };
  $("#lf").oninput = (event) => {
    search = event.target.value;
    logisticsTable();
  };
  logisticsTable();
}

function logisticsTable() {
  const box = $("#items");
  if (!box) return;
  const q = search.toLowerCase();
  const list = Object.entries(state.logistics).filter(([, x]) =>
    Object.values(x).join(" ").toLowerCase().includes(q),
  );
  box.innerHTML = list.length
    ? `<div class="scroll"><table><tr>${LOGISTICS.map((k) => `<th>${label(k)}</th>`).join("")}<th>Actions</th></tr>${list
        .map(
          ([
            i,
            x,
          ]) => `<tr>${LOGISTICS.map((k) => `<td>${k === "status" ? `<span class="pill ${STATUS_PILL[STATUS.indexOf(x[k])]}">${esc(x[k])}</span>` : esc(x[k])}</td>`).join("")}
            <td><button type="button" class="b alt" data-e="${esc(i)}">Edit</button>${isAdmin() ? `<button type="button" class="b" data-x="${esc(i)}">Delete</button>` : ""}</td></tr>`,
        )
        .join("")}</table></div>`
    : '<p class="empty">No logistics records.</p>';
  $$("[data-e]", box).forEach(
    (b) =>
      (b.onclick = () => {
        editing = b.dataset.e;
        logistics();
        $("#item").scrollIntoView({ behavior: "smooth" });
      }),
  );
  $$("[data-x]", box).forEach(
    (b) =>
      (b.onclick = () =>
        confirm("Delete this record?") &&
        remove(ref(db, `hub/logistics/${b.dataset.x}`)).then(() => toast("Record deleted."), fail)),
  );
}

const ACCOUNT = [
  ["username"],
  ["firstName"],
  ["middleName"],
  ["lastName"],
  ["birthday", "date"],
  ["contactNumber", "tel"],
  ["position"],
  ["avatarUrl", "url"],
];
let accountDirty = false;

export function theme() {
  document.body.classList.add("dark");
  document.body.classList.toggle("still", pref("still") === "1");
  document.body.style.setProperty("--accent", pref("accent") || "#c8102e");
}

const toggle = (key, title, note, on) =>
  `<label class="switch"><span><b>${title}</b><small>${note}</small></span><input type="checkbox" data-pref="${key}" ${on ? "checked" : ""}></label>`;

export function account(live) {
  if (live && accountDirty) return;
  const user = auth.currentUser;
  const r = state.profile || {};
  accountDirty = false;
  view.innerHTML = `
    <div class="page-head"><h1>Account Settings</h1></div>
    <section class="panel profile">
      ${avatar(r.avatarUrl || user.photoURL, me().name, 84)}
      <div><h2>${esc(me().name)}</h2><p>${esc(user.email)}</p><span class="pill ${isAdmin() ? "pill-red" : "pill-grey"}">${isAdmin() ? "Administrator" : "Member account"}</span></div>
    </section>
    <div class="split">
      <form class="panel" id="profile-form">
        <h3>Profile</h3>
        <div class="grid">${ACCOUNT.map(([k, t]) => `<label>${label(k)}${input(k, r[k], t)}</label>`).join("")}</div>
        <button class="b">Save profile</button>
      </form>
      <div>
        <section class="panel">
          <h3>Preferences</h3>
          <div class="switch"><span><b>Dark mode</b><small>Always on across the Hub</small></span><span class="pill pill-green">On</span></div>
          ${toggle("notify", "Notifications", "New chat messages while the Hub is open", pref("notify") !== "0")}
          ${toggle("animations", "Animations", "Transitions and movement", pref("still") !== "1")}
          <label class="switch"><span><b>Accent color</b><small>Buttons and highlights</small></span><input type="color" data-pref="accent" value="${pref("accent") || "#c8102e"}"></label>
          ${"Notification" in window && Notification.permission === "default" ? '<button type="button" class="b alt" id="allow">Allow desktop pop-ups</button>' : ""}
        </section>
        <form class="panel" id="password-form">
          <h3>Security</h3>
          <label>Current password<input type="password" name="old" autocomplete="current-password" required></label>
          <label>New password (8+ characters)<input type="password" name="pw" autocomplete="new-password" minlength="8" required></label>
          <button class="b">Update password</button>
          <p class="hint">Sessions end automatically after 8 hours.</p>
        </form>
      </div>
    </div>`;
  $("#profile-form").oninput = () => (accountDirty = true);
  $("#profile-form").onsubmit = async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.target));
    try {
      await set(ref(db, `hub/users/${user.uid}`), data);
      await updateProfile(user, { displayName: data.username || null, photoURL: data.avatarUrl || null });
      await set(ref(db, `hubDirectory/${user.uid}`), {
        name: (data.username || user.email).slice(0, 80),
        email: user.email,
        avatar: data.avatarUrl || "",
      });
      accountDirty = false;
      dispatchEvent(new Event("hub-profile"));
      toast("Account saved.");
      account();
    } catch (error) {
      fail(error);
    }
  };
  $$("[data-pref]", view).forEach(
    (i) =>
      (i.onchange = () => {
        const key = i.dataset.pref;
        if (key === "animations") savePref("still", i.checked ? "0" : "1");
        else if (key === "notify") savePref("notify", i.checked ? "1" : "0");
        else savePref(key, i.value);
        theme();
      }),
  );
  $("#allow")?.addEventListener("click", async (event) => {
    await Notification.requestPermission();
    event.target.remove();
  });
  $("#password-form").onsubmit = async (event) => {
    event.preventDefault();
    const form = event.target;
    try {
      await reauthenticateWithCredential(
        user,
        EmailAuthProvider.credential(user.email, form.elements.old.value),
      );
      await updatePassword(user, form.elements.pw.value);
      form.reset();
      toast("Password updated.");
    } catch (error) {
      console.error(error);
      toast("Password not changed. Check your current password.", "error");
    }
  };
}
