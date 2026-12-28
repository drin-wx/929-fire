// Messenger-style chat: a conversation list plus floating windows for people and groups.
import {
  state, db, ref, set, get, update, push, remove, onValue, query, limitToLast, serverTimestamp,
  $, $$, esc, pref, savePref, toast, fail, avatar, me, icon, setting, safeAvatar,
} from "/hub/core.js";

const GENERAL = "general";
const host = document.getElementById("chat");
const phone = matchMedia("(max-width: 640px)");
const rooms = {};
const messages = {};
const stops = [];
const roomStops = {};
const messageStops = {};
const announced = new Set();
const started = Date.now();
let seen = {};
let windows = []; // [{ room, min, settings, editing }]
let drawer = null; // null | "list" | "new"
let filter = "";

const uid = () => state.user.uid;
const dmId = (a, b) => "dm_" + [a, b].sort().join("__");
const messagePath = (room) => (room === GENERAL ? "hub/chat" : `chatMessages/${room}`);
const person = (id, fallback = {}) => state.directory[id] || { name: fallback.name || "Former member", avatar: "" };
const others = () =>
  Object.entries(state.directory)
    .filter(([id, p]) => id !== uid() && p)
    .sort((a, b) => a[1].name.localeCompare(b[1].name));
const otherIn = (room) => room.slice(3).split("__").find((id) => id !== uid());
const title = (room) =>
  room === GENERAL ? "929 General" : room.startsWith("dm_") ? person(otherIn(room)).name : rooms[room]?.name || "Group";
const picture = (room, size = 36) => {
  if (room === GENERAL) return avatar("/assets/img/logo-192.png", "929", size);
  if (room.startsWith("dm_")) return avatar(person(otherIn(room)).avatar, title(room), size);
  return avatar(rooms[room]?.avatar, title(room), size);
};
const list = (room) =>
  Object.entries(messages[room] || {})
    .map(([id, m]) => ({ id, ...m }))
    .sort((a, b) => a.at - b.at);
const unread = (room) =>
  list(room).filter((m) => m.uid !== uid() && !m.deleted && m.at > (seen[room] || started)).length;
const totalUnread = () => Object.keys(messages).reduce((sum, room) => sum + unread(room), 0);
const clock = (at) =>
  new Date(at).toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" });
const day = (at) =>
  new Date(at).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", weekday: "short", month: "short", day: "numeric", year: "numeric" });
const isOpen = (room) => windows.some((w) => w.room === room && !w.min);

function markSeen(room) {
  const last = list(room).pop();
  seen[room] = Math.max(Date.now(), last?.at || 0);
  savePref("seen_" + uid(), JSON.stringify(seen));
}

function beep() {
  try {
    const context = new AudioContext();
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.frequency.value = 880;
    gain.gain.setValueAtTime(0.08, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.25);
    tone.connect(gain).connect(context.destination);
    tone.start();
    tone.stop(context.currentTime + 0.25);
    tone.onended = () => context.close();
  } catch {}
}

function announce(room) {
  for (const m of list(room)) {
    const key = room + m.id;
    if (announced.has(key)) continue;
    announced.add(key);
    if (m.uid === uid() || m.deleted || m.at <= started || (isOpen(room) && !document.hidden)) continue;
    const text = `${person(m.uid, m).name}: ${m.text.slice(0, 80)}`;
    if (setting("chatSound")) beep();
    if (setting("chatToasts")) toast(text, "info", () => openRoom(room));
    if (window.Notification?.permission === "granted" && document.hidden) {
      try {
        new Notification("929 Hub", { body: text });
      } catch {}
    }
  }
}

/* ---------- data ---------- */
function watchMessages(room) {
  if (messageStops[room]) return;
  messageStops[room] = onValue(
    query(ref(db, messagePath(room)), limitToLast(100)),
    (snapshot) => {
      messages[room] = snapshot.val() || {};
      announce(room);
      if (isOpen(room) && !document.hidden) markSeen(room);
      paintMessages(room);
      paintDock();
    },
    (error) => {
      delete messageStops[room];
      console.warn(error);
    },
  );
}

function forget(room) {
  roomStops[room]?.();
  messageStops[room]?.();
  delete roomStops[room];
  delete messageStops[room];
  delete rooms[room];
  delete messages[room];
  if (windows.some((w) => w.room === room)) closeWindow(room);
  paintDock();
}

