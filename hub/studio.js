// Document Generator: 1. Information → 2. Body → 3. Preview, print and download.
import {
  state, db, ref, set, push, remove, $, $$, view, esc, label, toast, fail, download, isStaff, when, head, icon,
} from "/hub/core.js";

const HEADER = "/document-header.png";
const HEADER_RATIO = 1414 / 285;
// CSS pixels at 96 dpi.
const SIZES = {
  A4: [794, 1123, "210 × 297 mm"],
  Letter: [816, 1056, "8.5 × 11 in"],
  Legal: [816, 1344, "8.5 × 14 in"],
  Folio: [816, 1248, "8.5 × 13 in (long bond)"],
  A5: [559, 794, "148 × 210 mm"],
};
const TYPES = {
  "Official Letter": "Formal correspondence",
  "Certificate of Recognition": "Awards and appreciation",
  Memorandum: "Internal announcements",
  "Assignment Order": "Duty and task assignments",
  Other: "Any other official document",
};
const STARTERS = {
  "Official Letter": "<p>Dear Sir/Madam:</p><p>Greetings!</p><p>[State the purpose of your letter.]</p><p>Thank you.</p><p>Respectfully yours,</p>",
  "Certificate of Recognition": '<p style="text-align:center">This certificate is proudly presented to</p><p style="text-align:center"><b>[NAME OF RECIPIENT]</b></p><p style="text-align:center">in recognition of [reason].</p><p style="text-align:center">Given this [day] day of [month], [year] at [place].</p>',
  Memorandum: "<p>This is to inform all concerned that [announcement].</p><p>Details:</p><ul><li>Date:</li><li>Time:</li><li>Venue:</li></ul><p>For your information and strict compliance.</p>",
  "Assignment Order": "<p>You are hereby assigned to [duty] effective [date].</p><p>Your responsibilities:</p><ol><li>[First task]</li><li>[Second task]</li></ol><p>This order remains in effect until further notice.</p>",
  Other: "<p></p>",
};
const GROUPS = [
  ["Document", "documents", ["date", "type", "title", "subject"]],
  ["To", "user", ["toName", "toPosition", "toOrganization"]],
  ["From", "send", ["fromName", "fromPosition", "fromOrganization"]],
  ["Signatory", "check", ["signatoryName", "signatoryPosition", "memberCallsign"]],
];
const HINTS = {
  title: "e.g. Request for Assistance", subject: "What this is about", toName: "Recipient's full name",
  toPosition: "e.g. Barangay Captain", toOrganization: "Office or organization", fromName: "Sender's full name",
  fromPosition: "e.g. Operations Officer", fromOrganization: "929 Fire and Rescue Volunteer",
  signatoryName: "Name under the signature", signatoryPosition: "Signatory's position", memberCallsign: "e.g. 929-01",
};
// Optional sections of the document body. Anything left empty is left out of the document.
const BODY_GROUPS = [
  ["Opening", [["reference", "Reference number"], ["salutation", "Salutation"], ["introduction", "Introduction", "area"]]],
  ["Event or activity details", [["activity", "Activity / event"], ["eventDate", "Activity date", "date"], ["eventTime", "Time", "time"], ["venue", "Venue"]]],
  ["Recognition", [["awardee", "Name of recipient / awardee"], ["citation", "Reason for recognition", "area"]]],
  ["Assignment", [["assignee", "Assigned personnel"], ["effectiveDate", "Effective date", "date"], ["duties", "Duties and responsibilities (one per line)", "area"]]],
  ["Closing", [["action", "Action requested", "area"], ["closing", "Closing statement", "area"], ["complimentary", "Complimentary close"]]],
  ["Additional signatories", [["notedName", "Noted by (name)"], ["notedPosition", "Noted by (position)"], ["approvedName", "Approved by (name)"], ["approvedPosition", "Approved by (position)"]]],
  ["Attachments and copies", [["enclosures", "Enclosures (one per line)", "area"], ["cc", "Copy furnished (one per line)", "area"], ["footnote", "Footnote"]]],
];
const BODY_HINTS = {
  reference: "e.g. 929-2027-001", salutation: "e.g. Dear Sir/Madam:", complimentary: "e.g. Respectfully yours,",
};
// Which groups start opened for each document type.
const OPEN = {
  "Official Letter": ["Opening", "Closing"],
  "Certificate of Recognition": ["Recognition"],
  Memorandum: ["Event or activity details"],
  "Assignment Order": ["Assignment"],
  Other: [],
};
const NOT_CONTENT = ["id", "type", "date", "size", "orientation", "updatedAt", "body"];
const plain = (html) => (new DOMParser().parseFromString(html || "", "text/html").body.textContent || "").trim();
const hasContent = () =>
  Boolean(plain(doc.body)) || Object.entries(doc).some(([k, v]) => !NOT_CONTENT.includes(k) && String(v ?? "").trim());
