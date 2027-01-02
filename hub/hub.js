// Hub shell: navigation, routing, live permissions and data feeds.
import { logout, expired, signedInAt } from "/login/auth.js";
import { MODULES, ROLES, roleFor } from "/hub/access.js";
import {
  state,
  auth,
  db,
  ref,
  set,
  update,
  remove,
  push,
  onValue,
  serverTimestamp,
  $,
  view,
  dlg,
  esc,
  pref,
  savePref,
  toast,
  fail,
  avatar,
  me,
  can,
  isSuper,
  isStaff,
  icon,
  head,
  setting,
} from "/hub/core.js";
import { dashboard } from "/hub/dashboard.js";
import { members, youth, publishSummaries, publishYouthSummary } from "/hub/members.js";
import { audit, logistics, publishCollected } from "/hub/more.js";
import { documents } from "/hub/studio.js";
import { photo } from "/hub/photo.js";
import { links } from "/hub/links.js";
import { account, security, profile, theme } from "/hub/account.js";
import { users } from "/hub/admin.js";
import { startChat, stopChat } from "/hub/chat.js";

const PAGES = { dashboard, members, youth, documents, audit, photo, links, logistics, account, security, profile, users };
const TITLES = { ...MODULES, users: "User Management" };
const rail = document.getElementById("rail");
const scrim = document.getElementById("scrim");
const mobile = matchMedia("(max-width: 900px)");
let page = null;
let leaving = false;

const visible = (key) => (key === "users" ? isSuper() : can(key));
const home = () =>
  visible(setting("home")) ? setting("home") : Object.keys(TITLES).find(visible) || null;

/* ---------- data feeds: each one runs only while the account may read it ---------- */
const FEEDS = {
  members: {
    path: () => "hub/members",
    when: () => can("members"),
    empty: [],
    read: (v) =>
      Object.entries(v || {})
        .map(([id, m]) => ({ ...m, id }))
        .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)),
    after: publishSummaries,
  },
  roster: { path: () => "hub/roster", when: () => can("members") || can("audit") },
  contrib: { path: () => "hub/contrib", when: () => can("audit"), after: publishCollected },
  youth: {
    path: () => "hub/youth",
    when: () => can("youth"),
    empty: [],
    read: (v) =>
      Object.entries(v || {})
        .map(([id, m]) => ({ ...m, id }))
        .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)),
    after: publishYouthSummary,
  },
  statsMembers: { path: () => "hub/stats/members", when: () => can("members") },
  statsYouth: { path: () => "hub/stats/youth", when: () => can("youth") },
  statsCollected: { path: () => "hub/stats/collected", when: () => can("audit"), empty: null, read: (v) => v },
  documents: { path: () => "hub/documents", when: () => can("documents") },
  logistics: { path: () => "hub/logistics", when: () => can("logistics") },
  links: {
    path: () => "shortlinks",
    when: () => can("links"),
    empty: [],
    read: (v) =>
      Object.entries(v || {})
        .map(([code, r]) => ({ ...r, code }))
        .filter((l) => l.type === "url")
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
  },
  profile: { path: () => `hub/users/${state.user.uid}`, when: () => true, after: identity },
  notes: { path: () => `hub/notes/${state.user.uid}`, when: () => isStaff() && can("profile") },
  settings: {
    path: () => `hubSettings/${state.user.uid}`,
    when: () => true,
    after: () => {
      theme();
      tick();
    },
  },
  hubRoles: { path: () => "hubRoles", when: isSuper },
  hubPerms: { path: () => "hubPerms", when: isSuper },
  hubRequests: { path: () => "hubRequests", when: isSuper },
  hubDisabled: { path: () => "hubDisabled", when: isSuper },
  directory: { path: () => "hubDirectory", when: () => true },
};
const active = {};
const arrivals = []; // resolves when each feed has delivered its first value

function syncFeeds() {
  for (const [key, feed] of Object.entries(FEEDS)) {
    const wanted = feed.when();
    if (wanted && !active[key]) {
      let arrived;
      arrivals.push(new Promise((done) => (arrived = done)));
      active[key] = onValue(
        ref(db, feed.path()),
        (snapshot) => {
          const value = snapshot.val();
          state[key] = feed.read ? feed.read(value) : value || {};
          feed.after?.();
          refresh(key);
          arrived();
        },
        (error) => {
          console.warn(key, error);
          delete active[key];
          arrived();
        },
      );
    } else if (!wanted && active[key]) {
      active[key]();
      delete active[key];
      state[key] = "empty" in feed ? feed.empty : {};
    }
  }
}