function watchRoom(id) {
  if (roomStops[id]) return;
  roomStops[id] = onValue(
    ref(db, `chatRooms/${id}`),
    (snapshot) => {
      if (!snapshot.exists()) return;
      rooms[id] = snapshot.val();
      if (!rooms[id].members?.[uid()]) return forget(id);
      watchMessages(id);
      paintWindow(id);
      paintDock();
    },
    (error) => {
      console.warn(error);
      forget(id); // removed from the group
    },
  );
}

/* ---------- list drawer and launcher ---------- */
function row(room, image, name, note, attribute) {
  const count = unread(room);
  const last = list(room).pop();
  const preview = last ? (last.deleted ? "Message deleted" : last.text) : note;
  return `<button type="button" class="chat-row" ${attribute}>${image}<span><b>${esc(name)}</b><small>${esc(preview)}</small></span>${last ? `<time>${esc(clock(last.at))}</time>` : ""}${count ? `<i>${count}</i>` : ""}</button>`;
}

const picker = (exclude) =>
  others()
    .filter(([id]) => !exclude.includes(id))
    .map(
      ([id, p]) =>
        `<label class="chat-pick"><input type="checkbox" name="uid" value="${esc(id)}">${avatar(p.avatar, p.name, 32)}<span><b>${esc(p.name)}</b><small>${esc(p.email)}</small></span></label>`,
    )
    .join("") || '<p class="empty">No other registered accounts to add.</p>';

function rows() {
  const q = filter.toLowerCase();
  const match = (name) => name.toLowerCase().includes(q);
  const groups = Object.entries(rooms).filter(([, r]) => r.type === "group" && match(r.name));
  return `
    ${match("929 General") ? row(GENERAL, picture(GENERAL), "929 General", "Everyone in the Hub", 'data-room="general"') : ""}
    ${groups.length ? "<h4>Groups</h4>" : ""}
    ${groups.map(([id, r]) => row(id, picture(id), r.name, `${Object.keys(r.members).length} participants`, `data-room="${esc(id)}"`)).join("")}
    <h4>People</h4>
    ${others().filter(([, p]) => match(`${p.name} ${p.email}`)).map(([id, p]) => row(dmId(uid(), id), avatar(p.avatar, p.name, 36), p.name, p.email, `data-person="${esc(id)}"`)).join("") || '<p class="empty">Other accounts appear here after their first sign-in.</p>'}`;
}

function paintDrawer() {
  const box = $("#chat-list", host);
  box.hidden = !drawer;
  if (!drawer) return void (box.innerHTML = "");
  if (box.dataset.view === drawer && box.firstChild) {
    if (drawer === "list") $(".chat-rows", box).innerHTML = rows();
    return;
  }
  box.dataset.view = drawer;
  box.innerHTML =
    drawer === "list"
      ? `<header><div><b>Chats</b></div><button type="button" data-do="new" title="New group" aria-label="New group">${icon("plus")}</button><button type="button" data-do="hide" aria-label="Close chat list">${icon("close")}</button></header>
         <div class="chat-search"><input type="search" id="chat-q" placeholder="Search people and groups" aria-label="Search chats" value="${esc(filter)}"></div>
         <div class="chat-body chat-rows">${rows()}</div>`
      : `<header><button type="button" data-do="list" aria-label="Back">${icon("back")}</button><div><b>New group</b></div><button type="button" data-do="hide" aria-label="Close">${icon("close")}</button></header>
         <form class="chat-body" id="new-group"><label>Group name<input name="name" maxlength="60" required></label><h4>Participants</h4>${picker([])}<button class="b wide">Create group</button></form>`;
}

function paintDock() {
  const total = totalUnread();
  $("#fab", host).innerHTML = `${icon("chat")}${total ? `<i>${total > 99 ? "99+" : total}</i>` : ""}`;
  $("#fab", host).setAttribute("aria-label", total ? `Chat, ${total} unread` : "Chat");
  $("#heads", host).innerHTML = windows
    .filter((w) => w.min)
    .map(
      (w) => `<span class="head"><button type="button" data-restore="${esc(w.room)}" title="${esc(title(w.room))}" aria-label="Open ${esc(title(w.room))}">${picture(w.room, 46)}${unread(w.room) ? `<i>${unread(w.room)}</i>` : ""}</button><button type="button" class="x" data-shut="${esc(w.room)}" aria-label="Close ${esc(title(w.room))}">${icon("close")}</button></span>`,
    )
    .join("");
  if (drawer === "list") paintDrawer();
}

