import { watchShortLinks, createUrlShortLink, deleteShortLink, siteShortUrl } from "/js/db.js";
import { safeUrl } from "/js/sanitize.js";
import { $, esc, when, toast, confirmBox, dbError } from "./ui.js";

function normalizeUrl(v) {
  v = String(v || "").trim();
  if (!v) return "";
  if (v.startsWith("/") && !v.startsWith("//")) v = location.origin + v;
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(v) && /^[^\s/]+\.[^\s/]{2,}/.test(v)) v = "https://" + v;
  return safeUrl(v);
}
const copy = async (text) => { try { await navigator.clipboard.writeText(text); return true; } catch { return false; } };

export async function render(root, { user }) {
  root.innerHTML = `
    <section class="box">
      <h2>Short Link Converter</h2>
      <p class="muted">Paste any web page link. You get a short link that opens the original address.</p>
      <form id="sl-form" class="row" novalidate>
        <input type="url" id="sl-url" class="grow" placeholder="https://example.com/your-long-link" inputmode="url" autocomplete="off" aria-label="Link to shorten">
        <button class="hbtn hbtn--red" id="sl-go">Generate Short Link</button>
      </form>
      <p class="err" id="sl-err" hidden></p>
      <div class="sl-out" id="sl-out" hidden><input id="sl-val" readonly aria-label="Generated short link"><button class="hbtn hbtn--navy" type="button" id="sl-copy">Copy Link</button></div>
    </section>
    <section class="box"><h2>Your short links <small class="muted" id="sl-count"></small></h2><div id="sl-list" class="scroll-x"><div class="loading"><span class="spinner"></span> Loading…</div></div></section>`;

  const err = (t) => { $("#sl-err", root).textContent = t; $("#sl-err", root).hidden = !t; };
  $("#sl-form", root).addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = normalizeUrl($("#sl-url", root).value);
    if (!url) return err("Please paste a valid web address (starting with http:// or https://).");
    const btn = $("#sl-go", root);
    btn.disabled = true; btn.textContent = "Generating…"; err("");
    try {
      const code = await createUrlShortLink(url, { createdBy: user.name, createdByUid: user.uid });
      $("#sl-out", root).hidden = false;
      $("#sl-val", root).value = siteShortUrl(code);
      $("#sl-url", root).value = "";
      toast((await copy(siteShortUrl(code))) ? "Short link created and copied." : "Short link created.");
    } catch (x) { err("Couldn't create the short link: " + dbError(x)); }
    btn.disabled = false; btn.textContent = "Generate Short Link";
  });
  $("#sl-copy", root).addEventListener("click", async () => { $("#sl-val", root).select(); toast((await copy($("#sl-val", root).value)) ? "Copied." : "Press Ctrl+C to copy."); });
  $("#sl-list", root).addEventListener("click", async (e) => {
    const b = e.target.closest("[data-sl]"); if (!b) return;
    const code = b.closest("[data-code]").dataset.code;
    if (b.dataset.sl === "copy") toast((await copy(siteShortUrl(code))) ? "Link copied." : siteShortUrl(code));
    else if (await confirmBox("Delete this short link?", "Anyone who has this link will no longer be redirected.", "Delete"))
      deleteShortLink(code).then(() => toast("Short link deleted."), (x) => toast(dbError(x), true));
  });

  return watchShortLinks((all) => {
    const links = all.filter((l) => l.type === "url");
    $("#sl-count", root).textContent = `${links.length} link${links.length === 1 ? "" : "s"}`;
    $("#sl-list", root).innerHTML = links.length ? `<table class="htbl"><thead><tr><th>Original Address</th><th>Short Link</th><th>Created Action</th><th>Created By</th><th></th></tr></thead><tbody>
      ${links.map((l) => `<tr data-code="${esc(l.code)}">
        <td data-label="Original Address" class="url">${esc(l.url)}</td>
        <td data-label="Short Link"><a href="/s/?${esc(l.code)}" target="_blank" rel="noopener">/s/?${esc(l.code)}</a></td>
        <td data-label="Created Action">Generated<br><small class="muted">${esc(when(l.createdAt))}</small></td>
        <td data-label="Created By">${esc(l.createdBy || "Not recorded")}</td>
        <td><div class="row"><button class="hbtn hbtn--sm" data-sl="copy">Copy</button><button class="hbtn hbtn--sm hbtn--danger" data-sl="del">Delete</button></div></td></tr>`).join("")}
    </tbody></table>` : '<p class="empty">No short links yet. Links you generate are listed here.</p>';
  }, (x) => { $("#sl-list", root).innerHTML = `<p class="empty">${esc(dbError(x))}</p>`; });
}
