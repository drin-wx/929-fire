// Monthly Contribution and Logistics.
import {
  state, db, ref, set, update, push, remove, $, $$, view, esc, label, toast, fail, can, isManager, isStaff, card, head,
  peso, csv, openDialog, typing, when,
} from "/hub/core.js";
import { bars, donut, COLORS } from "/hub/charts.js";

/* ====================== Monthly Contribution ====================== */
const MONTHS = "January February March April May June July August September October November December".split(" ");
const PILL = { "Fully Paid": "pill-green", "Partially Paid": "pill-amber", Unpaid: "pill-red" };
let month = 0;
let filter = "";
let search = "";
const drafts = {};

const cents = (n) => Math.round((+n || 0) * 100) / 100;
const total = (list, pick) => cents(list.reduce((t, x) => t + pick(x), 0));
const calc = (r) => {
  const due = cents(r.due);
  const paid = cents(r.paid);
  const status = due && paid >= due ? "Fully Paid" : paid ? "Partially Paid" : "Unpaid";
  return { due, paid, balance: cents(Math.max(due - paid, 0)), status };
};
const record = (i, id) => state.contrib?.["2027"]?.[i + 1]?.[id] || {};
const monthTotal = (i) => total(Object.values(state.contrib?.["2027"]?.[i + 1] || {}), (r) => +r.paid || 0);
const yearTotal = () => total(MONTHS, (name) => monthTotal(MONTHS.indexOf(name)));

export function publishCollected() {
  if (!isManager() || !can("audit")) return;
  set(ref(db, "hub/stats/collected"), yearTotal()).catch((error) => console.warn(error));
}

// Regular Members only: the name list (hub/roster) is built from hub/members, never from Regular Youth.
// Payments of a member whose record was since deleted stay listed, so totals always add up.
function people() {
  const list = { ...state.roster };
  if (Object.keys(list).length)
    for (const id of Object.keys(state.contrib?.["2027"]?.[month + 1] || {}))
      list[id] ||= { lastName: "Former member", firstName: "(record removed)", callsign: "—", former: true };
  return Object.entries(list);
}

function allRows() {
  return people()
    .map(([id, m]) => {
      const saved = state.contrib?.["2027"]?.[month + 1]?.[id] || {};
      return { id, m, saved, ...calc(saved), values: drafts[month + "_" + id] || saved };
    })
    .sort((a, b) => `${a.m.lastName} ${a.m.firstName}`.localeCompare(`${b.m.lastName} ${b.m.firstName}`));
}
const shownRows = () =>
  allRows().filter(
    (x) =>
      (!filter || x.status === filter) &&
      `${x.m.lastName} ${x.m.firstName} ${x.m.callsign}`.toLowerCase().includes(search.toLowerCase()),
  );

function auditBody() {
  if (!$("#astats")) return;
  const rows = allRows();
  const sum = (k) => total(rows, (x) => x[k]);
  const count = (s) => rows.filter((x) => x.status === s).length;
  const settled = total(rows, (x) => Math.min(x.paid, x.due));
  const rate = sum("due") ? Math.round((settled / sum("due")) * 100) : 0;
  $("#astats").innerHTML =
    card(`${MONTHS[month]} amount due`, peso(sum("due")), "", "calendar") +
    card(`${MONTHS[month]} collections`, peso(sum("paid")), "green", "audit") +
    card("Outstanding", peso(sum("balance")), "red", "security") +
    card("Collection rate", `${rate}%<progress max="100" value="${rate}"></progress>`, "", "check") +
    card("Fully paid members", `${count("Fully Paid")} of ${rows.length}`, "amber", "members") +
    card("Collected in 2027", peso(yearTotal()), "green", "audit");
  $("#acharts").innerHTML = `
    <section class="panel"><h3>Collections by month, 2027</h3>${bars(MONTHS.map((name, i) => ({ name, value: monthTotal(i) })), peso, month)}</section>
    <section class="panel"><h3>${MONTHS[month]} payment status</h3>${donut(
      [
        { name: "Fully Paid", value: count("Fully Paid"), color: COLORS.green },
        { name: "Partially Paid", value: count("Partially Paid"), color: COLORS.amber },
        { name: "Unpaid", value: count("Unpaid"), color: COLORS.red },
      ],
      "members",
    )}</section>`;
  $$("#acharts [data-bar]").forEach((b) => (b.onclick = () => pickMonth(+b.dataset.bar)));
}