export const docName = (d) => d.title?.trim() || d.subject?.trim() || d.awardee?.trim() || d.activity?.trim() || d.type || "Document";

const SAFE = /^(P|DIV|BR|B|STRONG|I|EM|U|UL|OL|LI|BLOCKQUOTE|SPAN|FONT|H3|H4)$/;
let doc = null;
let step = 0;
let search = "";

const ART = {
  write: `<svg class="art" viewBox="0 0 160 120" aria-hidden="true"><rect x="28" y="10" width="86" height="104" rx="10" class="a-sheet"/><rect x="40" y="22" width="62" height="14" rx="3" class="a-red"/><path d="M40 50h62M40 62h62M40 74h50M40 86h56M40 98h34" class="a-line"/><path d="M104 92l32-42 12 9-32 42-15 6z" class="a-pen"/></svg>`,
  info: `<svg class="art" viewBox="0 0 160 120" aria-hidden="true"><rect x="22" y="16" width="100" height="92" rx="12" class="a-sheet"/><circle cx="48" cy="44" r="11" class="a-red"/><path d="M68 39h40M68 50h28M36 72h72M36 84h72M36 96h44" class="a-line"/><circle cx="124" cy="92" r="20" class="a-pen"/><path d="M115 92l7 7 12-13" class="a-check"/></svg>`,
};

function clean(html) {
  const source = new DOMParser().parseFromString(html || "", "text/html").body;
  const walk = (node) =>
    [...node.childNodes]
      .map((child) => {
        if (child.nodeType === 3) return esc(child.textContent);
        if (child.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(child.tagName)) return "";
        const inner = walk(child);
        if (!SAFE.test(child.tagName)) return inner;
        const tag = child.tagName.toLowerCase();
        if (tag === "br") return "<br>";
        const align = child.style.textAlign || child.getAttribute("align") || "";
        const style = /^(left|center|right|justify)$/.test(align) ? ` style="text-align:${align}"` : "";
        return `<${tag}${style}>${inner}</${tag}>`;
      })
      .join("");
  return walk(source);
}

const stepper = () => `<ol class="stepper">${["Information", "Document body", "Preview and print"]
  .map((name, i) => `<li class="${i === step ? "on" : i < step ? "done" : ""}"><button type="button" data-step="${i}" ${i === step ? 'aria-current="step"' : ""}><i>${i < step ? "✓" : i + 1}</i><span>${name}</span></button></li>`)
  .join("")}</ol>`;

const save = () => {
  const { id, ...data } = doc;
  const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
  return set(ref(db, `hub/documents/${id}`), { ...clean, updatedAt: Date.now() });
};

// Records the generated document in Saved documents and tells the user what happened.
async function record() {
  const say = (text) => $("#note") && ($("#note").textContent = text);
  say("Saving…");
  try {
    await save();
    say("Saved to Saved documents ✓");
    return true;
  } catch (error) {
    say("Not saved. Check your connection and press Save.");
    fail(error);
    return false;
  }
}

