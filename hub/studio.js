import {
  state,
  db,
  ref,
  set,
  push,
  remove,
  $,
  view,
  esc,
  toast,
  fail,
  download,
  isAdmin,
  when,
} from "/hub/core.js";

const label = (k) => k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
const opts = (list, v) => list.map((o) => `<option ${o === v ? "selected" : ""}>${o}</option>`).join("");
const FIELDS =
  "date title type toName toPosition toOrganization fromName fromPosition fromOrganization subject signatoryName signatoryPosition memberCallsign".split(
    " ",
  );
const SIZES = { A4: [794, 1123], Letter: [816, 1056], Legal: [816, 1344] };
const TYPES = {
  "Official Letter": "Formal correspondence",
  "Certificate of Recognition": "Awards and appreciation",
  Memorandum: "Internal announcements",
  "Assignment Order": "Duty and task assignments",
  Other: "Any other official document",
};
const GROUPS = {
  Document: ["date", "title", "type", "subject"],
  To: ["toName", "toPosition", "toOrganization"],
  From: ["fromName", "fromPosition", "fromOrganization"],
  Signatory: ["signatoryName", "signatoryPosition", "memberCallsign"],
};
const SAFE = /^(P|DIV|BR|B|STRONG|I|EM|U|UL|OL|LI|BLOCKQUOTE|SPAN|FONT)$/;
let doc = null;
let search = "";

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

export function documentsChanged() {
  if ($("#doclist")) list();
}

function list() {
  const q = search.toLowerCase();
  const found = Object.entries(state.documents)
    .filter(([, d]) => `${d.title} ${d.type} ${d.subject} ${d.toName}`.toLowerCase().includes(q))
    .sort((a, b) => b[1].updatedAt - a[1].updatedAt);
  $("#doclist").innerHTML = found.length
    ? `<div class="doc-grid">${found
        .map(
          ([
            id,
            d,
          ]) => `<article class="doc-card"><span class="pill pill-grey">${esc(d.type)}</span><b>${esc(d.title)}</b>
            <small>${esc(d.date)} · saved ${esc(when(d.updatedAt))}</small>
            <div class="row"><button type="button" class="b alt" data-o="${esc(id)}">Open</button>${isAdmin() ? `<button type="button" class="b" data-r="${esc(id)}">Delete</button>` : ""}</div></article>`,
        )
        .join("")}</div>`
    : '<p class="empty">No saved documents yet.</p>';
  view.querySelectorAll("[data-o]").forEach(
    (b) =>
      (b.onclick = () => {
        doc = { ...state.documents[b.dataset.o], id: b.dataset.o };
        form();
      }),
  );
  view
    .querySelectorAll("[data-r]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          confirm("Delete this document?") &&
          remove(ref(db, `hub/documents/${b.dataset.r}`)).then(() => toast("Document deleted."), fail)),
    );
}

export function documents() {
  view.innerHTML = `
    <div class="page-head"><h1>Official Document Generator</h1><button type="button" class="b" id="new">Create Document</button></div>
    <p class="hint">Create official letters, certificates, memorandums, assignment orders, and other organizational documents.</p>
    <div class="type-grid">${Object.entries(TYPES)
      .map(
        ([type, note]) =>
          `<button type="button" data-type="${type}"><b>${type}</b><small>${note}</small></button>`,
      )
      .join("")}</div>
    <section class="panel">
      <div class="row between"><h3>Saved documents</h3><input id="df" type="search" placeholder="Search documents" aria-label="Search documents" value="${esc(search)}"></div>
      <div id="doclist"></div>
    </section>`;
  const create = (type) => {
    doc = { id: push(ref(db, "hub/documents")).key, body: "", type };
    form();
  };
  $("#new").onclick = () => create("Official Letter");
  view.querySelectorAll("[data-type]").forEach((b) => (b.onclick = () => create(b.dataset.type)));
  $("#df").oninput = (event) => {
    search = event.target.value;
    list();
  };
  list();
}

function field(k) {
  const name = label(k.replace(/^(to|from)(?=[A-Z])/, ""));
  const control =
    k === "type"
      ? `<select name="type">${opts(Object.keys(TYPES), doc.type)}</select>`
      : `<input name="${k}" type="${k === "date" ? "date" : "text"}" value="${esc(doc[k])}" ${["date", "title"].includes(k) ? "required" : ""}>`;
  return `<label>${name}${control}</label>`;
}

