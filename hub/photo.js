// Photo Editor. Everything runs on this device; no photo is uploaded.
import { $, $$, view, esc, toast, download, head, icon } from "/hub/core.js";

const SIZES = {
  "1536x1229": "Standard 5:4 (1536 × 1229)",
  original: "Original photo size",
  "1080x1080": "Square (1080 × 1080)",
  "1080x1350": "Portrait post (1080 × 1350)",
  "1920x1080": "Landscape 16:9 (1920 × 1080)",
  "1080x1920": "Story 9:16 (1080 × 1920)",
};
const RATIOS = { Free: 0, "1:1": 1, "4:5": 4 / 5, "5:4": 5 / 4, "4:3": 4 / 3, "16:9": 16 / 9 };
const BASE = {
  size: "1536x1229", fit: "contain", zoom: 100, panX: 0, panY: 0, rotate: 0, flip: false,
  brightness: 100, contrast: 100, saturation: 100, grayscale: 0, blur: 0,
  cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0, margin: 0, marginColor: "#ffffff",
};
const SLIDERS = {
  zoom: ["Zoom %", 10, 400], panX: ["Move left / right %", -100, 100], panY: ["Move up / down %", -100, 100],
  rotate: ["Rotate °", -180, 180], brightness: ["Brightness", 0, 200], contrast: ["Contrast", 0, 200],
  saturation: ["Saturation", 0, 200], grayscale: ["Grayscale", 0, 100], blur: ["Standard blur (whole photo)", 0, 40],
  cropLeft: ["Crop left %", 0, 45], cropRight: ["Crop right %", 0, 45], cropTop: ["Crop top %", 0, 45],
  cropBottom: ["Crop bottom %", 0, 45], margin: ["Frame margin %", 0, 20],
};
const BLURS = { circle: "Circular blur", triangle: "Triangle blur", box: "Box blur" };
const FONTS = ["Montserrat", "Arial", "Georgia", "Times New Roman", "Courier New", "Impact", "Verdana"];

const photos = [];
let logo = null; // { img } – shared default for "Add 929 logo"
let cur = 0;
let selected = null; // id of the selected layer
let panel = "layers";
let counter = 0;

const unit = () => ++counter;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function loadImage(src) {
  const img = new Image();
  img.src = src;
  return img.decode().then(() => img);
}

/* ---------- rendering ---------- */
function crop(p) {
  const { width, height } = p.img;
  const x = (width * p.cropLeft) / 100;
  const y = (height * p.cropTop) / 100;
  return { x, y, w: Math.max(1, width - x - (width * p.cropRight) / 100), h: Math.max(1, height - y - (height * p.cropBottom) / 100) };
}

export function outputSize(p) {
  if (p.size !== "original") return p.size.split("x").map(Number);
  const c = crop(p);
  const k = Math.min(1, 6000 / Math.max(c.w, c.h));
  return [Math.round(c.w * k), Math.round(c.h * k)];
}

const canvasOf = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
const supportsFilter = typeof CanvasRenderingContext2D !== "undefined" && "filter" in CanvasRenderingContext2D.prototype;

// Blurred copy of a canvas. Uses the canvas filter where available, otherwise repeated down-scaling (Safari).
function blurred(source, radius) {
  const { width: w, height: h } = source;
  const out = canvasOf(w, h);
  const x = out.getContext("2d");
  if (supportsFilter) {
    x.drawImage(source, 0, 0); // keeps the edges opaque
    x.filter = `blur(${radius}px)`;
    x.drawImage(source, 0, 0);
    return out;
  }
  let small = source;
  const scale = Math.max(1, radius / 1.5);
  for (let f = 2; f < scale * 2; f *= 2) {
    const s = Math.min(f, scale);
    const next = canvasOf(Math.max(1, Math.round(w / s)), Math.max(1, Math.round(h / s)));
    next.getContext("2d").drawImage(small, 0, 0, next.width, next.height);
    small = next;
  }
  x.imageSmoothingQuality = "high";
  x.drawImage(small, 0, 0, w, h);
  return out;
}

