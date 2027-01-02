import { app, DATABASE_URL } from "/js/firebase-init.js";
import { roleFor } from "/hub/access.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  sendPasswordResetEmail,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getDatabase,
  ref,
  get,
  set,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

export const auth = getAuth(app);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email.trim());
export const db = DATABASE_URL ? getDatabase(app, DATABASE_URL) : getDatabase(app);

const KEY = "929_login_at";
const MAX = 8 * 3600 * 1000;

export const signedInAt = () => Number(localStorage.getItem(KEY) || 0);
export const expired = () => Date.now() - signedInAt() > MAX;

export function login(email, password) {
  localStorage.setItem(KEY, Date.now());
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export function logout() {
  localStorage.removeItem(KEY);
  localStorage.removeItem("929_sid");
  return signOut(auth);
}

// "super", "admin", "officer", "user", or null when the account is not yet authorised.
export async function roleOf(user) {
  if (roleFor(user.uid)) return roleFor(user.uid);
  return roleFor(user.uid, (await get(ref(db, `hubRoles/${user.uid}`))).val());
}

// True when the Super Administrator has removed this account.
export const isRemoved = async (user) => {
  try {
    return (await get(ref(db, `hubDisabled/${user.uid}`))).exists();
  } catch {
    return false;
  }
};

// Lets the Super Administrator see who is waiting for access.
export const requestAccess = (user) =>
  set(ref(db, `hubRequests/${user.uid}`), {
    email: user.email,
    name: (user.displayName || "").slice(0, 80),
    at: serverTimestamp(),
  }).catch((error) => console.warn("Access request not recorded.", error));

export const currentUser = () =>
  new Promise((done) => {
    const off = onAuthStateChanged(auth, async (user) => {
      off();
      if (user && expired()) {
        await logout();
        user = null;
      }
      done(user);
    });
  });
