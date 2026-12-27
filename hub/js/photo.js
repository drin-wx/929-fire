// Photo Editor. Everything stays in this browser: there is no upload and no database code in this file.
import { $, $$, esc, toast, download, safeName } from "./ui.js";
import { buildPdf, buildZip, canvasBlob } from "./paper.js";

export const W = 1536, H = 1229;
const DEFAULTS = { color: "#ee1c14", opacity: 0.6, height: 180, offset: 0, logo: true, text: true, facebook: "facebook.com/929Volunteers", email: "929firerescuevolunteer@gmail.com" };
const PREFS = "929_hub_watermark";
let photos = [], active = null, settings = load();
function load() { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS) || "{}") }; } catch { return { ...DEFAULTS }; } }
const persist = () => { try { localStorage.setItem(PREFS, JSON.stringify(settings)); } catch { /* storage blocked */ } };

export function discard() { photos.forEach((p) => URL.revokeObjectURL(p.url)); photos = []; active = null; }

const image = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
let logo, facebook;
async function assets() {
  logo ??= await image("/assets/img/logo-640.png");
  if (facebook === undefined) facebook = await image("/assets/img/hub/facebook.png");
}

function drawOverlay(g) {
  const h = settings.height, y = H - h - settings.offset;
  g.save();
  g.globalAlpha = settings.opacity;
  const grad = g.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, settings.color + "99"); grad.addColorStop(1, settings.color);
  g.fillStyle = grad;
  g.fillRect(0, y, W, h);
  g.restore();
  const mid = y + h / 2, size = h * 0.78;
  let x = 40;
  if (settings.logo && logo) { g.drawImage(logo, x, mid - size / 2, size, size); x += size + 34; }
  if (!settings.text) return;
  g.save();
  g.fillStyle = "#fff"; g.textBaseline = "middle"; g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = 6;
  const font = Math.min(34, h * 0.19), r = font * 0.72;
  const line = (cy, icon, text) => {
    if (icon === "fb") {
      if (facebook) g.drawImage(facebook, x, cy - r, r * 2, r * 2);
      else { g.beginPath(); g.arc(x + r, cy, r, 0, 7); g.fill(); g.save(); g.shadowBlur = 0; g.fillStyle = "#0b2a55"; g.font = `800 ${r}px Montserrat,Arial`; g.textAlign = "center"; g.fillText("FB", x + r, cy + 1); g.restore(); }
    } else {
      g.save(); g.strokeStyle = "#fff"; g.lineWidth = 3; g.strokeRect(x + 2, cy - r * 0.7, r * 2 - 4, r * 1.4);
      g.beginPath(); g.moveTo(x + 2, cy - r * 0.7); g.lineTo(x + r, cy + 3); g.lineTo(x + r * 2 - 2, cy - r * 0.7); g.stroke(); g.restore();
    }
    g.font = `600 ${font}px Montserrat,Arial`;
    g.fillText(text, x + r * 2 + 16, cy, W - x - r * 2 - 50);
  };
  g.font = `900 ${font * 1.12}px Montserrat,Arial`;
  g.fillText("929 FIRE AND RESCUE VOLUNTEER - RADIO COMMUNICATION INC.", x, mid - font * 1.6, W - x - 30);
  line(mid + font * 0.05, "fb", settings.facebook);
  line(mid + font * 1.75, "mail", settings.email);
  g.restore();
}

/** Photo placement: "cover" size times zoom, centred, then moved by dx/dy. */
function place(p, iw, ih) {
  const s = (p.fit ? Math.min(W / iw, H / ih) : Math.max(W / iw, H / ih)) * p.zoom;
  return [(W - iw * s) / 2 + p.dx, (H - ih * s) / 2 + p.dy, iw * s, ih * s];
}

function draw(canvas, p, img, watermark) {
  const g = canvas.getContext("2d"), k = canvas.width / W;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.setTransform(k, 0, 0, k, 0, 0);
  g.imageSmoothingQuality = "high";
  g.drawImage(img, ...place(p, p.w, p.h));
  if (watermark) drawOverlay(g);
}

