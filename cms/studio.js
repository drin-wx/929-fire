import { getDatabase, ref, set, push, remove } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import { app } from "/js/firebase-init.js";
const db = getDatabase(app), $ = s => document.querySelector(s), view = $("#view");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const label = k => k.replace(/([A-Z])/g, " $1").replace(/^./, c => c.toUpperCase());
const opts = (list, v) => list.map(o => `<option ${o === v ? "selected" : ""}>${o}</option>`).join("");
const download = (url, name) => { const a = document.createElement("a"); a.href = url; a.download = name; a.click(); };

const FIELDS = "date title type toName toPosition toOrganization fromName fromPosition fromOrganization subject signatoryName signatoryPosition memberCallsign".split(" ");
const SIZES = { A4: [794, 1123], Letter: [816, 1056], Legal: [816, 1344] };
let doc = null, saved = {};
export function setDocs(d) { saved = d; if ($("#doclist")) list(); }
function list() {
  $("#doclist").innerHTML = Object.entries(saved).sort((a, b) => b[1].updatedAt - a[1].updatedAt).map(([id, d]) => `<p class="card"><b>${esc(d.title)}</b> · ${esc(d.type)} · ${esc(d.date)} <button class="b alt" data-o="${id}">Open</button><button class="b" data-r="${id}">Delete</button></p>`).join("") || "<p>No saved documents yet.</p>";
  view.querySelectorAll("[data-o]").forEach(b => b.onclick = () => { doc = { ...saved[b.dataset.o], id: b.dataset.o }; form(); });
  view.querySelectorAll("[data-r]").forEach(b => b.onclick = () => confirm("Delete this document?") && remove(ref(db, `hub/documents/${b.dataset.r}`)).catch(e => alert(e.message)));
}
export function documents() {
  view.innerHTML = `<h2>Official Document Generator</h2><p>Create official letters, certificates, memorandums, assignment orders, and other organizational documents.</p><button class="b" id="new">Create Document</button><div id="doclist"></div>`;
  $("#new").onclick = () => { doc = { id: push(ref(db, "hub/documents")).key, body: "" }; form(); };
  list();
}
function form() {
  view.innerHTML = `<h2>Step 1 – Input Details</h2><form class="card"><div class="grid">${FIELDS.map(k => `<label>${k.startsWith("to") ? "To: " : k.startsWith("from") ? "From: " : ""}${label(k)}${k === "type" ? `<select name="type">${opts(["Official Letter", "Certificate of Recognition", "Memorandum", "Assignment Order", "Other"], doc.type)}</select>` : `<input name="${k}" type="${k === "date" ? "date" : "text"}" value="${esc(doc[k])}" ${["date", "title"].includes(k) ? "required" : ""}>`}</label>`).join("")}</div>
  <p>Document Body</p><div id="tools">${[["bold", "B"], ["italic", "I"], ["underline", "U"], ["justifyLeft", "Left"], ["justifyCenter", "Center"], ["justifyRight", "Right"], ["justifyFull", "Justify"], ["insertUnorderedList", "• List"], ["insertOrderedList", "1. List"], ["indent", "Indent"], ["outdent", "Outdent"]].map(([c, t]) => `<button type="button" class="b alt" data-c="${c}">${t}</button>`).join("")}</div><div id="body" contenteditable="true">${doc.body}</div><button class="b">Next: Preview</button></form>`;
  view.querySelectorAll("[data-c]").forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = () => document.execCommand(b.dataset.c); });
  $("#body").onpaste = e => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); };
  view.querySelector("form").onsubmit = e => { e.preventDefault(); Object.assign(doc, Object.fromEntries(new FormData(e.target)), { body: $("#body").innerHTML }); preview(); };
}
const party = k => [doc[k + "Name"], doc[k + "Position"], doc[k + "Organization"]].filter(Boolean).map(esc).join("<br>");
function content() {
  const t = document.createElement("div");
  t.innerHTML = `<p>${esc(doc.date && new Date(doc.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }))}</p><h3 style="text-align:center">${esc(doc.title)}</h3>${party("to") ? `<p><b>To:</b><br>${party("to")}</p>` : ""}${party("from") ? `<p><b>From:</b><br>${party("from")}</p>` : ""}${doc.subject ? `<p><b>Subject: ${esc(doc.subject)}</b></p>` : ""}`;
  const body = document.createElement("div"); body.innerHTML = doc.body;
  let line;
  for (const n of [...body.childNodes]) {
    if (/^(DIV|P|UL|OL|BLOCKQUOTE)$/.test(n.nodeName)) { t.append(n); line = null; }
    else { if (!line) t.append(line = document.createElement("div")); line.append(n); }
  }
  t.insertAdjacentHTML("beforeend", `<p style="margin-top:56px"><b>${esc(doc.signatoryName)}</b><br>${esc(doc.signatoryPosition)}</p>${doc.memberCallsign ? `<p>Member Callsign: ${esc(doc.memberCallsign)}</p>` : ""}<p class="gen">Generated with 929 Hub.<br>This document is generated online.</p>`);
  return [...t.children];
}
function paginate(w, h) {
  const box = $("#pages"); box.innerHTML = "";
  let page;
  const add = header => {
    const p = document.createElement("div"); p.className = "page"; p.style.cssText = `width:${w}px;height:${h}px`;
    p.innerHTML = (header ? `<header><img src="/assets/img/logo-192.png" alt=""><div><b>929 Fire and Rescue Volunteer – Radio Communication Incorporated</b><br>Save Lives and Properties<br>SEC REG. NO. 2026050249789-03</div><img src="/assets/img/sec-145.svg" alt=""></header>` : "") + `<section></section>`;
    box.append(p); page = p.querySelector("section");
  };
  const fits = () => page.scrollHeight <= page.clientHeight;
  add(true);
  const place = node => {
    page.append(node);
    if (fits()) return;
    node.remove();
    const cuts = [], walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) for (const m of n.data.matchAll(/\s+/g)) cuts.push([n, m.index + m[0].length]);
    const part = (from, to) => {
      const r = document.createRange(); r.selectNodeContents(node);
      if (from) r.setStart(...from); if (to) r.setEnd(...to);
      const c = node.cloneNode(false); c.append(r.cloneContents()); return c;
    };
    let lo = 0, hi = cuts.length - 1, best = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1, c = part(null, cuts[mid]); page.append(c);
      if (fits()) { best = mid; lo = mid + 1; } else hi = mid - 1;
      c.remove();
    }
    if (best >= 0 && !node.classList.contains("gen")) { page.append(part(null, cuts[best])); add(); place(part(cuts[best])); }
    else if (page.childNodes.length) { add(); place(node); }
    else page.append(node);
  };
  content().forEach(place);
}
async function shots() {
  await document.fonts.ready;
  const out = [];
  for (const p of $("#pages").children) out.push(await html2canvas(p, { scale: 2, backgroundColor: "#fff" }));
  return out;
}
function preview() {
  view.innerHTML = `<h2>Step 2 – Live Preview</h2><div class="grid"><select id="size">${opts(Object.keys(SIZES), doc.size)}</select><select id="ori">${opts(["Portrait", "Landscape"], doc.orientation)}</select></div><button class="b alt" id="back">Back</button><button class="b" id="save">Save</button><button class="b" data-x="pdf">PDF</button><button class="b" data-x="png">PNG</button><button class="b" data-x="docx">DOCX</button><p id="note" role="status"></p><div class="scroll"><div id="pages"></div></div>`;
  const dims = () => { doc.size = $("#size").value; doc.orientation = $("#ori").value; const [a, b] = SIZES[doc.size]; return doc.orientation === "Portrait" ? [a, b] : [b, a]; };
  const draw = () => paginate(...dims());
  const save = () => { const { id, ...d } = doc; return set(ref(db, `hub/documents/${id}`), { ...d, updatedAt: Date.now() }); };
  $("#size").onchange = $("#ori").onchange = draw; $("#back").onclick = form; draw();
  view.querySelector("img").decode().catch(() => {}).then(draw);
  $("#save").onclick = async e => { e.target.disabled = true; try { await save(); $("#note").textContent = "Saved ✓"; } catch (x) { $("#note").textContent = x.message; } e.target.disabled = false; };
  view.querySelectorAll("[data-x]").forEach(b => b.onclick = async () => {
    b.disabled = true; $("#note").textContent = "Exporting…";
    try {
      await save();
      const [w, h] = dims(), pics = await shots(), name = doc.title.replace(/[^\w-]+/g, "_");
      if (b.dataset.x === "png") for (const [i, c] of pics.entries()) { download(c.toDataURL(), `${name}-${i + 1}.png`); await new Promise(r => setTimeout(r, 400)); }
      else if (b.dataset.x === "pdf") {
        const o = w > h ? "l" : "p", pdf = new jspdf.jsPDF({ unit: "px", format: [w, h], orientation: o, hotfixes: ["px_scaling"] });
        pics.forEach((c, i) => { if (i) pdf.addPage([w, h], o); pdf.addImage(c.toDataURL("image/jpeg", .95), "JPEG", 0, 0, w, h); });
        pdf.save(name + ".pdf");
      } else {
        const sections = [];
        for (const c of pics) {
          const data = await (await new Promise(r => c.toBlob(r))).arrayBuffer();
          sections.push({ properties: { page: { size: { width: w * 15, height: h * 15 }, margin: { top: 0, bottom: 0, left: 0, right: 0, header: 0, footer: 0 } } }, children: [new docx.Paragraph({ children: [new docx.ImageRun({ data, transformation: { width: w * .99, height: h * .99 } })] })] });
          if (w > h) Object.assign(sections.at(-1).properties.page.size, { width: h * 15, height: w * 15, orientation: "landscape" });
        }
        const url = URL.createObjectURL(await docx.Packer.toBlob(new docx.Document({ sections })));
        download(url, name + ".docx");
      }
      $("#note").textContent = "Saved and exported ✓";
    } catch (x) { $("#note").textContent = "Failed: " + x.message; }
    b.disabled = false;
  });
}