// One member's whole year at a glance.
function details(id) {
  const m = Object.fromEntries(people())[id] || state.roster[id];
  if (!m) return;
  const year = MONTHS.map((name, i) => ({ name, notes: record(i, id).notes || "", ...calc(record(i, id)) }));
  openDialog(`
    <h2>${esc(m.lastName)}, ${esc(m.firstName)}</h2><p class="hint">${esc(m.callsign)} · Monthly Contribution 2027</p>
    <div class="stats">${card("Amount due", peso(total(year, (x) => x.due)))}${card("Paid", peso(total(year, (x) => x.paid)), "green")}${card("Balance", peso(total(year, (x) => x.balance)), "red")}</div>
    <ul class="year-list">${year
      .map(
        (x) => `<li><b>${x.name}</b><span class="pill ${PILL[x.status]}">${x.status}</span><span>Due ${peso(x.due)}</span><span>Paid ${peso(x.paid)}</span><span>Balance ${peso(x.balance)}</span>${x.notes ? `<small>${esc(x.notes)}</small>` : ""}</li>`,
      )
      .join("")}</ul>
    <div class="row end dialog-actions"><button type="button" class="b alt" data-close>Close</button></div>`);
}

function auditTable() {
  const shown = shownRows();
  const lock = isManager() ? "" : "readonly";
  const input = (name, value, type, extra) =>
    `<input name="${name}" type="${type}" value="${esc(value)}" ${extra} ${lock}>`;
  $("#atable").innerHTML = !Object.keys(state.roster).length
    ? '<p class="empty">No members listed yet. An Admin needs to open Members once to prepare this list.</p>'
    : !shown.length
      ? '<p class="empty">No members match.</p>'
      : `<div class="scroll"><table class="sheet"><tr>${["Member Name", "Callsign", "Amount ₱", "Paid ₱", "Balance", "Status", "Notes", "Actions"].map((h) => `<th>${h}</th>`).join("")}</tr>${shown
          .map(
            (x) => `<tr data-id="${esc(x.id)}"><td><b>${esc(x.m.lastName)}, ${esc(x.m.firstName)}</b></td><td>${esc(x.m.callsign)}</td>
              <td>${input("due", x.values.due, "number", 'min="0" step="0.01" aria-label="Amount"')}</td>
              <td>${input("paid", x.values.paid, "number", 'min="0" step="0.01" aria-label="Paid"')}</td>
              <td>${peso(x.balance)}</td><td><span class="pill ${PILL[x.status]}">${x.status}</span></td>
              <td>${input("notes", x.values.notes, "text", 'aria-label="Notes"')}</td>
              <td><button type="button" class="b alt" data-details>Details</button>${isManager() ? '<button type="button" class="b" data-save>Save</button>' : ""}</td></tr>`,
          )
          .join("")}</table></div>`;
  const values = (tr) => Object.fromEntries($$("input", tr).map((i) => [i.name, i.value]));
  $$("#atable tr[data-id]").forEach((tr) => {
    tr.oninput = () => (drafts[month + "_" + tr.dataset.id] = values(tr));
    $("[data-details]", tr).onclick = () => details(tr.dataset.id);
    const button = $("[data-save]", tr);
    if (!button) return;
    button.onclick = async () => {
      const v = values(tr);
      if (+v.due < 0 || +v.paid < 0) return toast("Amounts cannot be negative.", "warn");
      button.disabled = true;
      button.textContent = "Saving…";
      delete drafts[month + "_" + tr.dataset.id];
      try {
        await set(ref(db, `hub/contrib/2027/${month + 1}/${tr.dataset.id}`), v);
        toast("Contribution saved.");
        button.blur();
        auditBody();
        auditTable();
      } catch (error) {
        drafts[month + "_" + tr.dataset.id] = v;
        button.disabled = false;
        button.textContent = "Save";
        fail(error);
      }
    };
  });
}

function pickMonth(next) {
  month = next;
  audit.render();
  const tab = $(`[data-month="${month}"]`);
  tab.parentElement.scrollLeft = tab.offsetLeft - tab.parentElement.clientWidth / 2;
}

export const audit = {
  render() {
    view.innerHTML = `
      ${head("Monthly Contribution", "Regular Members only · 2027", '<button type="button" class="b alt" id="csv">Export CSV</button>')}
      <div class="stats compact-stats" id="astats"></div>
      <div class="split" id="acharts"></div>
      <section class="panel">
        <div class="month-tabs" role="tablist">${MONTHS.map((m, i) => `<button type="button" role="tab" aria-selected="${i === month}" data-month="${i}">${m.slice(0, 3)}</button>`).join("")}</div>
        <div class="filters">
          <input id="as" type="search" placeholder="Search member or callsign" aria-label="Search member" value="${esc(search)}">
          <label class="inline">Status <select id="fl"><option value="">All statuses</option>${Object.keys(PILL).map((s) => `<option ${s === filter ? "selected" : ""}>${s}</option>`).join("")}</select></label>
        </div>
        ${isManager() ? "" : '<p class="hint">View only. Admins record payments.</p>'}
        <div id="atable"></div>
      </section>`;
    $$("[data-month]").forEach((b) => (b.onclick = () => pickMonth(+b.dataset.month)));
    $("#as").oninput = (e) => ((search = e.target.value), auditTable());
    $("#fl").onchange = (e) => ((filter = e.target.value), auditTable());
    $("#csv").onclick = () =>
      csv(
        [
          ["Member", "Callsign", "Amount", "Paid", "Balance", "Status", "Notes"],
          ...shownRows().map((x) => [`${x.m.lastName}, ${x.m.firstName}`, x.m.callsign, x.due, x.paid, x.balance, x.status, x.saved.notes]),
        ],
        `contributions-2027-${MONTHS[month]}.csv`,
      );
    auditBody();
    auditTable();
  },
  refresh(source) {
    if (!["contrib", "roster"].includes(source) || !$("#atable")) return;
    auditBody();
    if (!typing()) auditTable();
  },
};

