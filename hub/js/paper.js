// Fixed-size pages: layout, automatic page breaks, and PNG / PDF / ZIP export (all inside the browser).
import { esc } from "./ui.js";

export const SIZES = { letter: { w: 816, h: 1056, pw: 612, ph: 792 }, a4: { w: 794, h: 1123, pw: 595.28, ph: 841.89 } };
export const HEADER_SRC = "/assets/img/hub/header.png";

// The same stylesheet is used on screen and in exported files, so they match.
export const PAPER_CSS = `
.sheet{position:relative;display:flex;flex-direction:column;background:#fff;color:#111;font:14.5px/1.5 Montserrat,Arial,sans-serif;overflow:hidden;box-sizing:border-box;padding:48px 96px 40px;text-align:left}
.sheet *{box-sizing:border-box}
.sheet--letter{width:816px;height:1056px}
.sheet--a4{width:794px;height:1123px;padding:42px 72px 36px}
.sheet__head{flex:none;height:124px;margin-bottom:22px;border-bottom:3px solid #ee1c14;padding-bottom:8px}
.sheet__head img{display:block;width:100%;height:100%;object-fit:contain}
.sheet__head .nohead{height:100%;display:grid;place-items:center;border:2px dashed #c9ced9;color:#8a93a8;font-size:12px}
.sheet__body{flex:1;min-height:0;overflow:hidden;display:flow-root;overflow-wrap:anywhere}
.sheet__foot{flex:none;height:44px;margin-top:14px;border-top:2px solid #0b2a55;padding-top:8px;display:flex;justify-content:space-between;gap:12px;font-size:9.5px;line-height:1.4;color:#44506a}
.sheet p{margin:0 0 10px}.sheet ul,.sheet ol{margin:0 0 10px;padding-left:28px}
.sheet h3{margin:0 0 14px;font-size:15px;text-align:center;text-transform:uppercase;color:#0b2a55;line-height:1.3}
.sheet h4{margin:12px 0 6px;font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#ee1c14}
.sheet table{width:100%;border-collapse:collapse;font-size:11.5px;line-height:1.35;margin-bottom:4px}
.sheet td{border:1px solid #cfd4df;padding:4px 8px;vertical-align:top}.sheet td:first-child{width:34%;background:#f2f4f8;font-weight:700}
.sheet .kv{display:grid;grid-template-columns:86px 1fr;margin:0 0 8px}.sheet .kv b{text-transform:uppercase;font-size:12px}
.sheet .sign{margin-top:34px}.sheet .sign p{margin:0}
.sheet .notice{margin-top:18px;text-align:center;font-style:italic;font-weight:700;font-size:12px;color:#0b2a55}
.sheet .idrow{display:flex;gap:16px;align-items:center;margin-bottom:6px}.sheet .idrow img{width:92px;height:92px;border:2px solid #0b2a55;border-radius:8px}
.sheet .idrow small{display:block;font-size:9.5px;color:#66708a}
.sheet__mark{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-48deg);white-space:nowrap;font-size:58px;font-weight:900;letter-spacing:.06em;color:rgba(238,28,20,.14);pointer-events:none}
`;
const style = document.createElement("style");
style.textContent = PAPER_CSS;
document.head.append(style);

const dataUrls = new Map();
function toDataUrl(url) {
  if (!dataUrls.has(url)) {
    dataUrls.set(url, fetch(url).then(async (r) => {
      const blob = await r.blob();
      if (!r.ok || (!blob.type.startsWith("image/") && !url.includes("font"))) return null;
      return new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(blob); });
    }).catch(() => null));
  }
  return dataUrls.get(url);
}
export const forgetImage = (url) => dataUrls.delete(url);

