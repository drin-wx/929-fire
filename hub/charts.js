// Small dependency-free SVG/CSS charts.
import { esc } from "/hub/core.js";

export function donut(parts, caption, total) {
  const sum = parts.reduce((t, p) => t + p.value, 0);
  let at = 25;
  const arcs = parts
    .map((p) => {
      const size = sum ? (p.value / sum) * 100 : 0;
      const arc = `<circle cx="21" cy="21" r="15.915" stroke="${p.color}" stroke-dasharray="${size} ${100 - size}" stroke-dashoffset="${at}"><title>${esc(p.name)}: ${p.value}</title></circle>`;
      at -= size;
      return size ? arc : "";
    })
    .join("");
  return `<div class="donut"><div class="ring"><svg viewBox="0 0 42 42" role="img" aria-label="${esc(caption)}"><circle cx="21" cy="21" r="15.915" class="track"/>${arcs}</svg><b>${total ?? sum}<small>${esc(caption)}</small></b></div>
    <ul>${parts.map((p) => `<li><i style="background:${p.color}"></i>${esc(p.name)}<b>${p.value}</b></li>`).join("")}</ul></div>`;
}

export function bars(items, format = (v) => v, active = -1) {
  const top = Math.max(...items.map((i) => i.value), 1);
  return `<div class="bars">${items
    .map(
      (item, n) =>
        `<button type="button" class="bar${n === active ? " on" : ""}" data-bar="${n}" title="${esc(item.name)}: ${esc(format(item.value))}" aria-label="${esc(item.name)}: ${esc(format(item.value))}"><span><i style="height:${(item.value / top) * 100}%"></i></span><small>${esc(item.name.slice(0, 3))}</small></button>`,
    )
    .join("")}</div>`;
}

export const COLORS = { green: "#2fbf71", amber: "#f2a900", red: "#ff4655", grey: "#6b6b78", white: "#e9e9ee" };
