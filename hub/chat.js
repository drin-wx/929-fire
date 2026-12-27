import {
  state,
  db,
  ref,
  set,
  get,
  update,
  push,
  onValue,
  query,
  limitToLast,
  serverTimestamp,
  $,
  $$,
  esc,
  pref,
  savePref,
  toast,
  fail,
  when,
  avatar,
  me,
} from "/hub/core.js";

const GENERAL = "general";
const host = document.getElementById("chat");
const rooms = {};
const messages = {};
const started = Date.now();
const announced = new Set();
let seen = {};
let screen = "closed";
let active = null;
let editing = null;
let draft = "";

const dmId = (a, b) => "dm_" + [a, b].sort().join("__");
const messagePath = (room) => (room === GENERAL ? "hub/chat" : `chatMessages/${room}`);
const person = (uid, fallback = {}) =>
  state.directory[uid] || { name: fallback.name || "929 account", avatar: fallback.avatar || "" };
const others = () => Object.entries(state.directory).filter(([uid]) => uid !== state.user.uid);
const otherIn = (room) => Object.keys(rooms[room]?.members || {}).find((uid) => uid !== state.user.uid);
const title = (room) => {
  if (room === GENERAL) return "929 General";
  if (room.startsWith("dm_")) {
    const uid = room
      .slice(3)
      .split("__")
      .find((id) => id !== state.user.uid);
    return person(uid).name;
  }
  return rooms[room]?.name || "Group";
};
const list = (room) =>
  Object.entries(messages[room] || {})
    .map(([id, m]) => ({ id, ...m }))
    .sort((a, b) => a.at - b.at);
const unread = (room) =>
  list(room).filter((m) => m.uid !== state.user.uid && !m.deleted && m.at > (seen[room] || started)).length;
const totalUnread = () => Object.keys(messages).reduce((sum, room) => sum + unread(room), 0);

function markSeen(room) {
  const last = list(room).pop();
  seen[room] = Math.max(Date.now(), last?.at || 0);
  savePref("seen_" + state.user.uid, JSON.stringify(seen));
}

function announce(room) {
  for (const m of list(room)) {
    const key = room + m.id;
    if (announced.has(key)) continue;
    announced.add(key);
    if (m.uid === state.user.uid || m.deleted || m.at <= started) continue;
    if ((screen === "thread" && active === room && !document.hidden) || pref("notify") === "0") continue;
    const text = `${person(m.uid, m).name}: ${m.text.slice(0, 80)}`;
    toast(text, "info");
    if (window.Notification?.permission === "granted" && document.hidden) {
      try {
        new Notification("929 Hub", { body: text });
      } catch {}
    }
  }
}

function watchMessages(room) {
  if (messages[room]) return;
  messages[room] = {};
  onValue(
    query(ref(db, messagePath(room)), limitToLast(100)),
    (snapshot) => {
      messages[room] = snapshot.val() || {};
      announce(room);
      if (screen === "thread" && active === room) {
        markSeen(room);
        thread();
      } else paint();
    },
    (error) => {
      delete messages[room];
      console.warn(error);
    },
  );
}

function watchRoom(id) {
  if (rooms[id]) return;
  rooms[id] = {};
  onValue(
    ref(db, `chatRooms/${id}`),
    (snapshot) => {
      if (!snapshot.exists()) return;
      rooms[id] = snapshot.val();
      watchMessages(id);
      paint();
    },
    (error) => console.warn(error),
  );
}

function buttons() {
  const badge = totalUnread();
  $("#fabs", host).innerHTML = `
    <button type="button" class="fab fab-small" data-chat="new" aria-label="Create group chat" title="Create group chat">
      <svg viewBox="0 0 24 24"><path d="M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-8 14-8 14 0M19 7v6M16 10h6"/></svg></button>
    <button type="button" class="fab" data-chat="toggle" aria-label="Chat${badge ? `, ${badge} unread` : ""}" title="Chat">
      <svg viewBox="0 0 24 24"><path d="M4 4h16v12H9l-5 4z"/></svg>${badge ? `<i>${badge > 99 ? "99+" : badge}</i>` : ""}</button>`;
}

const header = (heading, sub = "", back = true, extra = "") => `
  <header>
    ${back ? '<button type="button" data-chat="list" aria-label="Back">‹</button>' : ""}
    <div><b>${esc(heading)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div>
    ${extra}
    <button type="button" data-chat="close" aria-label="Close chat">✕</button>
  </header>`;

function row(room, picture, name, note, attribute) {
  const count = unread(room);
  const last = list(room).pop();
  const preview = last ? (last.deleted ? "Message deleted" : last.text) : note;
  return `<button type="button" class="chat-row" ${attribute}>${picture}<span><b>${esc(name)}</b><small>${esc(preview)}</small></span>${count ? `<i>${count}</i>` : ""}</button>`;
}

