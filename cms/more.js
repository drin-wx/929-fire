import { app } from "/js/firebase-init.js";
import { auth } from "/login/auth.js";
import { updateProfile, updatePassword, reauthenticateWithCredential, EmailAuthProvider } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getDatabase, ref, set, push, remove, onValue } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import { documents, photo, setDocs } from "/cms/studio.js";
const db = getDatabase(app), $ = s => document.querySelector(s), view = $("#view");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const peso = n => "₱" + n.toLocaleString("en-PH", { minimumFractionDigits: 2 });
const MONTHS = "January February March April May June July August September October November December".split(" ");
let data = {}, members = () => [], current = "", month = 0, filter = "", editing = null, dirty = false, drafts = {};
const fail = e => alert("Failed: " + e.message);
const inp = (k, v, type = "text", extra = "") => `<input name="${k}" type="${type}" value="${esc(v)}" ${extra}>`;
const rec = id => data.contrib?.["2027"]?.[month + 1]?.[id] || {};
const calc = r => { const due = +r.due || 0, paid = +r.paid || 0; return { due, paid, bal: Math.max(due - paid, 0), st: due && paid >= due ? "Fully Paid" : paid ? "Partially Paid" : "Unpaid" }; };
export const collected = () => peso(Object.values(data.contrib?.["2027"] || {}).flatMap(m => Object.values(m)).reduce((t, r) => t + (+r.paid || 0), 0));

