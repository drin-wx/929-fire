import { MODULES } from "/hub/access.js";
import { state, $, view, esc, label, avatar, me, can, icon, card, when, peso, typing } from "/hub/core.js";
import { donut, bars, COLORS } from "/hub/charts.js";
import { memberStats, memberCards, showProfile } from "/hub/members.js";

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
let term = "";

const panel = (title, body, extra = "") => `<section class="panel ${extra}"><h3>${title}</h3>${body}</section>`;

function analytics() {
  const out = [];
  if (can("members")) {
    const s = state.members.length ? memberStats(state.members) : state.statsMembers;
    const other = Math.max((s.total || 0) - (s.active || 0) - (s.attention || 0), 0);
    out.push(
      panel(
        "Member status",
        donut(
          [
            { name: "Active", value: s.active || 0, color: COLORS.green },
            { name: "Call of Attention", value: s.attention || 0, color: COLORS.amber },
            { name: "Other", value: other, color: COLORS.grey },
          ],
          "members",
        ),
      ),
    );
  }
  if (can("audit")) {
    const year = state.contrib?.["2027"] || {};
    const items = MONTHS.map((name, i) => ({
      name,
      value: Object.values(year[i + 1] || {}).reduce((t, r) => t + (+r.paid || 0), 0),
    }));
    out.push(panel("Contributions collected in 2027", bars(items, peso)));
  }
  if (can("logistics")) {
    const list = Object.values(state.logistics);
    const sum = (status) => list.filter((x) => x.status === status).reduce((t, x) => t + (+x.quantity || 0), 0);
    out.push(
      panel(
        "Equipment readiness",
        donut(
          [
            { name: "Available", value: sum("Available"), color: COLORS.green },
            { name: "In Use", value: sum("In Use"), color: COLORS.amber },
            { name: "Needs Attention", value: sum("Needs Attention"), color: COLORS.red },
          ],
          "units",
        ),
      ),
    );
  }
  if (can("links")) {
    const now = new Date();
    const items = [5, 4, 3, 2, 1, 0].map((back) => {
      const d = new Date(now.getFullYear(), now.getMonth() - back, 1);
      const next = new Date(now.getFullYear(), now.getMonth() - back + 1, 1);
      return { name: MONTHS[d.getMonth()], value: state.links.filter((l) => l.createdAt >= d && l.createdAt < next).length };
    });
    out.push(panel("Short links created", bars(items)));
  }
  return out.join("");
}

function body() {
  const stats = [];
  if (can("members")) {
    const s = state.members.length ? memberStats(state.members) : state.statsMembers;
    stats.push(
      card("Total Members", s.total ?? "—", "", "members"),
      card("Active Members", s.active ?? "—", "green", "check"),
      card("Call of Attention", s.attention ?? "—", "amber", "security"),
      card("Total Officers", s.officers ?? "—", "", "user"),
    );
  }
  if (can("audit")) stats.push(card("Contributions Collected", state.statsCollected == null ? "—" : peso(state.statsCollected), "green", "audit"));
  if (can("documents")) stats.push(card("Saved Documents", Object.keys(state.documents).length, "", "documents"));
  if (can("links")) stats.push(card("Short Links", state.links.length, "", "links"));
  if (can("logistics")) stats.push(card("Inventory Items", Object.keys(state.logistics).length, "", "logistics"));
  const recent = can("documents")
    ? Object.values(state.documents).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5)
    : null;
  const tiles = Object.entries(MODULES)
    .filter(([key]) => key !== "dashboard" && can(key))
    .map(([key, title]) => `<a href="#${key}">${icon(key)}<span>${title}</span></a>`)
    .join("");
  return `
    ${stats.length ? `<div class="stats">${stats.join("")}</div>` : ""}
    <div class="charts">${analytics()}</div>
    <div class="split">
      ${panel("Quick access", `<div class="tiles">${tiles || '<p class="empty">No other modules enabled.</p>'}</div>`)}
      ${
        recent
          ? panel(
              "Recent documents",
              recent.length
                ? `<ul class="plain">${recent.map((d) => `<li>${icon("documents")}<span><b>${esc(d.title)}</b><small>${esc(d.type)} · ${esc(when(d.updatedAt))}</small></span></li>`).join("")}</ul>`
                : '<p class="empty">No saved documents yet.</p>',
            )
          : ""
      }
    </div>`;
}

function results() {
  const box = $("#res");
  const q = term.trim().toLowerCase();
  if (!q) return void (box.innerHTML = "");
  const modules = Object.entries(MODULES)
    .filter(([key, title]) => can(key) && title.toLowerCase().includes(q))
    .map(([key, title]) => `<a class="hub-chip" href="#${key}">${title}</a>`)
    .join("");
  const people = can("members")
    ? state.members.filter((m) => Object.values(m).join(" ").toLowerCase().includes(q)).slice(0, 12)
    : [];
  box.innerHTML = `<div class="panel">${modules}${people.length ? memberCards(people) : ""}${modules || people.length ? "" : '<p class="empty">Nothing matched.</p>'}</div>`;
  box.querySelectorAll("[data-profile]").forEach((b) => (b.onclick = () => showProfile(b.dataset.profile)));
}

export const dashboard = {
  render() {
    const mine = me();
    view.innerHTML = `
      <section class="hub-hero">
        <div class="who">${avatar(mine.avatar, mine.name, 68)}<div><small>Welcome back</small><h1>${esc(mine.name)}</h1><p>929 Fire and Rescue Volunteer – Radio Communication Inc.</p></div></div>
        <div class="bigclock" id="bigclock"></div>
      </section>
      <input id="q" class="search" type="search" placeholder="Search ${can("members") ? "members or features" : "features"}" aria-label="Search" value="${esc(term)}">
      <div id="res"></div>
      <div id="dash">${body()}</div>`;
    $("#q").oninput = (event) => {
      term = event.target.value;
      results();
    };
    results();
  },
  refresh() {
    if (!$("#dash")) return this.render();
    $("#dash").innerHTML = body();
    if (!typing()) results();
  },
};
