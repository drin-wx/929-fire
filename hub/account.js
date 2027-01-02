// Account Settings, Security and Profile Information.
import {
  updateProfile,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  sendPasswordResetEmail,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { MODULES, ROLES } from "/hub/access.js";
import {
  state, auth, db, ref, set, update, remove, serverTimestamp, $, $$, view, esc, label, savePref, pref, toast, fail,
  avatar, me, can, isSuper, isStaff, head, icon, openDialog, setting, SETTINGS, when,
} from "/hub/core.js";

const roleName = () => (isSuper() ? "Super Administrator" : ROLES[state.role]);

/* ---------- appearance ---------- */
export function theme() {
  if (state.user && state.settings && !Object.keys(state.settings).length) {
    try {
      state.settings = JSON.parse(pref("settings_" + state.user.uid)) || {};
    } catch {}
  }
  const b = document.body.classList;
  b.toggle("still", !setting("animations"));
  b.toggle("solid", !setting("glass"));
  b.toggle("compact", setting("compact"));
  document.documentElement.style.fontSize = setting("largeText") ? "112.5%" : "";
  const accent = /^#[0-9a-f]{6}$/i.test(setting("accent")) ? setting("accent") : SETTINGS.accent;
  document.body.style.setProperty("--accent", accent);
}

function saveSetting(key, value) {
  state.settings = { ...state.settings, [key]: value };
  savePref("settings_" + state.user.uid, JSON.stringify(state.settings));
  theme();
  set(ref(db, `hubSettings/${state.user.uid}/${key}`), value).then(() => toast("Setting saved."), fail);
}

const toggle = (key, title, note) =>
  `<label class="switch"><span><b>${title}</b><small>${note}</small></span><input type="checkbox" role="switch" data-set="${key}" ${setting(key) ? "checked" : ""}></label>`;
const choose = (key, title, note, options) =>
  `<label class="switch"><span><b>${title}</b><small>${note}</small></span><select data-set="${key}">${options.map(([v, t]) => `<option value="${v}" ${String(setting(key)) === String(v) ? "selected" : ""}>${t}</option>`).join("")}</select></label>`;

function bindSettings() {
  $$("[data-set]", view).forEach(
    (input) =>
      (input.onchange = () => {
        const key = input.dataset.set;
        saveSetting(key, input.type === "checkbox" ? input.checked : key === "idle" ? Number(input.value) : input.value);
      }),
  );
}

export const account = {
  render() {
    const homes = Object.entries(MODULES).filter(([key]) => can(key));
    const desktop = "Notification" in window ? Notification.permission : "unsupported";
    view.innerHTML = `
      ${head("Account Settings", "Your preferences follow your account on every device")}
      <section class="panel account-summary">
        ${avatar(me().avatar, me().name, 60)}
        <div><b>${esc(me().name)}</b><small>${esc(state.user.email)} · ${esc(roleName())}</small></div>
        <span class="actions">${can("profile") ? '<a class="hub-chip" href="#profile">Edit profile</a>' : ""}${can("security") ? '<a class="hub-chip" href="#security">Password and sessions</a>' : ""}</span>
      </section>
      <div class="split settings-grid">
        <section class="panel"><h3>${icon("account")} General</h3>
          ${choose("home", "Start page", "Opens first after you sign in", homes)}
          ${choose("clock24", "Time format", "Philippine Standard Time", [["", "12-hour"], ["1", "24-hour"]])}
          ${toggle("seconds", "Show seconds", "On the Hub clock")}
        </section>
        <section class="panel"><h3>${icon("photo")} Interface</h3>
          <label class="switch"><span><b>Accent color</b><small>Buttons, highlights and glow</small></span><input type="color" data-set="accent" value="${esc(setting("accent"))}"></label>
          <div class="swatches" role="group" aria-label="Accent presets">${["#e11d2e", "#ff6a00", "#d4a100", "#1f9d5c", "#1d6fe1", "#8b3dff"].map((c) => `<button type="button" data-accent="${c}" style="background:${c}" aria-label="Use accent ${c}" aria-pressed="${setting("accent") === c}"></button>`).join("")}</div>
          ${toggle("animations", "Animations", "Transitions and movement")}
          ${toggle("glass", "Glass effects", "Turn off if your device feels slow")}
        </section>
        <section class="panel"><h3>${icon("dashboard")} Display</h3>
          ${toggle("compact", "Compact layout", "Fit more on each screen")}
          ${toggle("largeText", "Larger text", "Easier reading")}
        </section>
        <section class="panel"><h3>${icon("chat")} Notifications</h3>
          ${toggle("chatToasts", "Message alerts", "Pop-up inside the Hub for new chat messages")}
          ${toggle("chatSound", "Message sound", "A short tone for new messages")}
          <div class="switch"><span><b>Desktop notifications</b><small>${desktop === "granted" ? "Allowed in this browser" : desktop === "denied" ? "Blocked. Change it in your browser's site settings." : desktop === "unsupported" ? "Not supported by this browser" : "Shown when the Hub tab is in the background"}</small></span>${desktop === "default" ? '<button type="button" class="b alt" id="allow">Allow</button>' : ""}</div>
        </section>
      </div>
      <button type="button" class="b alt" id="defaults">Restore default settings</button>`;
    bindSettings();
    $$("[data-accent]", view).forEach(
      (b) =>
        (b.onclick = () => {
          saveSetting("accent", b.dataset.accent);
          $('[data-set="accent"]').value = b.dataset.accent;
          $$("[data-accent]", view).forEach((x) => x.setAttribute("aria-pressed", x === b));
        }),
    );
    // "12-hour" is stored as an empty string.
    $('[data-set="clock24"]').value = setting("clock24") ? "1" : "";
    $("#allow")?.addEventListener("click", async () => {
      await Notification.requestPermission();
      account.render();
    });
    $("#defaults").onclick = async () => {
      if (!confirm("Restore all settings to their defaults?")) return;
      state.settings = {};
      savePref("settings_" + state.user.uid, "{}");
      await remove(ref(db, `hubSettings/${state.user.uid}`)).catch(fail);
      theme();
      account.render();
    };
  },
};

/* ---------- security ---------- */
function device(agent = "") {
  const browser = /Edg\//.test(agent) ? "Edge" : /OPR\//.test(agent) ? "Opera" : /Firefox\//.test(agent) ? "Firefox" : /Chrome\/|CriOS/.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : "Browser";
  const system = /Android/.test(agent) ? "Android" : /iPhone|iPad/.test(agent) ? "iOS" : /Windows/.test(agent) ? "Windows" : /Mac OS/.test(agent) ? "macOS" : /Linux/.test(agent) ? "Linux" : "device";
  return `${browser} on ${system}`;
}

function sessionList() {
  const box = $("#sessions");
  if (!box) return;
  const list = Object.entries(state.sessions || {}).sort((a, b) => b[1].lastSeen - a[1].lastSeen);
  box.innerHTML = list.length
    ? `<ul class="plain">${list.map(([id, s]) => `<li>${icon("security")}<span><b>${esc(device(s.agent))}</b><small>Signed in ${esc(when(s.createdAt))} · last opened ${esc(when(s.lastSeen))}</small></span>${id === state.sid ? '<span class="pill pill-green">This device</span>' : ""}</li>`).join("")}</ul>`
    : '<p class="empty">No session information yet.</p>';
}

const strength = (pw) => [pw.length >= 8, pw.length >= 12, /[A-Z]/.test(pw) && /[a-z]/.test(pw), /\d/.test(pw), /[^A-Za-z0-9]/.test(pw)].filter(Boolean).length;

export const security = {
  render() {
    const user = auth.currentUser;
    view.innerHTML = `
      ${head("Security", "Password, sessions and sign-in")}
      <div class="split">
        <form class="panel" id="password-form"><h3>${icon("security")} Change password</h3>
          <label>Current password<input type="password" name="old" autocomplete="current-password" required></label>
          <label>New password (8+ characters)<input type="password" name="pw" autocomplete="new-password" minlength="8" required></label>
          <progress id="meter" max="5" value="0" aria-label="Password strength"></progress>
          <label>Confirm new password<input type="password" name="again" autocomplete="new-password" minlength="8" required></label>
          <label class="inline"><input type="checkbox" id="showpw"> Show passwords</label>
          <button class="b">Update password</button>
          <p class="hint">Forgot your current password? <button type="button" class="link" id="reset">Email me a reset link</button></p>
        </form>
        <section class="panel"><h3>${icon("profile")} Account security</h3>
          <dl class="facts">
            <div><dt>Email</dt><dd>${esc(user.email)}</dd></div>
            <div><dt>Account created</dt><dd>${esc(when(Date.parse(user.metadata.creationTime))) || "—"}</dd></div>
            <div><dt>Last sign-in</dt><dd>${esc(when(Date.parse(user.metadata.lastSignInTime))) || "—"}</dd></div>
            <div><dt>Sign-in method</dt><dd>Email and password</dd></div>
            <div><dt>Access level</dt><dd>${esc(roleName())}</dd></div>
          </dl>
        </section>
        <section class="panel"><h3>${icon("calendar")} Active sessions</h3>
          <div id="sessions"></div>
          <button type="button" class="b alt" id="others">Sign out other devices</button>
        </section>
        <section class="panel"><h3>${icon("account")} Sign-in settings</h3>
          ${can("account") ? choose("idle", "Automatic sign-out", "After no activity on this device", [[0, "Off"], [15, "15 minutes"], [30, "30 minutes"], [60, "1 hour"]]) : ""}
          <p class="hint">Every sign-in ends after 8 hours.</p>
          <button type="button" class="b" id="bye">Sign out now</button>
        </section>
      </div>`;
    bindSettings();
    sessionList();
    const form = $("#password-form");
    form.elements.pw.oninput = (e) => ($("#meter").value = strength(e.target.value));
    $("#showpw").onchange = (e) =>
      ["old", "pw", "again"].forEach((n) => (form.elements[n].type = e.target.checked ? "text" : "password"));
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (form.elements.pw.value !== form.elements.again.value) return toast("The new passwords do not match.", "warn");
      try {
        await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, form.elements.old.value));
        await updatePassword(user, form.elements.pw.value);
        form.reset();
        $("#meter").value = 0;
        toast("Password updated.");
      } catch (error) {
        console.error(error);
        toast(error.code === "auth/weak-password" ? "Choose a stronger password." : "Password not changed. Check your current password.", "error");
      }
    };
    $("#reset").onclick = () =>
      sendPasswordResetEmail(auth, user.email).then(() => toast("Check your email and reset your password."), fail);
    $("#others").onclick = () => {
      if (!confirm("Sign out this account on every other device that has the Hub?")) return;
      const changes = { revoke: { at: serverTimestamp(), keep: state.sid } };
      Object.keys(state.sessions || {}).filter((id) => id !== state.sid).forEach((id) => (changes["list/" + id] = null));
      update(ref(db, `hubSessions/${user.uid}`), changes).then(() => toast("Other devices signed out."), fail);
    };
    $("#bye").onclick = () => dispatchEvent(new Event("hub-signout"));
  },
  refresh(source) {
    if (source === "sessions") sessionList();
  },
};

