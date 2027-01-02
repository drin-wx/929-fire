import { auth, db } from "/login/auth.js";
import { allowed } from "/hub/access.js";
import {
  ref,
  set,
  get,
  update,
  push,
  remove,
  onValue,
  query,
  limitToLast,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

export { auth, db, ref, set, get, update, push, remove, onValue, query, limitToLast, serverTimestamp };

export const state = {
  user: null,
  role: null,
  perms: {},
  members: [],
  youth: [],
  statsYouth: {},
  notes: {},
  hubDisabled: {},
  links: [],
  roster: {},
  contrib: {},
  logistics: {},
  documents: {},
  statsMembers: {},
  statsCollected: null,
  profile: {},
  settings: {},
  directory: {},
  hubRoles: {},
  hubPerms: {},
  hubRequests: {},
};

export const can = (module) => allowed(state.role, state.perms, module);
export const isSuper = () => state.role === "super";
// Admins (and the Super Administrator) edit member and contribution records.
export const isManager = () => state.role === "super" || state.role === "admin";
// Officers and above may delete documents and logistics items.
export const isStaff = () => isManager() || state.role === "officer";

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
export const view = document.getElementById("view");
export const dlg = document.getElementById("dlg");

export const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const label = (k) => k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());

export const pref = (key) => {
  try {
    return localStorage.getItem("929_" + key);
  } catch {
    return null;
  }
};
export const savePref = (key, value) => {
  try {
    localStorage.setItem("929_" + key, value);
  } catch {}
};

// Interface settings. The server copy (hubSettings) follows the account; localStorage is the quick cache.
export const SETTINGS = {
  accent: "#e11d2e",
  animations: true,
  glass: true,
  compact: false,
  largeText: false,
  clock24: false,
  seconds: true,
  chatToasts: true,
  chatSound: false,
  home: "dashboard",
  idle: 0,
};
export const setting = (key) => state.settings?.[key] ?? SETTINGS[key];

export function toast(text, type = "ok", onClick) {
  const item = document.createElement(onClick ? "button" : "div");
  item.className = `toast toast-${type}`;
  item.textContent = text;
  if (onClick) {
    item.type = "button";
    item.onclick = () => {
      item.remove();
      onClick();
    };
  }
  document.getElementById("toasts").append(item);
  setTimeout(() => item.remove(), type === "error" ? 7000 : 4000);
}

export function fail(error) {
  console.error(error);
  const denied = /permission/i.test(error?.code || error?.message || "");
  toast(
    denied
      ? "You do not have permission to do that."
      : "That did not work. Check your connection and try again.",
    "error",
  );
}

export const when = (time) =>
  time
    ? new Date(time).toLocaleString("en-PH", {
        timeZone: "Asia/Manila",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "";

export const initials = (name) =>
  String(name || "?")
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

export const safeAvatar = (url) =>
  typeof url === "string" && (/^https:\/\//i.test(url) || /^\/assets\//.test(url)) ? url : "";

// A broken image address falls back to initials.
export const avatar = (url, name, size = 40) =>
  `<span class="avatar" aria-hidden="true" style="width:${size}px;height:${size}px;font-size:${Math.max(11, Math.round(size / 3))}px">${esc(initials(name))}${
    safeAvatar(url) ? `<img src="${esc(url)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ""
  }</span>`;

export const me = () => ({
  uid: state.user.uid,
  name: (state.user.displayName || state.user.email).slice(0, 80),
  avatar: safeAvatar(state.profile?.avatarUrl ?? state.user.photoURL),
});

export const download = (url, name) => {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
};

export const csv = (rows, name) => {
  const quote = (v) =>
    `"${String(v ?? "")
      .replace(/^[=+\-@]/, "'$&")
      .replace(/"/g, '""')}"`;
  const text = "\ufeff" + rows.map((r) => r.map(quote).join(",")).join("\n");
  download(URL.createObjectURL(new Blob([text], { type: "text/csv" })), name);
};

export const typing = () =>
  view.contains(document.activeElement) &&
  document.activeElement.matches("input:not([type=checkbox]), select, textarea, [contenteditable]");

const ICONS = {
  dashboard: "M3 11l9-8 9 8v10h-6v-6H9v6H3z",
  youth: "M12 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM5 21c0-9 14-9 14 0M12 13.5v4",
  members: "M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-8 14-8 14 0M17 4a4 4 0 010 7M18 14c3 1 4 3 4 7",
  documents: "M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8",
  audit: "M12 3a9 9 0 100 18 9 9 0 000-18zM9 16V8h3.5a2.5 2.5 0 010 5H9M7.5 10H17",
  photo: "M3 6h4l2-2h6l2 2h4v14H3zM12 17a4 4 0 100-8 4 4 0 000 8z",
  links: "M10 14l4-4M8 12l-3 3a3 3 0 004 4l3-3m0-8l3-3a3 3 0 014 4l-3 3",
  logistics: "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10",
  account: "M12 15a3 3 0 100-6 3 3 0 000 6zM4 12l-2-1 2-4 2 .5 2-1.5V3h8v3l2 1.5 2-.5 2 4-2 1 2 1-2 4-2-.5-2 1.5v3H8v-3l-2-1.5-2 .5-2-4z",
  security: "M12 2l8 3v6c0 5-3.500 9-8 11-4.500-2-8-6-8-11V5zM9 12l2 2 4-4",
  profile: "M3 4h18v16H3zM9 12a2.500 2.500 0 100-5 2.500 2.500 0 000 5zM5.500 17c0-4 7-4 7 0M15 9h3M15 13h3",
  users: "M12 2l8 3v6c0 5-3.500 9-8 11-4.500-2-8-6-8-11V5zM12 11a2.500 2.500 0 100-5 2.500 2.500 0 000 5zM8 17c0-4 8-4 8 0",
  user: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-8 16-8 16 0",
  chat: "M4 4h16v12H9l-5 4z",
  plus: "M12 5v14M5 12h14",
  calendar: "M4 5h16v16H4zM4 10h16M8 3v4M16 3v4",
  pin: "M9 3h6l-1 6 4 4H6l4-4zM12 13v8",
  close: "M6 6l12 12M18 6L6 18",
  min: "M5 12h14",
  menu: "M4 6h16M4 12h16M4 18h16",
  back: "M15 5l-7 7 7 7",
  out: "M9 4H4v16h5M14 8l4 4-4 4M18 12H9",
  send: "M3 12l18-9-6 18-3-7z",
  text: "M5 6V4h14v2M12 4v16M9 20h6",
  print: "M7 9V3h10v6M7 18H3V9h18v9h-4M7 14h10v7H7z",
  check: "M4 12l5 5L20 6",
};
export const icon = (name, extra = "") =>
  `<svg class="i ${extra}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

export const card = (title, value, tone = "", symbol = "") =>
  `<div class="stat ${tone}">${symbol ? icon(symbol) : ""}<span>${title}</span><strong>${value}</strong></div>`;

export const head = (title, sub = "", actions = "") =>
  `<div class="page-head"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ""}</div><div class="actions">${actions}</div></div>`;

export const peso = (n) => "₱" + (+n || 0).toLocaleString("en-PH", { minimumFractionDigits: 2 });

export function openDialog(html, onCancel) {
  dlg.innerHTML = html;
  dlg.oncancel = onCancel || null;
  dlg.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => dlg.close()));
  if (!dlg.open) dlg.showModal();
  return dlg;
}
