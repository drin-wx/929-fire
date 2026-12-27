import {
  state,
  auth,
  db,
  ref,
  set,
  get,
  onValue,
  serverTimestamp,
  $,
  view,
  isAdmin,
  fail,
  toast,
} from "/hub/core.js";

const GATES = {
  members: { probe: "hub/members", title: "Members", note: "classified member and officer information" },
  audit: {
    probe: "hub/contrib",
    title: "Monthly Contribution Audit",
    note: "financial contribution records",
  },
};
const HOUR = 3600 * 1000;
const stops = { members: [], audit: [] };
const timers = {};
let changed = () => {};

export const onAccessChange = (callback) => (changed = callback);

function rosterOf(members) {
  return Object.fromEntries(
    members.map((m) => [
      m.id,
      { firstName: m.firstName || "", lastName: m.lastName || "", callsign: m.callsign || "" },
    ]),
  );
}

export function memberStats(members) {
  return {
    total: members.length,
    active: members.filter((m) => m.memberStatus === "Active").length,
    attention: members.filter((m) => m.memberStatus === "Call of Attention").length,
    officers: members.filter((m) => m.position === "Officer").length,
  };
}

export function contribTotal(contrib) {
  return Object.values(contrib?.["2027"] || {})
    .flatMap((month) => Object.values(month))
    .reduce((total, record) => total + (+record.paid || 0), 0);
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const sorted = (object) => Object.fromEntries(Object.entries(object).sort(([a], [b]) => a.localeCompare(b)));

async function publishSummaries() {
  if (!isAdmin() || !state.unlocked.members) return;
  const roster = sorted(rosterOf(state.members));
  const summary = memberStats(state.members);
  try {
    const current = (await get(ref(db, "hub/roster"))).val() || {};
    const flat = (r) => Object.values(sorted(r)).map((x) => [x.firstName, x.lastName, x.callsign]);
    if (!same(flat(current), flat(roster))) await set(ref(db, "hub/roster"), roster);
    const stored = state.stats.members || {};
    if (Object.keys(summary).some((key) => stored[key] !== summary[key])) {
      await set(ref(db, "hub/stats/members"), summary);
    }
  } catch (error) {
    console.warn("Summary not updated.", error);
  }
}

function listen(key, path, apply) {
  stops[key].push(
    onValue(
      ref(db, path),
      (snapshot) => {
        apply(snapshot.val() || {});
        changed(path);
      },
      () => close(key),
    ),
  );
}

function open(key) {
  state.unlocked[key] = true;
  clearTimeout(timers[key]);
  timers[key] = setTimeout(() => {
    close(key);
    toast(`${GATES[key].title} locked again after one hour.`, "warn");
  }, HOUR - 5000);
  if (key === "members") {
    listen(key, "hub/members", (value) => {
      state.members = Object.entries(value)
        .map(([id, m]) => ({ ...m, id }))
        .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`));
      publishSummaries();
    });
  } else {
    listen(key, "hub/roster", (value) => (state.roster = value));
    listen(key, "hub/contrib", (value) => {
      state.contrib = value;
      const total = contribTotal(value);
      if (isAdmin() && state.stats.collected !== total) {
        set(ref(db, "hub/stats/collected"), total).catch((error) => console.warn(error));
      }
    });
  }
}

export function close(key) {
  stops[key].splice(0).forEach((stop) => stop());
  clearTimeout(timers[key]);
  state.unlocked[key] = false;
  if (key === "members") state.members = [];
  else {
    state.contrib = {};
    state.roster = {};
  }
  changed("lock");
}

const attempt = (key, code) =>
  set(ref(db, `hubAccess/${key}/${auth.currentUser.uid}`), { code, at: serverTimestamp() });

export async function relock(key) {
  close(key);
  await attempt(key, "LOCKED").catch(fail);
}

export async function lockAll() {
  await Promise.all(Object.keys(GATES).map((key) => attempt(key, "LOCKED").catch(() => {})));
  Object.keys(GATES).forEach(close);
}

export function gate(key) {
  const { probe, title, note } = GATES[key];
  view.innerHTML = `
    <div class="page-head"><h1>${title}</h1><span class="pill pill-red">Restricted</span></div>
    <div class="locked">
      <div class="locked-behind" aria-hidden="true">${"<div></div>".repeat(9)}</div>
      <form class="panel gate" novalidate>
        <div class="gate-icon" aria-hidden="true">🔒</div>
        <h2>Verification required</h2>
        <p>Enter the six-character code to access ${note}.</p>
        <label>Verification code
          <input name="code" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC123" required>
        </label>
        <button class="b">Unlock</button>
        <p class="gate-msg" role="alert"></p>
      </form>
    </div>`;
  const form = $("form.gate", view);
  const message = $(".gate-msg", form);
  const button = $("button", form);
  form.onsubmit = async (event) => {
    event.preventDefault();
    const code = form.elements.code.value.trim().toUpperCase();
    if (!/^[A-Z]{3}[0-9]{3}$/.test(code)) {
      message.textContent = "The code is three letters followed by three numbers.";
      return;
    }
    button.disabled = true;
    button.textContent = "Verifying…";
    message.textContent = "";
    try {
      await attempt(key, code);
      await get(ref(db, probe));
      open(key);
      changed("lock");
      return;
    } catch (error) {
      message.textContent = /permission/i.test(error.code || error.message)
        ? "Access not granted. Check the code, wait 5 seconds, then try again."
        : "Unable to verify. Check your connection.";
    }
    button.textContent = "Please wait…";
    setTimeout(() => {
      button.disabled = false;
      button.textContent = "Unlock";
    }, 5000);
  };
}
