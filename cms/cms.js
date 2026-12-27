import { app } from "/js/firebase-init.js";
import { logout, expired } from "/login/auth.js";
import { createUrlShortLink, deleteShortLink, watchShortLinks, siteShortUrl } from "/js/db.js";
import { getDatabase, ref, set, push, onValue } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import * as more from "/cms/more.js";
const db = getDatabase(app), $ = s => document.querySelector(s), view = $("#view"), dlg = $("#dlg");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
let members = [], links = [], me, page = "dashboard";
const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const NAV = { dashboard: ["Dashboard", "M3 11l9-8 9 8v10H3z"], members: ["Members", "M8 11a4 4 0 100-8 4 4 0 000 8zm-6 10c0-8 12-8 12 0m3-10v6m-3-3h6"], documents: ["Document Generator", "M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8"], audit: ["Monthly Contribution Audit", "M4 4h16v16H4zM4 10h16M10 4v16"], photo: ["Photo Editor", "M3 6h4l2-2h6l2 2h4v14H3zM12 17a4 4 0 100-8 4 4 0 000 8z"], links: ["Short Link Converter", "M10 14l4-4M8 12l-3 3a3 3 0 004 4l3-3m0-8l3-3a3 3 0 014 4l-3 3"], logistics: ["Logistics", "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"], account: ["Account", "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-8 16-8 16 0"], settings: ["Settings", "M4 7h16M4 17h16M9 4v6M15 14v6"], chat: ["Chat", "M4 4h16v12H9l-5 4z"] };
const F = { "Personal Information": ["callsign*","username","lastName*","firstName*","middleName","suffix","presentAddress","postalCode","city","citizenship","sex:Male|Female","civilStatus:Single|Married|Widowed|Separated","height","weight","dateOfBirth@date","birthplace"],
  "Emergency Contact Information": ["emergencyContactName","emergencyContactAddress","emergencyContactPhoneNumber@tel","emergencyContactRelationship"],
  "Organization Information": ["position*:Officer|Member","appointment","memberStatus*:Active|Call of Attention|Not Active|Non-Member","memberNumber","authorityId"] };
const label = k => k.replace(/([A-Z])/g, " $1").replace(/^./, c => c.toUpperCase());
const fullName = m => `${m.lastName}, ${m.firstName} ${m.middleName || ""} ${m.suffix || ""}`;
const match = (m, q) => Object.values(m).join(" ").toLowerCase().includes(q.toLowerCase());
const stats = () => [["Total Members", members.length], ["Active Members", members.filter(m => m.memberStatus === "Active").length], ["Call of Attention", members.filter(m => m.memberStatus === "Call of Attention").length], ["Total Officers", members.filter(m => m.position === "Officer").length]];
const cards = list => list.map(([t, n]) => `<div class="card">${t}<strong>${n}</strong></div>`).join("");
const table = list => list.length ? `<div class="scroll"><table><tr><th>Name</th><th>Callsign</th><th>Member no.</th><th>Position</th><th>Status</th><th></th></tr>${list.map(m => `<tr><td>${esc(fullName(m))}</td><td>${esc(m.callsign)}</td><td>${esc(m.memberNumber)}</td><td>${esc(m.position)}</td><td>${esc(m.memberStatus)}</td><td><button class="b alt" data-edit="${m.id}">Edit</button></td></tr>`).join("")}</table></div>` : "<p>No members found.</p>";

