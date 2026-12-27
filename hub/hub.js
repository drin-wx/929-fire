import { logout, expired } from "/login/auth.js";
import { createUrlShortLink, deleteShortLink, watchShortLinks, siteShortUrl } from "/js/db.js";
import {
  state,
  db,
  ref,
  set,
  push,
  onValue,
  $,
  $$,
  view,
  dlg,
  esc,
  pref,
  savePref,
  toast,
  fail,
  when,
  avatar,
  me,
  isAdmin,
} from "/hub/core.js";
import { gate, relock, lockAll, onAccessChange, memberStats } from "/hub/access.js";
import { audit, logistics, account, theme } from "/hub/more.js";
import { documents, documentsChanged, photo } from "/hub/studio.js";
import { startChat } from "/hub/chat.js";

const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const NAV = {
  dashboard: ["Dashboard", "M3 11l9-8 9 8v10h-6v-6H9v6H3z"],
  members: [
    "Members",
    "M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-8 14-8 14 0M17 4a4 4 0 010 7M18 14c3 1 4 3 4 7",
  ],
  documents: ["Document Generator", "M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8"],
  audit: ["Monthly Contribution Audit", "M4 4h16v16H4zM4 10h16M10 4v16"],
  photo: ["Photo Editor", "M3 6h4l2-2h6l2 2h4v14H3zM12 17a4 4 0 100-8 4 4 0 000 8z"],
  links: ["Short Link Converter", "M10 14l4-4M8 12l-3 3a3 3 0 004 4l3-3m0-8l3-3a3 3 0 014 4l-3 3"],
  logistics: ["Logistics", "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"],
  account: ["Account Settings", "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-8 16-8 16 0"],
};
const rail = document.getElementById("rail");
const scrim = document.getElementById("scrim");
const mobile = matchMedia("(max-width: 900px)");
let page = "dashboard";
let directoryOpen = false;
let term = "";
let sortBy = "lastName";

const fullName = (m) =>
  `${m.lastName || ""}, ${m.firstName || ""} ${m.middleName || ""} ${m.suffix || ""}`.trim();
const match = (m, q) => Object.values(m).join(" ").toLowerCase().includes(q.toLowerCase());
const card = (label, value, extra = "") =>
  `<div class="stat ${extra}"><span>${label}</span><strong>${value}</strong></div>`;
const shown = (value) => value ?? "—";

const FIELDS = {
  "Personal Information": [
    "callsign*",
    "username",
    "lastName*",
    "firstName*",
    "middleName",
    "suffix",
    "presentAddress",
    "postalCode",
    "city",
    "citizenship",
    "sex:Male|Female",
    "civilStatus:Single|Married|Widowed|Separated",
    "height",
    "weight",
    "dateOfBirth@date",
    "birthplace",
  ],
  "Emergency Contact Information": [
    "emergencyContactName",
    "emergencyContactAddress",
    "emergencyContactPhoneNumber@tel",
    "emergencyContactRelationship",
  ],
  "Organization Information": [
    "position*:Officer|Member",
    "appointment",
    "memberStatus*:Active|Call of Attention|Not Active|Non-Member",
    "memberNumber",
    "authorityId",
  ],
};
const label = (k) => k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
const parseField = (spec) => {
  const [, key, required, type, options] = spec.match(/^(\w+)(\*?)(?:@(\w+))?(?::(.+))?$/);
  return { key, required, type, options };
};
const statusClass = (status) =>
  status === "Active" ? "pill-green" : status === "Call of Attention" ? "pill-amber" : "pill-grey";

function labelTables() {
  $$("table", view).forEach((table) => {
    const headings = $$("th", table).map((th) => th.textContent);
    $$("tr", table).forEach((tr) =>
      $$("td", tr).forEach(
        (td, i) => td.dataset.label !== headings[i] && (td.dataset.label = headings[i] || ""),
      ),
    );
  });
}