function form() {
  const tools = [
    ["bold", "B"],
    ["italic", "I"],
    ["underline", "U"],
    ["justifyLeft", "Left"],
    ["justifyCenter", "Center"],
    ["justifyRight", "Right"],
    ["justifyFull", "Justify"],
    ["insertUnorderedList", "• List"],
    ["insertOrderedList", "1. List"],
    ["indent", "Indent"],
    ["outdent", "Outdent"],
  ];
  view.innerHTML = `
    <div class="page-head"><h1>Step 1 – Input Details</h1><button type="button" class="b alt" id="list">All documents</button></div>
    <form id="docform">
      <div class="split">${Object.entries(GROUPS)
        .map(
          ([title, keys]) =>
            `<fieldset class="panel"><legend>${title}</legend><div class="grid">${keys.map(field).join("")}</div></fieldset>`,
        )
        .join("")}</div>
      <section class="panel">
        <h3>Document Body</h3>
        <div id="tools">${tools.map(([c, t]) => `<button type="button" data-c="${c}">${t}</button>`).join("")}</div>
        <div id="body" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Document body">${clean(doc.body)}</div>
      </section>
      <div class="row end"><button class="b">Next: Preview</button></div>
    </form>`;
  $("#list").onclick = documents;
  view.querySelectorAll("[data-c]").forEach((b) => {
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => document.execCommand(b.dataset.c);
  });
  $("#body").onpaste = (e) => {
    e.preventDefault();
    document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
  };
  $("#docform").onsubmit = (e) => {
    e.preventDefault();
    Object.assign(doc, Object.fromEntries(new FormData(e.target)), { body: clean($("#body").innerHTML) });
    preview();
  };
}

const party = (k) =>
  [doc[k + "Name"], doc[k + "Position"], doc[k + "Organization"]].filter(Boolean).map(esc).join("<br>");
function content() {
  const t = document.createElement("div");
  t.innerHTML = `<p>${esc(doc.date && new Date(doc.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }))}</p><h3 style="text-align:center">${esc(doc.title)}</h3>${party("to") ? `<p><b>To:</b><br>${party("to")}</p>` : ""}${party("from") ? `<p><b>From:</b><br>${party("from")}</p>` : ""}${doc.subject ? `<p><b>Subject: ${esc(doc.subject)}</b></p>` : ""}`;
  const body = document.createElement("div");
  body.innerHTML = clean(doc.body);
  let line;
  for (const n of [...body.childNodes]) {
    if (/^(DIV|P|UL|OL|BLOCKQUOTE)$/.test(n.nodeName)) {
      t.append(n);
      line = null;
    } else {
      if (!line) t.append((line = document.createElement("div")));
      line.append(n);
    }
  }
  t.insertAdjacentHTML(
    "beforeend",
    `<p style="margin-top:56px"><b>${esc(doc.signatoryName)}</b><br>${esc(doc.signatoryPosition)}</p>${doc.memberCallsign ? `<p>Member Callsign: ${esc(doc.memberCallsign)}</p>` : ""}<p class="gen">Generated with 929 Hub.<br>This document is generated online.</p>`,
  );
  return [...t.children];
}
function paginate(w, h) {
  const box = $("#pages");
  box.innerHTML = "";
  let page;
  const add = (header) => {
    const p = document.createElement("div");
    p.className = "page";
    p.style.cssText = `width:${w}px;height:${h}px`;
    p.innerHTML =
      (header
        ? `<header><img src="/assets/img/logo-192.png" alt=""><div><b>929 Fire and Rescue Volunteer – Radio Communication Incorporated</b><br>Save Lives and Properties<br>SEC REG. NO. 2026050249789-03</div><img src="/assets/img/sec-145.svg" alt=""></header>`
        : "") + `<section></section>`;
    box.append(p);
    page = p.querySelector("section");
  };
  const fits = () => page.scrollHeight <= page.clientHeight;
  add(true);
  const place = (node) => {
    page.append(node);
    if (fits()) return;
    node.remove();
    const cuts = [],
      walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());)
      for (const m of n.data.matchAll(/\s+/g)) cuts.push([n, m.index + m[0].length]);
    const part = (from, to) => {
      const r = document.createRange();
      r.selectNodeContents(node);
      if (from) r.setStart(...from);
      if (to) r.setEnd(...to);
      const c = node.cloneNode(false);
      c.append(r.cloneContents());
      return c;
    };
    let lo = 0,
      hi = cuts.length - 1,
      best = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1,
        c = part(null, cuts[mid]);
      page.append(c);
      if (fits()) {
        best = mid;
        lo = mid + 1;
      } else hi = mid - 1;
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
function fitPreview(width) {
  const pages = $("#pages");
  if (!pages) return;
  const stage = pages.parentElement;
  const style = getComputedStyle(stage);
  const room = stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  pages.style.zoom = width ? Math.min(1, room / width) : 1;
}