/* ============================ Logistics ============================ */
const ITEM = ["name", "category", "description", "quantity", "location", "status", "usageNotes", "remarks"];
const STATUS = ["Available", "In Use", "Needs Attention"];
const STATUS_PILL = { Available: "pill-green", "In Use": "pill-amber", "Needs Attention": "pill-red" };
let tab = "";
let find = "";
let order = "name";
let group = "";

const items = () => Object.entries(state.logistics).map(([id, x]) => ({ ...x, id }));
const units = (list) => list.reduce((t, x) => t + (+x.quantity || 0), 0);
const shownItems = () =>
  items()
    .filter((x) => (!tab || x.status === tab) && (!group || x.category === group) && ITEM.map((k) => x[k]).join(" ").toLowerCase().includes(find.toLowerCase()))
    .sort((a, b) =>
      order === "quantity" ? b.quantity - a.quantity : String(a[order] || "").localeCompare(String(b[order] || "")),
    );

function itemForm(id) {
  const r = state.logistics[id] || {};
  const key = id || push(ref(db, "hub/logistics")).key;
  const categories = [...new Set(items().map((x) => x.category).filter(Boolean))].sort();
  const field = (k) => {
    if (k === "status")
      return `<label>Status<select name="status">${STATUS.map((s) => `<option ${r.status === s ? "selected" : ""}>${s}</option>`).join("")}</select></label>`;
    const wide = ["description", "usageNotes", "remarks"].includes(k);
    if (wide) return `<label class="wide">${label(k)}<textarea name="${k}" rows="2" maxlength="1000">${esc(r[k])}</textarea></label>`;
    const extra = k === "name" ? "required" : k === "quantity" ? 'required min="0" step="1" inputmode="numeric"' : k === "category" ? 'list="lcats"' : "";
    return `<label>${label(k)}${extra.startsWith("required") ? " <em>required</em>" : ""}<input name="${k}" type="${k === "quantity" ? "number" : "text"}" value="${esc(r[k])}" ${extra} maxlength="200">${k === "category" ? `<datalist id="lcats">${categories.map((c) => `<option value="${esc(c)}"></option>`).join("")}</datalist>` : ""}</label>`;
  };
  const dialog = openDialog(
    `<form><h2>${id ? "Edit item" : "Add item"}</h2>
      <h3>Item</h3><div class="grid roomy">${["name", "category", "description"].map(field).join("")}</div>
      <h3>Stock and location</h3><div class="grid roomy">${["quantity", "location", "status"].map(field).join("")}</div>
      <h3>Notes</h3><div class="grid roomy">${["usageNotes", "remarks"].map(field).join("")}</div><div class="row end dialog-actions"><button class="b">Save</button><button type="button" class="b alt" data-close>Cancel</button></div></form>`,
  );
  $("form", dialog).onsubmit = async (event) => {
    event.preventDefault();
    event.submitter.disabled = true;
    try {
      await set(ref(db, `hub/logistics/${key}`), {
        ...Object.fromEntries(new FormData(event.target)),
        updatedAt: Date.now(),
        updatedBy: state.user.email,
      });
      dialog.close();
      toast("Logistics record saved.");
    } catch (error) {
      event.submitter.disabled = false;
      fail(error);
    }
  };
}