/** Split a block after the last word that still fits. Returns [fits, rest] or null. */
function splitBlock(block, body) {
  const points = [];
  const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) for (const m of n.data.matchAll(/\s+/g)) points.push([n, m.index + m[0].length]);
  if (!points.length) return null;
  const piece = (from, to) => {
    const range = document.createRange();
    range.selectNodeContents(block);
    if (from) range.setStart(...from);
    if (to) range.setEnd(...to);
    const el = block.cloneNode(false);
    el.append(range.cloneContents());
    return el;
  };
  let lo = 0, hi = points.length - 1, best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, el = piece(null, points[mid]);
    body.append(el);
    const fits = body.scrollHeight <= body.clientHeight;
    el.remove();
    if (fits) { best = mid; lo = mid + 1; } else hi = mid - 1;
  }
  if (best < 0) return null;
  const first = piece(null, points[best]), rest = piece(points[best], null);
  if (first.style.textAlign === "justify") first.style.textAlignLast = "justify";
  rest.style.textIndent = "0";
  return [first, rest];
}

/** Builds page elements from block elements. A <hr data-break> forces a new page. */
export async function paginate(blocks, { size = "letter", watermark = "", footer = "", exporting = false } = {}) {
  const header = await toDataUrl(HEADER_SRC);
  await document.fonts.ready;
  await Promise.all(blocks.flatMap((b) => [...b.querySelectorAll("img")].map((i) => i.decode().catch(() => {}))));
  const lab = document.createElement("div");
  lab.style.cssText = "position:fixed;left:-10000px;top:0;visibility:hidden";
  document.body.append(lab);
  const pages = [];
  let body;
  const newPage = () => {
    const p = document.createElement("div");
    p.className = `sheet sheet--${size}`;
    p.innerHTML = `<div class="sheet__head">${header ? `<img src="${header}" alt="Official letterhead">` : exporting ? "" : '<div class="nohead">header.png (official letterhead) goes here</div>'}</div>
      <div class="sheet__body"></div><div class="sheet__foot"><span>${esc(footer || "929 FIRE AND RESCUE VOLUNTEER - RADIO COMMUNICATION INC. · “Save Lives and Properties”")}</span><span class="pn"></span></div>
      ${watermark ? `<div class="sheet__mark" aria-hidden="true">${esc(watermark)}</div>` : ""}`;
    lab.append(p);
    pages.push(p);
    body = p.querySelector(".sheet__body");
  };
  newPage();
  const queue = blocks.map((b) => b.cloneNode(true));
  while (queue.length) {
    const block = queue.shift();
    if (block.matches("hr[data-break]")) { if (body.childElementCount) newPage(); continue; }
    body.append(block);
    if (body.scrollHeight <= body.clientHeight) continue;
    block.remove();
    if (block.matches("ul,ol") && block.children.length > 1) {   // break lists item by item
      let start = Number(block.getAttribute("start") || 1);
      queue.unshift(...[...block.children].map((li, i) => { const l = block.cloneNode(false); if (l.tagName === "OL") l.setAttribute("start", start + i); l.append(li); return l; }));
      continue;
    }
    const parts = block.matches("p,ul,ol") ? splitBlock(block, body) : null;
    if (parts) { body.append(parts[0]); queue.unshift(parts[1]); newPage(); }
    else if (body.childElementCount) { newPage(); queue.unshift(block); }
    else body.append(block);   // a single item taller than a page
  }
  pages.forEach((p, i) => { p.querySelector(".pn").textContent = `Page ${i + 1} of ${pages.length}`; p.remove(); });
  lab.remove();
  return pages;
}

/** Shows pages scaled to the width of `host`. */
export function showPages(host, pages, size = "letter") {
  const { w, h } = SIZES[size];
  host.replaceChildren(...pages.map((p) => { const f = document.createElement("div"); f.className = "sheet-frame"; f.append(p); return f; }));
  const fit = () => {
    const scale = Math.min(1, (host.clientWidth - 24) / w);
    if (scale <= 0) return;
    for (const f of host.children) { f.style.width = w * scale + "px"; f.style.height = h * scale + "px"; f.firstChild.style.transform = `scale(${scale})`; }
  };
  const ro = new ResizeObserver(fit);
  ro.observe(host);
  fit();
  return () => ro.disconnect();
}