function savedList() {
  if (!$("#doclist")) return;
  const q = search.toLowerCase();
  const found = Object.entries(state.documents)
    .filter(([, d]) => `${docName(d)} ${d.type} ${d.subject} ${d.toName} ${d.awardee || ""} ${d.reference || ""}`.toLowerCase().includes(q))
    .sort((a, b) => b[1].updatedAt - a[1].updatedAt);
  $("#doclist").innerHTML = found.length
    ? `<div class="doc-grid">${found
        .map(
          ([id, d]) => `<article class="doc-card"><span class="pill pill-grey">${esc(d.type)}</span><b>${esc(docName(d))}</b>
            <small>${esc(d.date || "No date")} · saved ${esc(when(d.updatedAt))}</small>
            <div class="row"><button type="button" class="b alt" data-o="${esc(id)}">Open</button>${isStaff() ? `<button type="button" class="b" data-r="${esc(id)}">Delete</button>` : ""}</div></article>`,
        )
        .join("")}</div>`
    : '<p class="empty">No saved documents yet.</p>';
  $$("[data-o]").forEach((b) => (b.onclick = () => open({ ...state.documents[b.dataset.o], id: b.dataset.o })));
  $$("[data-r]").forEach(
    (b) =>
      (b.onclick = () =>
        confirm("Delete this document?") &&
        remove(ref(db, `hub/documents/${b.dataset.r}`)).then(() => toast("Document deleted."), fail)),
  );
}

function open(next) {
  doc = next;
  step = 0;
  show();
}

function home() {
  doc = null;
  view.innerHTML = `
    ${head("Document Generator", "Official letters, certificates, memorandums and orders")}
    <div class="type-grid">${Object.entries(TYPES)
      .map(([type, note]) => `<button type="button" data-type="${type}">${icon("documents")}<b>${type}</b><small>${note}</small></button>`)
      .join("")}</div>
    <section class="panel">
      <div class="row between"><h3>Saved documents</h3><input id="df" type="search" placeholder="Search documents" aria-label="Search documents" value="${esc(search)}"></div>
      <div id="doclist"></div>
    </section>`;
  $$("[data-type]").forEach(
    (b) =>
      (b.onclick = () =>
        open({
          id: push(ref(db, "hub/documents")).key,
          type: b.dataset.type,
          date: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }),
          body: "",
        })),
  );
  $("#df").oninput = (e) => ((search = e.target.value), savedList());
  savedList();
}

/* ---------- Step 1 ---------- */
function field(k) {
  const name = label(k.replace(/^(to|from)(?=[A-Z])/, ""));
  const control =
    k === "type"
      ? `<select name="type">${Object.keys(TYPES).map((t) => `<option ${t === doc.type ? "selected" : ""}>${t}</option>`).join("")}</select>`
      : `<input name="${k}" type="${k === "date" ? "date" : "text"}" value="${esc(doc[k])}" placeholder="${HINTS[k] || ""}" maxlength="200">`;
  return `<label class="${["title", "subject"].includes(k) ? "wide" : ""}">${name}${control}</label>`;
}

function stepInfo() {
  return `
    <div class="banner">${ART.info}<div><h2>Document information</h2><p>Fill in only what applies. At least one field or body text is needed, and empty fields are left out.</p></div></div>
    <form id="docform" novalidate>
      <div class="doc-fields">${GROUPS.map(([title, symbol, keys]) => `<fieldset class="panel"><legend>${icon(symbol)} ${title}</legend><div class="grid roomy">${keys.map(field).join("")}</div></fieldset>`).join("")}</div>
      <div class="row end"><button class="b big">Next: Document body</button></div>
    </form>`;
}

/* ---------- Step 2 ---------- */
const TOOLS = [
  ["bold", "<b>B</b>", "Bold"], ["italic", "<i>I</i>", "Italic"], ["underline", "<u>U</u>", "Underline"], null,
  ["justifyLeft", "M4 6h16M4 10h10M4 14h16M4 18h10", "Align left"], ["justifyCenter", "M4 6h16M7 10h10M4 14h16M7 18h10", "Center"],
  ["justifyRight", "M4 6h16M10 10h10M4 14h16M10 18h10", "Align right"], ["justifyFull", "M4 6h16M4 10h16M4 14h16M4 18h16", "Justify"], null,
  ["insertUnorderedList", "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01", "Bulleted list"],
  ["insertOrderedList", "M10 6h10M10 12h10M10 18h10M4 4l1-1v5M3 16h3l-3 4h3", "Numbered list"],
  ["indent", "M4 5h16M11 10h9M11 14h9M4 19h16M4 9l4 3-4 3", "Indent"], ["outdent", "M4 5h16M11 10h9M11 14h9M4 19h16M8 9l-4 3 4 3", "Outdent"], null,
  ["undo", "M8 7L4 11l4 4M4 11h10a6 6 0 010 12", "Undo"], ["redo", "M16 7l4 4-4 4M20 11H10a6 6 0 000 12", "Redo"],
];

