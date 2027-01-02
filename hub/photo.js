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
  zoom: ["Zoom %", 10, 400], panX: ["Move left / right %", -250, 250], panY: ["Move up / down %", -250, 250],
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
const PREVIEW = 1600; // longest side of the on-screen canvas; exports always use full size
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
  // Stay inside what phones can draw: 6000 px per side and about 16 megapixels in total.
  const k = Math.min(1, 6000 / Math.max(c.w, c.h), Math.sqrt(16e6 / (c.w * c.h)));
  return [Math.max(1, Math.round(c.w * k)), Math.max(1, Math.round(c.h * k))];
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

export function paint(p, canvas, guides = false, longest = 0) {
  const [OW, OH] = outputSize(p);
  const scale = longest ? Math.min(1, longest / Math.max(OW, OH)) : 1;
  const W = Math.max(1, Math.round(OW * scale));
  const H = Math.max(1, Math.round(OH * scale));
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
    // Resize handle (bottom-right corner).
    x.setLineDash([]);
    x.beginPath();
    x.arc(g.w / 2, g.h / 2, handleRadius(canvas), 0, Math.PI * 2);
    x.fillStyle = "#e11d2e";
    x.fill();
    x.strokeStyle = "#fff";
    x.stroke();
    x.restore();
  }
}

// Canvas pixels per screen pixel, so handles stay finger-sized at any zoom.
const pixelRatio = (canvas) => canvas.width / (canvas.getBoundingClientRect().width || canvas.width);
const handleRadius = (canvas) => 11 * pixelRatio(canvas);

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
const OVERLAYS = {
  logo929: ["929 Logo", "/assets/img/logo-640.png"],
  socmed: ["929 SocMed", "/assets/img/929-socmed.png"],
  sec: ["SEC Registration Logo", "/assets/img/sec-145.svg"],
};
const loaded = {};
const layerName = (l) => (l.type === "logo" ? l.name || "Custom logo" : l.type === "text" ? `Text: ${l.text.slice(0, 18)}` : BLURS[l.shape]);

// Used until assets/img/929-socmed.png is added to the website.
function socmedBadge() {
  const badge = canvasOf(1100, 180);
  const x = badge.getContext("2d");
  x.fillStyle = "#c9101f";
  x.beginPath();
  x.arc(90, 90, 90, Math.PI / 2, Math.PI * 1.5);
  x.arc(1010, 90, 90, Math.PI * 1.5, Math.PI / 2);
  x.fill();
  x.fillStyle = "#fff";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.font = '800 64px "Montserrat", sans-serif';
  x.fillText("facebook.com/929Volunteers", 550, 94, 1000);
  return badge;
}

async function overlayImage(key) {
  if (loaded[key]) return loaded[key];
  try {
    loaded[key] = await loadImage(OVERLAYS[key][1]);
  } catch (error) {
    if (key !== "socmed") throw error;
    await document.fonts.ready;
    loaded[key] = socmedBadge();
  }
  return loaded[key];
}

function addLayer(data) {
  const layer = { id: unit(), x: 0.5, y: 0.5, angle: 0, opacity: 100, ...data };
  photos[cur].layers.push(layer);
  selected = layer.id;
  panel = "layers";
  refreshEditor();
}

const addLogo = (img, name, place = {}) =>
  addLayer({ type: "logo", img, name, size: 0.2, x: 0.14, y: 0.16, ...place });
const addText = () =>
  addLayer({ type: "text", text: "Your text", size: 0.07, y: 0.85, color: "#ffffff", font: "Montserrat", bold: true, italic: false, outline: true, outlineColor: "#000000" });
const addBlur = (shapeName) => addLayer({ type: "blur", shape: shapeName, size: 0.25, tall: 0.7, strength: 24 });

function align(p, layer, where) {
  const canvas = $("#cv");
  const [W, H] = [canvas.width, canvas.height];
  const g = geometry(layer, W, H, canvas.getContext("2d"));
  const gap = (layer.gap ?? 3) / 100;
  const mx = (g.w / 2 + gap * W) / W;
  const my = (g.h / 2 + gap * W) / H;
  const [v, h] = where.split("-");
  layer.x = h === "left" ? mx : h === "right" ? 1 - mx : 0.5;
  layer.y = v === "top" ? my : v === "bottom" ? 1 - my : 0.5;
}