/* ---------- profile ---------- */
const FIELDS = [["username"], ["firstName"], ["middleName"], ["lastName"], ["birthday", "date"], ["contactNumber", "tel"], ["position"]];
let dirty = false;

async function saveProfile(data) {
  const user = auth.currentUser;
  await set(ref(db, `hub/users/${user.uid}`), data);
  await updateProfile(user, { displayName: data.username || null, photoURL: data.avatarUrl || null });
  state.profile = data;
  dispatchEvent(new Event("hub-identity"));
}

function changeAvatar() {
  const current = me().avatar;
  const dialog = openDialog(`
    <form class="avatar-form"><h2>Change Avatar</h2>
      <div id="preview">${avatar(current, me().name, 110)}</div>
      <label>Image address (https://…)<input name="url" type="url" maxlength="1000" placeholder="https://example.com/photo.jpg" value="${esc(current)}"></label>
      <p class="hint">Use a direct link to a picture. Leave empty to show your initials.</p>
      <p role="alert"></p>
      <div class="row end"><button class="b">Save avatar</button><button type="button" class="b alt" data-close>Cancel</button></div>
    </form>`);
  const form = $("form", dialog);
  const note = $("[role=alert]", form);
  form.elements.url.oninput = (e) => ($("#preview", form).innerHTML = avatar(e.target.value.trim(), me().name, 110));
  form.onsubmit = async (event) => {
    event.preventDefault();
    const url = form.elements.url.value.trim();
    if (url && !/^https:\/\//i.test(url)) return void (note.textContent = "The address must start with https://");
    event.submitter.disabled = true;
    if (url) {
      const ok = await new Promise((done) => {
        const image = new Image();
        image.referrerPolicy = "no-referrer";
        image.onload = () => done(true);
        image.onerror = () => done(false);
        image.src = url;
      });
      if (!ok) {
        event.submitter.disabled = false;
        return void (note.textContent = "That address does not load as a picture.");
      }
    }
    try {
      await saveProfile({ ...state.profile, avatarUrl: url });
      dialog.close();
      toast("Avatar updated.");
      keepNotes(() => profile.render());
    } catch (error) {
      event.submitter.disabled = false;
      fail(error);
    }
  };
}

/* Officer notes: stored per account in hub/notes/<uid>, separate from the profile details. */
let noteDirty = false;

function notesPanel() {
  if (!isStaff()) return "";
  return `
    <form class="panel notes-panel" id="notes-form"><h3>${icon("documents")} Officer Notes</h3>
      <label>Notes<textarea name="text" rows="7" maxlength="5000" placeholder="Write your notes here…">${esc(state.notes?.text)}</textarea></label>
      <div class="row between"><small class="hint" id="note-when">${state.notes?.updatedAt ? `Last saved ${esc(when(state.notes.updatedAt))}` : "Saved to your own account."}</small>
        <button class="b">Save notes</button></div>
    </form>`;
}

function bindNotes() {
  const form = $("#notes-form");
  if (!form) return;
  noteDirty = false;
  form.elements.text.oninput = () => (noteDirty = true);
  form.onsubmit = async (event) => {
    event.preventDefault();
    const button = $("button", form);
    button.disabled = true;
    const data = { text: form.elements.text.value, updatedAt: Date.now() };
    try {
      await set(ref(db, `hub/notes/${state.user.uid}`), data);
      state.notes = data;
      noteDirty = false;
      $("#note-when").textContent = `Last saved ${when(data.updatedAt)}`;
      toast("Notes saved.");
    } catch (error) {
      fail(error);
    }
    button.disabled = false;
  };
}

// Redrawing the profile must not throw away notes that are still being typed.
function keepNotes(redraw) {
  const typed = noteDirty ? $("#notes-form")?.elements.text.value : null;
  redraw();
  const box = $("#notes-form")?.elements.text;
  if (typed !== null && box) {
    box.value = typed;
    noteDirty = true;
  }
}

export const profile = {
  render() {
    const user = auth.currentUser;
    const r = state.profile || {};
    dirty = false;
    view.innerHTML = `
      ${head("Profile Information", "How you appear across the Hub")}
      <div class="profile-layout">
        <section class="panel id-card">
          ${avatar(me().avatar, me().name, 128)}
          <div class="avatar-manage"><button type="button" class="b" id="change">Change Avatar</button></div>
          <h2>${esc(me().name)}</h2><p>${esc(user.email)}</p><span class="pill pill-red">${esc(roleName())}</span>
        </section>
        <form class="panel" id="profile-form"><h3>Personal details</h3>
          <div class="grid">${FIELDS.map(([k, t = "text"]) => `<label>${label(k)}<input name="${k}" type="${t}" value="${esc(r[k])}" maxlength="${k === "username" ? 80 : 120}"></label>`).join("")}</div>
          <div class="row end"><button class="b">Save profile</button></div>
        </form>
      </div>
      ${notesPanel()}`;
    bindNotes();
    $("#change").onclick = changeAvatar;
    const form = $("#profile-form");
    form.oninput = () => (dirty = true);
    form.onsubmit = async (event) => {
      event.preventDefault();
      try {
        await saveProfile({ ...Object.fromEntries(new FormData(form)), avatarUrl: state.profile?.avatarUrl ?? user.photoURL ?? "" });
        toast("Profile saved.");
        keepNotes(() => profile.render());
      } catch (error) {
        fail(error);
      }
    };
  },
  refresh(source) {
    if (source === "profile" && !dirty) keepNotes(() => profile.render());
    if (source === "notes" && !noteDirty && $("#notes-form")) {
      $("#notes-form").elements.text.value = state.notes?.text || "";
      if (state.notes?.updatedAt) $("#note-when").textContent = `Last saved ${when(state.notes.updatedAt)}`;
    }
  },
};