function renderNav() {
  $("#nav").innerHTML = Object.entries(NAV)
    .map(
      ([key, [title, d]]) =>
        `<a href="#${key}" title="${title}"${key === page ? ' class="on" aria-current="page"' : ""}>${icon(d)}<span class="rail-text">${title}</span></a>`,
    )
    .join("");
  $("#rail-foot").innerHTML = `
    <a href="/" title="Back to Website">${icon("M15 5l-7 7 7 7")}<span class="rail-text">Back to Website</span></a>
    <button type="button" id="out" title="Sign out">${icon("M9 4H4v16h5M14 8l4 4-4 4M18 12H9")}<span class="rail-text">Sign out</span></button>`;
}

export function renderMe() {
  $("#me").innerHTML =
    `${avatar(state.user.photoURL, me().name, 38)}<span><b>${esc(me().name)}</b><small>${isAdmin() ? "Administrator" : "Member account"}</small></span>`;
}

function closeDrawer() {
  document.body.classList.remove("drawer-open");
  scrim.hidden = true;
}

function toggleRail() {
  if (mobile.matches) {
    const open = document.body.classList.toggle("drawer-open");
    scrim.hidden = !open;
    if (open) $("#nav a").focus();
  } else {
    const collapsed = document.body.classList.toggle("rail-collapsed");
    savePref("rail", collapsed ? "1" : "0");
  }
}

function dashboard() {
  const summary = state.unlocked.members ? memberStats(state.members) : state.stats.members || {};
  const collected = state.stats.collected;
  const recent = Object.entries(state.documents)
    .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
    .slice(0, 4);
  view.innerHTML = `
    <section class="hub-hero">
      ${avatar(state.user.photoURL, me().name, 64)}
      <div><h1>Welcome, ${esc(me().name)}</h1><p>929 Fire and Rescue Volunteer – Radio Communication Incorporated · your unified field operations workspace.</p></div>
    </section>
    <input id="q" class="search" type="search" placeholder="Search members or features" aria-label="Search members or features" value="${esc(term)}">
    <div id="res"></div>
    <h2 class="hub-section-title">Overview</h2>
    <div class="stats">
      ${card("Total Members", shown(summary.total))}
      ${card("Active Members", shown(summary.active), "green")}
      ${card("Call of Attention", shown(summary.attention), "amber")}
      ${card("Total Officers", shown(summary.officers))}
      ${card("Total Short Links", state.links.length)}
      ${card("Total Monthly Contributions Collected", collected === undefined ? "—" : "₱" + collected.toLocaleString("en-PH", { minimumFractionDigits: 2 }))}
    </div>
    ${summary.total === undefined || collected === undefined ? '<p class="hint">A dash means no summary yet. An administrator unlocking Members or the Contribution Audit publishes it.</p>' : ""}
    <div class="split">
      <section class="panel"><h3>Quick Access</h3><div class="tiles">${Object.entries(NAV)
        .slice(1)
        .map(([key, [title, d]]) => `<a href="#${key}">${icon(d)}<span>${title}</span></a>`)
        .join("")}</div></section>
      <section class="panel"><h3>Recent documents</h3>${
        recent.length
          ? `<ul class="plain">${recent.map(([, d]) => `<li><b>${esc(d.title)}</b><small>${esc(d.type)} · ${esc(when(d.updatedAt))}</small></li>`).join("")}</ul>`
          : '<p class="empty">No saved documents yet.</p>'
      }</section>
    </div>`;
  searchResults();
}

function searchResults() {
  const box = $("#res");
  if (!box) return;
  const q = term.trim().toLowerCase();
  if (!q) {
    box.innerHTML = "";
    return;
  }
  const modules = Object.entries(NAV)
    .filter(([, [title]]) => title.toLowerCase().includes(q))
    .map(([key, [title]]) => `<a class="hub-chip" href="#${key}">${title}</a>`)
    .join("");
  const people = state.unlocked.members ? state.members.filter((m) => match(m, q)) : null;
  box.innerHTML = `<div class="panel">${modules}${
    people === null
      ? '<p class="hint">Unlock <a href="#members">Members</a> to include people in the search.</p>'
      : people.length
        ? memberCards(people.slice(0, 12))
        : '<p class="empty">No matching members.</p>'
  }</div>`;
}

const memberCards = (list) =>
  `<div class="people">${list
    .map(
      (m) => `<button type="button" class="person" data-profile="${esc(m.id)}">
        ${avatar("", `${m.firstName} ${m.lastName}`, 46)}
        <span><b>${esc(fullName(m))}</b><small>${esc(m.callsign)} · ${esc(m.position)}</small></span>
        <span class="pill ${statusClass(m.memberStatus)}">${esc(m.memberStatus)}</span>
      </button>`,
    )
    .join("")}</div>`;