async function shots() {
  await document.fonts.ready;
  $("#pages").style.zoom = 1;
  const out = [];
  for (const p of $("#pages").children) out.push(await html2canvas(p, { scale: 2, backgroundColor: "#fff" }));
  return out;
}
function preview() {
  view.innerHTML = `
    <div class="page-head"><h1>Step 2 – Live Preview</h1><button type="button" class="b alt" id="back">Back</button></div>
    <section class="panel toolbar-panel">
      <div class="row">
        <label class="inline">Paper <select id="size">${opts(Object.keys(SIZES), doc.size || "A4")}</select></label>
        <label class="inline">Orientation <select id="ori">${opts(["Portrait", "Landscape"], doc.orientation || "Portrait")}</select></label>
        <span class="grow"></span>
        <button type="button" class="b" id="save">Save</button>
        <button type="button" class="b alt" data-x="pdf">PDF</button>
        <button type="button" class="b alt" data-x="png">PNG</button>
        <button type="button" class="b alt" data-x="docx">DOCX</button>
      </div>
      <p id="note" role="status"></p>
    </section>
    <div class="preview-stage scroll"><div id="pages"></div></div>`;
  const dims = () => {
    doc.size = $("#size").value;
    doc.orientation = $("#ori").value;
    const [a, b] = SIZES[doc.size];
    return doc.orientation === "Portrait" ? [a, b] : [b, a];
  };
  const draw = () => {
    const [width, height] = dims();
    fitPreview();
    paginate(width, height);
    fitPreview(width);
  };
  const refit = () => {
    if (!$("#pages")) return removeEventListener("resize", refit);
    fitPreview(dims()[0]);
  };
  addEventListener("resize", refit);
  const save = () => {
    const { id, ...d } = doc;
    return set(ref(db, `hub/documents/${id}`), { ...d, updatedAt: Date.now() });
  };
  $("#size").onchange = $("#ori").onchange = draw;
  $("#back").onclick = form;
  draw();
  view
    .querySelector("img")
    .decode()
    .catch(() => {})
    .then(draw);
  $("#save").onclick = async (e) => {
    e.target.disabled = true;
    try {
      await save();
      $("#note").textContent = "Saved ✓";
    } catch (x) {
      $("#note").textContent = x.message;
    }
    e.target.disabled = false;
  };
  view.querySelectorAll("[data-x]").forEach(
    (b) =>
      (b.onclick = async () => {
        b.disabled = true;
        $("#note").textContent = "Exporting…";
        try {
          await save();
          const [w, h] = dims(),
            pics = await shots(),
            name = doc.title.replace(/[^\w-]+/g, "_");
          if (b.dataset.x === "png")
            for (const [i, c] of pics.entries()) {
              download(c.toDataURL(), `${name}-${i + 1}.png`);
              await new Promise((r) => setTimeout(r, 400));
            }
          else if (b.dataset.x === "pdf") {
            const o = w > h ? "l" : "p",
              pdf = new jspdf.jsPDF({ unit: "px", format: [w, h], orientation: o, hotfixes: ["px_scaling"] });
            pics.forEach((c, i) => {
              if (i) pdf.addPage([w, h], o);
              pdf.addImage(c.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, w, h);
            });
            pdf.save(name + ".pdf");
          } else {
            const sections = [];
            for (const c of pics) {
              const data = await (await new Promise((r) => c.toBlob(r))).arrayBuffer();
              sections.push({
                properties: {
                  page: {
                    size: { width: w * 15, height: h * 15 },
                    margin: { top: 0, bottom: 0, left: 0, right: 0, header: 0, footer: 0 },
                  },
                },
                children: [
                  new docx.Paragraph({
                    children: [
                      new docx.ImageRun({ data, transformation: { width: w * 0.99, height: h * 0.99 } }),
                    ],
                  }),
                ],
              });
              if (w > h)
                Object.assign(sections.at(-1).properties.page.size, {
                  width: h * 15,
                  height: w * 15,
                  orientation: "landscape",
                });
            }
            const url = URL.createObjectURL(await docx.Packer.toBlob(new docx.Document({ sections })));
            download(url, name + ".docx");
          }
          $("#note").textContent = "Saved and exported ✓";
        } catch (x) {
          $("#note").textContent = "Failed: " + x.message;
        }
        fitPreview(dims()[0]);
        b.disabled = false;
      }),
  );
}

