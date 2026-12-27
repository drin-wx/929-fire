import { login, currentUser } from "./auth.js";
const form = document.getElementById("login-form"), msg = document.getElementById("login-msg");
const btn = form.querySelector("button[type=submit]"), pass = document.getElementById("password");
currentUser().then(u => u && location.replace("/cms/"));
document.getElementById("toggle-pass").onclick = e => {
  const show = pass.type === "password";
  pass.type = show ? "text" : "password"; e.target.textContent = show ? "Hide" : "Show";
};
form.onsubmit = async e => {
  e.preventDefault(); btn.disabled = true; btn.textContent = "Signing in…"; msg.classList.remove("is-shown");
  try { await login(form.elements.email.value, pass.value); location.replace("/cms/"); }
  catch (err) {
    msg.textContent = err.code === "auth/too-many-requests" ? "Too many attempts. Please try again later."
      : err.code === "auth/network-request-failed" ? "No connection. Please try again." : "Incorrect email or password.";
    msg.classList.add("is-shown"); btn.disabled = false; btn.textContent = "Sign In";
  }
};
