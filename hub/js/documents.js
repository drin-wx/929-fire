import { db } from "/login/auth.js";
import { ref, get, set, push, query, orderByChild, equalTo, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import { $, $$, esc, when, toast, confirmBox, dbError, download, safeName } from "./ui.js";
import { paginate, showPages, pageToCanvas, canvasBlob, buildPdf, buildZip, SIZES } from "./paper.js";

const blank = () => ({ id: null, createdByUid: null, createdAt: null, recipients: [""], from: "", subject: "", bodyHtml: "", signName: "", signPosition: "", signCallsign: "", spacing: "1.5" });
let draft = blank(), dirty = false;
export const isDirty = () => dirty;
export const discard = () => { draft = blank(); dirty = false; };

export async function listDocuments(user) {
  const base = ref(db, "documents");
  const snap = await get(user.role === "member" ? query(base, orderByChild("createdByUid"), equalTo(user.uid)) : base);
  return Object.entries(snap.val() || {}).map(([id, d]) => ({ ...d, id })).sort((a, b) => b.createdAt - a.createdAt);
}

const KEEP = new Set(["P", "BR", "B", "STRONG", "I", "EM", "U", "UL", "OL", "LI", "HR"]);
/** Keep only basic formatting. Everything else (scripts, links, styles) is removed. */
export function cleanBody(html) {
  const src = new DOMParser().parseFromString(`<body>${html || ""}</body>`, "text/html").body;
  const copy = (from, to) => {
    for (const n of from.childNodes) {
      if (n.nodeType === 3) { to.append(n.textContent); continue; }
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE|IFRAME|OBJECT)$/.test(n.tagName)) continue;
      const tag = n.tagName === "DIV" ? "P" : n.tagName;
      const bold = /^(bold|[6-9]00)$/.test(n.style.fontWeight), italic = n.style.fontStyle === "italic";
      if (!KEEP.has(tag)) {
        if (bold || italic) { const w = document.createElement(bold ? "b" : "i"); to.append(w); copy(n, w); } else copy(n, to);
        continue;
      }
      const el = document.createElement(tag);
      const align = n.style.textAlign || n.getAttribute("align");
      if (/^(left|center|right|justify)$/.test(align)) el.style.textAlign = align;
      if (tag === "P" && n.style.textIndent) el.style.textIndent = "48px";
      if (tag === "HR") el.setAttribute("data-break", "");
      to.append(el);
      copy(n, el);
    }
  };
  const out = document.createElement("div");
  copy(src, out);
  return out.innerHTML;
}

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; e.innerHTML = html; return e; };
const lines = (t) => esc(t.trim()).replace(/\n/g, "<br>");

export function letterBlocks(d) {
  const date = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", year: "numeric", month: "long", day: "numeric" }).format(new Date(d.createdAt || Date.now()));
  const kv = (k, v) => el("div", "kv", `<b>${k}</b><span>${v}</span>`);
  const blocks = [el("p", "", esc(date))];
  const to = d.recipients.filter((r) => r.trim());
  to.forEach((r, i) => blocks.push(kv(i ? "" : "To:", lines(r))));
  if (d.from.trim()) blocks.push(kv("From:", lines(d.from)));
  if (d.subject.trim()) blocks.push(kv("Subject:", `<strong>${esc(d.subject)}</strong>`));
  const body = document.createElement("div");
  body.innerHTML = cleanBody(d.bodyHtml);
  let p = null;   // loose text is wrapped in paragraphs so it can flow across pages
  for (const n of [...body.childNodes]) {
    if (n.nodeType === 1 && /^(P|UL|OL|HR)$/.test(n.tagName)) { p = null; if (n.tagName === "P" && !n.childNodes.length) n.innerHTML = "<br>"; n.style.lineHeight = d.spacing; blocks.push(n); }
    else if (n.textContent.trim() || n.nodeName === "BR" || p) { if (!p) { p = el("p", "", ""); p.style.lineHeight = d.spacing; blocks.push(p); } p.append(n); }
  }
  if (d.signName.trim() || d.signPosition.trim() || d.signCallsign.trim()) {
    blocks.push(el("div", "sign", `<p>Respectfully,</p><p style="margin-top:42px"><strong>${esc(d.signName.toUpperCase())}</strong></p><p>${esc(d.signPosition)}</p>${d.signCallsign.trim() ? `<p>Callsign: ${esc(d.signCallsign)}</p>` : ""}`));
  }
  return blocks;
}

