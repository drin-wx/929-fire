import { login, currentUser, lockRemaining, isReturning, isKnownHere } from "./auth.js";

const $ = (id) => document.getElementById(id);
const form = $("login-form"), msg = $("login-msg"), pass = $("password"), email = $("email"), hint = $("email-hint");
const btn = form.querySelector("button[type=submit]");
const overlay = $("auth-progress"), ring = $("auth-ring"), pct = $("auth-pct"), stageText = $("auth-stage");
const HOME = "/hub/dashboard";
let timer = null, busy = false;

if (isReturning()) {
  $("form-title").textContent = "Welcome Back";
  $("form-sub").textContent = "Log in with your 929 account.";
}
currentUser().then((u) => { if (u && !busy) location.replace(HOME); }).catch(() => {});

$("toggle-pass").addEventListener("click", (e) => {
  const show = pass.type === "password";
  pass.type = show ? "text" : "password";
  e.currentTarget.textContent = show ? "Hide" : "Show";
  e.currentTarget.setAttribute("aria-pressed", String(show));
});

email.addEventListener("input", async () => {
  const value = email.value;
  const known = await isKnownHere(value);
  if (value === email.value) hint.classList.toggle("is-shown", known);
});

function say(text) { msg.textContent = text; msg.classList.toggle("is-shown", !!text); }

function stage(value, text) {
  ring.style.strokeDashoffset = String(100 - value);
  pct.textContent = value + "%";
  stageText.textContent = text;
}

function startLockCountdown() {
  clearInterval(timer);
  const tick = () => {
    const s = lockRemaining();
    if (!s) { clearInterval(timer); btn.disabled = false; say(""); return; }
    btn.disabled = true;
    say(`Too many failed attempts. Please try again in ${s} second${s > 1 ? "s" : ""}.`);
  };
  tick(); timer = setInterval(tick, 1000);
}
if (lockRemaining()) startLockCountdown();

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (lockRemaining()) return startLockCountdown();
  if (!window.crypto || !crypto.subtle) return say("This page must be opened over https (or localhost) to sign in.");
  if (!email.value.trim() || !pass.value) return say("Please enter your email address and password.");
  busy = true; btn.disabled = true; say("");
  overlay.hidden = false; stage(5, "Starting secure sign-in…");
  const res = await login(email.value, pass.value, stage);
  if (res.ok) {
    hint.classList.add("is-shown");
    stage(100, "Authorized account verified. Opening 929 HUB…");
    setTimeout(() => location.replace(HOME), 400);
    return;
  }
  busy = false; overlay.hidden = true; btn.disabled = false;
  if (res.reason === "locked") { if (lockRemaining()) return startLockCountdown(); return say("Too many attempts. Please wait a few minutes and try again."); }
  if (res.reason === "network") return say("Can't reach the sign-in server. Check your internet connection.");
  if (res.reason === "setup") return say("Sign-in is not set up yet. Please contact the 929 administrator.");
  say("Incorrect email or password.");
  pass.select();
});