/* ---------- windows ---------- */
const node = (room) => $(`.chat-window[data-room="${CSS.escape(room)}"]`, host);

function paintWindow(room) {
  const w = windows.find((x) => x.room === room);
  const box = node(room);
  if (!w || !box) return;
  const info = rooms[room];
  const sub =
    room === GENERAL
      ? "Everyone in the Hub"
      : room.startsWith("dm_")
        ? state.directory[otherIn(room)]?.email || "Private conversation"
        : `${Object.keys(info?.members || {}).length} participants`;
  $("header", box).innerHTML = `
    ${picture(room, 34)}<div><b>${esc(title(room))}</b><small>${esc(sub)}</small></div>
    ${room === GENERAL ? "" : `<button type="button" data-do="settings" title="${info?.type === "group" ? "Group settings" : "Pinned messages"}" aria-label="${info?.type === "group" ? "Group settings" : "Pinned messages"}">${icon(info?.type === "group" ? "account" : "pin")}</button>`}
    <button type="button" data-do="min" title="Minimize" aria-label="Minimize">${icon("min")}</button>
    <button type="button" data-do="shut" title="Close" aria-label="Close">${icon("close")}</button>`;
  if (w.settings && !$(".chat-settings input:focus", box)) paintSettings(w, box);
  if (!w.settings) $(".chat-settings", box).hidden = true;
}

function bubbles(room) {
  const pins = rooms[room]?.pins || {};
  let lastDay = "";
  let lastSender = "";
  return (
    list(room)
      .map((m) => {
        const mine = m.uid === uid();
        const p = person(m.uid, m);
        const d = day(m.at);
        const divider = d !== lastDay ? `<p class="day"><span>${esc(d)}</span></p>` : "";
        const first = d !== lastDay || m.uid !== lastSender;
        lastDay = d;
        lastSender = m.uid;
        const actions = m.deleted
          ? ""
          : `<span class="acts">${room === GENERAL ? "" : `<button type="button" data-pin="${esc(m.id)}">${pins[m.id] ? "Unpin" : "Pin"}</button>`}${mine ? `<button type="button" data-edit="${esc(m.id)}">Edit</button><button type="button" data-delete="${esc(m.id)}">Delete</button>` : ""}</span>`;
        return `${divider}<div class="msg${mine ? " mine" : ""}${first ? " first" : ""}" data-msg="${esc(m.id)}" tabindex="0">
          ${mine ? "" : first ? avatar(p.avatar, p.name, 30) : '<span class="gap"></span>'}
          <div>${!mine && first ? `<b>${esc(p.name)}</b>` : ""}
            <p${m.deleted ? ' class="gone"' : ""}>${m.deleted ? "Message deleted" : esc(m.text)}</p>
            <small>${pins[m.id] ? "Pinned · " : ""}${esc(clock(m.at))}${m.editedAt && !m.deleted ? " · edited" : ""} ${actions}</small></div></div>`;
      })
      .join("") || '<p class="empty">No messages yet. Say hello.</p>'
  );
}

function paintMessages(room) {
  const box = node(room);
  if (!box) return;
  const area = $(".chat-messages", box);
  const atEnd = area.scrollHeight - area.scrollTop - area.clientHeight < 80 || !area.childElementCount;
  area.innerHTML = bubbles(room);
  if (atEnd) area.scrollTop = area.scrollHeight;
}