function listScreen() {
  const groups = Object.entries(rooms).filter(([, r]) => r.type === "group");
  return `${header("Chats", "", false)}
    <div class="chat-body">
      ${row(GENERAL, avatar("/assets/img/logo-192.png", "929"), "929 General", "Everyone in the Hub", 'data-room="general"')}
      ${groups.length ? "<h4>Groups</h4>" : ""}
      ${groups.map(([id, r]) => row(id, avatar("", r.name), r.name, `${Object.keys(r.members).length} participants`, `data-room="${esc(id)}"`)).join("")}
      <h4>People</h4>
      ${
        others()
          .sort((a, b) => a[1].name.localeCompare(b[1].name))
          .map(([uid, p]) =>
            row(
              dmId(state.user.uid, uid),
              avatar(p.avatar, p.name),
              p.name,
              p.email,
              `data-person="${esc(uid)}"`,
            ),
          )
          .join("") || '<p class="empty">Other accounts appear here after their first sign-in.</p>'
      }
    </div>`;
}

const picker = (exclude) =>
  others()
    .filter(([uid]) => !exclude.includes(uid))
    .map(
      ([uid, p]) =>
        `<label class="chat-pick"><input type="checkbox" name="uid" value="${esc(uid)}">${avatar(p.avatar, p.name, 32)}<span><b>${esc(p.name)}</b><small>${esc(p.email)}</small></span></label>`,
    )
    .join("") || '<p class="empty">No other registered accounts to add yet.</p>';

function formScreen() {
  const adding = screen === "add";
  return `${header(adding ? "Add participants" : "New group", adding ? title(active) : "")}
    <form class="chat-body" id="group">
      ${adding ? "" : '<label>Group name<input name="name" maxlength="60" required></label>'}
      <h4>Participants</h4>
      ${picker(adding ? Object.keys(rooms[active].members) : [])}
      <button class="b">${adding ? "Add" : "Create group"}</button>
    </form>`;
}

function bubbles() {
  return (
    list(active)
      .map((m) => {
        const mine = m.uid === state.user.uid;
        const p = person(m.uid, m);
        return `<div class="msg${mine ? " mine" : ""}">
          ${mine ? "" : avatar(p.avatar, p.name, 30)}
          <div>
            ${mine ? "" : `<b>${esc(p.name)}</b>`}
            <p${m.deleted ? ' class="gone"' : ""}>${m.deleted ? "Message deleted" : esc(m.text)}</p>
            <small>${esc(when(m.at))}${m.editedAt && !m.deleted ? " · edited" : ""}${mine ? " · Sent" : ""}
              ${mine && !m.deleted ? `<button type="button" data-edit-msg="${esc(m.id)}">Edit</button><button type="button" data-delete-msg="${esc(m.id)}">Delete</button>` : ""}</small>
          </div>
        </div>`;
      })
      .join("") || '<p class="empty">No messages yet. Say hello.</p>'
  );
}

function thread() {
  const box = $(".chat-messages", host);
  if (box) {
    const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.innerHTML = bubbles();
    if (atEnd) box.scrollTop = box.scrollHeight;
    buttons();
    return;
  }
  paint();
}

function threadScreen() {
  const room = rooms[active];
  let sub = "Everyone in the Hub";
  let extra = "";
  if (room?.type === "group") {
    sub = Object.keys(room.members)
      .map((uid) => person(uid).name)
      .join(", ");
    if (room.createdBy === state.user.uid)
      extra = '<button type="button" data-chat="add" aria-label="Add participants">＋</button>';
  } else if (active.startsWith("dm_")) sub = state.directory[otherIn(active)]?.email || "";
  return `${header(title(active), sub, true, extra)}
    <div class="chat-body chat-messages" aria-live="polite">${bubbles()}</div>
    <form class="chat-send" id="send">
      ${editing ? '<p>Editing a message <button type="button" data-chat="cancel">Cancel</button></p>' : ""}
      <input name="text" maxlength="1000" placeholder="Message" aria-label="Message" autocomplete="off" value="${esc(draft)}" required>
      <button class="b">${editing ? "Save" : "Send"}</button>
    </form>`;
}

function paint() {
  buttons();
  const panel = $("#chat-window", host);
  panel.hidden = screen === "closed";
  if (screen === "closed") return void (panel.innerHTML = "");
  if ((screen === "new" || screen === "add") && $("#group", panel)) return;
  if (
    screen === "thread" &&
    panel.dataset.room === active &&
    $("#send input", panel) === document.activeElement
  )
    return;
  panel.dataset.room = screen === "thread" ? active : "";
  panel.innerHTML = screen === "list" ? listScreen() : screen === "thread" ? threadScreen() : formScreen();
  const box = $(".chat-messages", panel);
  if (box) box.scrollTop = box.scrollHeight;
}

function go(next, room = active) {
  screen = next;
  active = room;
  editing = null;
  draft = "";
  $("#chat-window", host).innerHTML = "";
  if (next === "thread") {
    watchMessages(room);
    markSeen(room);
  }
  paint();
  $("#send input", host)?.focus();
}