const photos = [];
const logo = new Image();
logo.src = "/assets/img/logo-192.png";
let cur = 0;
const W = 1536;
const H = 1229;
const POSITIONS = {
  None: null,
  "Upper Left": [0, 0],
  "Upper Right": [1, 0],
  Left: [0, 0.5],
  Right: [1, 0.5],
  "Bottom Left": [0, 1],
  "Bottom Right": [1, 1],
};
const TOOLS = {
  zoom: [10, 400, 100],
  panX: [-800, 800, 0],
  panY: [-700, 700, 0],
  rotate: [-180, 180, 0],
  brightness: [0, 200, 100],
  contrast: [0, 200, 100],
  saturation: [0, 200, 100],
  grayscale: [0, 100, 0],
  blur: [0, 20, 0],
  cropLeft: [0, 45, 0],
  cropRight: [0, 45, 0],
  cropTop: [0, 45, 0],
  cropBottom: [0, 45, 0],
  logoSize: [50, 600, 200],
  logoX: [0, 700, 40],
  logoY: [0, 600, 40],
};
const SECTIONS = {
  "Position and size": ["zoom", "panX", "panY", "rotate"],
  Adjust: ["brightness", "contrast", "saturation", "grayscale", "blur"],
  Crop: ["cropLeft", "cropRight", "cropTop", "cropBottom"],
  "Logo size and margins": ["logoSize", "logoX", "logoY"],
};
const NAMES = {
  logoX: "Logo side margin",
  logoY: "Logo top / bottom margin",
  panX: "Move left / right",
  panY: "Move up / down",
};
const defaults = () => Object.fromEntries(Object.entries(TOOLS).map(([k, v]) => [k, v[2]]));

function soften(context, amount) {
  const scale = 1 / (1 + amount / 2);
  const small = Object.assign(document.createElement("canvas"), {
    width: Math.max(1, Math.round(W * scale)),
    height: Math.max(1, Math.round(H * scale)),
  });
  small.getContext("2d").drawImage(context.canvas, 0, 0, small.width, small.height);
  context.clearRect(0, 0, W, H);
  context.imageSmoothingQuality = "high";
  context.drawImage(small, 0, 0, W, H);
}

function adjustPixels(context, p) {
  if (+p.blur) soften(context, +p.blur);
  const brightness = p.brightness / 100;
  const contrast = p.contrast / 100;
  const saturation = (p.saturation / 100) * (1 - p.grayscale / 100);
  if (brightness === 1 && contrast === 1 && saturation === 1) return;
  const image = context.getImageData(0, 0, W, H);
  const d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = (d[i] * brightness - 127.5) * contrast + 127.5;
    const g = (d[i + 1] * brightness - 127.5) * contrast + 127.5;
    const b = (d[i + 2] * brightness - 127.5) * contrast + 127.5;
    const grey = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    d[i] = grey + (r - grey) * saturation;
    d[i + 1] = grey + (g - grey) * saturation;
    d[i + 2] = grey + (b - grey) * saturation;
  }
  context.putImageData(image, 0, 0);
}

