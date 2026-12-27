import { app, DATABASE_URL } from "/js/firebase-init.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getDatabase, ref, get } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

export const auth = getAuth(app);
export const db = DATABASE_URL ? getDatabase(app, DATABASE_URL) : getDatabase(app);

const KEY = "929_login_at";
const MAX = 8 * 3600 * 1000;

export const expired = () => Date.now() - Number(localStorage.getItem(KEY) || 0) > MAX;

export function login(email, password) {
  localStorage.setItem(KEY, Date.now());
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export function logout() {
  localStorage.removeItem(KEY);
  return signOut(auth);
}

export const storedRole = async (user) => (await get(ref(db, `hubRoles/${user.uid}`))).val();

export const validRole = (role) => (role === "admin" || role === "user" ? role : null);

export const roleOf = async (user) => validRole(await storedRole(user));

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
