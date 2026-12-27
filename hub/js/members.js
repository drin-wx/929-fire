import { db, auth } from "/login/auth.js";
import { ref, get, set, remove, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import { $, esc, fullName, dbError, toast, download, safeName } from "./ui.js";
import { paginate, showPages, pageToCanvas, canvasBlob, buildPdf, SIZES } from "./paper.js";

const TTL = 15 * 60 * 1000;   // must match the database rules
let expiresAt = 0, lockTimer = null, onLock = null;

export async function memberAccessActive() {
  if (!auth.currentUser) return false;
  const at = (await get(ref(db, `memberAccess/${auth.currentUser.uid}/at`))).val();
  expiresAt = at ? at + TTL : 0;
  return expiresAt > Date.now() + 5000;
}

export async function loadMembers() {
  const all = (await get(ref(db, "members"))).val() || {};
  return Object.fromEntries(Object.entries(all).filter(([, m]) => !m._sync?.removed));
}

export function lock() {
  expiresAt = 0;
  clearTimeout(lockTimer);
  if (auth.currentUser) remove(ref(db, `memberAccess/${auth.currentUser.uid}`)).catch(() => {});
}

// The code is checked by the database rules; this page never knows the correct value.
async function verify(code) {
  const uid = auth.currentUser.uid;
  try { await set(ref(db, `codeAttempts/${uid}`), { code, at: serverTimestamp() }); }
  catch { throw new Error("Please wait a few seconds before trying again."); }
  try { await set(ref(db, `memberAccess/${uid}`), { at: serverTimestamp() }); }
  catch { return false; }
  return memberAccessActive();
}

const rows = (pairs) => `<table>${pairs.map(([k, v]) => `<tr><td>${k}</td><td>${v ? esc(v) : "—"}</td></tr>`).join("")}</table>`;
const block = (cls, html) => { const e = document.createElement("div"); e.className = cls; e.innerHTML = html; return e; };
const NOTICE = () => block("notice", "This document is generated online. Signature is not required.");

export function memberDocuments(m, { viewer, now = new Date() }) {
  const name = fullName(m);
  const stamp = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", dateStyle: "long", timeStyle: "short" }).format(now) + " PHST";
  const h = (t) => block("", `<h3>${t}</h3>`);
  const sec = (title, pairs) => block("", `<h4>${title}</h4>${rows(pairs)}`);
  const text = (t) => { const p = document.createElement("p"); p.innerHTML = t; p.style.cssText = "text-align:justify;font-size:12.5px"; return p; };
  const form = [h("Membership Information Form"),
    block("idrow", `<img src="${esc(m.photo || "/assets/img/members/male.svg")}" alt="Placeholder illustration"><div><strong>${esc(name)}</strong><br>${esc(m.call_sign)} · ${esc(m.position || "—")}<small>Illustration only – not an actual photograph of the member.</small></div>`),
    sec("Membership", [["Call sign", m.call_sign], ["Position", m.position], ["Membership status", m.member_status], ["Username", m.username]]),
    sec("Personal information", [["Last name", m.last_name], ["First name", m.first_name], ["Middle name", m.middle_name], ["Suffix", m.suffix], ["Sex", m.sex], ["Civil status", m.civil_status], ["Date of birth", m.date_of_birth], ["Birthplace", m.birthplace], ["Citizenship", m.citizenship], ["Height", m.height], ["Weight", m.weight]]),
    sec("Contact", [["Present address", m.present_address], ["Phone number", m.phone_number]]),
    sec("Emergency contact", [["Name", m.emergency_contact_name], ["Relationship", m.emergency_contact_relationship], ["Phone", m.emergency_contact_phone], ["Address", m.emergency_contact_address]]),
    NOTICE()];
  const privacy = [h("Data Privacy Consent and Voluntary Agreement"),
    rows_block([["Member", name], ["Call sign", m.call_sign]]),
    text("929 FIRE AND RESCUE VOLUNTEER - RADIO COMMUNICATION INC. (the “Organization”) collects and processes the personal information in the membership record, in line with Republic Act No. 10173, the Data Privacy Act of 2012."),
    text("<strong>1. Purpose.</strong> The information is used for membership administration, emergency response coordination, deployment, notification of the emergency contact, and compliance with lawful requirements."),
    text("<strong>2. Access and protection.</strong> The information is classified. It is available only to authorized officers, who must keep it confidential and use it only for the purposes above."),
    text("<strong>3. Sharing.</strong> It is not sold or disclosed to outside parties except with the member’s consent, to protect life or safety in an emergency, or when required by law."),
    text("<strong>4. Retention.</strong> It is kept only as long as needed for the purposes above or as required by law, and is then securely disposed of."),
    text("<strong>5. Rights of the member.</strong> The member may ask to be informed about, access, correct, object to the processing of, or request the erasure or blocking of their personal information, and may withdraw consent, by writing to the Organization."),
    text("<strong>6. Voluntary agreement.</strong> Membership and service in the Organization are voluntary. The member’s agreement to these terms is given freely as part of the membership application."),
    NOTICE()];
  const filing = [h("Administrative Filing and Official Verification"),
    rows_block([["Member", name], ["Call sign", m.call_sign], ["Position", m.position], ["Membership status", m.member_status]]),
    sec("Filing details", [["Record reference", m.call_sign], ["Source file reference", m.source_pdf], ["Record last synchronized", m._sync?.updatedAt ? new Date(m._sync.updatedAt).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", dateStyle: "long" }) : ""], ["Document generated", stamp], ["Generated by", `${viewer.name} (${viewer.email})`]]),
    text("This document reflects the information held in the 929 HUB membership database on the date it was generated. It is for the Organization’s internal administrative filing."),
    NOTICE()];
  return [form, privacy, filing];
}
function rows_block(pairs) { return block("", rows(pairs)); }

export async function render(root, { user }) {
  if (user.role === "member") {
    root.innerHTML = '<div class="box empty"><h2>Restricted</h2><p>Member records are CLASSIFIED INFORMATION and are available to authorized officers only.</p></div>';
    return;
  }
  root.innerHTML = `
    <div class="classified">
      <div class="classified__content" id="content">
        <section class="box">
          <div class="row between"><h2>Member Search <span class="tag">CLASSIFIED</span></h2><button type="button" class="hbtn hbtn--sm" id="lock">Lock now</button></div>
          <form id="search" class="row"><input type="search" id="mq" class="grow" placeholder="Full name or callsign" aria-label="Full name or callsign" autocomplete="off"><button class="hbtn hbtn--red">Search</button></form>
          <div id="matches"></div>
        </section>
      </div>
      <div class="gate" id="gate" hidden>
        <form id="gate-form">
          <svg viewBox="0 0 24 24" aria-hidden="true" class="lock-ico"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>
          <p>Please enter the verification code to access classified member and officer information.</p>
          <input id="code" type="password" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="20" placeholder="Verification code" aria-label="Verification code" required>
          <p class="err" id="gate-err" role="alert" hidden></p>
          <button class="hbtn hbtn--red wide">Verify</button>
        </form>
      </div>
    </div>
    <div class="slide-scrim" id="slide-scrim" hidden></div>
    <aside class="slide" id="slide" aria-label="Membership documents" hidden>
      <header><strong id="slide-title"></strong><div class="row"><button type="button" class="hbtn hbtn--sm" id="m-pdf">Download PDF</button><button type="button" class="hbtn hbtn--sm" id="m-close">Close</button></div></header>
      <div class="pages" id="m-pages"></div>
    </aside>
    <div class="ring-overlay" id="ring" hidden role="status"><div class="ring"><svg viewBox="0 0 36 36"><circle class="bg" cx="18" cy="18" r="15.915"/><circle id="ring-arc" cx="18" cy="18" r="15.915"/></svg><b id="ring-n">1</b></div><p id="ring-text"></p></div>`;

  const content = $("#content", root), gate = $("#gate", root), slide = $("#slide", root), scrim = $("#slide-scrim", root);
  let stopFit = null, pagesNow = [], current = null, raf = 0;

  const closeSlide = () => { slide.hidden = true; scrim.hidden = true; stopFit?.(); $("#m-pages", root).replaceChildren(); pagesNow = []; current = null; };
  const setLocked = (locked) => {
    gate.hidden = !locked;
    content.classList.toggle("is-blurred", locked);
    content.inert = locked;
    if (locked) { closeSlide(); $("#matches", root).replaceChildren(); $("#mq", root).value = ""; }
    else { clearTimeout(lockTimer); lockTimer = setTimeout(() => { expiresAt = 0; onLock?.(); toast("Member access expired. Enter the code again."); }, Math.max(0, expiresAt - Date.now())); }
  };
  onLock = () => setLocked(true);

  // Counts up toward the stage actually reached; it never runs ahead of the real work.
  let shown = 0, target = 0;
  const ringStep = () => {
    if (shown < target) { shown = Math.min(target, shown + 4); $("#ring-n", root).textContent = shown; $("#ring-arc", root).style.strokeDashoffset = 100 - shown; }
    raf = requestAnimationFrame(ringStep);
  };
  const ring = (value, text) => {
    const box = $("#ring", root);
    if (value === null) { cancelAnimationFrame(raf); box.hidden = true; return; }
    if (box.hidden) { box.hidden = false; shown = 1; raf = requestAnimationFrame(ringStep); }
    target = value;
    $("#ring-text", root).textContent = text;
  };

  async function openMember(callsign) {
    try {
      ring(20, "Retrieving record…");
      const m = (await get(ref(db, `members/${callsign.replace(/[.#$\[\]\/]/g, "_")}`))).val();
      if (!m) throw new Error("Record not found.");
      ring(55, "Preparing documents…");
      const docs = memberDocuments(m, { viewer: user });
      pagesNow = [];
      for (const blocks of docs) pagesNow.push(...await paginate(blocks, { size: "a4", watermark: "CLASSIFIED INFORMATION", footer: "CLASSIFIED INFORMATION · 929 FIRE AND RESCUE VOLUNTEER - RADIO COMMUNICATION INC." }));
      current = m;
      ring(100, "Done");
      $("#slide-title", root).textContent = `${fullName(m)} · ${m.call_sign}`;
      slide.hidden = false; scrim.hidden = false;
      stopFit?.(); stopFit = showPages($("#m-pages", root), pagesNow, "a4");
      $("#m-pages", root).scrollTop = 0;
    } catch (x) { toast(dbError(x), true); }
    ring(null);
  }

  async function search(q) {
    const box = $("#matches", root);
    q = q.trim().toLowerCase();
    if (q.length < 2) { box.innerHTML = '<p class="muted">Type at least 2 characters of a name or callsign.</p>'; return []; }
    ring(30, "Searching records…");
    let hits = [];
    try {
      hits = Object.values(await loadMembers()).filter((m) => [fullName(m), `${m.first_name} ${m.last_name}`, `${m.last_name}, ${m.first_name}`, m.call_sign].join(" | ").toLowerCase().includes(q));
      ring(100, "Done");
      box.innerHTML = hits.length ? `<ul class="matches">${hits.map((m) => `<li><button type="button" data-id="${esc(m.call_sign)}"><img src="${esc(m.photo || "")}" alt="" width="44" height="44"><span><strong>${esc(fullName(m))}</strong><small>${esc(m.call_sign)} · ${esc(m.position || "—")}</small></span></button></li>`).join("")}</ul>` : '<p class="empty">No matching member.</p>';
    } catch (x) { box.innerHTML = `<p class="empty">${esc(dbError(x))}</p>`; }
    ring(null);
    return hits;
  }

  $("#search", root).addEventListener("submit", async (e) => { e.preventDefault(); const hits = await search($("#mq", root).value); if (hits.length === 1) openMember(hits[0].call_sign); });
  $("#matches", root).addEventListener("click", (e) => { const b = e.target.closest("[data-id]"); if (b) openMember(b.dataset.id); });
  $("#m-close", root).onclick = closeSlide;
  scrim.onclick = closeSlide;
  $("#lock", root).onclick = () => { lock(); setLocked(true); };
  $("#m-pdf", root).onclick = async (e) => {
    const b = e.currentTarget, m = current, pages = pagesNow;
    if (!m) return;
    b.disabled = true; b.textContent = "Preparing…";
    try {
      const out = [];
      for (const p of pages) { const c = await pageToCanvas(p, "a4"); out.push({ jpeg: await canvasBlob(c, "image/jpeg", 0.94), px: c.width, py: c.height, w: SIZES.a4.pw, h: SIZES.a4.ph }); }
      download(await buildPdf(out), safeName(`CLASSIFIED ${m.call_sign}`) + ".pdf");
    } catch (x) { toast("Export failed: " + x.message, true); }
    b.disabled = false; b.textContent = "Download PDF";
  };

  $("#gate-form", root).addEventListener("submit", async (e) => {
    e.preventDefault();
    const b = e.submitter, err = $("#gate-err", root), input = $("#code", root);
    b.disabled = true; err.hidden = true;
    try {
      if (await verify(input.value.replace(/[\s-]+/g, "").toUpperCase())) { setLocked(false); $("#mq", root).focus(); }
      else { err.textContent = "Incorrect verification code."; err.hidden = false; }
    } catch (x) { err.textContent = x.message; err.hidden = false; }
    input.value = ""; b.disabled = false;
  });

  setLocked(true);
  const wanted = decodeURIComponent(location.hash.slice(1));
  if (wanted) history.replaceState(null, "", location.pathname);
  if (await memberAccessActive().catch(() => false)) { setLocked(false); if (wanted) openMember(wanted); }
  return () => { onLock = null; clearTimeout(lockTimer); cancelAnimationFrame(raf); stopFit?.(); };
}