function paintSettings(w, box) {
  const panel = $(".chat-settings", box);
  const room = rooms[w.room];
  if (!room) return;
  panel.hidden = false;
  const group = room.type === "group";
  const owner = room.createdBy === uid();
  const members = Object.keys(room.members);
  const pins = Object.entries(room.pins || {}).sort((a, b) => b[1].at - a[1].at);
  panel.innerHTML = `
    <div class="row between"><h3>${group ? "Group settings" : "Pinned messages"}</h3><button type="button" data-do="settings" aria-label="Close settings">${icon("close")}</button></div>
    ${
      group
        ? `<div class="group-id">${picture(w.room, 64)}<b>${esc(room.name)}</b><small>Created by ${esc(person(room.createdBy).name)}${room.createdAt ? " on " + esc(day(room.createdAt)) : ""} · ${members.length} participants</small></div>
      ${
        owner
          ? `<form data-form="rename"><label>Group name<input name="value" maxlength="60" required value="${esc(room.name)}"></label><button class="b alt">Change name</button></form>
             <form data-form="avatar"><label>Group avatar (https image address)<input name="value" type="url" maxlength="1000" placeholder="https://…" value="${esc(room.avatar)}"></label><button class="b alt">Change avatar</button></form>`
          : '<p class="hint">Only the group creator can change the name, avatar and members.</p>'
      }
      <h4>Members</h4>
      <ul class="member-list">${members.map((id) => `<li>${avatar(person(id).avatar, person(id).name, 30)}<span>${esc(person(id).name)}${id === room.createdBy ? " <small>creator</small>" : ""}</span>${owner && id !== uid() ? `<button type="button" data-kick="${esc(id)}">Remove</button>` : ""}</li>`).join("")}</ul>
      ${owner ? `<details><summary>Add members</summary><form data-form="add">${picker(members)}<button class="b alt">Add selected</button></form></details>` : ""}`
        : ""
    }
    ${group ? "<h4>Pinned messages</h4>" : ""}
    ${pins.length ? `<ul class="pin-list">${pins.map(([id, pin]) => `<li><span><small>${esc(pin.author || "")}</small>${esc(pin.text)}</span><button type="button" data-pin="${esc(id)}">Unpin</button></li>`).join("")}</ul>` : '<p class="hint">Nothing pinned. Use Pin under a message.</p>'}
    ${group && !owner ? '<button type="button" class="b" data-do="leave">Leave group</button>' : ""}`;
}

function layout() {
  const shell = $("#windows", host);
  // Keep existing window elements so a half-typed message is never lost.
  $$(".chat-window", shell).forEach((el) => {
    if (!windows.some((w) => w.room === el.dataset.room && !w.min)) el.hidden = true;
  });
  for (const w of windows) {
    let box = node(w.room);
    if (!box) {
      box = document.createElement("section");
      box.className = "chat-window";
      box.dataset.room = w.room;
      box.setAttribute("aria-label", "Conversation");
      box.innerHTML = `<header></header><div class="chat-messages chat-body" aria-live="polite"></div>
        <div class="chat-settings" hidden></div>
        <form class="chat-send" data-form="send"><p hidden>Editing a message <button type="button" data-do="cancel">Cancel</button></p>
          <input name="text" maxlength="1000" placeholder="Message" aria-label="Message" autocomplete="off"><button class="b" aria-label="Send">${icon("send")}</button></form>`;
      shell.append(box);
    }
    if (box.hidden !== w.min) box.hidden = w.min;
    if (!w.min) {
      paintWindow(w.room);
      paintMessages(w.room);
    }
  }
  $$(".chat-window", shell).forEach((el) => !windows.some((w) => w.room === el.dataset.room) && el.remove());
  host.classList.toggle("has-window", windows.some((w) => !w.min));
  host.classList.toggle("has-drawer", Boolean(drawer));
  paintDrawer();
  paintDock();
}

const capacity = () => (phone.matches ? 1 : Math.max(1, Math.floor((innerWidth - (drawer ? 460 : 120)) / 332)));

function openRoom(room) {
  let w = windows.find((x) => x.room === room);
  windows = windows.filter((x) => x !== w);
  w = { ...(w || { room, settings: false, editing: null }), min: false };
  windows.unshift(w);
  if (phone.matches) drawer = null;
  // Older windows fold into bubbles when the screen has no more room.
  windows.filter((x) => !x.min).slice(capacity()).forEach((x) => (x.min = true));
  watchMessages(room);
  markSeen(room);
  layout();
  if (!phone.matches) $("input[name=text]", node(room))?.focus();
  const area = $(".chat-messages", node(room));
  area.scrollTop = area.scrollHeight;
}

function closeWindow(room) {
  windows = windows.filter((w) => w.room !== room);
  layout();
}