function bodyField([k, name, kind]) {
  const value = esc(doc[k]);
  return kind === "area"
    ? `<label class="wide">${name}<textarea name="${k}" rows="3" maxlength="3000">${value}</textarea></label>`
    : `<label>${name}<input name="${k}" type="${kind || "text"}" value="${value}" placeholder="${BODY_HINTS[k] || ""}" maxlength="200"></label>`;
}

function stepBody() {
  return `
    <div class="banner">${ART.write}<div><h2>${esc(docName(doc))}</h2><p>Write the main text and open any optional section you need. The date, recipient, subject and signatory are added for you.</p></div></div>
    <section class="panel composer">
      <div class="row between"><div id="tools" role="toolbar" aria-label="Formatting">${TOOLS.map((t) => (t ? `<button type="button" data-c="${t[0]}" title="${t[2]}" aria-label="${t[2]}">${t[1].startsWith("<") ? t[1] : `<svg class="i" viewBox="0 0 24 24"><path d="${t[1]}"/></svg>`}</button>` : "<span></span>")).join("")}</div>
        <button type="button" class="b alt" id="starter">Insert ${esc(doc.type)} outline</button></div>
      <div class="paper-wrap"><div id="body" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Document body" data-placeholder="Start typing here…">${clean(doc.body)}</div></div>
      <p class="hint" id="count"></p>
    </section>
    <form id="bodyform" class="body-sections" novalidate>
      <h3>Optional sections</h3>
      ${BODY_GROUPS.map(([title, fields]) => {
        const filled = fields.some(([k]) => String(doc[k] || "").trim());
        return `<details class="panel" ${filled || OPEN[doc.type]?.includes(title) ? "open" : ""}><summary>${title}</summary><div class="grid roomy">${fields.map(bodyField).join("")}</div></details>`;
      }).join("")}
    </form>
    <div class="row between"><button type="button" class="b alt big" data-step="0">Back</button><button type="button" class="b big" data-step="2">Next: Preview</button></div>`;
}

/* ---------- Step 3 ---------- */
const party = (k) => [doc[k + "Name"], doc[k + "Position"], doc[k + "Organization"]].filter(Boolean).map(esc).join("<br>");

