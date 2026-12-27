import { currentUser, logout, changePassword, onSignedOut, auth } from "/login/auth.js";
import { $, $$, esc, toast, confirmBox, when } from "./ui.js";
import * as dashboard from "./dashboard.js";
import * as documents from "./documents.js";
import * as members from "./members.js";
import * as shortlinks from "./shortlinks.js";
import * as photo from "./photo.js";

const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ROUTES = {
  dashboard: { label: "Overview / Dashboard", title: "Overview", mod: dashboard, icon: icon('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>') },
  documents: { label: "Documents", title: "Documents", mod: documents, icon: icon('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6"/>') },
  members: { label: "Members", title: "Members", mod: members, icon: icon('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M16 5a3.5 3.5 0 0 1 0 6.500M18 14.500c2 .8 3.200 2.700 3.500 5.500"/>') },
  "short-links": { label: "Short Link Converter", title: "Short Link Converter", mod: shortlinks, icon: icon('<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>') },
  "photo-editor": { label: "Photo Editor", title: "Photo Editor", mod: photo, icon: icon('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.500" r="1.800"/><path d="m4 18 5-5 4 4 3-3 4 4"/>') },
};

let user, cleanup = null, current = "";
const view = $("#view");

// /hub/<page>; static hosts without rewrites arrive as /hub/?p=<page> (see 404.html).
function routeName() {
  const q = new URLSearchParams(location.search).get("p");
  const name = q || location.pathname.replace(/\/+$/, "").split("/").pop();
  return ROUTES[name] ? name : "dashboard";
}

async function render() {
  const name = routeName();
  if (location.pathname !== "/hub/" + name) history.replaceState(null, "", "/hub/" + name + location.hash);
  if (current) cleanup?.();
  current = name;
  const r = ROUTES[name];
  $("#page-title").textContent = r.title;
  document.title = `${r.title} – 929 HUB`;
  $$("#hub-nav a").forEach((a) => a.toggleAttribute("aria-current", a.dataset.route === name));
  closeMenu();
  const box = document.createElement("div");
  box.className = "hub-page";
  view.replaceChildren(box);
  cleanup = (await r.mod.render(box, { user, go })) || null;
}

function go(path) { history.pushState(null, "", path); render(); }

function closeMenu() {
  $("#side").classList.remove("is-open");
  $("#scrim").hidden = true;
  $("#burger").setAttribute("aria-expanded", "false");
}

async function signOutNow() {
  if (documents.isDirty() && !(await confirmBox("Logout without saving?", "Your unsaved document will be lost.", "Logout"))) return;
  documents.discard(); members.lock(); photo.discard();
  await logout();
  location.replace("/login/");
}

function accountPanel() {
  const panel = $("#account-panel");
  const roles = { admin: "Administrator", officer: "Officer", member: "Member" };
  panel.innerHTML = `
    <div class="who"><img src="/assets/img/logo-192.png" alt="929 logo" width="52" height="52"><div><strong>${esc(user.name)}</strong><small>${esc(user.email)}</small></div></div>
    <dl>
      <dt>Username</dt><dd>${esc(user.name)}</dd>
      <dt>Email address</dt><dd>${esc(user.email)}</dd>
      <dt>Access level</dt><dd>${esc(roles[user.role] || user.role)}</dd>
      <dt>Last sign-in</dt><dd>${esc(when(Date.parse(auth.currentUser?.metadata?.lastSignInTime)))}</dd>
    </dl>
    <details><summary>Change password</summary>
      <form id="pw-form">
        <label>Current password<input type="password" name="current" autocomplete="current-password" required></label>
        <label>New password<input type="password" name="next" autocomplete="new-password" minlength="8" required></label>
        <label>Repeat new password<input type="password" name="again" autocomplete="new-password" minlength="8" required></label>
        <button class="hbtn hbtn--navy">Update password</button>
      </form>
    </details>
    <button class="hbtn hbtn--red wide" type="button" data-logout>Logout</button>`;
  $("#pw-form", panel).addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget, v = f.elements;
    if (v.next.value !== v.again.value) return toast("The new passwords do not match.", true);
    if (v.next.value.length < 8) return toast("Use at least 8 characters.", true);
    try { await changePassword(v.current.value, v.next.value); f.reset(); toast("Password updated."); }
    catch (err) { toast(/credential|password/.test(err.code) ? "Current password is incorrect, or the new one is too weak." : "Couldn't update the password. Please try again.", true); }
  });
}

function togglePanel(open) {
  const panel = $("#account-panel");
  if (open) accountPanel();
  panel.hidden = !open;
  $("#account-btn").setAttribute("aria-expanded", String(open));
}

(async () => {
  user = await currentUser();
  if (!user) return location.replace("/login/");
  $("#u-name").textContent = user.name;
  $("#u-email").textContent = user.email;
  $("#hub-nav").innerHTML = Object.entries(ROUTES).map(([k, r]) => `<a href="/hub/${k}" data-link data-route="${k}">${r.icon}<span>${r.label}</span></a>`).join("");
  $("#boot").remove();
  $("#shell").hidden = false;

  document.addEventListener("click", (e) => {
    const link = e.target.closest("a[data-link]");
    if (link && !e.metaKey && !e.ctrlKey && e.button === 0) { e.preventDefault(); go(link.getAttribute("href")); }
    if (e.target.closest("[data-logout]")) signOutNow();
    if (!$("#account-panel").hidden && !e.target.closest("#account-panel, #account-btn") && e.target.isConnected) togglePanel(false);
  });
  $("#account-btn").addEventListener("click", () => togglePanel($("#account-panel").hidden));
  $("#burger").addEventListener("click", () => {
    const open = $("#side").classList.toggle("is-open");
    $("#scrim").hidden = !open;
    $("#burger").setAttribute("aria-expanded", String(open));
  });
  $("#scrim").addEventListener("click", closeMenu);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeMenu(); togglePanel(false); } });
  window.addEventListener("popstate", render);
  window.addEventListener("beforeunload", (e) => { if (documents.isDirty()) e.preventDefault(); });
  onSignedOut(() => location.replace("/login/"));

  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true });
  const tick = () => { $("#clock").textContent = fmt.format(new Date()); };
  tick(); setInterval(tick, 1000);
  render();
})().catch((e) => { const t = $("#boot-text"); if (t) t.textContent = "929 HUB could not be opened. Check your connection and reload. (" + e.message + ")"; });