let fontCss;
async function embeddedFont() {
  if (fontCss === undefined) {
    const data = await toDataUrl("/assets/fonts/montserrat-var.woff");
    fontCss = data ? `@font-face{font-family:Montserrat;src:url(${data}) format("woff");font-weight:100 900}` : "";
  }
  return fontCss;
}

export async function pageToCanvas(page, size = "letter", scale = 2.5) {
  const { w, h } = SIZES[size];
  const node = page.cloneNode(true);
  node.style.transform = "none";
  for (const img of node.querySelectorAll("img")) {
    if (img.getAttribute("src").startsWith("data:")) continue;
    const data = await toDataUrl(img.getAttribute("src"));
    if (data) img.setAttribute("src", data); else img.remove();
  }
  const xml = new XMLSerializer().serializeToString(node);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}"><foreignObject width="${w}" height="${h}"><div xmlns="http://www.w3.org/1999/xhtml"><style>${await embeddedFont()}${PAPER_CSS}</style>${xml}</div></foreignObject></svg>`;
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
  const g = canvas.getContext("2d");
  const draw = () => { g.fillStyle = "#fff"; g.fillRect(0, 0, canvas.width, canvas.height); g.drawImage(img, 0, 0); };
  draw();
  await new Promise((r) => setTimeout(r, 120)); // some browsers decode embedded images late
  draw();
  return canvas;
}

export const canvasBlob = (canvas, type = "image/png", q) => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Could not create the image."))), type, q));

/** Minimal PDF with one full-page JPEG per page. pages: [{jpeg: Blob, px, py, w, h}] (w/h in points). */
export async function buildPdf(pages) {
  const enc = new TextEncoder(), chunks = [], offsets = [];
  let length = 0;
  const push = (d) => { const b = typeof d === "string" ? enc.encode(d) : d; chunks.push(b); length += b.length; };
  const obj = (n, head, stream) => {
    offsets[n] = length;
    push(`${n} 0 obj\n${head}\n`);
    if (stream) { push("stream\n"); push(stream); push("\nendstream\n"); }
    push("endobj\n");
  };
  push("%PDF-1.4\n%âãÏÓ\n");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`);
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i], n = 3 + i * 3, data = new Uint8Array(await p.jpeg.arrayBuffer());
    const content = `q ${p.w} 0 0 ${p.h} 0 0 cm /Im0 Do Q`;
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.w} ${p.h}] /Resources << /XObject << /Im0 ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
    obj(n + 1, `<< /Length ${content.length} >>`, content);
    obj(n + 2, `<< /Type /XObject /Subtype /Image /Width ${p.px} /Height ${p.py} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${data.length} >>`, data);
  }
  const xref = length, total = 3 + pages.length * 3;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let n = 1; n < total; n++) push(String(offsets[n]).padStart(10, "0") + " 00000 n \n");
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks, { type: "application/pdf" });
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
/** Uncompressed ZIP (PNG files are already compressed). files: [{name, blob}] */
export async function buildZip(files) {
  const enc = new TextEncoder(), local = [], central = [];
  let offset = 0;
  const head = (len, fields) => { const d = new DataView(new ArrayBuffer(len)); let p = 0; for (const [v, n] of fields) { n === 2 ? d.setUint16(p, v, true) : d.setUint32(p, v, true); p += n; } return new Uint8Array(d.buffer); };
  for (const f of files) {
    const name = enc.encode(f.name), data = new Uint8Array(await f.blob.arrayBuffer());
    let c = 0xffffffff;
    for (const b of data) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
    const crc = (c ^ 0xffffffff) >>> 0;
    const common = [[20, 2], [0x0800, 2], [0, 2], [0, 2], [0x21, 2], [crc, 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]];
    local.push(head(30, [[0x04034b50, 4], ...common]), name, data);
    central.push(head(46, [[0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]]), name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((s, b) => s + b.length, 0);
  return new Blob([...local, ...central, head(22, [[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2]])], { type: "application/zip" });
}