function paint(p, canvas) {
  const x = canvas.getContext("2d");
  const { img } = p;
  const sx = (img.width * p.cropLeft) / 100;
  const sy = (img.height * p.cropTop) / 100;
  const sw = img.width - sx - (img.width * p.cropRight) / 100;
  const sh = img.height - sy - (img.height * p.cropBottom) / 100;
  const k = (Math.min(W / img.width, H / img.height) * p.zoom) / 100;
  x.clearRect(0, 0, W, H);
  x.save();
  x.translate(W / 2 + +p.panX, H / 2 + +p.panY);
  x.rotate((p.rotate * Math.PI) / 180);
  const supportsFilter = "filter" in x;
  if (supportsFilter) {
    x.filter = `brightness(${p.brightness}%) contrast(${p.contrast}%) saturate(${p.saturation}%) grayscale(${p.grayscale}%) blur(${p.blur}px)`;
  }
  x.drawImage(img, sx, sy, sw, sh, (-sw * k) / 2, (-sh * k) / 2, sw * k, sh * k);
  x.restore();
  if (!supportsFilter) adjustPixels(x, p);
  const position = POSITIONS[p.logo];
  if (!position || !logo.width) return;
  const [fx, fy] = position;
  const w = +p.logoSize;
  const h = (w * logo.height) / logo.width;
  const left = fx === 0 ? +p.logoX : W - w - p.logoX;
  const top = fy === 0 ? +p.logoY : fy === 1 ? H - h - p.logoY : (H - h) / 2;
  x.drawImage(logo, left, top, w, h);
}

const slider = (p, k) =>
  `<label>${NAMES[k] || label(k)}<input type="range" data-t="${k}" min="${TOOLS[k][0]}" max="${TOOLS[k][1]}" value="${p[k]}"></label>`;

async function addFiles(files) {
  const room = 50 - photos.length;
  if (files.length > room) toast(`Up to 50 photos only. ${room} more can be added.`, "warn");
  const note = $("#upnote");
  for (const [i, file] of files.slice(0, room).entries()) {
    if (note) note.textContent = `Loading photo ${i + 1} of ${Math.min(files.length, room)}…`;
    const img = new Image();
    img.src = URL.createObjectURL(file);
    try {
      await img.decode();
      photos.push({ img, logo: "None", ...defaults() });
      cur = photos.length - 1;
    } catch {
      toast("Cannot open " + file.name, "error");
    }
  }
  if ($("#up")) photo();
}

