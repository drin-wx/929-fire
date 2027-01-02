// Welcome screen with a 0–100% progress bar. Used before the sign-in panel and while the Hub loads.
// It is a plain script (not a module) so it can paint before Firebase has downloaded.
(() => {
  const key = "929_" + (document.currentScript.dataset.for || "hub") + "_splash";
  try {
    if (sessionStorage.getItem(key)) return; // already shown in this tab
  } catch {}

  const MINIMUM = 3200; // ms: slow enough for the system to initialise
  const box = document.createElement("div");
  box.className = "splash";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Loading 929 Hub");
  box.innerHTML = `
    <div class="splash-card">
      <img src="/assets/img/logo-640.png" alt="929 Fire and Rescue Volunteer – Radio Communication Incorporated logo" width="150" height="150">
      <h1>929 <em>Hub</em></h1>
      <p>The secure workspace of 929 Fire and Rescue Volunteer – Radio Communication Incorporated for member records, documents, contributions, equipment and team tools.</p>
      <div class="splash-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
      <p class="splash-step"><span>Starting…</span><b>0%</b></p>
      <small>Save Lives and Properties</small>
    </div>`;
  document.body.prepend(box);
  document.documentElement.classList.add("splashing");

  const bar = box.querySelector(".splash-bar");
  const fill = bar.firstElementChild;
  const label = box.querySelector(".splash-step span");
  const number = box.querySelector(".splash-step b");
  const started = performance.now();
  let shown = 0;
  let ready = false;
  let after = null;
  let timer = 0;

  function close() {
    clearInterval(timer);
    try {
      sessionStorage.setItem(key, "1");
    } catch {}
    if (after) return after(); // leaving for another page: keep the screen up until it loads
    box.classList.add("leaving");
    document.documentElement.classList.remove("splashing");
    setTimeout(() => box.remove(), 600);
  }

  timer = setInterval(() => {
    const time = (performance.now() - started) / MINIMUM;
    // Holds at 90% until the application reports that it is ready.
    const goal = Math.min(ready ? 100 : 90, time * 100);
    shown = Math.min(goal, shown + 3);
    const value = Math.floor(shown);
    fill.style.width = value + "%";
    number.textContent = value + "%";
    bar.setAttribute("aria-valuenow", value);
    label.textContent =
      value >= 100 ? "Ready" : value > 70 ? "Preparing your workspace…" : value > 40 ? "Checking access…" : value > 15 ? "Connecting securely…" : "Starting…";
    if (value >= 100) {
      clearInterval(timer);
      setTimeout(close, 250);
    }
  }, 50);

  const done = (next) => {
    ready = true;
    after = next || after;
  };
  window.HubSplash = { done };
  // Never trap someone behind the screen if a script or the network fails.
  setTimeout(() => done(), 12000);
})();