const longDate = (value) =>
  value ? new Date(value + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";
const clockTime = (value) => {
  const m = /^(\d\d):(\d\d)/.exec(value || "");
  return m ? `${((+m[1] + 11) % 12) + 1}:${m[2]} ${+m[1] < 12 ? "AM" : "PM"}` : "";
};
const lines = (value) => String(value || "").split("\n").map((l) => l.trim()).filter(Boolean);
const paragraphs = (value, style = "") => lines(value).map((l) => `<p${style}>${esc(l)}</p>`).join("");
const listOf = (title, value, tag = "ul") =>
  lines(value).length ? `<p><b>${title}</b></p><${tag}>${lines(value).map((l) => `<li>${esc(l)}</li>`).join("")}</${tag}>` : "";
const signature = (name, position, lead = "") =>
  name || position ? `<p class="sign">${lead ? `${lead}<br><br>` : ""}<b>${esc(name)}</b><br>${esc(position)}</p>` : "";

function content() {
  const t = document.createElement("div");
  const center = doc.type === "Certificate of Recognition" ? ' style="text-align:center"' : "";
  const details = [
    ["Activity", doc.activity], ["Date", longDate(doc.eventDate)], ["Time", clockTime(doc.eventTime)], ["Venue", doc.venue],
    ["Assigned personnel", doc.assignee], ["Effective date", longDate(doc.effectiveDate)],
  ].filter(([, v]) => v);
  t.innerHTML = `${doc.reference ? `<p>Ref. No.: ${esc(doc.reference)}</p>` : ""}${doc.date ? `<p>${esc(longDate(doc.date))}</p>` : ""}${doc.title ? `<h3 style="text-align:center">${esc(doc.title)}</h3>` : ""}${party("to") ? `<p><b>To:</b><br>${party("to")}</p>` : ""}${party("from") ? `<p><b>From:</b><br>${party("from")}</p>` : ""}${doc.subject ? `<p><b>Subject: ${esc(doc.subject)}</b></p>` : ""}${paragraphs(doc.salutation)}${paragraphs(doc.introduction, center)}${doc.awardee ? `<p class="awardee">${esc(doc.awardee)}</p>` : ""}${paragraphs(doc.citation, center)}`;
  const body = document.createElement("div");
  body.innerHTML = plain(doc.body) ? clean(doc.body) : "";
  let line;
  for (const n of [...body.childNodes]) {
    if (/^(DIV|P|UL|OL|BLOCKQUOTE|H3|H4)$/.test(n.nodeName)) {
      t.append(n);
      line = null;
    } else {
      if (!line) t.append((line = document.createElement("div")));
      line.append(n);
    }
  }
  t.insertAdjacentHTML(
    "beforeend",
    `${details.length ? `<ul class="doc-details">${details.map(([k, v]) => `<li><b>${k}:</b> ${esc(v)}</li>`).join("")}</ul>` : ""}${listOf("Duties and responsibilities:", doc.duties, "ol")}${paragraphs(doc.action)}${paragraphs(doc.closing, center)}${doc.complimentary ? `<p>${esc(doc.complimentary)}</p>` : ""}${signature(doc.signatoryName, doc.signatoryPosition)}${doc.memberCallsign ? `<p>Member Callsign: ${esc(doc.memberCallsign)}</p>` : ""}${signature(doc.notedName, doc.notedPosition, "Noted by:")}${signature(doc.approvedName, doc.approvedPosition, "Approved by:")}${listOf("Enclosures:", doc.enclosures)}${listOf("Copy furnished:", doc.cc)}${doc.footnote ? `<p><small>${esc(doc.footnote)}</small></p>` : ""}<p class="gen">Generated with 929 Hub.<br>This document is generated online.</p>`,
  );
  return [...t.children];
}

// The header image keeps its own proportions: full page width, limited in height on wide pages.
function headerBox(w, h) {
  const width = Math.round(Math.min(w, h * 0.18 * HEADER_RATIO));
  return { width, height: Math.round(width / HEADER_RATIO) };
}

function paginate(w, h) {
  const box = $("#pages");
  box.innerHTML = "";
  const margin = Math.round(Math.min(w, h) * 0.08);
  let page;
  const add = (first) => {
    const p = document.createElement("div");
    p.className = "page";
    p.style.cssText = `width:${w}px;height:${h}px;padding:${first ? Math.round(margin / 3) : margin}px 0 ${margin}px`;
    const size = headerBox(w, h);
    p.innerHTML =
      (first ? `<img class="doc-header" src="${HEADER}" alt="929 Fire and Rescue Volunteer – Radio Communication Inc." width="${size.width}" height="${size.height}" style="width:${size.width}px;height:${size.height}px">` : "") +
      `<section style="margin:0 ${margin}px"></section>`;
    box.append(p);
    page = p.querySelector("section");
  };
  const fits = () => page.scrollHeight <= page.clientHeight + 1;
  add(true);
  const place = (node) => {
    page.append(node);
    if (fits()) return;
    node.remove();
    const cuts = [];
    const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode()); ) for (const m of n.data.matchAll(/\s+/g)) cuts.push([n, m.index + m[0].length]);
    const part = (from, to) => {
      const r = document.createRange();
      r.selectNodeContents(node);
      if (from) r.setStart(...from);
      if (to) r.setEnd(...to);
      const c = node.cloneNode(false);
      c.append(r.cloneContents());
      return c;
    };
    let lo = 0, hi = cuts.length - 1, best = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const c = part(null, cuts[mid]);
      page.append(c);
      if (fits()) { best = mid; lo = mid + 1; } else hi = mid - 1;
      c.remove();
    }
    if (best >= 0 && !node.classList.contains("gen")) {
      page.append(part(null, cuts[best]));
      add();
      place(part(cuts[best]));
    } else if (page.childNodes.length) {
      add();
      place(node);
    } else page.append(node);
  };
  content().forEach(place);
}