/* ---------- shell ---------- */
function renderNav() {
  const item = ([key, title]) =>
    `<a href="#${key}" title="${title}"${key === page ? ' class="on" aria-current="page"' : ""}>${icon(key)}<span class="rail-text">${title}</span></a>`;
  const list = Object.entries(MODULES).filter(([key]) => can(key));
  $("#nav").innerHTML =
    list.map(item).join("") +
    (isSuper() ? `<p class="rail-label rail-text">Administration</p>${item(["users", TITLES.users])}` : "");
  $("#rail-foot").innerHTML = `
    <a href="/" title="Back to Website">${icon("back")}<span class="rail-text">Back to Website</span></a>
    <button type="button" id="out" title="Sign out">${icon("out")}<span class="rail-text">Sign out</span></button>`;
  $("#out").onclick = () => signOutNow();
}

function identity() {
  if (!state.user) return;
  const mine = me();
  $("#me").innerHTML =
    `${avatar(mine.avatar, mine.name, 38)}<span><b>${esc(mine.name)}</b><small>${isSuper() ? "Super Administrator" : ROLES[state.role]}</small></span>`;
  $("#me").href = can("profile") ? "#profile" : "#" + (home() || "");
  publishDirectory();
}

let published = "";
function publishDirectory() {
  const { uid, name, avatar: picture } = me();
  const data = { name, email: state.user.email, avatar: picture };
  const next = JSON.stringify(data);
  if (next === published) return;
  published = next;
  set(ref(db, `hubDirectory/${uid}`), data).catch((error) => console.warn(error));
}

function render() {
  renderNav();
  identity();
  $("#page-title").textContent = page ? TITLES[page] : "929 Hub";
  document.body.dataset.page = page || "";
  view.className = "";
  void view.offsetWidth; // restart the page transition
  view.className = "enter";
  if (!page) {
    view.innerHTML = `${head("929 Hub")}<div class="panel"><p>No modules are enabled for this account yet. Please contact the administrator at <a href="mailto:support@929fire.org">support@929fire.org</a>.</p></div>`;
    return;
  }
  document.title = `${TITLES[page]} | 929 Hub`;
  PAGES[page].render();
}

function refresh(source) {
  if (!page) return;
  view.classList.remove("enter");
  PAGES[page].refresh?.(source);
}

function route() {
  const next = location.hash.slice(1);
  page = PAGES[next] && visible(next) ? next : home();
  if (next && next !== page) {
    if (PAGES[next]) toast("You do not have access to that module.", "warn");
    history.replaceState(null, "", page ? "#" + page : location.pathname);
  }
  closeDrawer();
  if (dlg.open) dlg.close();
  render();
  window.scrollTo(0, 0);
}

function permissionsChanged() {
  syncFeeds();
  if (page && visible(page)) {
    renderNav();
    identity();
    if (page === "dashboard" || page === "profile") render();
  } else {
    if (dlg.open) dlg.close();
    route();
  }
}

function closeDrawer() {
  document.body.classList.remove("drawer-open");
  if (mobile.matches) $("#menu").setAttribute("aria-expanded", "false");
  scrim.hidden = true;
}

function toggleRail() {
  if (mobile.matches) {
    const open = document.body.classList.toggle("drawer-open");
    scrim.hidden = !open;
    $("#menu").setAttribute("aria-expanded", String(open));
    if (open) $("#nav a")?.focus();
  } else {
    savePref("rail", document.body.classList.toggle("rail-collapsed") ? "1" : "0");
  }
}

function tick() {
  const now = new Date();
  const zone = { timeZone: "Asia/Manila" };
  const time = now.toLocaleTimeString("en-US", {
    ...zone,
    hour: "2-digit",
    minute: "2-digit",
    ...(setting("seconds") ? { second: "2-digit" } : {}),
    hourCycle: setting("clock24") ? "h23" : "h12",
  });
  const date = now.toLocaleDateString("en-US", { ...zone, weekday: "short", month: "short", day: "numeric", year: "numeric" });
  $("#clock").innerHTML = `<b>${time}</b><small>${date} · PHST</small>`;
  const big = $("#bigclock");
  if (big) {
    big.innerHTML = `<b>${time}</b><span>${now.toLocaleDateString("en-US", { ...zone, weekday: "long", month: "long", day: "numeric", year: "numeric" })}</span><small>Philippine Standard Time · Asia/Manila</small>`;
  }
}