const photos = [], logo = new Image(); logo.src = "/assets/img/logo-192.png";
let cur = 0;
const TOOLS = { zoom: [10, 400, 100], panX: [-800, 800, 0], panY: [-700, 700, 0], rotate: [-180, 180, 0], brightness: [0, 200, 100], contrast: [0, 200, 100], saturation: [0, 200, 100], grayscale: [0, 100, 0], blur: [0, 20, 0], cropLeft: [0, 45, 0], cropRight: [0, 45, 0], cropTop: [0, 45, 0], cropBottom: [0, 45, 0], logoSize: [50, 600, 200], logoX: [0, 1536, 40], logoY: [0, 1229, 40] };
function paint(p, c) {
  const x = c.getContext("2d"), { img } = p, sx = img.width * p.cropLeft / 100, sy = img.height * p.cropTop / 100, sw = img.width - sx - img.width * p.cropRight / 100, sh = img.height - sy - img.height * p.cropBottom / 100;
  const k = Math.min(1536 / img.width, 1229 / img.height) * p.zoom / 100;
  x.clearRect(0, 0, 1536, 1229); x.save();
  x.translate(768 + +p.panX, 614.5 + +p.panY); x.rotate(p.rotate * Math.PI / 180);
  x.filter = `brightness(${p.brightness}%) contrast(${p.contrast}%) saturate(${p.saturation}%) grayscale(${p.grayscale}%) blur(${p.blur}px)`;
  x.drawImage(img, sx, sy, sw, sh, -sw * k / 2, -sh * k / 2, sw * k, sh * k); x.restore();
  if (p.logo) x.drawImage(logo, p.logo === "Left" ? +p.logoX : 1536 - p.logoSize - p.logoX, +p.logoY, +p.logoSize, p.logoSize * logo.height / logo.width);
}
export function photo() {
  const p = photos[cur];
  view.innerHTML = `<h2>Image Processing – Photo Editor</h2><p>Upload photos, crop, rotate, adjust colors, add organizational branding, and export high-resolution images.</p><input type="file" id="up" accept="image/*" multiple><div id="gal">${photos.map((q, i) => `<figure class="${i === cur ? "on" : ""}"><img src="${q.img.src}" data-i="${i}" alt="Photo ${i + 1}"><input type="checkbox" data-s="${i}" ${q.sel ? "checked" : ""} aria-label="Select photo ${i + 1}"></figure>`).join("")}</div>
  ${p ? `<canvas id="cv" width="1536" height="1229"></canvas><label>Logo<select data-t="logo">${["", "Left", "Right"].map(o => `<option value="${o}" ${p.logo === o ? "selected" : ""}>${o || "None"}</option>`).join("")}</select></label><div class="grid">${Object.entries(TOOLS).map(([k, [a, b]]) => `<label>${label(k)}<input type="range" data-t="${k}" min="${a}" max="${b}" value="${p[k]}"></label>`).join("")}</div>
  <div class="card"><b>Export</b><div class="grid"><select id="which"><option value="one">This photo only</option><option value="sel">Selected photos</option><option value="all">All photos</option></select><select id="fmt"><option>PNG</option><option>JPEG</option></select></div><button class="b" id="exp">Export</button></div>` : ""}`;
  $("#up").onchange = async e => {
    const files = [...e.target.files], room = 50 - photos.length;
    if (files.length > room) alert(`Up to 50 photos only. ${room} more can be added.`);
    for (const f of files.slice(0, room)) {
      const img = new Image(); img.src = URL.createObjectURL(f);
      try { await img.decode(); photos.push({ img, logo: "", ...Object.fromEntries(Object.entries(TOOLS).map(([k, v]) => [k, v[2]])) }); } catch { alert("Cannot open " + f.name); }
    }
    if ($("#up")) photo();
  };
  view.querySelectorAll("[data-i]").forEach(i => i.onclick = () => { cur = +i.dataset.i; photo(); });
  view.querySelectorAll("[data-s]").forEach(i => i.onchange = () => photos[i.dataset.s].sel = i.checked);
  if (!p) return;
  const cv = $("#cv"), draw = () => paint(p, cv); draw(); logo.decode().then(draw);
  view.querySelectorAll("[data-t]").forEach(i => i.oninput = () => { p[i.dataset.t] = i.value; draw(); });
  $("#exp").onclick = async () => {
    const which = $("#which").value, list = which === "all" ? photos : which === "one" ? [p] : photos.filter(q => q.sel);
    const fmt = $("#fmt").value;
    if (!list.length) return alert("Select at least one photo.");
    if (!confirm(`Export ${list.length} photo(s) as ${fmt}?`)) return;
    for (const q of list) {
      const c = Object.assign(document.createElement("canvas"), { width: 1536, height: 1229 }); paint(q, c);
      if (fmt === "JPEG") { const x = c.getContext("2d"); x.globalCompositeOperation = "destination-over"; x.fillStyle = "#fff"; x.fillRect(0, 0, 1536, 1229); }
      download(c.toDataURL("image/" + fmt.toLowerCase(), .95), `929-photo-${photos.indexOf(q) + 1}.${fmt === "PNG" ? "png" : "jpg"}`);
      await new Promise(r => setTimeout(r, 400));
    }
  };
}