async function openPerson(other) {
  const id = dmId(uid(), other);
  try {
    const existing = await get(ref(db, `chatRooms/${id}`));
    const members = { [uid()]: true, [other]: true };
    const changes = { [`userRooms/${uid()}/${id}`]: true, [`userRooms/${other}/${id}`]: true };
    if (!existing.exists())
      changes[`chatRooms/${id}`] = { type: "dm", members, createdBy: uid(), createdAt: serverTimestamp() };
    await update(ref(db), changes);
    rooms[id] ||= existing.val() || { type: "dm", members };
    watchRoom(id);
    openRoom(id);
  } catch (error) {
    fail(error);
  }
}

async function createGroup(form) {
  const chosen = $$("input[name=uid]:checked", form).map((i) => i.value);
  const name = form.elements.name.value.trim();
  if (!name) return toast("Enter a group name.", "warn");
  if (!chosen.length) return toast("Select at least one participant.", "warn");
  const id = "g_" + push(ref(db, "chatRooms")).key;
  const members = Object.fromEntries([uid(), ...chosen].map((m) => [m, true]));
  const room = { type: "group", name, members, createdBy: uid(), createdAt: serverTimestamp() };
  const changes = { [`chatRooms/${id}`]: room };
  Object.keys(members).forEach((m) => (changes[`userRooms/${m}/${id}`] = true));
  $("button", form).disabled = true;
  try {
    await update(ref(db), changes);
    rooms[id] ||= { ...room, createdAt: Date.now() };
    watchRoom(id);
    drawer = null;
    toast("Group created.");
    openRoom(id);
  } catch (error) {
    $("button", form).disabled = false;
    fail(error);
  }
}

async function send(w, form) {
  const input = form.elements.text;
  const text = input.value.trim();
  if (!text) return;
  const path = messagePath(w.room);
  const id = w.editing;
  w.editing = null;
  $("p", form).hidden = true;
  input.value = "";
  try {
    if (id) await update(ref(db, `${path}/${id}`), { text, editedAt: serverTimestamp() });
    else {
      const mine = me();
      const sending = set(push(ref(db, path)), { uid: mine.uid, name: mine.name, avatar: mine.avatar, text, at: serverTimestamp() });
      const area = $(".chat-messages", node(w.room));
      area.scrollTop = area.scrollHeight;
      await sending;
    }
  } catch (error) {
    input.value = text;
    w.editing = id;
    $("p", form).hidden = !id;
    fail(error);
  }
}

async function roomForm(w, form) {
  const kind = form.dataset.form;
  const base = `chatRooms/${w.room}`;
  try {
    if (kind === "rename") {
      const value = form.elements.value.value.trim();
      if (!value) return;
      await set(ref(db, `${base}/name`), value);
      toast("Group name changed.");
    } else if (kind === "avatar") {
      const value = form.elements.value.value.trim();
      if (value && !safeAvatar(value)) return toast("The address must start with https://", "warn");
      await set(ref(db, `${base}/avatar`), value);
      toast("Group avatar changed.");
    } else {
      const chosen = $$("input[name=uid]:checked", form).map((i) => i.value);
      if (!chosen.length) return toast("Select at least one person.", "warn");
      const changes = {};
      chosen.forEach((m) => {
        changes[`${base}/members/${m}`] = true;
        changes[`userRooms/${m}/${w.room}`] = true;
      });
      await update(ref(db), changes);
      toast("Members added.");
    }
    document.activeElement?.blur();
    paintWindow(w.room);
  } catch (error) {
    fail(error);
  }
}

function togglePin(room, id) {
  const path = ref(db, `chatRooms/${room}/pins/${id}`);
  if (rooms[room]?.pins?.[id]) return remove(path).catch(fail);
  const m = messages[room][id];
  return set(path, { by: uid(), at: serverTimestamp(), text: m.text.slice(0, 200), author: person(m.uid, m).name }).catch(fail);
}

