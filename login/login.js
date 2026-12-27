import { login, logout, currentUser, storedRole, validRole } from "./auth.js";

const form = document.getElementById("login-form");
const message = document.getElementById("login-msg");
const button = form.querySelector("button[type=submit]");
const password = document.getElementById("password");
const DENIED = "This account has not been given access to 929 Hub. Please contact an administrator.";
let submitting = false;

function say(text) {
  message.textContent = text;
  message.classList.toggle("is-shown", Boolean(text));
}

// Tells the account owner exactly what the administrator has to add in Firebase.
function deniedText(user, role) {
  const found = role === null ? "none" : JSON.stringify(role);
  return `${DENIED}\n\nAccount: ${user.email}\nUID: ${user.uid}\nRole found: ${found}\n` +
    `Needed: hubRoles/${user.uid} = "admin" or "user"`;
}

message.style.whiteSpace = "pre-line";
message.style.overflowWrap = "anywhere";

if (location.search.includes("denied")) say(DENIED);

currentUser().then(async (user) => {
  if (!user || submitting) return;
  let role;
  try {
    role = await storedRole(user);
  } catch {
    return;
  }
  if (submitting) return;
  if (validRole(role)) return location.replace("/hub");
  say(deniedText(user, role));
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
    const role = await storedRole(user);
    if (!validRole(role)) {
      await logout();
      throw { code: "denied", text: deniedText(user, role) };
    }
    location.replace("/hub");
  } catch (error) {
    const messages = {
      denied: error.text,
      "auth/too-many-requests": "Too many attempts. Please try again later.",
      "auth/network-request-failed": "No connection. Please try again.",
      "auth/invalid-credential": "Incorrect email or password.",
      "auth/invalid-email": "Enter a valid email address.",
      "auth/user-disabled": "Incorrect email or password.",
      "auth/user-not-found": "Incorrect email or password.",
      "auth/wrong-password": "Incorrect email or password.",
    };
    say(messages[error.code] || "Sign-in failed. Please try again.");
    button.disabled = false;
    button.textContent = "Sign In";
    submitting = false;
  }
};
