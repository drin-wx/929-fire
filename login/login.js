import { login, logout, currentUser, roleOf, requestAccess } from "./auth.js";

const form = document.getElementById("login-form");
const message = document.getElementById("login-msg");
const button = form.querySelector("button[type=submit]");
const password = document.getElementById("password");
const DENIED =
  "This account needs to be verified by an administrator. Please contact the administrator via email at support@929fire.org.";
let submitting = false;

function say(text) {
  message.textContent = text;
  message.classList.toggle("is-shown", Boolean(text));
}

message.style.whiteSpace = "pre-line";
message.style.overflowWrap = "anywhere";

if (location.search.includes("denied")) say(DENIED);

currentUser().then(async (user) => {
  if (!user || submitting) return;
  let role;
  try {
    role = await roleOf(user);
  } catch {
    return;
  }
  if (submitting) return;
  if (role) return location.replace("/hub");
  say(DENIED);
  await requestAccess(user);
  await logout();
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
      await requestAccess(user);
      await logout();
      throw { code: "denied" };
    }
    location.replace("/hub");
  } catch (error) {
    const messages = {
      denied: DENIED,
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