const current = () => photos[cur]?.layers.find((l) => l.id === selected);

/* ---------- controls ---------- */
const round = (v) => Math.round(v * 10) / 10;
const range = (key, title, min, max, value, step = 1) =>
  `<div class="slider"><span>${title}</span>
    <input type="number" inputmode="decimal" data-num="${key}" min="${min}" max="${max}" step="${step}" value="${round(value)}" aria-label="${title} value">
    <button type="button" data-step-key="${key}" data-by="${-step}" aria-label="Decrease ${title}">−</button>
    <input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${title}">
    <button type="button" data-step-key="${key}" data-by="${step}" aria-label="Increase ${title}">+</button></div>`;

const ALIGNMENTS = ["top-left", "top-center", "top-right", "middle-left", "middle-center", "middle-right", "bottom-left", "bottom-center", "bottom-right"];

function layerControls(l) {
  if (!l) return '<p class="hint">Add an overlay, then drag it on the picture. Use the corner handle, the mouse wheel or two fingers to resize it.</p>';
  const common = `
    <h4>Size and position</h4>
    ${range("size", "Size %", 2, 150, l.size * 100)}
    ${range("x", "Horizontal %", 0, 100, l.x * 100)}
    ${range("y", "Vertical %", 0, 100, l.y * 100)}
    <div class="align-row"><div class="align-grid">${ALIGNMENTS.map((w) => `<button type="button" data-align="${w}" aria-label="Align ${w.replace("-", " ")}" title="${w.replace("-", " ")}"></button>`).join("")}</div><p class="hint">Snap to a corner, edge or the centre.</p></div>
    ${range("gap", "Edge margin %", 0, 15, l.gap ?? 3, 0.5)}
    ${l.type === "blur" ? "" : range("angle", "Rotate °", -180, 180, l.angle) + range("opacity", "Opacity %", 10, 100, l.opacity)}`;
  if (l.type === "logo") return `<label class="file b alt wide">Replace image<input type="file" accept="image/*" id="swap"></label>${common}`;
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

let format = "png";
let scope = "one";
let quality = 95;

function panelBody(p) {
  if (panel === "layers") {
    return `
      <div class="add-row">
        ${Object.entries(OVERLAYS).map(([k, [title]]) => `<button type="button" class="b alt" data-overlay="${k}">${title}</button>`).join("")}
        <label class="file b">${icon("plus")} Custom Logo Upload<input type="file" accept="image/*" id="logo-up"></label>
      </div>
      <div class="add-row small">
        <button type="button" class="b alt" id="add-text">${icon("text")} Text</button>
        ${Object.entries(BLURS).map(([k, t]) => `<button type="button" class="b alt" data-blur="${k}">${t}</button>`).join("")}
      </div>
      ${p.layers.length ? `<ul class="layers">${p.layers.map((l) => `<li class="${l.id === selected ? "on" : ""}"><button type="button" data-layer="${l.id}">${esc(layerName(l))}</button><button type="button" data-kill="${l.id}" aria-label="Remove ${esc(layerName(l))}">${icon("close")}</button></li>`).join("")}</ul>` : ""}
      ${layerControls(current())}
      ${p.layers.length ? '<button type="button" class="b alt wide" id="to-all">Copy these overlays to all photos</button>' : ""}`;
  }
  const slide = (k) => range(k, SLIDERS[k][0], SLIDERS[k][1], SLIDERS[k][2], p[k]);
  if (panel === "crop")
    return `
      <p class="hint">Drag the box or its handles on the picture, choose a shape, or type exact percentages.</p>
      <div class="chips">${Object.keys(RATIOS).map((r) => `<button type="button" class="b alt" data-ratio="${r}">${r}</button>`).join("")}</div>
      ${["cropLeft", "cropRight", "cropTop", "cropBottom"].map(slide).join("")}
      <h4>Frame and margin</h4>${slide("margin")}<label class="inline">Margin color <input type="color" data-k="marginColor" value="${p.marginColor}"></label>`;
  if (panel === "position")
    return `
      <label>Picture size<select data-k="size">${Object.entries(SIZES).map(([k, t]) => `<option value="${k}" ${k === p.size ? "selected" : ""}>${t}</option>`).join("")}</select></label>
      <div class="chips"><button type="button" class="b alt" data-do="contain">Fit whole photo</button><button type="button" class="b alt" data-do="cover">Fill frame</button><button type="button" class="b alt" data-do="center">Center</button><button type="button" class="b alt" data-do="turn">Rotate 90°</button><button type="button" class="b alt" data-do="flip">Flip</button></div>
      ${["zoom", "panX", "panY", "rotate"].map(slide).join("")}`;
  if (panel === "adjust") return ["brightness", "contrast", "saturation", "grayscale", "blur"].map(slide).join("");
  return `
    <label>Photos<select id="which">${[["one", "This photo only"], ["sel", "Ticked photos"], ["all", "All photos"]].map(([v, t]) => `<option value="${v}" ${v === scope ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    <label>Format<select id="fmt">${[["png", "PNG"], ["jpeg", "JPEG / JPG"]].map(([v, t]) => `<option value="${v}" ${v === format ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    <label>JPEG quality <output id="qv">${quality}</output><input type="range" id="quality" min="50" max="100" value="${quality}"></label>
    <button type="button" class="b wide big" id="exp">Export</button>`;
}

/* ---------- drawing ---------- */
const cropping = () => panel === "crop";

// Crop view: the whole photo, with the kept area highlighted.
function paintCrop(p, canvas) {
  const k = Math.min(1, PREVIEW / Math.max(p.img.width, p.img.height));
  const W = Math.round(p.img.width * k);
  const H = Math.round(p.img.height * k);
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const x = canvas.getContext("2d");
  x.clearRect(0, 0, W, H);
  x.drawImage(p.img, 0, 0, W, H);
  const b = cropBox(p, W, H);
  x.fillStyle = "rgba(0,0,0,.62)";
  x.beginPath();
  x.rect(0, 0, W, H);
  x.rect(b.x, b.y, b.w, b.h);
  x.fill("evenodd");
  const unitPx = pixelRatio(canvas);
  x.strokeStyle = "#fff";
  x.lineWidth = 2 * unitPx;
  x.strokeRect(b.x, b.y, b.w, b.h);
  x.lineWidth = unitPx;
  x.globalAlpha = 0.5;
  for (const t of [1 / 3, 2 / 3]) {
    x.beginPath();
    x.moveTo(b.x + b.w * t, b.y);
    x.lineTo(b.x + b.w * t, b.y + b.h);
    x.moveTo(b.x, b.y + b.h * t);
    x.lineTo(b.x + b.w, b.y + b.h * t);
    x.stroke();
  }
  x.globalAlpha = 1;
  x.fillStyle = "#e11d2e";
  for (const hx of [b.x, b.x + b.w / 2, b.x + b.w])
    for (const hy of [b.y, b.y + b.h / 2, b.y + b.h]) {
      if (hx === b.x + b.w / 2 && hy === b.y + b.h / 2) continue;
      x.beginPath();
      x.arc(hx, hy, 8 * unitPx, 0, Math.PI * 2);
      x.fill();
      x.stroke();
    }
}
const cropBox = (p, W, H) => ({
  x: (p.cropLeft / 100) * W,
  y: (p.cropTop / 100) * H,
  w: W * (1 - (p.cropLeft + p.cropRight) / 100),
  h: H * (1 - (p.cropTop + p.cropBottom) / 100),
});

function draw() {
  const p = photos[cur];
  const canvas = $("#cv");
  if (!p || !canvas) return;
  if (cropping()) paintCrop(p, canvas);
  else paint(p, canvas, true, PREVIEW);
  const [w, h] = outputSize(p);
  $("#dims").textContent = `${w} × ${h} px`;
  $("#zoomlabel").textContent = current() && !cropping() ? `${Math.round(current().size * 100)}%` : `${Math.round(p.zoom)}%`;
}

let frame = 0;
const redraw = () => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(draw);
};

const limits = (key) => (key === "size" ? [2, 150] : SLIDERS[key] ? SLIDERS[key].slice(1) : null);

// Writes one control's value into the photo or the selected overlay.
function apply(key, value) {
  const layer = panel === "layers" && current();
  const target = layer || photos[cur];
  target[key] = layer && ["x", "y", "size", "tall"].includes(key) ? value / 100 : value;
  redraw();
}

function controls() {
  const p = photos[cur];
  const box = $("#panel");
  if (!p || !box) return;
  const scroll = box.scrollTop;
  box.innerHTML = panelBody(p);
  box.scrollTop = scroll;

  $$("[data-k]", box).forEach((input) => {
    const live = input.type === "range" || input.tagName === "TEXTAREA" || input.type === "color";
    input[live ? "oninput" : "onchange"] = () => {
      const value = input.type === "checkbox" ? input.checked : input.type === "range" ? Number(input.value) : input.value;
      apply(input.dataset.k, value);
      const number = $(`[data-num="${input.dataset.k}"]`, box);
      if (number) number.value = round(value);
    };
  });
  const setNumber = (key, value) => {
    const slider = $(`input[type=range][data-k="${key}"]`, box);
    const v = clamp(value, +slider.min, +slider.max);
    slider.value = v;
    $(`[data-num="${key}"]`, box).value = round(v);
    apply(key, v);
  };
  $$("[data-num]", box).forEach(
    (input) =>
      (input.onchange = () => {
        if (input.value !== "" && Number.isFinite(+input.value)) setNumber(input.dataset.num, +input.value);
        else input.value = round($(`input[type=range][data-k="${input.dataset.num}"]`, box).value);
      }),
  );
  $$("[data-step-key]", box).forEach(
    (b) => (b.onclick = () => setNumber(b.dataset.stepKey, +$(`[data-num="${b.dataset.stepKey}"]`, box).value + +b.dataset.by)),
  );

  $$("[data-layer]", box).forEach((b) => (b.onclick = () => ((selected = +b.dataset.layer), controls(), draw())));
  $$("[data-kill]", box).forEach((b) => (b.onclick = () => removeLayer(+b.dataset.kill)));
  $$("[data-blur]", box).forEach((b) => (b.onclick = () => addBlur(b.dataset.blur)));
  $$("[data-overlay]", box).forEach(
    (b) =>
      (b.onclick = async () => {
        const key = b.dataset.overlay;
        b.disabled = true;
        try {
          const img = await overlayImage(key);
          addLogo(img, OVERLAYS[key][0], key === "socmed" ? { size: 0.4, x: 0.5, y: 0.92 } : key === "sec" ? { x: 0.86, y: 0.16 } : {});
        } catch {
          toast(`The ${OVERLAYS[key][0]} image could not be loaded.`, "error");
          b.disabled = false;
        }
      }),
  );
  $$("[data-align]", box).forEach(
    (b) =>
      (b.onclick = () => {
        align(p, current(), b.dataset.align);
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
        }
        p.size = "original";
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
  const file = async (input, use) => {
    const chosen = input.files[0];
    if (!chosen) return;
    try {
      use(await loadImage(URL.createObjectURL(chosen)));
    } catch {
      toast("Cannot open " + chosen.name, "error");
    }
  };
  $("#logo-up", box)?.addEventListener("change", (e) => file(e.target, (img) => addLogo(img, "Custom logo")));
  $("#swap", box)?.addEventListener("change", (e) =>
    file(e.target, (img) => {
      Object.assign(current(), { img, name: "Custom logo" });
      controls();
      draw();
      toast("Image replaced.");
    }),
  );
  $("#add-text", box)?.addEventListener("click", addText);
  $("#to-all", box)?.addEventListener("click", () => {
    photos.forEach((q) => q !== p && (q.layers = p.layers.map((l) => ({ ...l, id: unit() }))));
    toast("Overlays copied to all photos.");
  });
  $("#which", box)?.addEventListener("change", (e) => (scope = e.target.value));
  $("#fmt", box)?.addEventListener("change", (e) => (format = e.target.value));
  $("#quality", box)?.addEventListener("input", (e) => ($("#qv", box).textContent = quality = Number(e.target.value)));
  $("#exp", box)?.addEventListener("click", (e) => exportPhotos(e.currentTarget));
}

function removeLayer(id) {
  const p = photos[cur];
  p.layers = p.layers.filter((l) => l.id !== id);
  if (selected === id) selected = null;
  controls();
  draw();
}

// Updates the panel and canvas without rebuilding the whole page.
function refreshEditor() {
  tabs();
  controls();
  draw();
}

/* ---------- direct manipulation: mouse, touch and pen ---------- */
const within = (layer, at, canvas, pad = 0) => {
  const g = geometry(layer, canvas.width, canvas.height, canvas.getContext("2d"));
  const a = (-(layer.angle || 0) * Math.PI) / 180;
  const dx = at.x - g.cx;
  const dy = at.y - g.cy;
  const min = 22 * pixelRatio(canvas); // small overlays stay easy to grab
  return (
    Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= Math.max(g.w / 2, min) + pad &&
    Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= Math.max(g.h / 2, min) + pad
  );
};
// Topmost first: text and logos sit above blur areas.
const hitLayer = (at, canvas) =>
  [...photos[cur].layers.filter((l) => l.type === "blur"), ...photos[cur].layers.filter((l) => l.type !== "blur")]
    .reverse()
    .find((l) => within(l, at, canvas));

const onHandle = (layer, at, canvas) => {
  const g = geometry(layer, canvas.width, canvas.height, canvas.getContext("2d"));
  const a = ((layer.angle || 0) * Math.PI) / 180;
  const hx = g.cx + (g.w / 2) * Math.cos(a) - (g.h / 2) * Math.sin(a);
  const hy = g.cy + (g.w / 2) * Math.sin(a) + (g.h / 2) * Math.cos(a);
  return Math.hypot(at.x - hx, at.y - hy) <= 24 * pixelRatio(canvas);
};

// Zooms the photo while keeping the picture under `at` in place.
function zoomPhoto(p, canvas, zoom, at, from = { zoom: p.zoom, panX: p.panX, panY: p.panY }, anchor = at) {
  const margin = (p.margin / 100) * Math.min(canvas.width, canvas.height);
  const iw = canvas.width - margin * 2;
  const ih = canvas.height - margin * 2;
  p.zoom = clamp(zoom, SLIDERS.zoom[1], SLIDERS.zoom[2]);
  const f = p.zoom / from.zoom;
  const cx = margin + iw / 2 + (from.panX / 100) * iw;
  const cy = margin + ih / 2 + (from.panY / 100) * ih;
  p.panX = clamp(((at.x + (cx - anchor.x) * f - margin - iw / 2) / iw) * 100, SLIDERS.panX[1], SLIDERS.panX[2]);
  p.panY = clamp(((at.y + (cy - anchor.y) * f - margin - ih / 2) / ih) * 100, SLIDERS.panY[1], SLIDERS.panY[2]);
}

function dragCrop(p, canvas, start, at) {
  const dx = ((at.x - start.at.x) / canvas.width) * 100;
  const dy = ((at.y - start.at.y) / canvas.height) * 100;
  const c = start.crop;
  const MAX = SLIDERS.cropLeft[2];
  if (start.edge === "move") {
    const mx = clamp(dx, Math.max(-c.cropLeft, c.cropRight - MAX), Math.min(c.cropRight, MAX - c.cropLeft));
    const my = clamp(dy, Math.max(-c.cropTop, c.cropBottom - MAX), Math.min(c.cropBottom, MAX - c.cropTop));
    Object.assign(p, { cropLeft: c.cropLeft + mx, cropRight: c.cropRight - mx, cropTop: c.cropTop + my, cropBottom: c.cropBottom - my });
  } else {
    if (start.edge.includes("l")) p.cropLeft = clamp(c.cropLeft + dx, 0, MAX);
    if (start.edge.includes("r")) p.cropRight = clamp(c.cropRight - dx, 0, MAX);
    if (start.edge.includes("t")) p.cropTop = clamp(c.cropTop + dy, 0, MAX);
    if (start.edge.includes("b")) p.cropBottom = clamp(c.cropBottom - dy, 0, MAX);
  }
  p.size = "original"; // the result is exactly what is inside the box
}

function cropEdge(p, canvas, at) {
  const b = cropBox(p, canvas.width, canvas.height);
  const reach = 26 * pixelRatio(canvas);
  if (at.x < b.x - reach || at.x > b.x + b.w + reach || at.y < b.y - reach || at.y > b.y + b.h + reach) return null;
  const dl = Math.abs(at.x - b.x), dr = Math.abs(at.x - b.x - b.w);
  const dt = Math.abs(at.y - b.y), db = Math.abs(at.y - b.y - b.h);
  const edge = (Math.min(dt, db) <= reach ? (dt < db ? "t" : "b") : "") + (Math.min(dl, dr) <= reach ? (dl < dr ? "l" : "r") : "");
  return edge || "move";
}

function bindCanvas(canvas) {
  const pointers = new Map();
  let gesture = null;
  let changed = false;

  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * canvas.width) / r.width, y: ((e.clientY - r.top) * canvas.height) / r.height };
  };
  const snapshot = (layer) => ({ x: layer.x, y: layer.y, size: layer.size, angle: layer.angle || 0 });
  const photoState = (p) => ({ zoom: p.zoom, panX: p.panX, panY: p.panY });
  const pair = () => {
    const [a, b] = [...pointers.values()];
    return {
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      dist: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
      turn: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
      a,
      b,
    };
  };

  function startPinch() {
    if (cropping()) return (gesture = null);
    const p = photos[cur];
    const two = pair();
    const active = current();
    const layer =
      hitLayer(two.a, canvas) || hitLayer(two.b, canvas) ||
      (active && within(active, two.mid, canvas, 60 * pixelRatio(canvas)) ? active : null);
    if (layer) selected = layer.id;
    gesture = { type: "pinch", layer, from: layer ? snapshot(layer) : photoState(p), ...two };
  }

  function startDrag(at) {
    const p = photos[cur];
    if (cropping()) {
      const edge = cropEdge(p, canvas, at);
      gesture = edge && { type: "crop", edge, at, crop: { cropLeft: p.cropLeft, cropRight: p.cropRight, cropTop: p.cropTop, cropBottom: p.cropBottom } };
      return;
    }
    const active = current();
    if (active && onHandle(active, at, canvas)) {
      const g = geometry(active, canvas.width, canvas.height, canvas.getContext("2d"));
      gesture = { type: "resize", layer: active, size: active.size, dist: Math.max(1, Math.hypot(at.x - g.cx, at.y - g.cy)), cx: g.cx, cy: g.cy, at };
      return;
    }
    const hit = hitLayer(at, canvas);
    if (hit) {
      selected = hit.id;
      panel = "layers";
    }
    gesture = { type: hit ? "layer" : "photo", layer: hit, from: hit ? snapshot(hit) : photoState(p), at };
  }

  canvas.onpointerdown = (e) => {
    if (e.button > 0 || pointers.size >= 2) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, point(e));
    if (pointers.size === 2) startPinch();
    else {
      changed = false;
      startDrag(point(e));
    }
    draw();
  };

  canvas.onpointermove = (e) => {
    const at = point(e);
    if (!pointers.has(e.pointerId)) {
      // Cursor feedback for mouse users.
      if (cropping()) canvas.style.cursor = { t: "ns-resize", b: "ns-resize", l: "ew-resize", r: "ew-resize", tl: "nwse-resize", br: "nwse-resize", tr: "nesw-resize", bl: "nesw-resize", move: "move" }[cropEdge(photos[cur], canvas, at)] || "default";
      else canvas.style.cursor = current() && onHandle(current(), at, canvas) ? "nwse-resize" : hitLayer(at, canvas) ? "move" : "grab";
      return;
    }
    pointers.set(e.pointerId, at);
    if (!gesture) return;
    const p = photos[cur];
    const g = gesture;
    if (g.at && Math.hypot(at.x - g.at.x, at.y - g.at.y) < 4 * pixelRatio(canvas) && !changed) return; // a tap, not a drag
    changed = true;
    if (g.type === "pinch") {
      if (pointers.size < 2) return;
      const now = pair();
      const factor = now.dist / g.dist;
      if (g.layer) {
        let turn = now.turn - g.turn;
        turn = ((turn + 540) % 360) - 180;
        g.layer.size = clamp(g.from.size * factor, 0.02, 1.5);
        g.layer.x = clamp(g.from.x + (now.mid.x - g.mid.x) / canvas.width, 0, 1);
        g.layer.y = clamp(g.from.y + (now.mid.y - g.mid.y) / canvas.height, 0, 1);
        if (g.layer.type !== "blur" && Math.abs(turn) > 8)
          g.layer.angle = Math.round((((g.from.angle + turn + 540) % 360) - 180));
      } else zoomPhoto(p, canvas, g.from.zoom * factor, now.mid, g.from, g.mid);
    } else if (g.type === "resize") {
      g.layer.size = clamp((g.size * Math.hypot(at.x - g.cx, at.y - g.cy)) / g.dist, 0.02, 1.5);
    } else if (g.type === "crop") {
      dragCrop(p, canvas, g, at);
    } else if (g.type === "layer") {
      g.layer.x = clamp(g.from.x + (at.x - g.at.x) / canvas.width, 0, 1);
      g.layer.y = clamp(g.from.y + (at.y - g.at.y) / canvas.height, 0, 1);
    } else {
      const margin = (p.margin / 100) * Math.min(canvas.width, canvas.height);
      p.panX = clamp(g.from.panX + ((at.x - g.at.x) / (canvas.width - margin * 2)) * 100, SLIDERS.panX[1], SLIDERS.panX[2]);
      p.panY = clamp(g.from.panY + ((at.y - g.at.y) / (canvas.height - margin * 2)) * 100, SLIDERS.panY[1], SLIDERS.panY[2]);
    }
    redraw();
  };

  canvas.onpointerup = canvas.onpointercancel = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size === 1) {
      // One finger stays down after a pinch: carry on moving the same thing without a jump.
      const at = [...pointers.values()][0];
      const layer = gesture?.layer;
      gesture = cropping() ? null : { type: layer ? "layer" : "photo", layer, from: layer ? snapshot(layer) : photoState(photos[cur]), at };
      return;
    }
    // A tap on empty space clears the selection.
    if (!changed && gesture?.type === "photo") selected = null;
    gesture = null;
    controls();
    draw();
  };

  // Mouse wheel / trackpad: resizes the overlay under the pointer, otherwise zooms the photo.
  let settle = 0;
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (cropping()) return;
      e.preventDefault();
      const at = point(e);
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 16 : 1) * 0.0015);
      const layer = hitLayer(at, canvas);
      if (layer) {
        selected = layer.id;
        layer.size = clamp(layer.size * factor, 0.02, 1.5);
      } else zoomPhoto(photos[cur], canvas, photos[cur].zoom * factor, at);
      redraw();
      clearTimeout(settle);
      settle = setTimeout(controls, 200);
    },
    { passive: false },
  );

  canvas.onkeydown = (e) => {
    const layer = current();
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (move) {
      if (layer) {
        layer.x = clamp(layer.x + move[0] * 0.01, 0, 1);
        layer.y = clamp(layer.y + move[1] * 0.01, 0, 1);
      } else {
        photos[cur].panX += move[0];
        photos[cur].panY += move[1];
      }
    } else if (e.key === "+" || e.key === "=" || e.key === "-") nudgeZoom(e.key === "-" ? 1 / 1.1 : 1.1);
    else if ((e.key === "Delete" || e.key === "Backspace") && layer) removeLayer(layer.id);
    else return;
    e.preventDefault();
    controls();
    draw();
  };
}

