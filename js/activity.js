(function () {
  "use strict";

  Array.prototype.forEach.call(document.querySelectorAll("[data-gallery]"), function (gallery) {
    var items = Array.prototype.slice.call(gallery.querySelectorAll(".gallery__item"));
    if (!items.length) return;

    function make(tag, className, parent) {
      var element = document.createElement(tag);
      element.className = className;
      parent.appendChild(element);
      return element;
    }
    function button(className, label, parent, onClick) {
      var element = make("button", className, parent);
      element.type = "button";
      element.setAttribute("aria-label", label);
      element.addEventListener("click", onClick);
      return element;
    }

    var stage = make("div", "gallery__stage", gallery);
    items.forEach(function (item) {
      stage.appendChild(item);
    });
    var current = 0;
    var thumbs = [];
    var counter = null;

    function show(index) {
      current = (index + items.length) % items.length;
      items.forEach(function (item, i) {
        item.classList.toggle("is-active", i === current);
        item.setAttribute("aria-hidden", String(i !== current));
      });
      thumbs.forEach(function (thumb, i) {
        thumb.setAttribute("aria-current", String(i === current));
      });
      if (counter) counter.textContent = current + 1 + " / " + items.length;
    }

    if (items.length > 1) {
      button("gallery__arrow gallery__arrow--prev", "Previous photo", stage, function () {
        show(current - 1);
      }).textContent = "\u2039";
      button("gallery__arrow gallery__arrow--next", "Next photo", stage, function () {
        show(current + 1);
      }).textContent = "\u203a";
      counter = make("span", "gallery__count", stage);
      var strip = make("div", "gallery__thumbs", gallery);
      thumbs = items.map(function (item, i) {
        var thumb = button("gallery__thumb", "Show photo " + (i + 1), strip, function () {
          show(i);
        });
        var image = make("img", "", thumb);
        image.src = item.querySelector("img").getAttribute("src");
        image.alt = "";
        return thumb;
      });

      gallery.addEventListener("keydown", function (event) {
        if (event.key === "ArrowLeft") show(current - 1);
        if (event.key === "ArrowRight") show(current + 1);
      });
      var startX = null;
      stage.addEventListener(
        "touchstart",
        function (event) {
          startX = event.touches[0].clientX;
        },
        { passive: true },
      );
      stage.addEventListener(
        "touchend",
        function (event) {
          if (startX === null) return;
          var moved = event.changedTouches[0].clientX - startX;
          startX = null;
          if (Math.abs(moved) > 50) show(current + (moved < 0 ? 1 : -1));
        },
        { passive: true },
      );
    }

    gallery.classList.add("is-ready");
    show(0);
  });
})();
