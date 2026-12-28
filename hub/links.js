// Same behaviour as before; only the presentation changed.
import { createUrlShortLink, deleteShortLink, siteShortUrl } from "/js/db.js";
import { state, $, view, esc, toast, fail, head, icon, when } from "/hub/core.js";

async function copy(code, button) {
  try {
    await navigator.clipboard.writeText(siteShortUrl(code));
    button.textContent = "Copied ✓";
    toast("Link copied.");
  } catch {
    toast(siteShortUrl(code), "warn");
  }
}

function rows() {
  const box = $("#slt");
  if (!box) return;
  const q = $("#slf").value.toLowerCase();
  const list = state.links.filter((l) => `${l.code} ${l.url}`.toLowerCase().includes(q));
  $("#slcount").textContent = `${state.links.length} total`;
  box.innerHTML = list.length
    ? `<div class="scroll"><table><tr><th>Short link</th><th>Destination</th><th>Created</th><th>Actions</th></tr>${list
        .map(
          (l) => `<tr><td><a class="code" href="/s/?${esc(l.code)}" target="_blank" rel="noopener">/s/?${esc(l.code)}</a></td><td class="url">${esc(l.url)}</td><td>${esc(when(l.createdAt))}</td>
            <td><button type="button" class="b alt" data-copy="${esc(l.code)}">Copy</button><button type="button" class="b" data-del="${esc(l.code)}">Delete</button></td></tr>`,
        )
        .join("")}</table></div>`
    : '<p class="empty">No short links yet.</p>';
  box.querySelectorAll("[data-copy]").forEach((b) => (b.onclick = () => copy(b.dataset.copy, b)));
  box.querySelectorAll("[data-del]").forEach(
    (b) =>
      (b.onclick = () =>
        confirm("Delete this short link?") &&
        deleteShortLink(b.dataset.del).then(() => toast("Short link deleted."), fail)),
  );
}

export const links = {
  render() {
    view.innerHTML = `
      ${head("Short Link Converter", "Turn long web addresses into short 929 links")}
      <form id="sl" class="panel glow">
        <label for="sl-url">${icon("links")} Long address</label>
        <div class="row">
          <input id="sl-url" name="url" type="url" required placeholder="https://example.com/a/very/long/address" maxlength="2000">
          <button type="button" class="b alt" id="paste">Paste</button>
          <button class="b">Generate Short Link</button>
        </div>
        <p id="slmsg" role="status"></p>
      </form>
      <section class="panel">
        <div class="row between"><h3>Your short links <small id="slcount"></small></h3><input id="slf" type="search" placeholder="Filter links" aria-label="Filter links"></div>
        <div id="slt"></div>
      </section>`;
    $("#paste").onclick = async () => {
      try {
        $("#sl-url").value = (await navigator.clipboard.readText()).trim();
      } catch {
        toast("Your browser did not allow pasting. Use Ctrl+V.", "warn");
      }
    };
    $("#slf").oninput = rows;
    $("#sl").onsubmit = async (event) => {
      event.preventDefault();
      const form = event.target;
      const button = $("button:not([type])", form);
      const url = form.elements.url.value.trim();
      const message = $("#slmsg");
      if (!/^https?:\/\//i.test(url)) {
        message.textContent = "Use a link starting with http:// or https://";
        return;
      }
      button.disabled = true;
      message.className = "spin";
      message.textContent = "Creating…";
      try {
        const code = await createUrlShortLink(url);
        message.className = "result";
        message.innerHTML = `<a href="/s/?${esc(code)}" target="_blank" rel="noopener">${esc(siteShortUrl(code))}</a> <button type="button" class="b">Copy</button>`;
        $("button", message).onclick = (e) => copy(code, e.target);
        form.reset();
        toast("Short link created.");
      } catch (error) {
        message.className = "";
        message.textContent = "The short link could not be created.";
        fail(error);
      }
      button.disabled = false;
    };
    rows();
  },
  refresh(source) {
    if (source === "links") rows();
  },
};