function onClick(event) {
  const button = event.target.closest("button");
  const message = event.target.closest(".msg");
  if (!button) {
    // Tap a message to show its actions.
    $$(".msg.picked", host).forEach((m) => m !== message && m.classList.remove("picked"));
    message?.classList.toggle("picked");
    return;
  }
  const box = button.closest(".chat-window");
  const w = box && windows.find((x) => x.room === box.dataset.room);
  const d = button.dataset;
  if (button.id === "fab") {
    drawer = drawer ? null : "list";
    if (drawer && phone.matches) windows.forEach((x) => (x.min = true));
    layout();
  } else if (d.room) openRoom(d.room);
  else if (d.person) openPerson(d.person);
  else if (d.restore) openRoom(d.restore);
  else if (d.shut) closeWindow(d.shut);
  else if (d.do === "hide") (drawer = null), layout();
  else if (d.do === "new" || d.do === "list") (drawer = d.do), paintDrawer();
  else if (!w) return;
  else if (d.do === "min") (w.min = true), layout();
  else if (d.do === "shut") closeWindow(w.room);
  else if (d.do === "settings") {
    w.settings = !w.settings;
    paintWindow(w.room);
  } else if (d.do === "cancel") {
    w.editing = null;
    $(".chat-send p", box).hidden = true;
    $("input[name=text]", box).value = "";
  } else if (d.do === "leave") {
    if (!confirm("Leave this group?")) return;
    update(ref(db), { [`chatRooms/${w.room}/members/${uid()}`]: null, [`userRooms/${uid()}/${w.room}`]: null }).then(
      () => forget(w.room),
      fail,
    );
  } else if (d.kick) {
    if (!confirm(`Remove ${person(d.kick).name} from the group?`)) return;
    update(ref(db), { [`chatRooms/${w.room}/members/${d.kick}`]: null, [`userRooms/${d.kick}/${w.room}`]: null }).catch(fail);
  } else if (d.pin) togglePin(w.room, d.pin);
  else if (d.edit) {
    w.editing = d.edit;
    $(".chat-send p", box).hidden = false;
    const input = $("input[name=text]", box);
    input.value = messages[w.room][d.edit].text;
    input.focus();
  } else if (d.delete && confirm("Delete this message?")) {
    update(ref(db, `${messagePath(w.room)}/${d.delete}`), { text: "", deleted: true, editedAt: serverTimestamp() })
      .then(() => rooms[w.room]?.pins?.[d.delete] && remove(ref(db, `chatRooms/${w.room}/pins/${d.delete}`)))
      .catch(fail);
  }
}

export function startChat() {
  try {
    seen = JSON.parse(pref("seen_" + uid())) || {};
  } catch {
    seen = {};
  }
  host.innerHTML = `
    <section id="chat-list" class="chat-list" aria-label="Chats" hidden></section>
    <div id="windows"></div>
    <div class="dock"><div id="heads"></div><button type="button" class="fab" id="fab" aria-label="Chat"></button></div>`;
  host.onclick = onClick;
  host.oninput = (event) => {
    if (event.target.id !== "chat-q") return;
    filter = event.target.value;
    $(".chat-rows", host).innerHTML = rows();
  };
  host.onsubmit = (event) => {
    event.preventDefault();
    const form = event.target;
    const box = form.closest(".chat-window");
    const w = box && windows.find((x) => x.room === box.dataset.room);
    if (form.id === "new-group") createGroup(form);
    else if (form.dataset.form === "send") send(w, form);
    else roomForm(w, form);
  };
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) windows.filter((w) => !w.min).forEach((w) => markSeen(w.room));
    paintDock();
  });
  addEventListener("resize", () => {
    const extra = windows.filter((x) => !x.min).slice(capacity());
    if (extra.length) extra.forEach((x) => (x.min = true)), layout();
  });
  // Names and avatars come from the directory, so repaint when it changes.
  stops.push(
    onValue(ref(db, "hubDirectory"), (snapshot) => {
      state.directory = snapshot.val() || {};
      layout();
    }, fail),
    onValue(ref(db, `userRooms/${uid()}`), (snapshot) => {
      const mine = snapshot.val() || {};
      Object.keys(mine).forEach(watchRoom);
      Object.keys(roomStops).filter((id) => !mine[id] && rooms[id]).forEach(forget);
    }, fail),
  );
  watchMessages(GENERAL);
  layout();
}

export function stopChat() {
  stops.splice(0).forEach((stop) => stop());
  Object.values(roomStops).forEach((stop) => stop());
  Object.values(messageStops).forEach((stop) => stop());
}