function audit() {
  const rows = members().map(m => ({ m, r: rec(m.id), ...calc(rec(m.id)), v: drafts[month + "_" + m.id] || rec(m.id) }));
  const n = s => rows.filter(x => x.st === s).length;
  const shown = rows.filter(x => !filter || x.st === filter);
  view.innerHTML = `<h2>Monthly Contribution Audit 2027</h2><div class="grid"><select id="mo">${MONTHS.map((t, i) => `<option value="${i}" ${i === month ? "selected" : ""}>${t}</option>`).join("")}</select><select id="fl"><option value="">All statuses</option>${["Fully Paid", "Partially Paid", "Unpaid"].map(s => `<option ${s === filter ? "selected" : ""}>${s}</option>`).join("")}</select><button class="b alt" id="csv">Export CSV</button></div>
  <div class="cards">${[["Total Collections", peso(rows.reduce((t, x) => t + x.paid, 0))], ["Fully Paid", n("Fully Paid")], ["Partially Paid", n("Partially Paid")], ["Unpaid", n("Unpaid")], ["Outstanding", peso(rows.reduce((t, x) => t + x.bal, 0))]].map(([t, v]) => `<div class="card">${t}<strong>${v}</strong></div>`).join("")}</div>
  <div class="scroll"><table class="sheet"><tr>${["Member Name", "Callsign", "Amount ₱", "Paid ₱", "Balance", "Status", "Notes", ""].map(h => `<th>${h}</th>`).join("")}</tr>${shown.map(x => `<tr data-id="${x.m.id}"><td>${esc(x.m.lastName)}, ${esc(x.m.firstName)}</td><td>${esc(x.m.callsign)}</td><td>${inp("due", x.v.due, "number", 'min="0" step="0.01"')}</td><td>${inp("paid", x.v.paid, "number", 'min="0" step="0.01"')}</td><td>${peso(x.bal)}</td><td class="s${x.st[0]}">${x.st}</td><td>${inp("notes", x.v.notes)}</td><td><button class="b">Save</button></td></tr>`).join("") || `<tr><td colspan="8">No members to show.</td></tr>`}</table></div>`;
  $("#mo").onchange = e => { month = +e.target.value; audit(); };
  $("#fl").onchange = e => { filter = e.target.value; audit(); };
  view.querySelectorAll("tr[data-id]").forEach(tr => tr.oninput = () => drafts[month + "_" + tr.dataset.id] = Object.fromEntries([...tr.querySelectorAll("input")].map(i => [i.name, i.value])));
  view.querySelectorAll("tr[data-id] button").forEach(b => b.onclick = async () => {
    const tr = b.closest("tr"), v = Object.fromEntries([...tr.querySelectorAll("input")].map(i => [i.name, i.value]));
    if (v.due < 0 || v.paid < 0) return alert("Amounts cannot be negative.");
    b.disabled = true; b.textContent = "Saving…"; dirty = false; delete drafts[month + "_" + tr.dataset.id];
    try { await set(ref(db, `hub/contrib/2027/${month + 1}/${tr.dataset.id}`), v); b.textContent = "Saved ✓"; } catch (e) { fail(e); }
    b.disabled = false;
  });
  $("#csv").onclick = () => {
    const q = v => `"${String(v ?? "").replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const out = [["Member", "Callsign", "Amount", "Paid", "Balance", "Status", "Notes"], ...shown.map(x => [`${x.m.lastName}, ${x.m.firstName}`, x.m.callsign, x.due, x.paid, x.bal, x.st, x.r.notes])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + out.map(r => r.map(q).join(",")).join("\n")], { type: "text/csv" }));
    a.download = `contributions-2027-${MONTHS[month]}.csv`; a.click();
  };
}
const LOG = ["name", "description", "quantity", "location", "status", "usageNotes", "remarks"], STATUS = ["Available", "In Use", "Needs Attention"];
const label = k => k.replace(/([A-Z])/g, " $1").replace(/^./, c => c.toUpperCase());
function logistics() {
  const list = Object.entries(data.logistics || {}), r = data.logistics?.[editing] || {}, id = editing || push(ref(db, "hub/logistics")).key;
  view.innerHTML = `<h2>Logistics</h2><div class="cards">${STATUS.map(s => `<div class="card">${s}<strong>${list.filter(([, x]) => x.status === s).reduce((t, [, x]) => t + +x.quantity, 0)}</strong></div>`).join("")}</div>
  <form class="card"><div class="grid">${LOG.map(k => `<label>${label(k)}${k === "status" ? `<select name="status">${STATUS.map(s => `<option ${r.status === s ? "selected" : ""}>${s}</option>`).join("")}</select>` : inp(k, r[k], k === "quantity" ? "number" : "text", k === "name" ? "required" : k === "quantity" ? 'required min="0"' : "")}</label>`).join("")}</div><button class="b">${editing ? "Update" : "Add"}</button><button type="button" class="b alt" id="clr">Clear</button></form>
  <div class="scroll"><table><tr>${LOG.map(k => `<th>${label(k)}</th>`).join("")}<th></th></tr>${list.map(([i, x]) => `<tr>${LOG.map(k => `<td>${esc(x[k])}</td>`).join("")}<td><button class="b alt" data-e="${i}">Edit</button><button class="b" data-x="${i}">Delete</button></td></tr>`).join("")}</table></div>`;
  view.querySelector("form").onsubmit = async e => {
    e.preventDefault(); e.submitter.disabled = true; dirty = false;
    try { await set(ref(db, `hub/logistics/${id}`), Object.fromEntries(new FormData(e.target))); editing = null; dirty = false; logistics(); } catch (x) { fail(x); e.submitter.disabled = false; }
  };
  $("#clr").onclick = () => { editing = null; dirty = false; logistics(); };
  view.querySelectorAll("[data-e]").forEach(b => b.onclick = () => { editing = b.dataset.e; logistics(); });
  view.querySelectorAll("[data-x]").forEach(b => b.onclick = () => confirm("Delete this record?") && remove(ref(db, `hub/logistics/${b.dataset.x}`)).catch(fail));
}
const ACC = [["username"], ["firstName"], ["middleName"], ["lastName"], ["birthday", "date"], ["contactNumber", "tel"], ["position"], ["avatarUrl", "url"]];
function account() {
  const u = auth.currentUser, r = data.users?.[u.uid] || {};
  view.innerHTML = `<h2>Account</h2><form class="card"><img src="${esc(r.avatarUrl || "/assets/img/logo-192.png")}" width="72" height="72" alt="Avatar"><p>Email: ${esc(u.email)}</p><div class="grid">${ACC.map(([k, t]) => `<label>${label(k)}${inp(k, r[k], t)}</label>`).join("")}</div><button class="b">Save</button><p role="status"></p></form>`;
  view.querySelector("form").onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)), note = e.target.querySelector("[role=status]");
    dirty = false;
    try { await set(ref(db, `hub/users/${u.uid}`), v); await updateProfile(u, { displayName: v.username || null, photoURL: v.avatarUrl || null }); alert("Account saved."); } catch (x) { fail(x); }
  };
}
export function theme() {
  const g = k => localStorage.getItem("929_" + k);
  document.body.classList.toggle("dark", g("dark") === "1");
  document.body.classList.toggle("still", g("still") === "1");
  document.body.style.setProperty("--accent", g("accent") || "#c8102e");
}
function settings() {
  const g = k => localStorage.getItem("929_" + k);
  view.innerHTML = `<h2>Settings</h2><div class="card">${[["dark", "Dark mode"], ["still", "Turn off animations"], ["notify", "Chat notifications while the Hub is open"]].map(([k, t]) => `<p><label><input type="checkbox" data-s="${k}" style="width:auto" ${g(k) === "1" ? "checked" : ""}> ${t}</label></p>`).join("")}<label>Theme color<input type="color" data-s="accent" value="${g("accent") || "#c8102e"}"></label></div>
  <form class="card"><h3>Change password</h3><input type="password" name="old" placeholder="Current password" autocomplete="current-password" required><input type="password" name="pw" placeholder="New password (8+ characters)" autocomplete="new-password" minlength="8" required><button class="b">Update password</button><p>Sessions end automatically after 8 hours.</p></form>`;
  view.querySelectorAll("[data-s]").forEach(i => i.onchange = () => { localStorage.setItem("929_" + i.dataset.s, i.type === "checkbox" ? (i.checked ? "1" : "0") : i.value); theme(); if (i.dataset.s === "notify" && i.checked) window.Notification?.requestPermission(); });
  view.querySelector("form").onsubmit = async e => {
    e.preventDefault(); const f = e.target, u = auth.currentUser;
    try { await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, f.elements.old.value)); await updatePassword(u, f.elements.pw.value); f.reset(); dirty = false; alert("Password updated."); } catch (x) { fail(x); }
  };
}
let last = Date.now();
function notify() {
  for (const m of Object.values(data.chat)) if (m.at > last) {
    last = m.at;
    if (m.uid !== auth.currentUser.uid && localStorage.getItem("929_notify") === "1" && window.Notification?.permission === "granted") try { new Notification("929 Hub: " + m.name, { body: m.text }); } catch {}
  }
}
function messages() {
  const box = $("#msgs"); if (!box) return;
  box.innerHTML = Object.values(data.chat || {}).sort((a, b) => a.at - b.at).map(m => `<p><img src="${esc(m.avatar || "/assets/img/logo-192.png")}" width="28" height="28" alt=""> <b>${esc(m.name)}</b> <small>${new Date(m.at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</small><br>${esc(m.text)}</p>`).join("") || "<p>No messages yet.</p>";
  box.scrollTop = box.scrollHeight;
}
function chat() {
  view.innerHTML = `<h2>Chat</h2><div id="msgs" class="card" style="height:55vh;overflow:auto"></div><form><input name="text" maxlength="1000" placeholder="Message" autocomplete="off" required><button class="b">Send</button></form>`;
  messages();
  view.querySelector("form").onsubmit = e => {
    e.preventDefault(); const u = auth.currentUser, f = e.target, text = f.elements.text.value.trim(); if (!text) return;
    f.reset();
    set(push(ref(db, "hub/chat")), { uid: u.uid, name: u.displayName || u.email, avatar: u.photoURL || "", text, at: Date.now() }).catch(fail);
  };
}
export const pages = { documents, audit, photo, logistics, account, settings, chat };
export function show(p) { current = p; dirty = false; editing = null; pages[p](); }
export const leave = () => current = "";
export function watch(getMembers, changed) {
  members = getMembers; theme();
  view.addEventListener("input", () => dirty = true);
  for (const k of ["contrib", "logistics", "users", "chat", "documents"]) onValue(ref(db, "hub/" + k), s => {
    data[k] = s.val() || {};
    if (current === "chat") messages(); else if (["audit", "logistics", "account"].includes(current) && !dirty) pages[current]();
    if (k === "documents") setDocs(data[k]);
    if (k === "chat") notify();
    changed();
  }, fail);
}