// The − and + buttons act on the selected overlay, or on the photo when nothing is selected.
function nudgeZoom(factor) {
  const p = photos[cur];
  const canvas = $("#cv");
  const layer = current();
  if (layer) layer.size = clamp(layer.size * factor, 0.02, 1.5);
  else zoomPhoto(p, canvas, p.zoom * factor, { x: canvas.width / 2, y: canvas.height / 2 });
  controls();
  draw();
}

function tabs() {
  $$("[data-tab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === panel));
  $(".editor")?.classList.toggle("cropping", cropping());
}

async function addFiles(files) {
  const room = 50 - photos.length;
  if (files.length > room) toast(`Up to 50 photos only. ${room} more can be added.`, "warn");
  let added = 0;
  for (const file of files.slice(0, room)) {
    try {
      const img = await loadImage(URL.createObjectURL(file));
      photos.push({ img, name: file.name.replace(/\.[^.]+$/, ""), ...BASE, layers: [] });
      cur = photos.length - 1;
      added++;
    } catch {
      toast("Cannot open " + file.name, "error");
    }
  }
  selected = null;
  if (!$("#up")) return;
  photo.render();
  // Bring the canvas and its tools into view together.
  if (added) $(".editor").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function exportPhotos(button) {
  const list = scope === "all" ? [...photos] : scope === "one" ? [photos[cur]] : photos.filter((q) => q.sel);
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
      const blob = await new Promise((done) => out.toBlob(done, "image/" + format, quality / 100));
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

const TABS = [["layers", "Overlays"], ["position", "Position"], ["crop", "Crop"], ["adjust", "Adjust"], ["export", "Export"]];

export const photo = {
  render() {
    cur = clamp(cur, 0, Math.max(photos.length - 1, 0));
    const p = photos[cur];
    view.innerHTML = `
      ${head("Photo Editor", "Photo Canvas Editor · your photos stay on this device")}
      <label class="drop ${p ? "slim" : ""}" id="drop">${icon("photo", "big")}<input type="file" id="up" accept="image/*" multiple>
        <b>${p ? "Add more photos" : "Drop photos here or tap to choose"}</b><small>Up to 50 photos</small></label>
      ${photos.length ? `<div id="gal">${photos.map((q, i) => `<figure class="${i === cur ? "on" : ""}"><img src="${q.img.src}" data-i="${i}" alt="Photo ${i + 1}" tabindex="0"><input type="checkbox" data-s="${i}" ${q.sel ? "checked" : ""} aria-label="Select photo ${i + 1}"></figure>`).join("")}</div>` : ""}
      ${
        p
          ? `<div class="editor">
          <div class="preview-col">
            <div class="canvas-wrap"><canvas id="cv" tabindex="0" aria-label="Photo canvas. Drag to move, scroll or pinch to zoom."></canvas></div>
            <div class="canvas-bar">
              <button type="button" class="b alt" data-zoom="out" aria-label="Zoom out">−</button>
              <b id="zoomlabel"></b>
              <button type="button" class="b alt" data-zoom="in" aria-label="Zoom in">+</button>
              <button type="button" class="b alt" data-zoom="fit">Fit</button>
              <span class="grow hint" id="dims"></span>
              <button type="button" class="b alt" id="reset">Reset</button>
              <button type="button" class="b alt" id="drop-one">Remove</button>
            </div>
          </div>
          <section class="panel controls">
            <div class="tabs" role="tablist">${TABS.map(([k, t]) => `<button type="button" role="tab" data-tab="${k}">${t}</button>`).join("")}</div>
            <div id="panel"></div>
          </section>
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
    $$("[data-tab]").forEach(
      (b) =>
        (b.onclick = () => {
          panel = b.dataset.tab;
          $("#panel").scrollTop = 0;
          refreshEditor();
        }),
    );
    refreshEditor();
    document.fonts.ready.then(redraw);
    $$("[data-zoom]").forEach(
      (b) =>
        (b.onclick = () => {
          if (b.dataset.zoom === "fit") {
            Object.assign(p, { fit: "contain", zoom: 100, panX: 0, panY: 0 });
            controls();
            draw();
          } else nudgeZoom(b.dataset.zoom === "in" ? 1.15 : 1 / 1.15);
        }),
    );
    $("#reset").onclick = () => {
      if (!confirm("Undo all edits on this photo?")) return;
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
  },
};
