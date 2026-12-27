import { app } from "/js/firebase-init.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
export const auth = getAuth(app);
const KEY = "929_login_at", MAX = 8 * 3600 * 1000;
export const expired = () => Date.now() - Number(localStorage.getItem(KEY) || 0) > MAX;
export async function login(email, password) {
  localStorage.setItem(KEY, Date.now());
  return signInWithEmailAndPassword(auth, email.trim(), password);
}
export const logout = () => { localStorage.removeItem(KEY); return signOut(auth); };
export const currentUser = () => new Promise(done => {
  const off = onAuthStateChanged(auth, async u => { off(); if (u && expired()) { await logout(); u = null; } done(u); });
});