function render() {
  $("#nav").innerHTML = Object.entries(NAV).map(([k, [t, d]]) => `<button data-page="${k}" class="${k === page ? "on" : ""}">${icon(d)}${t}</button>`).join("") + `<a href="/">${icon("M15 5l-7 7 7 7")}Back to Website</a><button id="out">Sign out</button>`;
  if (more.pages[page]) return more.show(page);
  more.leave();
  if (page === "dashboard") {
    view.innerHTML = `<h2>929 Fire and Rescue Volunteer – Radio Communication Incorporated</h2><p>Welcome to 929 Hub, your unified field operations workspace.</p><input id="q" type="search" placeholder="Search members or features">
      <div id="res"></div><div class="card"><img src="${me.photoURL ? esc(me.photoURL) : "/assets/img/logo-192.png"}" width="44" height="44" alt=""> <b>${esc(me.displayName || me.email)}</b><div id="clock"></div></div>
      <div class="cards">${cards([...stats(), ["Total Short Links", links.length], ["Total Monthly Contributions Collected", more.collected()]])}</div><h3>Quick Access</h3><div class="cards">${Object.entries(NAV).slice(1).map(([k, [t, d]]) => `<button class="card" data-page="${k}">${icon(d)} ${t}</button>`).join("")}</div>`;
    tick();
  } else if (page === "members") {
    view.innerHTML = `<h2>Members</h2><div class="cards">${cards(stats())}</div><button class="b" data-new>Create</button><button class="b alt" data-dir>View Directory</button><input id="q" type="search" placeholder="Search name, username, callsign, member number…"><div id="res"></div>`;
  } else {
    view.innerHTML = `<h2>Short Link Converter</h2><form id="sl" class="card"><input name="url" type="url" required placeholder="https://…"><button class="b">Generate Short Link</button><p id="slmsg" role="status"></p></form><div class="scroll"><table id="slt"></table></div>`;
    rows();
  }
}
const rows = () => $("#slt") && ($("#slt").innerHTML = links.length ? links.map(l => `<tr><td><a href="/s/?${esc(l.code)}" target="_blank" rel="noopener">/s/?${esc(l.code)}</a></td><td>${esc(l.url)}</td><td><button class="b alt" data-copy="${esc(l.code)}">Copy</button><button class="b" data-del="${esc(l.code)}">Delete</button></td></tr>`).join("") : "<tr><td>No short links yet.</td></tr>");
function tick() {
  if (!$("#clock")) return;
  const d = new Date(), tz = { timeZone: "Asia/Manila" };
  $("#clock").textContent = `${d.toLocaleDateString("en-GB", { ...tz, day: "numeric", month: "long", year: "numeric" })} · ${d.toLocaleTimeString("en-PH", tz)} PHST`;
}
function form(m = {}) {
  const id = m.id || push(ref(db, "hub/members")).key;
  const field = s => {
    const [, k, req, type, opts] = s.match(/^(\w+)(\*?)(?:@(\w+))?(?::(.+))?$/);
    const attr = `name="${k}" ${req ? "required" : ""}`;
    return `<label>${label(k)}${req}${opts ? `<select ${attr}><option value=""></option>${opts.split("|").map(o => `<option ${m[k] === o ? "selected" : ""}>${o}</option>`).join("")}</select>` : `<input ${attr} type="${type || "text"}" value="${esc(m[k])}">`}</label>`;
  };
  dlg.innerHTML = `<form><h2>${m.id ? "Edit" : "Create"} Member</h2>${Object.entries(F).map(([t, f]) => `<h3>${t}</h3><div class="grid">${f.map(field).join("")}</div>`).join("")}<p role="status"></p><button class="b">Save</button><button type="button" class="b alt">Cancel</button></form>`;
  const f = dlg.querySelector("form"), note = f.querySelector("[role=status]"), [save, cancel] = f.querySelectorAll(".b");
  const discard = () => confirm("Discard your changes?") && dlg.close();
  cancel.onclick = discard; dlg.oncancel = e => { e.preventDefault(); discard(); };
  f.onsubmit = async e => {
    e.preventDefault(); save.disabled = true; note.textContent = "Saving…"; note.className = "spin";
    try { await set(ref(db, `hub/members/${id}`), { ...Object.fromEntries(new FormData(f)), updatedAt: Date.now(), updatedBy: me.email }); dlg.close(); alert("Member saved."); }
    catch (err) { note.className = ""; note.textContent = "Save failed: " + err.message; save.disabled = false; }
  };
  dlg.showModal();
}
function directory() {
  dlg.oncancel = null;
  dlg.innerHTML = `<h2>📁 Member Directory</h2><input type="search" placeholder="Search"><select><option value="lastName">Sort by name</option><option value="callsign">Sort by callsign</option></select><div></div><button class="b alt" data-close>Close</button>`;
  const q = dlg.querySelector("input"), s = dlg.querySelector("select");
  (q.oninput = s.onchange = () => dlg.querySelector("div").innerHTML = table(members.filter(m => match(m, q.value)).sort((a, b) => String(a[s.value]).localeCompare(String(b[s.value])))))();
  dlg.showModal();
}
document.addEventListener("input", e => {
  if (e.target.id !== "q") return;
  const q = e.target.value.trim();
  const mods = page === "dashboard" ? Object.entries(NAV).filter(([, [t]]) => t.toLowerCase().includes(q.toLowerCase())).map(([k, [t]]) => `<button class="b alt" data-page="${k}">${t}</button>`).join("") : "";
  $("#res").innerHTML = q ? mods + table(members.filter(m => match(m, q))) : "";
});
document.addEventListener("click", async e => {
  const b = e.target.closest("button"); if (!b) return;
  const d = b.dataset;
  if (d.page) { page = d.page; render(); }
  else if (b.id === "out") { await logout(); location.replace("/login/"); }
  else if ("new" in d) form();
  else if ("dir" in d) directory();
  else if ("close" in d) dlg.close();
  else if (d.edit) { dlg.close(); form(members.find(m => m.id === d.edit)); }
  else if (d.copy) navigator.clipboard.writeText(siteShortUrl(d.copy)).then(() => b.textContent = "Copied");
  else if (d.del && confirm("Delete this short link?")) deleteShortLink(d.del).catch(x => alert(x.message));
});
document.addEventListener("submit", async e => {
  if (e.target.id !== "sl") return;
  e.preventDefault();
  const f = e.target, b = f.querySelector("button"), url = f.elements.url.value.trim();
  if (!/^https?:\/\//i.test(url)) return $("#slmsg").textContent = "Use a link starting with http:// or https://";
  b.disabled = true; $("#slmsg").textContent = "⏳ Creating…";
  try { const c = await createUrlShortLink(url); $("#slmsg").textContent = "✅ " + siteShortUrl(c); f.reset(); }
  catch (x) { $("#slmsg").textContent = x.message; }
  b.disabled = false;
});
export function start(user) {
  me = user; render();
  const live = () => page === "links" ? rows() : ["dashboard", "members"].includes(page) && !dlg.open && !$("#q")?.value && render();
  const fail = x => view.insertAdjacentHTML("afterbegin", `<p class="card">Database error: ${esc(x.message)}</p>`);
  onValue(ref(db, "hub/members"), s => { members = Object.entries(s.val() || {}).map(([id, m]) => ({ ...m, id })).sort((a, b) => fullName(a).localeCompare(fullName(b))); live(); }, fail);
  watchShortLinks(l => { links = l.filter(x => x.type === "url"); live(); }, fail);
  more.watch(() => members, () => page === "dashboard" && !$("#q")?.value && render());
  setInterval(async () => { tick(); if (expired()) { await logout(); location.replace("/login/"); } }, 1000);
}