export async function render(root, { user }) {
  const field = (name, label, ph = "") => `<label class="fld">${label}<input data-f="${name}" placeholder="${ph}" maxlength="160"></label>`;
  root.innerHTML = `
    <section class="box">
      <div class="row between"><h2>Formal Letter Generator</h2><span class="muted small">US Letter · 8.5 × 11 in · 1 in margins · <b id="pages">1 page</b></span></div>
      <h3>Recipient Information</h3><div id="recipients"></div>
      <button type="button" class="hbtn hbtn--sm" id="add-to">+ Add Recipient</button>
      <h3>Sender and Document Details</h3>
      <div class="grid2">${field("from", "From")}${field("subject", "Subject")}</div>
      <label class="fld">Main document body</label>
      <div class="toolbar" role="toolbar" aria-label="Formatting">
        <button type="button" data-cmd="bold" title="Bold"><b>B</b></button>
        <button type="button" data-cmd="italic" title="Italic"><i>I</i></button>
        <button type="button" data-cmd="underline" title="Underline"><u>U</u></button>
        <span></span>
        ${[["justifyLeft", "Align left", "M4 6h16M4 10h10M4 14h16M4 18h10"], ["justifyCenter", "Center", "M4 6h16M7 10h10M4 14h16M7 18h10"], ["justifyRight", "Align right", "M4 6h16M10 10h10M4 14h16M10 18h10"], ["justifyFull", "Justify", "M4 6h16M4 10h16M4 14h16M4 18h16"], ["insertUnorderedList", "Bullets", "M9 6h11M9 12h11M9 18h11M4 6h.1M4 12h.1M4 18h.1"]]
          .map(([c, t, d]) => `<button type="button" data-cmd="${c}" title="${t}" aria-label="${t}"><svg viewBox="0 0 24 24"><path d="${d}"/></svg></button>`).join("")}
        <span></span>
        <button type="button" data-cmd="indent-first" title="First-line indent">¶ Indent</button>
        <label>Spacing <select data-f="spacing"><option value="1.2">Single</option><option value="1.5">1.5</option><option value="2">Double</option></select></label>
        <button type="button" data-cmd="page-break">+ New page</button>
      </div>
      <div class="editor-wrap"><div class="editor" id="editor" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Main document body" data-placeholder="Write the letter here…"></div></div>
      <p class="muted small">Pages break automatically. Open Next to see the exact layout.</p>
      <h3>Signatory Information</h3>
      <div class="grid3">${field("signName", "Full name")}${field("signPosition", "Official position")}${field("signCallsign", "Callsign")}</div>
      <div class="row end"><button type="button" class="hbtn" id="reset">Reset</button><button type="button" class="hbtn hbtn--red" id="next">Next</button></div>
    </section>
    <section class="box"><h2>Document History</h2><div id="history" class="scroll-x"><div class="loading"><span class="spinner"></span> Loading…</div></div></section>
    <dialog class="preview" id="preview" aria-label="Document preview">
      <header><strong>Document Preview</strong><div class="row">
        <button type="button" class="hbtn hbtn--sm hbtn--red" id="save">Save</button>
        <button type="button" class="hbtn hbtn--sm" id="png">Download as PNG</button>
        <button type="button" class="hbtn hbtn--sm" id="pdf">Download as PDF</button>
        <button type="button" class="hbtn hbtn--sm" id="close">Close</button></div></header>
      <div class="pages" id="preview-pages"></div>
    </dialog>`;

  const editor = $("#editor", root), recipients = $("#recipients", root), preview = $("#preview", root);
  let docs = [], stopFit = null, countTimer;
  document.execCommand("defaultParagraphSeparator", false, "p");

  const count = () => { clearTimeout(countTimer); countTimer = setTimeout(async () => {
    const n = (await paginate(letterBlocks(draft))).length;
    const out = $("#pages", root); if (out) out.textContent = `${n} page${n > 1 ? "s" : ""}`;
  }, 300); };
  const changed = () => { dirty = true; count(); };

  const drawRecipients = () => {
    recipients.innerHTML = draft.recipients.map((r, i) => `<div class="row recipient"><label class="fld grow">To ${draft.recipients.length > 1 ? i + 1 : ""}<textarea data-r="${i}" rows="2" placeholder="Name&#10;Position / Office / Address">${esc(r)}</textarea></label>${draft.recipients.length > 1 ? `<button type="button" class="hbtn hbtn--sm" data-del="${i}" aria-label="Remove recipient">✕</button>` : ""}</div>`).join("");
  };
  const fill = () => {
    drawRecipients();
    $$("[data-f]", root).forEach((i) => { i.value = draft[i.dataset.f]; });
    editor.innerHTML = cleanBody(draft.bodyHtml);
    count();
  };

  $("#add-to", root).onclick = () => { if (draft.recipients.length < 10) { draft.recipients.push(""); drawRecipients(); changed(); } };
  recipients.addEventListener("input", (e) => { draft.recipients[e.target.dataset.r] = e.target.value; changed(); });
  recipients.addEventListener("click", (e) => { const b = e.target.closest("[data-del]"); if (b) { draft.recipients.splice(+b.dataset.del, 1); drawRecipients(); changed(); } });
  $$("[data-f]", root).forEach((i) => i.addEventListener("input", () => { draft[i.dataset.f] = i.value; changed(); }));
  const sync = () => { draft.bodyHtml = editor.innerHTML; changed(); };
  editor.addEventListener("input", sync);
  editor.addEventListener("paste", (e) => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); });
  $(".toolbar", root).addEventListener("mousedown", (e) => { if (e.target.closest("button")) e.preventDefault(); });
  $(".toolbar", root).addEventListener("click", (e) => {
    const cmd = e.target.closest("[data-cmd]")?.dataset.cmd;
    if (!cmd) return;
    editor.focus();
    if (cmd === "page-break") document.execCommand("insertHTML", false, '<hr data-break=""><p><br></p>');
    else if (cmd === "indent-first") {
      let node = getSelection().anchorNode;
      while (node && node !== editor && node.nodeName !== "P" && node.nodeName !== "DIV") node = node.parentNode;
      if (node && node !== editor) node.style.textIndent = node.style.textIndent ? "" : "48px";
      else toast("Click inside a paragraph first.");
    } else document.execCommand(cmd);
    sync();
  });

  $("#reset", root).onclick = async () => {
    if (dirty && !(await confirmBox("Reset the document?", "Unsaved work will be discarded.", "Reset"))) return;
    discard(); fill();
  };

  const layout = (exporting) => paginate(letterBlocks(draft), { exporting });
  $("#next", root).onclick = async () => {
    if (!draft.subject.trim()) { toast("Please enter a subject first.", true); $('[data-f="subject"]', root).focus(); return; }
    preview.showModal();
    stopFit?.();
    stopFit = showPages($("#preview-pages", root), await layout(false));
  };
  $("#close", root).onclick = () => preview.close();

  async function save() {
    const own = draft.id && draft.createdByUid === user.uid;
    const node = own ? ref(db, "documents/" + draft.id) : push(ref(db, "documents"));
    await set(node, {
      subject: draft.subject.trim(), recipients: draft.recipients, from: draft.from, bodyHtml: cleanBody(draft.bodyHtml), spacing: draft.spacing,
      signName: draft.signName, signPosition: draft.signPosition, signCallsign: draft.signCallsign,
      createdByUid: user.uid, createdByName: user.name, createdByUsername: user.email.split("@")[0], createdByEmail: user.email,
      createdAt: own ? draft.createdAt : serverTimestamp(), updatedAt: serverTimestamp(),
    });
    const stored = (await get(node)).val();
    draft.id = node.key; draft.createdByUid = user.uid; draft.createdAt = stored.createdAt; dirty = false;
    await history();
  }
  $("#save", root).onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try { await save(); toast("Document saved to history."); } catch (x) { toast(dbError(x), true); }
    b.disabled = false;
  };

  async function exportAs(kind, button) {
    const label = button.textContent; button.disabled = true; button.textContent = "Preparing…";
    try {
      const pages = await layout(true), name = safeName(draft.subject), canvases = [];
      for (const p of pages) canvases.push(await pageToCanvas(p, "letter"));
      if (kind === "pdf") {
        const { pw, ph } = SIZES.letter;
        const out = [];
        for (const c of canvases) out.push({ jpeg: await canvasBlob(c, "image/jpeg", 0.94), px: c.width, py: c.height, w: pw, h: ph });
        download(await buildPdf(out), name + ".pdf");
      } else if (canvases.length === 1) download(await canvasBlob(canvases[0]), name + ".png");
      else {
        const files = [];
        for (const [i, c] of canvases.entries()) files.push({ name: `${name} page ${i + 1}.png`, blob: await canvasBlob(c) });
        download(await buildZip(files), name + " PNG pages.zip");
      }
    } catch (x) { toast("Export failed: " + x.message, true); }
    button.disabled = false; button.textContent = label;
  }
  $("#png", root).onclick = (e) => exportAs("png", e.currentTarget);
  $("#pdf", root).onclick = (e) => exportAs("pdf", e.currentTarget);

  const open = async (id) => {
    const d = docs.find((x) => x.id === id);
    if (!d) return;
    if (dirty && !(await confirmBox("Open saved document?", "Your unsaved work will be discarded.", "Open"))) return;
    draft = { ...blank(), ...d, recipients: Object.values(d.recipients || [""]) };
    dirty = false; fill();
    $("#next", root).click();
  };
  $("#history", root).addEventListener("click", (e) => { const b = e.target.closest("[data-open]"); if (b) open(b.dataset.open); });

  async function history() {
    const box = $("#history", root);
    try {
      docs = await listDocuments(user);
      box.innerHTML = docs.length ? `<table class="htbl"><thead><tr><th>Subject</th><th>Created</th><th>Creator</th><th>Username</th><th>Record ID</th><th></th></tr></thead><tbody>
        ${docs.map((d) => `<tr><td data-label="Subject"><strong>${esc(d.subject)}</strong><br><small class="muted">To: ${esc(String(Object.values(d.recipients || [])[0] || "—").split("\n")[0])}</small></td>
        <td data-label="Created">${esc(when(d.createdAt))}</td><td data-label="Creator">${esc(d.createdByName)}</td><td data-label="Username">${esc(d.createdByUsername)}</td>
        <td data-label="Record ID"><code>${esc(d.id)}</code></td><td><button type="button" class="hbtn hbtn--sm" data-open="${esc(d.id)}">Open / Download</button></td></tr>`).join("")}
        </tbody></table>` : '<p class="empty">No saved documents yet.</p>';
    } catch (x) { box.innerHTML = `<p class="empty">${esc(dbError(x))}</p>`; }
  }

  fill();
  await history();
  const wanted = location.hash.slice(1);
  if (wanted) { history_clear(); await open(wanted); }
  return () => { clearTimeout(countTimer); stopFit?.(); };
}
const history_clear = () => window.history.replaceState(null, "", location.pathname);