async function renderFull(p) {
  await assets();
  await document.fonts.ready;
  const img = await image(p.url);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  draw(c, p, img, true);
  return c;
}

/** A smaller copy for the screen, so ten large photos do not exhaust the phone's memory. */
async function preview(img) {
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c;
}

export async function render(root) {
  const range = (key, label, min, max, step, scope) => `<label class="fld">${label}<input type="range" data-${scope}="${key}" min="${min}" max="${max}" step="${step}"></label>`;
  root.innerHTML = `
    <section class="box">
      <div class="row between"><h2>Photo Editor</h2>
        <label class="hbtn hbtn--red file">Upload<input type="file" id="files" accept="image/*" multiple></label></div>
      <p class="muted small">Canvas 1536 × 1229 px. Photos are processed on this device only and are never uploaded. Leaving the HUB clears them.</p>
      <div class="loading" id="busy" hidden><span class="spinner"></span> <span id="busy-text"></span></div>
    </section>
    <div class="photo-layout">
      <section class="box">
        <div class="row between"><h3 id="cur-name">Editing canvas</h3><div class="seg"><button type="button" data-view="original">Original Image View</button><button type="button" data-view="marked" class="on">Watermarked Preview</button></div></div>
        <div class="stage"><canvas id="canvas" width="${W}" height="${H}" aria-label="Editing canvas. Drag to position the photo."></canvas><img id="original" alt="Original uploaded photograph" hidden></div>
        <p class="muted small">Drag the photo to position it.</p>
      </section>
      <section class="box controls">
        <h3>Photo position</h3>
        <div class="row"><button type="button" class="hbtn hbtn--sm" data-act="center">Center</button><button type="button" class="hbtn hbtn--sm" data-act="fill">Fill (crop)</button><button type="button" class="hbtn hbtn--sm" data-act="fit">Fit whole photo</button></div>
        ${range("zoom", "Scale / crop", 0.3, 4, 0.01, "p")}${range("dx", "Move left / right", -1500, 1500, 1, "p")}${range("dy", "Move up / down", -1500, 1500, 1, "p")}
        <h3>Watermark (all photos)</h3>
        ${range("offset", "Overlay position (from bottom)", 0, 500, 1, "s")}${range("height", "Overlay height", 110, 300, 1, "s")}${range("opacity", "Red overlay opacity", 0, 1, 0.01, "s")}
        <label class="fld">Watermark color<input type="color" data-s="color"></label>
        <label class="check"><input type="checkbox" data-s="logo"> Show logo</label><label class="check"><input type="checkbox" data-s="text"> Show text</label>
        <label class="fld">Facebook page link<input data-s="facebook" maxlength="80"></label>
        <label class="fld">Official email address<input data-s="email" maxlength="80"></label>
        <button type="button" class="hbtn hbtn--sm" data-act="defaults">Restore default watermark</button>
      </section>
    </div>
    <section class="box">
      <div class="row between"><h2>Gallery <small class="muted" id="count"></small></h2>
        <label class="check"><input type="checkbox" id="all"> Select all</label></div>
      <div class="gallery" id="gallery"></div>
      <div class="row end"><button type="button" class="hbtn" data-export="all">Save All</button><button type="button" class="hbtn" data-export="selected">Save Selected</button><button type="button" class="hbtn hbtn--navy" data-export="pdf">Download as PDF</button><button type="button" class="hbtn hbtn--red" data-export="share">Share</button></div>
    </section>`;

  const canvas = $("#canvas", root), original = $("#original", root), gallery = $("#gallery", root);
  let viewMode = "marked", pendingShare = null;
  await assets();

  const paint = () => {
    pendingShare = null;
    $('[data-export="share"]', root).textContent = "Share";
    original.hidden = !(active && viewMode === "original");
    canvas.hidden = !original.hidden;
    if (!active) { const g = canvas.getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); drawOverlay(g); return; }
    original.src = active.url;
    draw(canvas, active, active.preview, true);
  };
  const thumbs = () => { for (const p of photos) { const c = $(`canvas[data-id="${p.id}"]`, gallery); if (c) draw(c, p, p.preview, true); } };
  const counts = () => {
    $("#count", root).textContent = photos.length ? `${photos.length} photo(s), ${photos.filter((p) => p.selected).length} selected` : "";
    $("#all", root).checked = !!photos.length && photos.every((p) => p.selected);
  };
  const sliders = () => {
    $$("[data-p]", root).forEach((i) => { i.disabled = !active; i.value = active ? active[i.dataset.p] : i.dataset.p === "zoom" ? 1 : 0; });
    $$("[data-s]", root).forEach((i) => { if (i.type === "checkbox") i.checked = settings[i.dataset.s]; else i.value = settings[i.dataset.s]; });
    $("#cur-name", root).textContent = active ? active.name : "Editing canvas";
  };
  const drawGallery = () => {
    gallery.innerHTML = photos.length ? photos.map((p) => `<figure class="${p === active ? "on" : ""}" data-id="${p.id}">
      <div class="pair"><button type="button" data-open="original" title="Original Image View"><img src="${p.url}" alt="Original: ${esc(p.name)}"></button>
      <button type="button" data-open="marked" title="Watermarked Preview"><canvas data-id="${p.id}" width="384" height="307"></canvas></button></div>
      <figcaption><label class="check"><input type="checkbox" data-sel ${p.selected ? "checked" : ""}> ${esc(p.name)}</label><button type="button" class="hbtn hbtn--sm" data-remove aria-label="Remove photo">✕</button></figcaption></figure>`).join("")
      : '<p class="empty">No photos yet. Use Upload to choose one or more.</p>';
    thumbs(); counts();
  };
  const setView = (v) => { viewMode = v; $$("[data-view]", root).forEach((b) => b.classList.toggle("on", b.dataset.view === v)); paint(); };
  const select = (p, v = viewMode) => { active = p; sliders(); setView(v); $$("figure", gallery).forEach((f) => f.classList.toggle("on", f.dataset.id === p?.id)); };

  $("#files", root).addEventListener("change", async (e) => {
    const files = [...e.target.files]; e.target.value = "";
    if (!files.length) return;
    const busy = $("#busy", root); busy.hidden = false;
    let failed = 0;
    for (const [i, f] of files.entries()) {
      $("#busy-text", root).textContent = `Processing ${i + 1} of ${files.length}…`;
      const url = URL.createObjectURL(f), img = await image(url);
      if (!img) { URL.revokeObjectURL(url); failed++; continue; }
      photos.push({ id: crypto.randomUUID(), name: f.name, url, w: img.width, h: img.height, preview: await preview(img), zoom: 1, dx: 0, dy: 0, fit: false, selected: true });
      await new Promise((r) => setTimeout(r));
    }
    busy.hidden = true;
    if (failed) toast(`${failed} file(s) could not be read by this browser. Use JPG or PNG.`, true);
    drawGallery();
    if (!active && photos.length) select(photos[0]);
  });

  $(".controls", root).addEventListener("input", (e) => {
    const i = e.target;
    if (i.dataset.p && active) active[i.dataset.p] = Number(i.value);
    else if (i.dataset.s) { settings[i.dataset.s] = i.type === "checkbox" ? i.checked : i.type === "range" ? Number(i.value) : i.value; persist(); }
    paint();
    if (viewMode === "original" && i.dataset.p) setView("marked");
    thumbs();
  });
  $(".controls", root).addEventListener("click", (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (!act) return;
    if (act === "defaults") { settings = { ...DEFAULTS }; persist(); }
    else if (!active) return;
    else { active.dx = 0; active.dy = 0; if (act !== "center") { active.fit = act === "fit"; active.zoom = 1; } }
    sliders(); paint(); thumbs();
  });
  $$("[data-view]", root).forEach((b) => (b.onclick = () => setView(b.dataset.view)));

  let drag = null;
  canvas.addEventListener("pointerdown", (e) => { if (!active) return; canvas.setPointerCapture(e.pointerId); drag = [e.clientX, e.clientY, active.dx, active.dy]; });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const k = W / canvas.clientWidth;
    active.dx = Math.round(drag[2] + (e.clientX - drag[0]) * k);
    active.dy = Math.round(drag[3] + (e.clientY - drag[1]) * k);
    paint();
  });
  canvas.addEventListener("pointerup", () => { if (drag) { drag = null; sliders(); thumbs(); } });
  canvas.addEventListener("pointercancel", () => { drag = null; });

  gallery.addEventListener("click", (e) => {
    const fig = e.target.closest("figure"); if (!fig) return;
    const p = photos.find((x) => x.id === fig.dataset.id);
    if (e.target.closest("[data-sel]")) { p.selected = e.target.checked; counts(); pendingShare = null; return; }
    if (e.target.closest("[data-remove]")) {
      photos.splice(photos.indexOf(p), 1); URL.revokeObjectURL(p.url);
      if (active === p) active = null;
      drawGallery(); select(active || photos[0] || null); return;
    }
    const v = e.target.closest("[data-open]")?.dataset.open;
    if (v) { select(p, v); $(".stage", root).scrollIntoView({ behavior: "smooth", block: "nearest" }); }
  });
  $("#all", root).onchange = (e) => { photos.forEach((p) => { p.selected = e.target.checked; }); drawGallery(); };

  const outName = (p, i, ext) => `929 ${String(i + 1).padStart(2, "0")} ${safeName(p.name.replace(/\.[^.]+$/, ""))}.${ext}`;
  async function exportPhotos(kind, button) {
    if (kind === "share" && pendingShare) return share(pendingShare);
    const list = kind === "all" ? photos : photos.filter((p) => p.selected);
    if (!list.length) return toast(photos.length ? "Select at least one photo." : "Upload a photo first.", true);
    const label = button.textContent; button.disabled = true;
    const busy = $("#busy", root); busy.hidden = false;
    try {
      const out = [];
      for (const [i, p] of list.entries()) {
        $("#busy-text", root).textContent = `Exporting ${i + 1} of ${list.length}…`;
        const c = await renderFull(p);
        if (kind === "pdf" || kind === "share") {
          const flat = document.createElement("canvas"); flat.width = W; flat.height = H;
          const g = flat.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.drawImage(c, 0, 0);
          out.push({ name: outName(p, i, "jpg"), blob: await canvasBlob(flat, "image/jpeg", 0.94) });
        } else out.push({ name: outName(p, i, "png"), blob: await canvasBlob(c) });
      }
      if (kind === "pdf") download(await buildPdf(out.map((f) => ({ jpeg: f.blob, px: W, py: H, w: W, h: H }))), "929 photos.pdf");
      else if (kind === "share") {
        const files = out.map((f) => new File([f.blob], f.name, { type: "image/jpeg" }));
        busy.hidden = true; button.disabled = false;
        return share(files);
      } else if (out.length === 1) download(out[0].blob, out[0].name);
      else download(await buildZip(out), "929 photos.zip");
    } catch (x) { toast("Export failed: " + x.message, true); }
    busy.hidden = true; button.disabled = false; button.textContent = label;
  }
  async function share(files) {
    if (!navigator.canShare?.({ files })) return toast("Sharing files isn't supported on this browser. Use Save Selected instead.", true);
    try { await navigator.share({ files, title: "929 photos" }); pendingShare = null; $('[data-export="share"]', root).textContent = "Share"; }
    catch (x) {
      if (x.name === "NotAllowedError") { pendingShare = files; $('[data-export="share"]', root).textContent = "Tap again to share"; }
      else if (x.name !== "AbortError") toast("Couldn't share: " + x.message, true);
    }
  }
  $$("[data-export]", root).forEach((b) => (b.onclick = () => exportPhotos(b.dataset.export, b)));

  drawGallery(); sliders(); paint();
}