/* ---------- sessions ---------- */
let sid = null;
function startSession() {
  sid = pref("sid");
  const fresh = !sid;
  if (fresh) {
    sid = push(ref(db, `hubSessions/${state.user.uid}/list`)).key;
    savePref("sid", sid);
  }
  state.sid = sid;
  update(ref(db, `hubSessions/${state.user.uid}/list/${sid}`), {
    agent: navigator.userAgent.slice(0, 250),
    lastSeen: serverTimestamp(),
    ...(fresh ? { createdAt: serverTimestamp() } : {}),
  }).catch((error) => console.warn(error));
  // "Sign out other devices" on the Security page.
  onValue(ref(db, `hubSessions/${state.user.uid}`), (snapshot) => {
    const data = snapshot.val() || {};
    state.sessions = data.list || {};
    const mine = state.sessions[sid];
    const revoke = data.revoke;
    if (revoke && revoke.keep !== sid && (mine?.createdAt || signedInAt()) < revoke.at) signOutNow();
    else refresh("sessions");
  });
}

async function signOutNow() {
  if (leaving) return;
  leaving = true;
  stopChat();
  Object.values(active).forEach((stop) => stop());
  if (sid) await remove(ref(db, `hubSessions/${state.user.uid}/list/${sid}`)).catch(() => {});
  await logout();
  location.replace("/login/");
}

function watchAccess() {
  const uid = state.user.uid;
  if (isSuper()) return Promise.resolve();
  const first = (path, apply) =>
    new Promise((done) => {
      onValue(ref(db, path), (snapshot) => {
        apply(snapshot.val());
        done();
      }, done);
    });
  let ready = false;
  return Promise.all([
    first(`hubRoles/${uid}`, (value) => {
      const role = roleFor(uid, value);
      if (!role) return void signOutNow();
      const changed = role !== state.role;
      state.role = role;
      if (ready && changed) permissionsChanged();
    }),
    first(`hubPerms/${uid}`, (value) => {
      state.perms = value || {};
      if (ready) permissionsChanged();
    }),
  ]).then(() => (ready = true));
}

export async function start(user, role) {
  state.user = user;
  state.role = role;
  theme();
  $("#menu").innerHTML = icon("menu");
  $("#menu").onclick = toggleRail;
  const tablet = matchMedia("(min-width: 901px) and (max-width: 1180px)").matches;
  if (pref("rail") === "1" || (pref("rail") === null && tablet)) document.body.classList.add("rail-collapsed");
  scrim.onclick = closeDrawer;
  mobile.addEventListener("change", closeDrawer);
  rail.addEventListener("click", (event) => event.target.closest("a") && closeDrawer());
  document.addEventListener("keydown", (event) => event.key === "Escape" && closeDrawer());
  window.visualViewport?.addEventListener("resize", () =>
    document.documentElement.style.setProperty("--visible-height", `${window.visualViewport.height}px`),
  );
  // Tables turn into labelled cards on narrow screens.
  new MutationObserver(() =>
    view.querySelectorAll("table").forEach((table) => {
      const headings = [...table.querySelectorAll("th")].map((th) => th.textContent);
      table.querySelectorAll("tr").forEach((tr) =>
        tr.querySelectorAll("td").forEach((td, i) => (td.dataset.label = headings[i] || "")),
      );
    }),
  ).observe(view, { childList: true, subtree: true });

  await watchAccess();
  if (leaving) return;
  // "Officer Notes" and other feeds depend on the role, which is now known.
  syncFeeds();
  addEventListener("hashchange", route);
  addEventListener("hub-identity", () => {
    identity();
    startChatOnce();
  });
  addEventListener("hub-signout", signOutNow);
  route();
  startSession();
  startChatOnce();
  tick();
  // Let the welcome screen finish once the first records are in.
  Promise.race([Promise.all(arrivals), new Promise((done) => setTimeout(done, 7000))]).then(() => window.HubSplash?.done());

  let lastActivity = Date.now();
  ["pointerdown", "keydown", "scroll", "touchstart"].forEach((type) =>
    addEventListener(type, () => (lastActivity = Date.now()), { passive: true, capture: true }),
  );
  setInterval(() => {
    tick();
    const idle = Number(setting("idle"));
    if (expired() || (idle && Date.now() - lastActivity > idle * 60000)) signOutNow();
  }, 1000);
}

let chatting = false;
function startChatOnce() {
  if (chatting) return;
  chatting = true;
  startChat();
}