export function photo() {
  cur = Math.min(cur, Math.max(photos.length - 1, 0));
  const p = photos[cur];
  view.innerHTML = `
    <div class="page-head"><h1>Photo Editor</h1><span class="hint">Photos stay on this device.</span></div>
    <label class="drop" id="drop"><input type="file" id="up" accept="image/*" multiple>
      <b>Drop photos here or choose files</b><small id="upnote">Up to 50 photos</small></label>
    <div id="gal">${photos
      .map(
        (
          q,
          i,
        ) => `<figure class="${i === cur ? "on" : ""}"><img src="${q.img.src}" data-i="${i}" alt="Photo ${i + 1}" tabindex="0">
          <input type="checkbox" data-s="${i}" ${q.sel ? "checked" : ""} aria-label="Select photo ${i + 1}"></figure>`,
      )
      .join("")}</div>
    ${
      p
        ? `<div class="editor">
            <div class="preview-col">
              <canvas id="cv" width="${W}" height="${H}" aria-label="Preview. Drag to move the photo."></canvas>
              <div class="row"><button type="button" class="b alt" id="reset">Reset photo</button><button type="button" class="b alt" id="drop-one">Remove photo</button></div>
              <section class="panel">
                <h3>Export</h3>
                <div class="row">
                  <select id="which" aria-label="Which photos"><option value="one">This photo only</option><option value="sel">Selected photos</option><option value="all">All photos</option></select>
                  <select id="fmt" aria-label="Format"><option>PNG</option><option>JPEG</option></select>
                  <button type="button" class="b" id="exp">Export</button>
                </div>
              </section>
            </div>
            <div class="controls">
              <section class="panel">
                <h3>Logo placement</h3>
                <div class="positions" role="radiogroup" aria-label="Logo placement">${Object.keys(POSITIONS)
                  .map(
                    (name) =>
                      `<button type="button" role="radio" data-pos="${name}" aria-checked="${p.logo === name}">${name}</button>`,
                  )
                  .join("")}</div>
                <button type="button" class="b alt" id="all-logo">Apply logo settings to all photos</button>
              </section>
              ${Object.entries(SECTIONS)
                .map(
                  ([title, keys], i) =>
                    `<details class="panel"${i === 0 || i === 3 ? " open" : ""}><summary>${title}</summary>${keys.map((k) => slider(p, k)).join("")}</details>`,
                )
                .join("")}
            </div>
          </div>`
        : ""
    }`;

  $("#up").onchange = (e) => addFiles([...e.target.files]);
  const zone = $("#drop");
  zone.ondragover = (e) => {
    e.preventDefault();
    zone.classList.add("over");
  };
  zone.ondragleave = () => zone.classList.remove("over");
  zone.ondrop = (e) => {
    e.preventDefault();
    zone.classList.remove("over");
    addFiles([...e.dataTransfer.files].filter((f) => f.type.startsWith("image/")));
  };
  view.querySelectorAll("[data-i]").forEach((i) => {
    i.onclick = () => {
      cur = +i.dataset.i;
      photo();
    };
    i.onkeydown = (e) => e.key === "Enter" && i.click();
  });
  view
    .querySelectorAll("[data-s]")
    .forEach((i) => (i.onchange = () => (photos[i.dataset.s].sel = i.checked)));
  if (!p) return;

  const canvas = $("#cv");
  const draw = () => paint(p, canvas);
  draw();
  logo.decode().then(draw, () => {});
  view.querySelectorAll("[data-t]").forEach(
    (i) =>
      (i.oninput = () => {
        p[i.dataset.t] = i.value;
        draw();
      }),
  );
  view.querySelectorAll("[data-pos]").forEach(
    (b) =>
      (b.onclick = () => {
        p.logo = b.dataset.pos;
        view.querySelectorAll("[data-pos]").forEach((x) => x.setAttribute("aria-checked", x === b));
        draw();
      }),
  );

  let drag = null;
  canvas.onpointerdown = (e) => {
    drag = { x: e.clientX, y: e.clientY, panX: +p.panX, panY: +p.panY };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    const ratio = W / canvas.getBoundingClientRect().width;
    const limit = (v, k) => Math.round(Math.min(TOOLS[k][1], Math.max(TOOLS[k][0], v)));
    p.panX = limit(drag.panX + (e.clientX - drag.x) * ratio, "panX");
    p.panY = limit(drag.panY + (e.clientY - drag.y) * ratio, "panY");
    $('[data-t="panX"]').value = p.panX;
    $('[data-t="panY"]').value = p.panY;
    draw();
  };
  canvas.onpointerup = () => (drag = null);

  $("#reset").onclick = () => {
    Object.assign(p, defaults(), { logo: "None" });
    photo();
  };
  $("#drop-one").onclick = () => {
    if (!confirm("Remove this photo from the editor?")) return;
    URL.revokeObjectURL(p.img.src);
    photos.splice(cur, 1);
    photo();
  };
  $("#all-logo").onclick = () => {
    photos.forEach((q) =>
      Object.assign(q, { logo: p.logo, logoSize: p.logoSize, logoX: p.logoX, logoY: p.logoY }),
    );
    toast("Logo settings applied to all photos.");
  };
  $("#exp").onclick = async () => {
    const which = $("#which").value;
    const list = which === "all" ? [...photos] : which === "one" ? [p] : photos.filter((q) => q.sel);
    const format = $("#fmt").value;
    if (!list.length) return toast("Select at least one photo.", "warn");
    if (!confirm(`Export ${list.length} photo(s) as ${format}?`)) return;
    const button = $("#exp");
    button.disabled = true;
    for (const [i, q] of list.entries()) {
      button.textContent = `Exporting ${i + 1}/${list.length}…`;
      const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
      paint(q, c);
      if (format === "JPEG") {
        const x = c.getContext("2d");
        x.globalCompositeOperation = "destination-over";
        x.fillStyle = "#fff";
        x.fillRect(0, 0, W, H);
      }
      download(
        c.toDataURL("image/" + format.toLowerCase(), 0.95),
        `929-photo-${photos.indexOf(q) + 1}.${format === "PNG" ? "png" : "jpg"}`,
      );
      await new Promise((r) => setTimeout(r, 400));
    }
    button.disabled = false;
    button.textContent = "Export";
    toast("Export finished.");
  };
}
