import { login, logout, currentUser, roleOf, requestAccess, resetPassword, isRemoved } from "./auth.js";

const form = document.getElementById("login-form");
const message = document.getElementById("login-msg");
const button = form.querySelector("button[type=submit]");
const password = document.getElementById("password");
const DENIED =
  "This account needs to be verified by an administrator. Please contact the administrator via email at support@929fire.org.";
const REMOVED = "This account has been removed by the administrator. Contact support@929fire.org if you believe this is a mistake.";
let submitting = false;
const splashReady = (next) => window.HubSplash?.done(next) ?? next?.();

function say(text) {
  message.textContent = text;
  message.classList.toggle("is-shown", Boolean(text));
}

message.style.whiteSpace = "pre-line";
message.style.overflowWrap = "anywhere";

if (location.search.includes("denied")) say(DENIED);

async function turnAway(user) {
  const removed = await isRemoved(user);
  if (!removed) await requestAccess(user);
  await logout();
  return removed;
}

currentUser()
  .then(async (user) => {
    if (!user || submitting) return splashReady();
    const role = await roleOf(user);
    if (submitting) return splashReady();
    if (role) return splashReady(() => location.replace("/hub"));
    splashReady();
    say(DENIED);
    if (await turnAway(user)) say(REMOVED);
  })
  .catch((error) => {
    console.warn(error);
    splashReady();
  });

document.getElementById("toggle-pass").onclick = (event) => {
  const show = password.type === "password";
  password.type = show ? "text" : "password";
  event.target.textContent = show ? "Hide" : "Show";
  event.target.setAttribute("aria-pressed", String(show));
};

form.onsubmit = async (event) => {
  event.preventDefault();
  const email = form.elements.email.value.trim();
  if (!email || !password.value) return say("Enter your email address and password.");
  submitting = true;
  button.disabled = true;
  button.textContent = "Signing in…";
  say("");
  try {
    const { user } = await login(email, password.value);
    if (!(await roleOf(user))) {
      throw { code: (await turnAway(user)) ? "removed" : "denied" };
    }
    // The Hub shows its own welcome screen while it loads.
    try {
      sessionStorage.removeItem("929_hub_splash");
    } catch {}
    location.replace("/hub");
  } catch (error) {
    const messages = {
      denied: DENIED,
      removed: REMOVED,
      "auth/too-many-requests": "Too many attempts. Please try again later.",
      "auth/network-request-failed": "No connection. Please try again.",
      "auth/invalid-credential": "Incorrect email or password.",
      "auth/invalid-email": "Enter a valid email address.",
      "auth/user-disabled": DENIED,
      "auth/user-not-found": "Incorrect email or password.",
      "auth/wrong-password": "Incorrect email or password.",
    };
    say(messages[error.code] || "Sign-in failed. Please try again.");
    button.disabled = false;
    button.textContent = "Sign In";
    submitting = false;
  }
};

/* ---------- forgot password ---------- */
const forgot = document.getElementById("forgot-dialog");
const forgotForm = document.getElementById("forgot-form");
const forgotNote = document.getElementById("forgot-msg");
const forgotSubmit = forgotForm.querySelector("button[type=submit]");

function note(text, good) {
  forgotNote.textContent = text;
  forgotNote.className = text ? `form-msg is-shown ${good ? "form-msg--ok" : "form-msg--err"}` : "form-msg";
}

document.getElementById("forgot-open").onclick = () => {
  note("");
  forgotSubmit.disabled = false;
  forgotForm.elements.email.value = form.elements.email.value.trim();
  forgot.showModal();
  forgotForm.elements.email.focus();
};
document.getElementById("forgot-close").onclick = () => forgot.close();
// Clicking the dimmed backdrop closes the popup.
forgot.addEventListener("click", (event) => {
  if (event.target === forgot) forgot.close();
});

forgotForm.onsubmit = async (event) => {
  event.preventDefault();
  const field = forgotForm.elements.email;
  if (!field.value.trim() || !field.checkValidity()) return note("Enter a valid email address.");
  forgotSubmit.disabled = true;
  forgotSubmit.textContent = "Sending…";
  note("");
  try {
    await resetPassword(field.value);
    note("Check your email and reset your password.", true);
  } catch (error) {
    const messages = {
      "auth/invalid-email": "Enter a valid email address.",
      "auth/missing-email": "Enter a valid email address.",
      "auth/user-not-found": "No account is registered with that email address.",
      "auth/too-many-requests": "Too many attempts. Please try again later.",
      "auth/network-request-failed": "No connection. Please try again.",
    };
    note(messages[error.code] || "The reset link could not be sent. Please try again.");
    forgotSubmit.disabled = false;
  }
  forgotSubmit.textContent = "Submit";
};
