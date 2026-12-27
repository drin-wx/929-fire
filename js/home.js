(function () {
  "use strict";

  var doc = document;
  var root = doc.getElementById("featured");
  if (!root) return;

  var all = function (selector) {
    return Array.prototype.slice.call(root.querySelectorAll(selector));
  };
  var slides = all(".slide");
  var dotList = root.querySelector(".slider-dots");
  var dots = slides.map(function (slide) {
    var dot = doc.createElement("button");
    dot.type = "button";
    dot.className = "slider-dot";
    dot.setAttribute("aria-label", "Show " + slide.querySelector(".slide__title").textContent);
    dotList.appendChild(dot);
    return dot;
  });
  var slideArea = root.querySelector(".slides");
  var playButton = root.querySelector("[data-slide-play]");
  var DELAY = 6500;
  var current = 0;
  var timer = null;
  var hovering = false;
  var focused = false;
  var reduceMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var playing = !reduceMotion;

  function show(index) {
    current = (index + slides.length) % slides.length;
    slides.forEach(function (slide, i) {
      slide.classList.toggle("is-active", i === current);
      slide.setAttribute("aria-hidden", String(i !== current));
    });
    dots.forEach(function (dot, i) {
      dot.setAttribute("aria-current", String(i === current));
    });
  }

  function schedule() {
    window.clearTimeout(timer);
    if (!playing || hovering || focused || doc.hidden || slides.length < 2) return;
    timer = window.setTimeout(function () {
      show(current + 1);
      schedule();
    }, DELAY);
  }

  function updatePlayButton() {
    playButton.setAttribute("aria-label", playing ? "Pause slideshow" : "Play slideshow");
    playButton
      .querySelector("path")
      .setAttribute("d", playing ? "M9 6v12M15 6v12" : "M8 5l11 7-11 7z");
  }

  root.addEventListener("click", function (event) {
    var target = event.target.closest("button");
    if (!target) return;
    if (target.hasAttribute("data-slide-prev")) show(current - 1);
    else if (target.hasAttribute("data-slide-next")) show(current + 1);
    else if (target.classList.contains("slider-dot")) show(dots.indexOf(target));
    else if (target === playButton) {
      playing = !playing;
      focused = false;
      updatePlayButton();
    } else return;
    schedule();
  });

  slideArea.addEventListener("mouseenter", function () {
    hovering = true;
    schedule();
  });
  slideArea.addEventListener("mouseleave", function () {
    hovering = false;
    schedule();
  });

  root.querySelector(".slideshow").addEventListener("focusin", function (event) {
    focused = event.target.matches(":focus-visible");
    schedule();
  });
  root.querySelector(".slideshow").addEventListener("focusout", function () {
    focused = false;
    schedule();
  });
  doc.addEventListener("visibilitychange", schedule);

  var startX = null;
  var startY = 0;
  slideArea.addEventListener(
    "touchstart",
    function (event) {
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
    },
    { passive: true },
  );
  slideArea.addEventListener(
    "touchend",
    function (event) {
      if (startX === null) return;
      var dx = event.changedTouches[0].clientX - startX;
      var dy = event.changedTouches[0].clientY - startY;
      startX = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
        show(current + (dx < 0 ? 1 : -1));
        schedule();
      }
    },
    { passive: true },
  );

  root.querySelector(".slider-controls").hidden = false;
  updatePlayButton();
  show(0);
  schedule();
})();
