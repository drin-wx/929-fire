import { auth, db } from "/login/auth.js";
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
  role: "user",
  members: [],
  links: [],
  roster: {},
  contrib: {},
  logistics: {},
  documents: {},
  stats: {},
  profile: {},
  directory: {},
  unlocked: { members: false, audit: false },
};

export const isAdmin = () => state.role === "admin";
export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
export const view = document.getElementById("view");
export const dlg = document.getElementById("dlg");

export const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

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

export function toast(text, type = "ok") {
  const item = document.createElement("div");
  item.className = `toast toast-${type}`;
  item.textContent = text;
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

export const avatar = (url, name, size = 40) =>
  url
    ? `<img class="avatar" src="${esc(url)}" alt="" width="${size}" height="${size}" style="width:${size}px;height:${size}px">`
    : `<span class="avatar" aria-hidden="true" style="width:${size}px;height:${size}px">${esc(initials(name))}</span>`;

export const me = () => ({
  uid: state.user.uid,
  name: state.user.displayName || state.user.email,
  avatar: state.user.photoURL || "",
});

export const download = (url, name) => {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
};
