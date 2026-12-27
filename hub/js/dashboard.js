import { db } from "/login/auth.js";
import { ref, get } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import { $, esc, fullName, when, dbError } from "./ui.js";
import { memberAccessActive, loadMembers } from "./members.js";
import { listDocuments } from "./documents.js";

const list = (v) => (Array.isArray(v) ? v : Object.values(v || {}));

function donut(parts) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  let offset = 25;
  const arcs = parts.filter((p) => p.value).map((p) => {
    const len = (p.value / total) * 100;
    const c = `<circle r="15.915" cx="21" cy="21" stroke="${p.color}" stroke-dasharray="${len} ${100 - len}" stroke-dashoffset="${offset}"><title>${esc(p.name)}: ${p.value}</title></circle>`;
    offset -= len;
    return c;
  }).join("");
  return `<div class="donut"><svg viewBox="0 0 42 42" role="img" aria-label="Membership status chart">${arcs}<text x="21" y="22">${total}</text><text class="sub" x="21" y="26.5">members</text></svg>
    <ul>${parts.map((p) => `<li><i style="background:${p.color}"></i>${esc(p.name)}<b>${p.value}</b><small>${Math.round((p.value / total) * 100)}%</small></li>`).join("")}</ul></div>`;
}

const bars = (rows) => {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return `<div class="bars">${rows.map((r) => `<div class="bar"><span>${esc(r.name)}</span><div><i style="width:${(r.value / max) * 100}%"></i></div><b>${r.value}</b></div>`).join("")}</div>`;
};

async function search(q, ctx) {
  const has = (...v) => v.join(" ").toLowerCase().includes(q);
  const groups = [];
  let note = "";
  if (ctx.user.role !== "member") {
    if (await memberAccessActive()) {
      const hits = Object.values(await loadMembers()).filter((m) => has(fullName(m), m.call_sign, m.position));
      const row = (m) => ({ text: fullName(m), sub: `${m.call_sign} · ${m.position || "—"}`, href: "/hub/members#" + encodeURIComponent(m.call_sign) });
      const officer = (m) => !["member", "adviser", "call of attention", ""].includes(String(m.position || "").toLowerCase());
      groups.push(["Officers", hits.filter(officer).map(row)], ["Members", hits.filter((m) => !officer(m)).map(row)]);
    } else note = "Member and officer records are classified. Enter the verification code in Members to include them in search.";
  }
  const docs = (await listDocuments(ctx.user)).filter((d) => has(d.subject, d.from, d.createdByName, list(d.recipients).join(" "), String(d.bodyHtml || "").replace(/<[^>]+>/g, " ")));
  groups.push(["Documents", docs.map((d) => ({ text: d.subject, sub: `${d.createdByName} · ${when(d.createdAt)}`, href: "/hub/documents#" + d.id }))]);
  const links = Object.entries((await get(ref(db, "shortlinks"))).val() || {}).filter(([code, l]) => l.type === "url" && has(code, l.url, l.createdBy));
  groups.push(["Short links", links.map(([code, l]) => ({ text: "/s/?" + code, sub: l.url, href: "/hub/short-links" }))]);
  return { groups: groups.filter(([, r]) => r.length), note };
}

export async function render(root, ctx) {
  root.innerHTML = `
    <div class="hero-head">
      <div><h1>929 HUB</h1><p>Save Lives and Properties</p></div>
      <div class="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
        <input type="search" id="q" placeholder="Search members, officers, documents, links…" aria-label="Search all of 929 HUB" autocomplete="off">
        <div class="results" id="results" hidden></div></div>
    </div>
    <div id="stats"><div class="loading"><span class="spinner"></span> Loading statistics…</div></div>`;

  const input = $("#q", root), results = $("#results", root);
  let seq = 0, timer;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    const q = input.value.trim().toLowerCase(), mine = ++seq;
    if (q.length < 2) { results.hidden = true; return; }
    timer = setTimeout(async () => {
      results.hidden = false;
      results.innerHTML = '<p class="muted">Searching…</p>';
      try {
        const { groups, note } = await search(q, ctx);
        if (mine !== seq) return;
        results.innerHTML = (groups.map(([name, rows]) => `<h4>${name}</h4>${rows.slice(0, 8).map((r) => `<a href="${esc(r.href)}" data-link><strong>${esc(r.text)}</strong><small>${esc(r.sub)}</small></a>`).join("")}`).join("") || '<p class="muted">No results.</p>')
          + (note ? `<p class="note">${note}</p>` : "");
      } catch (e) { if (mine === seq) results.innerHTML = `<p class="muted">${esc(dbError(e))}</p>`; }
    }, 250);
  });

  const box = $("#stats", root);
  try {
    const s = (await get(ref(db, "hub/stats"))).val();
    if (!s) { box.innerHTML = '<div class="box empty">No member statistics yet. An administrator needs to run the member sync (see README-HUB.md).</div>'; return; }
    const categories = list(s.categories), cities = list(s.cities), other = list(s.otherStatus);
    const cat = (n) => categories.find((c) => c.name === n)?.value || 0;
    const colors = ["#0b2a55", "#8a93a8", "#c9ced9"];
    const tiles = [["Total registered members", s.total], ["Officers", cat("Officers")], ["Advisers", cat("Advisers")], ["Regular members", cat("Members")],
      ...(cat("No position listed") ? [["No position listed", cat("No position listed")]] : []),
      ["Active members", s.active], ["Inactive members", s.inactive], ...other.map((o) => [o.name.replace(/\b\w/g, (c) => c.toUpperCase()), o.value])];
    box.innerHTML = `
      <div class="tiles">${tiles.map(([n, v]) => `<div class="tile"><b>${Number(v)}</b><span>${esc(n)}</span></div>`).join("")}</div>
      <div class="cols">
        <section class="box"><h2>Membership Status</h2>${donut([{ name: "Active", value: s.active, color: "#ee1c14" }, { name: "Inactive", value: s.inactive, color: "#5b6478" },
          ...other.map((o, i) => ({ name: o.name.replace(/\b\w/g, (c) => c.toUpperCase()), value: o.value, color: colors[i % 3] }))])}</section>
        <section class="box"><h2>Membership by City</h2>${bars(cities)}</section>
      </div>
      <p class="muted small">Source data dated ${esc(s.dataDate)} · synchronized ${esc(when(s.syncedAt))}</p>`;
  } catch (e) { box.innerHTML = `<div class="box empty">${esc(dbError(e))}</div>`; }
}