const dims = () => {
  const [a, b] = SIZES[doc.size] || SIZES.A4;
  return doc.orientation === "Landscape" ? [b, a] : [a, b];
};

function fitPreview() {
  const pages = $("#pages");
  if (!pages || !doc) return;
  const stage = pages.parentElement;
  const style = getComputedStyle(stage);
  const room = stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  pages.style.zoom = Math.min(1, room / dims()[0]);
}
addEventListener("resize", fitPreview);

function draw() {
  const [w, h] = dims();
  $("#pages").style.zoom = 1;
  paginate(w, h);
  fitPreview();
  $("#pagecount").textContent = `${$("#pages").children.length} page(s) · ${SIZES[doc.size][2]}`;
  let style = $("#print-size");
  if (!style) {
    style = Object.assign(document.createElement("style"), { id: "print-size" });
    document.head.append(style);
  }
  style.textContent = `@page{size:${w}px ${h}px;margin:0}`;
}

async function shots() {
  await document.fonts.ready;
  await Promise.all($$("#pages img").map((i) => i.decode().catch(() => {})));
  $("#pages").style.zoom = 1;
  const out = [];
  for (const p of $("#pages").children) out.push(await html2canvas(p, { scale: 2.5, backgroundColor: "#fff" }));
  return out;
}

async function exportAs(kind) {
  if (typeof html2canvas === "undefined" || (kind === "pdf" && !window.jspdf) || (kind === "docx" && !window.docx))
    throw new Error("The export tool did not load. Check your connection and reload the page.");
  const [w, h] = dims();
  const pics = await shots();
  const name = docName(doc).replace(/[^\p{L}\p{N}-]+/gu, "_");
  if (kind === "png") {
    for (const [i, c] of pics.entries()) {
      download(c.toDataURL("image/png"), `${name}-${i + 1}.png`);
      await new Promise((r) => setTimeout(r, 400));
    }
  } else if (kind === "pdf") {
    const o = w > h ? "l" : "p";
    const pdf = new jspdf.jsPDF({ unit: "px", format: [w, h], orientation: o, hotfixes: ["px_scaling"], compress: true });
    pics.forEach((c, i) => {
      if (i) pdf.addPage([w, h], o);
      pdf.addImage(c.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, w, h);
    });
    pdf.save(name + ".pdf");
  } else {
    const sections = [];
    for (const c of pics) {
      const data = await (await new Promise((r) => c.toBlob(r))).arrayBuffer();
      const landscape = w > h;
      sections.push({
        properties: {
          page: {
            // docx swaps width and height itself when the orientation is landscape.
            size: { width: (landscape ? h : w) * 15, height: (landscape ? w : h) * 15, ...(landscape ? { orientation: "landscape" } : {}) },
            margin: { top: 0, bottom: 0, left: 0, right: 0, header: 0, footer: 0 },
          },
        },
        children: [new docx.Paragraph({ children: [new docx.ImageRun({ data, transformation: { width: w * 0.99, height: h * 0.99 } })] })],
      });
    }
    download(URL.createObjectURL(await docx.Packer.toBlob(new docx.Document({ sections }))), name + ".docx");
  }
}

