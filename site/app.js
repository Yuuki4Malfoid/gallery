/* Gallery front end: plain JS. The cards are rendered by scripts/build_site.py; this adds the filter and the viewer. */
(function () {
  "use strict";

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var cards = $$("#grid .card");
  var filter = "all";
  var current = -1; // index into the visible cards
  var lastFocus = null;

  /* Fade thumbnails in once they have loaded. */
  function markLoaded(el) { el.classList.add("loaded"); }
  $$("#grid img").forEach(function (img) {
    if (img.complete && img.naturalWidth) markLoaded(img);
    else img.addEventListener("load", function () { markLoaded(img); });
  });
  $$("#grid video").forEach(function (v) {
    if (v.readyState >= 2) markLoaded(v);
    v.addEventListener("loadeddata", function () { markLoaded(v); });
    v.addEventListener("error", function () { markLoaded(v); });
  });

  /* ---------- filter ---------- */
  function visibleCards() { return cards.filter(function (c) { return !c.hidden; }); }
  function applyFilter(f) {
    filter = f;
    cards.forEach(function (c) { c.hidden = f !== "all" && c.dataset.kind !== f; });
    $$(".chip").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.filter === f ? "true" : "false"); });
    var n = visibleCards().length;
    var count = $("#result-count");
    if (count) count.innerHTML = "<b>" + n + "</b> " + (n === 1 ? "item" : "items");
    $("#empty").hidden = n !== 0;
  }
  $$(".chip").forEach(function (b) { b.addEventListener("click", function () { applyFilter(b.dataset.filter); }); });
  applyFilter("all");

  /* ---------- viewer ---------- */
  var detail = $("#detail");
  var frame = $("#media-frame");
  var info = $("#detail-info");

  function name(card) { return card.dataset.src.split("/").pop(); }
  function show(i) {
    var list = visibleCards();
    if (!list.length) return;
    current = (i + list.length) % list.length;
    var card = list[current];
    var title = card.dataset.title || "";
    frame.textContent = "";
    var el;
    if (card.dataset.kind === "video") {
      el = document.createElement("video");
      el.controls = true; el.autoplay = true; el.playsInline = true; el.loop = true;
    } else {
      el = document.createElement("img");
      el.alt = title || name(card);
    }
    el.src = card.dataset.src;
    frame.appendChild(el);
    info.textContent = "";
    if (title) { var h = document.createElement("h2"); h.textContent = title; info.appendChild(h); }
    var pos = document.createElement("span"); pos.className = "pos"; pos.textContent = (current + 1) + " / " + list.length;
    var open = document.createElement("a"); open.href = card.dataset.src; open.target = "_blank"; open.rel = "noopener"; open.textContent = "Original";
    if (!title) { var spacer = document.createElement("span"); spacer.style.flex = "1"; info.appendChild(spacer); }
    info.appendChild(pos); info.appendChild(open);
    history.replaceState(null, "", "#/" + encodeURIComponent(name(card)));
    var multi = list.length > 1;
    $$(".nav").forEach(function (b) { b.hidden = !multi; });
  }
  function openAt(card) {
    var i = visibleCards().indexOf(card);
    if (i < 0) return;
    lastFocus = card;
    detail.hidden = false;
    document.body.classList.add("lock");
    show(i);
    $(".close").focus();
  }
  function close() {
    if (detail.hidden) return;
    detail.hidden = true;
    frame.textContent = ""; // stops any playing video
    document.body.classList.remove("lock");
    history.replaceState(null, "", location.pathname + location.search);
    if (lastFocus) lastFocus.focus({ preventScroll: true });
  }

  cards.forEach(function (card) {
    card.addEventListener("click", function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
      e.preventDefault();
      openAt(card);
    });
  });
  $$("[data-action]").forEach(function (b) {
    b.addEventListener("click", function () {
      var a = b.dataset.action;
      if (a === "close") close();
      else if (a === "prev") show(current - 1);
      else if (a === "next") show(current + 1);
    });
  });
  document.addEventListener("keydown", function (e) {
    if (detail.hidden) return;
    if (e.key === "Escape") close();
    else if (e.key === "ArrowLeft") show(current - 1);
    else if (e.key === "ArrowRight") show(current + 1);
  });

  /* Swipe left and right on touch screens. */
  var touchX = null, touchY = null;
  var media = $(".detail-media");
  media.addEventListener("touchstart", function (e) { touchX = e.touches[0].clientX; touchY = e.touches[0].clientY; }, { passive: true });
  media.addEventListener("touchend", function (e) {
    if (touchX === null) return;
    var dx = e.changedTouches[0].clientX - touchX, dy = e.changedTouches[0].clientY - touchY;
    touchX = touchY = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) show(current + (dx < 0 ? 1 : -1));
  }, { passive: true });

  /* A link like #/IMG_7673.jpg opens that item. */
  var m = location.hash.match(/^#\/(.+)$/);
  if (m) {
    var wanted = decodeURIComponent(m[1]);
    var hit = cards.filter(function (c) { return name(c) === wanted; })[0];
    if (hit) openAt(hit);
  }
})();
