// Sign-in through Firebase Authentication. No passwords or password hashes are stored in this site;
// Firebase verifies them on its servers, and database rules decide what each account may read.
import { app, DATABASE_URL } from "/js/firebase-init.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, updatePassword,
  reauthenticateWithCredential, EmailAuthProvider } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getDatabase, ref, get } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

export const auth = getAuth(app);
export const db = DATABASE_URL ? getDatabase(app, DATABASE_URL) : getDatabase(app);

const SESSION_KEY = "929_hub_session";   // only the sign-in time
const LOCK_KEY = "929_cms_lock";
const RETURNING_KEY = "929_hub_returning";
const KNOWN_KEY = "929_hub_known";       // hashes of emails that have signed in on THIS device
const SESSION_HOURS = 8;
const MAX_ATTEMPTS = 5;
const LOCK_SECONDS = 60;

const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } };
const drop = (k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } };

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const isReturning = () => read(RETURNING_KEY) === true;

// Recognition is limited to accounts that already proved themselves on this device,
// so a stranger typing addresses learns nothing about which accounts exist.
export async function isKnownHere(email) {
  const e = String(email || "").trim().toLowerCase();
  return !!e && (read(KNOWN_KEY) || []).includes(await sha256(e));
}

export function lockRemaining() {
  const l = read(LOCK_KEY);
  return l && l.until > Date.now() ? Math.ceil((l.until - Date.now()) / 1000) : 0;
}

async function profileOf(user) {
  const snap = await get(ref(db, `hubUsers/${user.uid}`));
  return snap.exists() ? { uid: user.uid, ...snap.val() } : null;
}

function fail() {
  const l = read(LOCK_KEY) || { fails: 0, until: 0 };
  l.fails = (l.until && l.until <= Date.now() ? 0 : l.fails) + 1;
  if (l.fails >= MAX_ATTEMPTS) { l.until = Date.now() + LOCK_SECONDS * 1000; l.fails = 0; }
  write(LOCK_KEY, l);
  return l.until > Date.now() ? { ok: false, reason: "locked" } : { ok: false, reason: "invalid" };
}

// Resolves to { ok: true, user } or { ok: false, reason: "invalid" | "locked" | "network" | "setup" }
export async function login(email, password, onStage = () => {}) {
  if (lockRemaining()) return { ok: false, reason: "locked" };
  const e = String(email || "").trim().toLowerCase();
  if (!e || !password) return { ok: false, reason: "invalid" };
  try {
    onStage(20, "Verifying credentials…");
    const cred = await signInWithEmailAndPassword(auth, e, password);
    onStage(65, "Checking authorization…");
    const user = await profileOf(cred.user);
    if (!user) { await signOut(auth); return fail(); }
    drop(LOCK_KEY);
    write(SESSION_KEY, { at: Date.now() });
    write(RETURNING_KEY, true);
    const known = read(KNOWN_KEY) || [], h = await sha256(e);
    if (!known.includes(h)) write(KNOWN_KEY, [...known, h]);
    return { ok: true, user };
  } catch (err) {
    const code = (err && err.code) || "";
    if (code === "auth/network-request-failed") return { ok: false, reason: "network" };
    if (code === "auth/too-many-requests") return { ok: false, reason: "locked" };
    if (/operation-not-allowed|configuration-not-found|api-key/.test(code) || /permission.denied/i.test(err.message)) return { ok: false, reason: "setup" };
    return fail();
  }
}

export async function currentUser() {
  await new Promise((resolve) => { const stop = onAuthStateChanged(auth, () => { stop(); resolve(); }); });
  if (!auth.currentUser) return null;
  const s = read(SESSION_KEY);
  if (!s || s.at + SESSION_HOURS * 3600 * 1000 < Date.now()) { await logout(); return null; }
  return profileOf(auth.currentUser).catch(() => null);
}

export const onSignedOut = (fn) => onAuthStateChanged(auth, (u) => { if (!u) fn(); });

export async function changePassword(current, next) {
  const user = auth.currentUser;
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, current));
  await updatePassword(user, next);
}

export async function logout() {
  drop(SESSION_KEY);
  await signOut(auth).catch(() => {});
}