function members() {
  if (!state.unlocked.members) return gate("members");
  const s = memberStats(state.members);
  view.innerHTML = `
    <div class="page-head"><h1>Members</h1><span class="pill pill-red">Classified</span>
      ${isAdmin() ? '<button type="button" class="b" data-new>Create</button>' : ""}
      <button type="button" class="b alt" data-relock="members">Lock</button></div>
    <div class="stats">${card("Total Members", s.total)}${card("Active Members", s.active, "green")}${card("Call of Attention", s.attention, "amber")}${card("Total Officers", s.officers)}</div>
    <section class="panel">
      <form id="find" class="row">
        <input id="q" type="search" placeholder="Search name, username, callsign, member number…" aria-label="Search members" value="${esc(term)}">
        <button class="b">Search</button>
      </form>
      <button type="button" class="b alt wide" data-dir aria-expanded="${directoryOpen}" aria-controls="directory">${directoryOpen ? "Hide Directory" : "View Directory"}</button>
    </section>
    <section class="panel framed" id="directory"></section>`;
  directory();
}

function directory() {
  const box = $("#directory");
  if (!box) return;
  const q = term.trim();
  box.hidden = !directoryOpen && !q;
  const list = state.members
    .filter((m) => !q || match(m, q))
    .sort((a, b) => String(a[sortBy] || "").localeCompare(String(b[sortBy] || "")));
  box.innerHTML = `
    <div class="row between"><h3>Member Directory <small>${list.length} record${list.length === 1 ? "" : "s"}</small></h3>
      <label class="inline">Sort by <select id="sort"><option value="lastName"${sortBy === "lastName" ? " selected" : ""}>Name</option><option value="callsign"${sortBy === "callsign" ? " selected" : ""}>Callsign</option></select></label></div>
    ${list.length ? memberCards(list) : '<p class="empty">No members found.</p>'}`;
}

function profile(id) {
  const m = state.members.find((x) => x.id === id);
  if (!m) return;
  dlg.oncancel = null;
  dlg.innerHTML = `
    <div class="profile">${avatar("", `${m.firstName} ${m.lastName}`, 72)}
      <div><h2>${esc(fullName(m))}</h2><p>${esc(m.callsign)} · ${esc(m.position)} <span class="pill ${statusClass(m.memberStatus)}">${esc(m.memberStatus)}</span></p></div></div>
    ${Object.entries(FIELDS)
      .map(
        ([title, fields]) =>
          `<h3>${title}</h3><dl class="facts">${fields
            .map(parseField)
            .map(({ key }) => `<div><dt>${label(key)}</dt><dd>${esc(m[key]) || "—"}</dd></div>`)
            .join("")}</dl>`,
      )
      .join("")}
    ${m.updatedAt ? `<p class="hint">Last updated ${esc(when(m.updatedAt))} by ${esc(m.updatedBy)}</p>` : ""}
    <div class="row end">${isAdmin() ? `<button type="button" class="b" data-edit="${esc(m.id)}">Edit</button>` : ""}<button type="button" class="b alt" data-close>Close</button></div>`;
  dlg.showModal();
}