function adjust(context, p, w, h) {
  const brightness = p.brightness / 100;
  const contrast = p.contrast / 100;
  const saturation = (p.saturation / 100) * (1 - p.grayscale / 100);
  if (brightness === 1 && contrast === 1 && saturation === 1) return;
  const image = context.getImageData(0, 0, w, h);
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

// Layer geometry in output pixels. x / y are the layer centre as a fraction of the canvas; size is a fraction of its width.
function geometry(layer, W, H, context) {
  const cx = layer.x * W;
  const cy = layer.y * H;
  if (layer.type === "logo") {
    const w = layer.size * W;
    return { cx, cy, w, h: (w * layer.img.height) / layer.img.width };
  }
  if (layer.type === "text") {
    const px = layer.size * W;
    context.font = font(layer, px);
    const lines = (layer.text || " ").split("\n");
    return { cx, cy, px, lines, w: Math.max(...lines.map((l) => context.measureText(l).width), px / 2), h: lines.length * px * 1.2 };
  }
  const w = layer.size * W;
  return { cx, cy, w, h: layer.shape === "box" ? w * layer.tall : w };
}
const font = (l, px) => `${l.italic ? "italic " : ""}${l.bold ? "800 " : "400 "}${px}px "${l.font}", sans-serif`;

export function paint(p, canvas, guides = false) {
  const [W, H] = outputSize(p);
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const x = canvas.getContext("2d");
  x.clearRect(0, 0, W, H);

  const margin = (p.margin / 100) * Math.min(W, H);
  const iw = W - margin * 2;
  const ih = H - margin * 2;
  if (margin) {
    x.fillStyle = p.marginColor;
    x.fillRect(0, 0, W, H);
  }

  const c = crop(p);
  const stage = canvasOf(Math.round(iw), Math.round(ih));
  const s = stage.getContext("2d");
  const fit = p.fit === "cover" ? Math.max(iw / c.w, ih / c.h) : Math.min(iw / c.w, ih / c.h);
  const k = (fit * p.zoom) / 100;
  s.translate(iw / 2 + (p.panX / 100) * iw, ih / 2 + (p.panY / 100) * ih);
  s.rotate((p.rotate * Math.PI) / 180);
  if (p.flip) s.scale(-1, 1);
  if (supportsFilter) s.filter = `brightness(${p.brightness}%) contrast(${p.contrast}%) saturate(${p.saturation}%) grayscale(${p.grayscale}%)`;
  s.imageSmoothingQuality = "high";
  s.drawImage(p.img, c.x, c.y, c.w, c.h, (-c.w * k) / 2, (-c.h * k) / 2, c.w * k, c.h * k);
  if (!supportsFilter) {
    s.setTransform(1, 0, 0, 1, 0, 0);
    adjust(s, p, stage.width, stage.height);
  }
  // Blur strength is relative to the output width, so the preview and the export look the same.
  const radius = (n) => (n * W) / 1536;
  x.save();
  x.beginPath();
  x.rect(margin, margin, iw, ih);
  x.clip();
  x.drawImage(+p.blur ? blurred(stage, radius(+p.blur)) : stage, margin, margin);
  x.restore();

  // Area blurs sit under logos and text.
  for (const layer of p.layers.filter((l) => l.type === "blur")) {
    const g = geometry(layer, W, H, x);
    const copy = blurred(canvas, radius(layer.strength));
    x.save();
    shape(x, layer, g);
    x.clip();
    x.drawImage(copy, 0, 0);
    x.restore();
  }
  for (const layer of p.layers.filter((l) => l.type !== "blur")) {
    const g = geometry(layer, W, H, x);
    x.save();
    x.translate(g.cx, g.cy);
    x.rotate(((layer.angle || 0) * Math.PI) / 180);
    x.globalAlpha = layer.opacity / 100;
    if (layer.type === "logo") x.drawImage(layer.img, -g.w / 2, -g.h / 2, g.w, g.h);
    else {
      x.font = font(layer, g.px);
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.lineJoin = "round";
      g.lines.forEach((line, i) => {
        const y = (i - (g.lines.length - 1) / 2) * g.px * 1.2;
        if (layer.outline) {
          x.lineWidth = g.px * 0.16;
          x.strokeStyle = layer.outlineColor;
          x.strokeText(line, 0, y);
        }
        x.fillStyle = layer.color;
        x.fillText(line, 0, y);
      });
    }
    x.restore();
  }

  const active = guides && p.layers.find((l) => l.id === selected);
  if (active) {
    const g = geometry(active, W, H, x);
    x.save();
    x.translate(g.cx, g.cy);
    x.rotate(((active.angle || 0) * Math.PI) / 180);
    x.lineWidth = Math.max(2, W / 500);
    x.setLineDash([W / 100, W / 150]);
    x.strokeStyle = "#fff";
    x.strokeRect(-g.w / 2, -g.h / 2, g.w, g.h);
    x.lineDashOffset = W / 100;
    x.strokeStyle = "#e11d2e";
    x.strokeRect(-g.w / 2, -g.h / 2, g.w, g.h);
    x.restore();
  }
}

function shape(x, layer, g) {
  x.beginPath();
  if (layer.shape === "circle") x.arc(g.cx, g.cy, g.w / 2, 0, Math.PI * 2);
  else if (layer.shape === "triangle") {
    x.moveTo(g.cx, g.cy - g.h / 2);
    x.lineTo(g.cx + g.w / 2, g.cy + g.h / 2);
    x.lineTo(g.cx - g.w / 2, g.cy + g.h / 2);
    x.closePath();
  } else x.rect(g.cx - g.w / 2, g.cy - g.h / 2, g.w, g.h);
}

/* ---------- layers ---------- */
const layerName = (l) => (l.type === "logo" ? "Logo / image" : l.type === "text" ? `Text: ${l.text.slice(0, 18)}` : BLURS[l.shape]);

function addLayer(data) {
  const layer = { id: unit(), x: 0.5, y: 0.5, angle: 0, opacity: 100, ...data };
  photos[cur].layers.push(layer);
  selected = layer.id;
  panel = "layers";
  photo.render();
}

const addLogo = (img) => addLayer({ type: "logo", img, size: 0.18, x: 0.12, y: 0.15 });
const addText = () =>
  addLayer({ type: "text", text: "Your text", size: 0.07, y: 0.85, color: "#ffffff", font: "Montserrat", bold: true, italic: false, outline: true, outlineColor: "#000000" });
const addBlur = (shapeName) => addLayer({ type: "blur", shape: shapeName, size: 0.25, tall: 0.7, strength: 24 });

function align(p, layer, where) {
  const canvas = $("#cv");
  const [W, H] = outputSize(p);
  const g = geometry(layer, W, H, canvas.getContext("2d"));
  const gap = (layer.gap ?? 3) / 100;
  const mx = (g.w / 2 + gap * W) / W;
  const my = (g.h / 2 + gap * W) / H;
  const [v, h] = where.split("-");
  layer.x = h === "left" ? mx : h === "right" ? 1 - mx : 0.5;
  layer.y = v === "top" ? my : v === "bottom" ? 1 - my : 0.5;
}

/* ---------- controls ---------- */
const range = (key, title, min, max, value, step = 1) =>
  `<label>${title} <output>${Math.round(value)}</output><input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;

function layerControls(l) {
  if (!l) return '<p class="hint">Add a logo, text or blur area, then drag it on the picture.</p>';
  const common = `
    <h4>Position</h4>
    <div class="align-grid">${["top-left", "top-center", "top-right", "middle-left", "middle-center", "middle-right", "bottom-left", "bottom-center", "bottom-right"].map((w) => `<button type="button" data-align="${w}" aria-label="Align ${w.replace("-", " ")}" title="${w.replace("-", " ")}"></button>`).join("")}</div>
    ${range("gap", "Edge margin %", 0, 15, l.gap ?? 3, 0.5)}
    ${range("x", "Horizontal %", 0, 100, l.x * 100)}
    ${range("y", "Vertical %", 0, 100, l.y * 100)}
    ${range("size", "Size %", 2, 100, l.size * 100)}
    ${l.type === "blur" ? "" : range("angle", "Rotate °", -180, 180, l.angle) + range("opacity", "Opacity %", 10, 100, l.opacity)}`;
  if (l.type === "logo") return `<label class="file b alt">Replace image<input type="file" accept="image/*" id="swap"></label>${common}`;
  if (l.type === "text")
    return `
      <label>Text<textarea data-k="text" rows="2" maxlength="300">${esc(l.text)}</textarea></label>
      <label>Font<select data-k="font">${FONTS.map((f) => `<option ${f === l.font ? "selected" : ""}>${f}</option>`).join("")}</select></label>
      <div class="row">
        <label class="inline">Color <input type="color" data-k="color" value="${l.color}"></label>
        <label class="inline">Outline <input type="color" data-k="outlineColor" value="${l.outlineColor}"></label>
      </div>
      <div class="row">${["bold", "italic", "outline"].map((k) => `<label class="inline"><input type="checkbox" data-k="${k}" ${l[k] ? "checked" : ""}> ${k[0].toUpperCase() + k.slice(1)}</label>`).join("")}</div>
      ${common}`;
  return `${range("strength", "Blur strength", 2, 80, l.strength)}${l.shape === "box" ? range("tall", "Box height %", 20, 200, l.tall * 100) : ""}${common}`;
}

function panelBody(p) {
  if (panel === "layers") {
    const layer = p.layers.find((l) => l.id === selected);
    return `
      <div class="add-row">
        <label class="file b">${icon("plus")} Upload logo / image<input type="file" accept="image/*" id="logo-up"></label>
        <button type="button" class="b alt" id="add-929">929 logo</button>
        <button type="button" class="b alt" id="add-text">${icon("text")} Text</button>
        ${Object.entries(BLURS).map(([k, t]) => `<button type="button" class="b alt" data-blur="${k}">${t}</button>`).join("")}
      </div>
      ${p.layers.length ? `<ul class="layers">${p.layers.map((l) => `<li class="${l.id === selected ? "on" : ""}"><button type="button" data-layer="${l.id}">${esc(layerName(l))}</button><button type="button" data-kill="${l.id}" aria-label="Remove ${esc(layerName(l))}">${icon("close")}</button></li>`).join("")}</ul>` : ""}
      ${layerControls(layer)}
      ${p.layers.length ? '<button type="button" class="b alt wide" id="to-all">Copy these layers to all photos</button>' : ""}`;
  }
  const slide = (k) => range(k, SLIDERS[k][0], SLIDERS[k][1], SLIDERS[k][2], p[k]);
  if (panel === "crop")
    return `
      <h4>Crop to a shape</h4><div class="row">${Object.keys(RATIOS).map((r) => `<button type="button" class="b alt" data-ratio="${r}">${r}</button>`).join("")}</div>
      ${["cropLeft", "cropRight", "cropTop", "cropBottom"].map(slide).join("")}
      <h4>Frame and margin</h4>${slide("margin")}<label class="inline">Margin color <input type="color" data-k="marginColor" value="${p.marginColor}"></label>`;
  if (panel === "position")
    return `
      <label>Picture size<select data-k="size">${Object.entries(SIZES).map(([k, t]) => `<option value="${k}" ${k === p.size ? "selected" : ""}>${t}</option>`).join("")}</select></label>
      <div class="row"><button type="button" class="b alt" data-do="contain">Fit whole photo</button><button type="button" class="b alt" data-do="cover">Fill frame</button><button type="button" class="b alt" data-do="center">Center</button><button type="button" class="b alt" data-do="turn">Rotate 90°</button><button type="button" class="b alt" data-do="flip">Flip</button></div>
      ${["zoom", "panX", "panY", "rotate"].map(slide).join("")}`;
  return ["brightness", "contrast", "saturation", "grayscale", "blur"].map(slide).join("");
}

function draw() {
  const p = photos[cur];
  const canvas = $("#cv");
  if (!p || !canvas) return;
  paint(p, canvas, true);
  $("#dims").textContent = `${canvas.width} × ${canvas.height} px`;
}

let frame = 0;
const redraw = () => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(draw);
};

function controls() {
  const p = photos[cur];
  const box = $("#panel");
  box.innerHTML = panelBody(p);
  $$("[data-k]", box).forEach((input) => {
    input[input.type === "range" || input.tagName === "TEXTAREA" || input.type === "color" ? "oninput" : "onchange"] = () => {
      const k = input.dataset.k;
      const layer = panel === "layers" && p.layers.find((l) => l.id === selected);
      const target = layer || p;
      let value = input.type === "checkbox" ? input.checked : input.type === "range" ? Number(input.value) : input.value;
      if (layer && ["x", "y", "size", "tall"].includes(k)) value /= 100;
      target[k] = value;
      const out = input.parentElement.querySelector("output");
      if (out) out.textContent = Math.round(input.value);
      redraw();
    };
  });
  $$("[data-layer]", box).forEach((b) => (b.onclick = () => ((selected = +b.dataset.layer), controls(), draw())));
  $$("[data-kill]", box).forEach(
    (b) =>
      (b.onclick = () => {
        p.layers = p.layers.filter((l) => l.id !== +b.dataset.kill);
        if (selected === +b.dataset.kill) selected = null;
        controls();
        draw();
      }),
  );
  $$("[data-blur]", box).forEach((b) => (b.onclick = () => addBlur(b.dataset.blur)));
  $$("[data-align]", box).forEach(
    (b) =>
      (b.onclick = () => {
        align(p, p.layers.find((l) => l.id === selected), b.dataset.align);
        controls();
        draw();
      }),
  );
  $$("[data-ratio]", box).forEach(
    (b) =>
      (b.onclick = () => {
        Object.assign(p, { cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0 });
        const ratio = RATIOS[b.dataset.ratio];
        if (ratio) {
          const actual = p.img.width / p.img.height;
          if (actual > ratio) p.cropLeft = p.cropRight = ((1 - ratio / actual) / 2) * 100;
          else p.cropTop = p.cropBottom = ((1 - actual / ratio) / 2) * 100;
          p.size = "original";
        }
        controls();
        draw();
      }),
  );
  $$("[data-do]", box).forEach(
    (b) =>
      (b.onclick = () => {
        const what = b.dataset.do;
        if (what === "contain" || what === "cover") Object.assign(p, { fit: what, zoom: 100, panX: 0, panY: 0 });
        else if (what === "center") Object.assign(p, { panX: 0, panY: 0 });
        else if (what === "turn") p.rotate = ((p.rotate + 90 + 180) % 360) - 180;
        else p.flip = !p.flip;
        controls();
        draw();
      }),
  );
  const file = async (input, apply) => {
    const chosen = input.files[0];
    if (!chosen) return;
    try {
      apply(await loadImage(URL.createObjectURL(chosen)));
    } catch {
      toast("Cannot open " + chosen.name, "error");
    }
  };
  $("#logo-up", box)?.addEventListener("change", (e) => file(e.target, addLogo));
  $("#swap", box)?.addEventListener("change", (e) =>
    file(e.target, (img) => {
      p.layers.find((l) => l.id === selected).img = img;
      draw();
      toast("Image replaced.");
    }),
  );
  $("#add-929", box)?.addEventListener("click", async () => {
    logo ||= await loadImage("/assets/img/logo-640.png");
    addLogo(logo);
  });
  $("#add-text", box)?.addEventListener("click", addText);
  $("#to-all", box)?.addEventListener("click", () => {
    photos.forEach((q) => q !== p && (q.layers = p.layers.map((l) => ({ ...l, id: unit() }))));
    toast("Layers copied to all photos.");
  });
}

/* ---------- dragging ---------- */
function bindCanvas(canvas) {
  let drag = null;
  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * canvas.width) / r.width, y: ((e.clientY - r.top) * canvas.height) / r.height };
  };
  canvas.onpointerdown = (e) => {
    const p = photos[cur];
    const at = point(e);
    const context = canvas.getContext("2d");
    // Topmost first: text and logos sit above blur areas.
    const ordered = [...p.layers.filter((l) => l.type === "blur"), ...p.layers.filter((l) => l.type !== "blur")].reverse();
    const hit = ordered.find((l) => {
      const g = geometry(l, canvas.width, canvas.height, context);
      const a = (-(l.angle || 0) * Math.PI) / 180;
      const dx = at.x - g.cx;
      const dy = at.y - g.cy;
      return (
        Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= Math.max(g.w / 2, 20) &&
        Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= Math.max(g.h / 2, 20)
      );
    });
    selected = hit ? hit.id : null;
    drag = hit ? { layer: hit, x: hit.x, y: hit.y, at } : { x: p.panX, y: p.panY, at };
    if (hit) panel = "layers";
    canvas.setPointerCapture(e.pointerId);
    tabs();
    controls();
    draw();
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    const p = photos[cur];
    const at = point(e);
    const dx = (at.x - drag.at.x) / canvas.width;
    const dy = (at.y - drag.at.y) / canvas.height;
    if (drag.layer) {
      drag.layer.x = clamp(drag.x + dx, 0, 1);
      drag.layer.y = clamp(drag.y + dy, 0, 1);
    } else {
      p.panX = clamp(drag.x + dx * 100, -100, 100);
      p.panY = clamp(drag.y + dy * 100, -100, 100);
    }
    redraw();
  };
  canvas.onpointerup = canvas.onpointercancel = () => {
    if (!drag) return;
    drag = null;
    controls();
  };
}

function tabs() {
  $$("[data-tab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === panel));
}

async function addFiles(files) {
  const room = 50 - photos.length;
  if (files.length > room) toast(`Up to 50 photos only. ${room} more can be added.`, "warn");
  for (const file of files.slice(0, room)) {
    try {
      const img = await loadImage(URL.createObjectURL(file));
      photos.push({ img, name: file.name.replace(/\.[^.]+$/, ""), ...BASE, layers: [] });
      cur = photos.length - 1;
    } catch {
      toast("Cannot open " + file.name, "error");
    }
  }
  selected = null;
  if ($("#up")) photo.render();
}

async function exportPhotos(button) {
  const which = $("#which").value;
  const list = which === "all" ? [...photos] : which === "one" ? [photos[cur]] : photos.filter((q) => q.sel);
  const format = $("#fmt").value;
  const quality = Number($("#quality").value) / 100;
  if (!list.length) return toast("Tick at least one photo.", "warn");
  button.disabled = true;
  try {
    await document.fonts.ready;
    for (const [i, q] of list.entries()) {
      button.textContent = `Exporting ${i + 1}/${list.length}…`;
      const canvas = canvasOf(1, 1);
      paint(q, canvas);
      let out = canvas;
      if (format === "jpeg") {
        out = canvasOf(canvas.width, canvas.height);
        const x = out.getContext("2d");
        x.fillStyle = "#fff";
        x.fillRect(0, 0, out.width, out.height);
        x.drawImage(canvas, 0, 0);
      }
      const blob = await new Promise((done) => out.toBlob(done, "image/" + format, quality));
      if (!blob) throw new Error("This picture is too large for this device.");
      const url = URL.createObjectURL(blob);
      download(url, `929-${q.name}-${photos.indexOf(q) + 1}.${format === "png" ? "png" : "jpg"}`);
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      await new Promise((r) => setTimeout(r, 350));
    }
    toast("Export finished.");
  } catch (error) {
    console.error(error);
    toast("Export failed. Try a smaller picture size.", "error");
  }
  button.disabled = false;
  button.textContent = "Export";
}

export const photo = {
  render() {
    cur = clamp(cur, 0, Math.max(photos.length - 1, 0));
    const p = photos[cur];
    view.innerHTML = `
      ${head("Photo Editor", "Your photos stay on this device")}
      <label class="drop ${p ? "slim" : ""}" id="drop">${icon("photo", "big")}<input type="file" id="up" accept="image/*" multiple>
        <b>${p ? "Add more photos" : "Drop photos here or tap to choose"}</b><small>Up to 50 photos</small></label>
      ${photos.length ? `<div id="gal">${photos.map((q, i) => `<figure class="${i === cur ? "on" : ""}"><img src="${q.img.src}" data-i="${i}" alt="Photo ${i + 1}" tabindex="0"><input type="checkbox" data-s="${i}" ${q.sel ? "checked" : ""} aria-label="Select photo ${i + 1}"></figure>`).join("")}</div>` : ""}
      ${
        p
          ? `<div class="editor">
          <div class="preview-col">
            <div class="canvas-wrap"><canvas id="cv" aria-label="Preview. Drag layers or the photo to move them."></canvas></div>
            <div class="row between"><span class="hint">Drag the photo or any layer. <b id="dims"></b></span>
              <span><button type="button" class="b alt" id="reset">Reset</button> <button type="button" class="b alt" id="drop-one">Remove photo</button></span></div>
          </div>
          <div class="controls">
            <section class="panel">
              <div class="tabs" role="tablist">${[["layers", "Overlays"], ["position", "Position"], ["crop", "Crop"], ["adjust", "Adjust"]].map(([k, t]) => `<button type="button" role="tab" data-tab="${k}">${t}</button>`).join("")}</div>
              <div id="panel"></div>
            </section>
            <section class="panel"><h3>Export</h3>
              <div class="grid">
                <label>Photos<select id="which"><option value="one">This photo only</option><option value="sel">Ticked photos</option><option value="all">All photos</option></select></label>
                <label>Format<select id="fmt"><option value="png">PNG</option><option value="jpeg">JPEG / JPG</option></select></label>
              </div>
              <label>JPEG quality <output id="qv">95</output><input type="range" id="quality" min="50" max="100" value="95"></label>
              <button type="button" class="b wide" id="exp">Export</button>
            </section>
          </div>
        </div>`
          : ""
      }`;

    $("#up").onchange = (e) => addFiles([...e.target.files]);
    const zone = $("#drop");
    zone.ondragover = (e) => (e.preventDefault(), zone.classList.add("over"));
    zone.ondragleave = () => zone.classList.remove("over");
    zone.ondrop = (e) => {
      e.preventDefault();
      zone.classList.remove("over");
      addFiles([...e.dataTransfer.files].filter((f) => f.type.startsWith("image/")));
    };
    $$("#gal [data-i]").forEach((i) => {
      i.onclick = () => ((cur = +i.dataset.i), (selected = null), photo.render());
      i.onkeydown = (e) => e.key === "Enter" && i.click();
    });
    $$("#gal [data-s]").forEach((i) => (i.onchange = () => (photos[i.dataset.s].sel = i.checked)));
    if (!p) return;

    bindCanvas($("#cv"));
    $$("[data-tab]").forEach((b) => (b.onclick = () => ((panel = b.dataset.tab), tabs(), controls())));
    tabs();
    controls();
    draw();
    document.fonts.ready.then(redraw);
    $("#reset").onclick = () => {
      Object.assign(p, BASE, { layers: [] });
      selected = null;
      photo.render();
    };
    $("#drop-one").onclick = () => {
      if (!confirm("Remove this photo from the editor?")) return;
      URL.revokeObjectURL(p.img.src);
      photos.splice(cur, 1);
      selected = null;
      photo.render();
    };
    $("#quality").oninput = (e) => ($("#qv").textContent = e.target.value);
    $("#exp").onclick = (e) => exportPhotos(e.currentTarget);
  },
};