function stepPreview() {
  doc.size ||= "A4";
  doc.orientation ||= "Portrait";
  return `
    <section class="panel print-bar">
      <div class="row">
        <label class="inline">Paper <select id="size">${Object.entries(SIZES).map(([k, v]) => `<option value="${k}" ${k === doc.size ? "selected" : ""}>${k} · ${v[2]}</option>`).join("")}</select></label>
        <label class="inline">Orientation <select id="ori">${["Portrait", "Landscape"].map((o) => `<option ${o === doc.orientation ? "selected" : ""}>${o}</option>`).join("")}</select></label>
        <span class="grow hint" id="pagecount"></span>
      </div>
      <div class="row">
        <button type="button" class="b alt" data-step="1">Back</button>
        <button type="button" class="b alt" id="save">Save</button>
        <span class="grow"></span>
        <button type="button" class="b" id="print">${icon("print")} Print</button>
        <button type="button" class="b" data-x="pdf">Download PDF</button>
        <button type="button" class="b alt" data-x="png">PNG</button>
        <button type="button" class="b alt" data-x="docx">DOCX</button>
      </div>
      <p id="note" role="status"></p>
    </section>
    <div class="preview-stage"><div id="pages"></div></div>`;
}

function bindPreview() {
  $("#size").onchange = (e) => ((doc.size = e.target.value), draw(), record());
  $("#ori").onchange = (e) => ((doc.orientation = e.target.value), draw(), record());
  draw();
  record(); // generating a document always records it in Saved documents
  const image = new Image();
  image.src = HEADER;
  image.onerror = () => ($("#note").textContent = "The header image (document-header.png) could not be loaded.");
  $("#print").onclick = async () => {
    await Promise.all($$("#pages img").map((i) => i.decode().catch(() => {})));
    window.print();
    record();
  };
  $("#save").onclick = async (e) => {
    e.target.disabled = true;
    await record();
    e.target.disabled = false;
  };
  $$("[data-x]").forEach(
    (b) =>
      (b.onclick = async () => {
        b.disabled = true;
        $("#note").textContent = "Preparing your download…";
        try {
          await exportAs(b.dataset.x);
          if (await record()) $("#note").textContent = "Downloaded and saved ✓";
        } catch (error) {
          console.error(error);
          if ($("#note")) $("#note").textContent = "Download failed: " + error.message;
        }
        fitPreview();
        b.disabled = false;
      }),
  );
}

// Keeps what has been typed when moving between steps.
function collect() {
  for (const form of [$("#docform"), $("#bodyform")]) if (form) Object.assign(doc, Object.fromEntries(new FormData(form)));
  if ($("#body")) doc.body = clean($("#body").innerHTML);
}

function go(next) {
  collect();
  if (next === 2 && !hasContent()) {
    step = 1;
    show();
    toast("Fill in at least one field or write some text before generating.", "warn");
    return;
  }
  step = next;
  show();
}

function show() {
  view.innerHTML = `
    ${head("Document Generator", esc(doc.type), '<button type="button" class="b alt" id="all">All documents</button>')}
    ${stepper()}
    ${[stepInfo, stepBody, stepPreview][step]()}`;
  $("#all").onclick = home;
  $$("[data-step]").forEach((b) => (b.onclick = () => go(+b.dataset.step)));
  if (step === 0) {
    $("#docform").oninput = collect;
    $("#docform").onsubmit = (e) => {
      e.preventDefault();
      go(1);
    };
  } else if (step === 1) {
    const body = $("#body");
    const count = () => {
      const words = body.innerText.trim().split(/\s+/).filter(Boolean).length;
      $("#count").textContent = `${words} word${words === 1 ? "" : "s"}`;
      doc.body = clean(body.innerHTML);
    };
    body.oninput = count;
    $("#bodyform").oninput = collect;
    $("#bodyform").onsubmit = (e) => e.preventDefault();
    count();
    $$("[data-c]").forEach((b) => {
      b.onmousedown = (e) => e.preventDefault();
      b.onclick = () => {
        body.focus();
        document.execCommand(b.dataset.c);
        count();
      };
    });
    body.onpaste = (e) => {
      e.preventDefault();
      document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
    };
    $("#starter").onclick = () => {
      if (body.innerText.trim() && !confirm("Replace the current text with the outline?")) return;
      body.innerHTML = STARTERS[doc.type] || "";
      count();
    };
  } else bindPreview();
  window.scrollTo(0, 0);
}

export const documents = {
  render: () => (doc ? show() : home()),
  refresh: (source) => source === "documents" && savedList(),
};