function memberForm(m = {}) {
  const id = m.id || push(ref(db, "hub/members")).key;
  const field = (spec) => {
    const { key, required, type, options } = parseField(spec);
    const attributes = `name="${key}" ${required ? "required" : ""}`;
    const control = options
      ? `<select ${attributes}><option value=""></option>${options
          .split("|")
          .map((o) => `<option ${m[key] === o ? "selected" : ""}>${o}</option>`)
          .join("")}</select>`
      : `<input ${attributes} type="${type || "text"}" value="${esc(m[key])}">`;
    return `<label>${label(key)}${required}${control}</label>`;
  };
  dlg.innerHTML = `<form><h2>${m.id ? "Edit" : "Create"} Member</h2>${Object.entries(FIELDS)
    .map(([title, fields]) => `<h3>${title}</h3><div class="grid">${fields.map(field).join("")}</div>`)
    .join(
      "",
    )}<p role="status"></p><div class="row end"><button class="b">Save</button><button type="button" class="b alt" data-cancel>Cancel</button></div></form>`;
  const form = $("form", dlg);
  const note = $("[role=status]", form);
  const save = $("button", form);
  const discard = () => confirm("Discard your changes?") && dlg.close();
  $("[data-cancel]", form).onclick = discard;
  dlg.oncancel = (event) => {
    event.preventDefault();
    discard();
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    save.disabled = true;
    note.textContent = "Saving…";
    note.className = "spin";
    try {
      await set(ref(db, `hub/members/${id}`), {
        ...Object.fromEntries(new FormData(form)),
        updatedAt: Date.now(),
        updatedBy: state.user.email,
      });
      dlg.close();
      toast("Member saved.");
    } catch (error) {
      note.className = "";
      note.textContent = "Save failed.";
      save.disabled = false;
      fail(error);
    }
  };
  if (!dlg.open) dlg.showModal();
}

function links() {
  view.innerHTML = `
    <div class="page-head"><h1>Short Link Converter</h1></div>
    <form id="sl" class="panel">
      <label for="sl-url">Long address</label>
      <div class="row">
        <input id="sl-url" name="url" type="url" required placeholder="https://example.com/a/very/long/address" maxlength="2000">
        <button type="button" class="b alt" id="paste">Paste</button>
        <button class="b">Generate Short Link</button>
      </div>
      <p id="slmsg" role="status"></p>
    </form>
    <section class="panel">
      <div class="row between"><h3>Your short links</h3><input id="slf" type="search" placeholder="Filter links" aria-label="Filter links"></div>
      <div id="slt"></div>
    </section>`;
  $("#paste").onclick = async () => {
    try {
      $("#sl-url").value = (await navigator.clipboard.readText()).trim();
    } catch {
      toast("Your browser did not allow pasting. Use Ctrl+V.", "warn");
    }
  };
  $("#slf").oninput = linkRows;
  $("#sl").onsubmit = async (event) => {
    event.preventDefault();
    const form = event.target;
    const button = $("button:not([type])", form);
    const url = form.elements.url.value.trim();
    const message = $("#slmsg");
    if (!/^https?:\/\//i.test(url)) {
      message.textContent = "Use a link starting with http:// or https://";
      return;
    }
    button.disabled = true;
    message.className = "spin";
    message.textContent = "Creating…";
    try {
      const code = await createUrlShortLink(url);
      message.className = "result";
      message.innerHTML = `<a href="/s/?${esc(code)}" target="_blank" rel="noopener">${esc(siteShortUrl(code))}</a> <button type="button" class="b" data-copy="${esc(code)}">Copy</button>`;
      form.reset();
      toast("Short link created.");
    } catch (error) {
      message.className = "";
      message.textContent = "The short link could not be created.";
      fail(error);
    }
    button.disabled = false;
  };
  linkRows();
}

function linkRows() {
  const box = $("#slt");
  if (!box) return;
  const q = $("#slf").value.toLowerCase();
  const list = state.links.filter((l) => `${l.code} ${l.url}`.toLowerCase().includes(q));
  box.innerHTML = list.length
    ? `<div class="scroll"><table><tr><th>Short link</th><th>Destination</th><th>Actions</th></tr>${list
        .map(
          (
            l,
          ) => `<tr><td><a href="/s/?${esc(l.code)}" target="_blank" rel="noopener">/s/?${esc(l.code)}</a></td><td>${esc(l.url)}</td>
            <td><button type="button" class="b alt" data-copy="${esc(l.code)}">Copy</button><button type="button" class="b" data-del="${esc(l.code)}">Delete</button></td></tr>`,
        )
        .join("")}</table></div>`
    : '<p class="empty">No short links yet.</p>';
}

const PAGES = { dashboard, members, documents, audit, photo, links, logistics, account };

function render() {
  renderNav();
  renderMe();
  document.title = `${NAV[page][0]} | 929 Hub`;
  view.className = "enter";
  PAGES[page]();
}

function route() {
  const next = location.hash.slice(1);
  page = PAGES[next] ? next : "dashboard";
  term = "";
  closeDrawer();
  if (dlg.open) dlg.close();
  render();
  window.scrollTo(0, 0);
}