function inventory() {
  const all = items();
  $("#lstats").innerHTML =
    card("Total units", units(all), "", "logistics") +
    STATUS.map((s, i) => card(s, units(all.filter((x) => x.status === s)), ["green", "amber", "red"][i], "logistics")).join("");
  const categories = [...new Set(all.map((x) => x.category).filter(Boolean))].sort();
  if (group && !categories.includes(group)) group = "";
  $("#lcat").innerHTML = `<option value="">All categories</option>${categories.map((c) => `<option ${c === group ? "selected" : ""}>${esc(c)}</option>`).join("")}`;
  const places = {};
  all.forEach((x) => (places[x.location || "No location"] = (places[x.location || "No location"] || 0) + (+x.quantity || 0)));
  const top = Math.max(1, ...Object.values(places));
  $("#lcharts").innerHTML = `
    <section class="panel"><h3>Readiness</h3>${donut(STATUS.map((s, i) => ({ name: s, value: units(all.filter((x) => x.status === s)), color: [COLORS.green, COLORS.amber, COLORS.red][i] })), "units")}</section>
    <section class="panel"><h3>Units by location</h3>${
      all.length
        ? `<ul class="meters">${Object.entries(places).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, n]) => `<li><span>${esc(name)}<b>${n}</b></span><progress max="${top}" value="${n}"></progress></li>`).join("")}</ul>`
        : '<p class="empty">No data yet.</p>'
    }</section>`;
  $$("#ltabs button").forEach((b) => {
    b.setAttribute("aria-selected", b.dataset.tab === tab);
    b.querySelector("i").textContent = all.filter((x) => !b.dataset.tab || x.status === b.dataset.tab).length;
  });
  const list = shownItems();
  $("#items").innerHTML = list.length
    ? `<div class="item-grid">${list
        .map(
          (x) => `<article class="item ${STATUS_PILL[x.status] || ""}">
          <header><span><b>${esc(x.name)}</b><small>${esc(x.category || "Uncategorised")} · ${esc(x.location || "No location")}</small></span><strong title="Quantity">${esc(x.quantity)}<small>units</small></strong></header>
          ${x.description ? `<p>${esc(x.description)}</p>` : ""}
          ${x.usageNotes ? `<p><b>Usage:</b> ${esc(x.usageNotes)}</p>` : ""}
          ${x.remarks ? `<p><b>Remarks:</b> ${esc(x.remarks)}</p>` : ""}
          <label class="inline"><span class="pill ${STATUS_PILL[x.status]}">${esc(x.status)}</span>
            <select data-status="${esc(x.id)}" aria-label="Change status of ${esc(x.name)}">${STATUS.map((s) => `<option ${s === x.status ? "selected" : ""}>${s}</option>`).join("")}</select></label>
          <div class="row end">${x.updatedAt ? `<small class="grow hint">${esc(when(x.updatedAt))}</small>` : ""}<button type="button" class="b alt" data-e="${esc(x.id)}">Edit</button>${isStaff() ? `<button type="button" class="b" data-x="${esc(x.id)}">Delete</button>` : ""}</div>
        </article>`,
        )
        .join("")}</div>`
    : `<p class="empty">${all.length ? "Nothing matches your search." : "No logistics records yet. Use Add item to create the first one."}</p>`;
  $$("[data-e]").forEach((b) => (b.onclick = () => itemForm(b.dataset.e)));
  $$("[data-x]").forEach(
    (b) =>
      (b.onclick = () =>
        confirm("Delete this record?") &&
        remove(ref(db, `hub/logistics/${b.dataset.x}`)).then(() => toast("Record deleted."), fail)),
  );
  $$("[data-status]").forEach(
    (s) =>
      (s.onchange = () =>
        update(ref(db, `hub/logistics/${s.dataset.status}`), { status: s.value, updatedAt: Date.now(), updatedBy: state.user.email }).then(() => toast("Status updated."), fail)),
  );
}

export const logistics = {
  render() {
    view.innerHTML = `
      ${head("Logistics", "Equipment and supplies", '<button type="button" class="b alt" id="lcsv">Export CSV</button><button type="button" class="b" id="ladd">Add item</button>')}
      <div class="stats" id="lstats"></div>
      <div class="split" id="lcharts"></div>
      <section class="panel">
        <div class="tabs" id="ltabs" role="tablist">${["", ...STATUS].map((s) => `<button type="button" role="tab" data-tab="${s}">${s || "All"} <i></i></button>`).join("")}</div>
        <div class="filters"><select id="lcat" aria-label="Category"></select><input id="lf" type="search" placeholder="Search items, places, notes" aria-label="Search items" value="${esc(find)}">
          <label class="inline">Sort by <select id="lsort">${["name", "category", "location", "quantity"].map((k) => `<option value="${k}" ${k === order ? "selected" : ""}>${label(k)}</option>`).join("")}</select></label></div>
        <div id="items"></div>
      </section>`;
    $("#ladd").onclick = () => itemForm();
    $("#lcsv").onclick = () => csv([ITEM.map(label), ...shownItems().map((x) => ITEM.map((k) => x[k]))], "logistics.csv");
    $$("#ltabs button").forEach((b) => (b.onclick = () => ((tab = b.dataset.tab), inventory())));
    $("#lcat").onchange = (e) => ((group = e.target.value), inventory());
    $("#lf").oninput = (e) => ((find = e.target.value), inventory());
    $("#lsort").onchange = (e) => ((order = e.target.value), inventory());
    inventory();
  },
  refresh(source) {
    if (source === "logistics" && $("#items")) inventory();
  },
};