async function openPerson(uid) {
  const id = dmId(state.user.uid, uid);
  try {
    const existing = await get(ref(db, `chatRooms/${id}`));
    const members = { [state.user.uid]: true, [uid]: true };
    const changes = {
      [`userRooms/${state.user.uid}/${id}`]: true,
      [`userRooms/${uid}/${id}`]: true,
    };
    if (!existing.exists()) {
      changes[`chatRooms/${id}`] = {
        type: "dm",
        members,
        createdBy: state.user.uid,
        createdAt: serverTimestamp(),
      };
    }
    await update(ref(db), changes);
    watchRoom(id);
    go("thread", id);
  } catch (error) {
    fail(error);
  }
}

async function saveGroup(form) {
  const chosen = $$("input[name=uid]:checked", form).map((i) => i.value);
  if (!chosen.length) return toast("Select at least one participant.", "warn");
  const adding = screen === "add";
  const id = adding ? active : "g_" + push(ref(db, "chatRooms")).key;
  const members = { ...(adding ? rooms[id].members : { [state.user.uid]: true }) };
  chosen.forEach((uid) => (members[uid] = true));
  const room = adding
    ? { ...rooms[id], members }
    : {
        type: "group",
        name: form.elements.name.value.trim(),
        members,
        createdBy: state.user.uid,
        createdAt: serverTimestamp(),
      };
  if (!room.name) return toast("Enter a group name.", "warn");
  const changes = { [`chatRooms/${id}`]: room };
  Object.keys(members).forEach((uid) => (changes[`userRooms/${uid}/${id}`] = true));
  $("button.b", form).disabled = true;
  try {
    await update(ref(db), changes);
    watchRoom(id);
    rooms[id] = { ...room, createdAt: rooms[id]?.createdAt || Date.now() };
    toast(adding ? "Participants added." : "Group created.");
    go("thread", id);
  } catch (error) {
    $("button.b", form).disabled = false;
    fail(error);
  }
}

async function send(form) {
  const text = form.elements.text.value.trim();
  if (!text) return;
  const path = messagePath(active);
  const id = editing;
  editing = null;
  draft = "";
  form.elements.text.value = "";
  try {
    if (id) {
      await update(ref(db, `${path}/${id}`), { text, editedAt: serverTimestamp() });
      go("thread");
    } else {
      const { uid, name, avatar: picture } = me();
      await set(push(ref(db, path)), { uid, name, avatar: picture, text, at: serverTimestamp() });
    }
  } catch (error) {
    draft = text;
    editing = id;
    const field = $("#send input", host);
    if (field) field.value = text;
    fail(error);
  }
}

host.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const { chat, room, person: uid, editMsg, deleteMsg } = button.dataset;
  if (chat === "toggle") {
    if (screen === "closed" && window.Notification?.permission === "default" && pref("notify") !== "0") {
      Notification.requestPermission();
    }
    go(screen === "closed" ? "list" : "closed");
  } else if (chat === "close") go("closed");
  else if (chat === "list") go("list");
  else if (chat === "new") go("new");
  else if (chat === "add") go("add");
  else if (chat === "cancel") go("thread");
  else if (room) go("thread", room);
  else if (uid) await openPerson(uid);
  else if (editMsg) {
    editing = editMsg;
    draft = messages[active][editMsg].text;
    $("#chat-window", host).innerHTML = threadScreen();
    $("#send input", host).focus();
  } else if (deleteMsg && confirm("Delete this message?")) {
    update(ref(db, `${messagePath(active)}/${deleteMsg}`), {
      text: "",
      deleted: true,
      editedAt: serverTimestamp(),
    }).catch(fail);
  }
});

host.addEventListener("input", (event) => {
  if (event.target.form?.id === "send") draft = event.target.value;
});

host.addEventListener("submit", (event) => {
  event.preventDefault();
  if (event.target.id === "send") send(event.target);
  if (event.target.id === "group") saveGroup(event.target);
});

export function startChat() {
  try {
    seen = JSON.parse(pref("seen_" + state.user.uid)) || {};
  } catch {
    seen = {};
  }
  host.innerHTML = `<section id="chat-window" class="chat-window" aria-label="Chat" hidden></section><div id="fabs" class="fabs"></div>`;
  const { uid, name, avatar: picture } = me();
  set(ref(db, `hubDirectory/${uid}`), {
    name: name.slice(0, 80),
    email: state.user.email,
    avatar: picture,
  }).catch(fail);
  onValue(
    ref(db, "hubDirectory"),
    (snapshot) => {
      state.directory = snapshot.val() || {};
      paint();
    },
    fail,
  );
  onValue(
    ref(db, `userRooms/${uid}`),
    (snapshot) => Object.keys(snapshot.val() || {}).forEach(watchRoom),
    fail,
  );
  watchMessages(GENERAL);
  paint();
}