function refresh(source) {
  if (source === "lock") return render();
  view.className = "";
  if (page === "dashboard" && document.activeElement?.id !== "q") dashboard();
  else if (page === "members" && state.unlocked.members) {
    if (document.activeElement?.id === "q") directory();
    else members();
  } else if (page === "audit" && state.unlocked.audit) audit(true);
  else if (page === "links") linkRows();
  else if (page === "logistics" && source === "hub/logistics") logistics(true);
}

document.addEventListener("input", (event) => {
  if (event.target.id !== "q") return;
  term = event.target.value;
  if (page === "dashboard") searchResults();
  if (page === "members") directory();
});

document.addEventListener("change", (event) => {
  if (event.target.id !== "sort") return;
  sortBy = event.target.value;
  directory();
});

document.addEventListener("submit", (event) => {
  if (event.target.id !== "find") return;
  event.preventDefault();
  term = $("#q").value;
  directory();
});

document.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const data = button.dataset;
  if (button.id === "menu") toggleRail();
  else if (button.id === "out") {
    button.disabled = true;
    await lockAll();
    await logout();
    location.replace("/login/");
  } else if ("new" in data) memberForm();
  else if ("dir" in data) {
    directoryOpen = !directoryOpen;
    button.textContent = directoryOpen ? "Hide Directory" : "View Directory";
    button.setAttribute("aria-expanded", directoryOpen);
    directory();
  } else if (data.profile) profile(data.profile);
  else if ("close" in data) dlg.close();
  else if (data.edit) memberForm(state.members.find((m) => m.id === data.edit));
  else if (data.relock) await relock(data.relock);
  else if (data.copy) {
    try {
      await navigator.clipboard.writeText(siteShortUrl(data.copy));
      button.textContent = "Copied ✓";
      toast("Link copied.");
    } catch {
      toast(siteShortUrl(data.copy), "warn");
    }
  } else if (data.del && confirm("Delete this short link?")) {
    deleteShortLink(data.del).then(() => toast("Short link deleted."), fail);
  }
});

export function start(user, role) {
  state.user = user;
  state.role = role;
  theme();
  const tabletWidth = matchMedia("(min-width: 901px) and (max-width: 1180px)").matches;
  if (pref("rail") === "1" || (pref("rail") === null && tabletWidth)) {
    document.body.classList.add("rail-collapsed");
  }
  new MutationObserver(labelTables).observe(view, { childList: true, subtree: true });
  const fitKeyboard = () => {
    document.documentElement.style.setProperty("--visible-height", `${window.visualViewport.height}px`);
  };
  window.visualViewport?.addEventListener("resize", fitKeyboard);
  scrim.onclick = closeDrawer;
  rail.addEventListener("click", (event) => event.target.closest("a") && closeDrawer());
  document.addEventListener("keydown", (event) => event.key === "Escape" && closeDrawer());
  onAccessChange(refresh);
  addEventListener("hashchange", route);
  addEventListener("hub-profile", renderMe);
  route();

  const listen = (path, key, after) =>
    onValue(
      ref(db, path),
      (snapshot) => {
        state[key] = snapshot.val() || {};
        after?.();
        if (page === "dashboard") refresh(path);
        if (page === "logistics" && key === "logistics") refresh(path);
      },
      fail,
    );
  listen("hub/stats", "stats");
  listen("hub/documents", "documents", documentsChanged);
  listen("hub/logistics", "logistics");
  listen(`hub/users/${user.uid}`, "profile", () => page === "account" && account(true));
  watchShortLinks((list) => {
    state.links = list.filter((l) => l.type === "url");
    if (page === "dashboard" || page === "links") refresh("shortlinks");
  }, fail);
  startChat();

  const clock = () => {
    const now = new Date();
    const zone = { timeZone: "Asia/Manila" };
    $("#clock").textContent =
      `${now.toLocaleDateString("en-GB", { ...zone, day: "numeric", month: "short", year: "numeric" })} · ${now.toLocaleTimeString("en-PH", zone)} PHST`;
  };
  clock();
  setInterval(async () => {
    clock();
    if (expired()) {
      await lockAll();
      await logout();
      location.replace("/login/");
    }
  }, 1000);
}
