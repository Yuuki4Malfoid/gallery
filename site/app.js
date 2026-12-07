/* Gallery front end: plain JS, no build step. The data is embedded in index.html (scripts/build_site.py).
   Every field of an item is optional; whatever is empty is simply not shown. */
(function () {
  "use strict";
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";

  var MEDIA_NAMES = { image: "Images", video: "Clips" };

  var entries = [], byId = {};
  var state = { q: "", sort: "newest", media: [], tag: [] };
  var visible = [];
  var current = null; // id shown in the viewer
  var lastFocus = null;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtDate(d) {
    if (!d) return "";
    var p = String(d).split("-");
    if (p.length !== 3) return d;
    var dt = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return dt.toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  }

  /* ---------- search, filter, sort ---------- */
  function haystack(e) {
    return [e.id, e.title, e.description, e.tool, e.prompt, e.tags.join(" ")].join(" ").toLowerCase();
  }
  function matches(e) {
    if (state.media.length && state.media.indexOf(e.kind) < 0) return false;
    if (state.tag.length && !state.tag.some(function (t) { return e.tags.indexOf(t) >= 0; })) return false;
    var words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    return words.every(function (w) { return e._h.indexOf(w) >= 0; });
  }
  function sortList(list) {
    var dir = state.sort === "oldest" ? -1 : 1; // `order` is the position in the newest-first order
    return list.slice().sort(function (a, b) { return (a.order - b.order) * dir; });
  }

  /* ---------- controls ---------- */
  var kinds = [], allTags = [];
  function chipRow(facet, values, labelFn, countFn) {
    var row = $('.chip-row[data-facet="' + facet + '"]');
    row.hidden = values.length === 0;
    var chips = $(".chips", row);
    chips.replaceChildren.apply(chips, values.map(function (v) {
      var b = document.createElement("button");
      b.className = "chip"; b.type = "button"; b.dataset.facet = facet; b.dataset.value = v;
      b.setAttribute("aria-pressed", String(state[facet].indexOf(v) >= 0));
      b.innerHTML = esc(labelFn(v)) + '<span class="n">' + countFn(v) + "</span>";
      return b;
    }));
  }
  function renderControls() {
    chipRow("media", kinds.length > 1 ? kinds : [], function (k) { return MEDIA_NAMES[k]; },
      function (k) { return entries.filter(function (e) { return e.kind === k; }).length; });
    chipRow("tag", allTags, function (t) { return "#" + t; },
      function (t) { return entries.filter(function (e) { return e.tags.indexOf(t) >= 0; }).length; });

    var pills = [];
    state.media.forEach(function (v) { pills.push(["media", v, MEDIA_NAMES[v]]); });
    state.tag.forEach(function (v) { pills.push(["tag", v, "#" + v]); });
    if (state.q.trim()) pills.unshift(["q", "", "“" + state.q.trim() + "”"]);
    var html = pills.map(function (p) {
      return '<button type="button" class="pill" data-remove="' + p[0] + '" data-value="' + esc(p[1]) + '">' + esc(p[2]) + "<i>×</i></button>";
    }).join("");
    $("#active").innerHTML = html;
    $("#mini-pills").innerHTML = html || '<span class="mini-empty">No filters</span>';
    var badge = $("#filter-count");
    badge.hidden = !pills.length; badge.textContent = pills.length;

    var total = entries.length, n = visible.length;
    $("#result-count").innerHTML = n === total ? "<b>" + total + "</b> " + (total === 1 ? "item" : "items") : "<b>" + n + "</b> of " + total + " items";
    $("#mini-count").innerHTML = "<b>" + n + "</b>" + (n === total ? '<span class="tot"> items</span>' : '<span class="tot"> / ' + total + "</span>");
  }

  /* ---------- grid ---------- */
  function cardNode(e, i) {
    var a = document.createElement("a");
    a.className = "card"; a.href = "#/" + encodeURIComponent(e.id); a.dataset.id = e.id;
    var thumb = document.createElement("div"); thumb.className = "thumb";
    var m;
    if (e.kind === "video") {
      m = document.createElement("video");
      m.muted = true; m.playsInline = true; m.preload = "metadata"; m.setAttribute("aria-label", e.title || e.id);
      m.addEventListener("loadeddata", function () { m.classList.add("loaded"); });
      m.addEventListener("error", function () { m.classList.add("loaded"); });
      m.src = e.src + "#t=0.1";
    } else {
      m = document.createElement("img");
      m.alt = e.title || e.id; m.decoding = "async"; m.loading = i < 8 ? "eager" : "lazy";
      m.addEventListener("load", function () { m.classList.add("loaded"); });
      m.src = e.src;
    }
    thumb.appendChild(m);
    a.appendChild(thumb);
    var badges = document.createElement("div"); badges.className = "card-badges";
    if (e.kind === "video") badges.innerHTML = '<span class="badge video">▶ Clip</span>';
    a.appendChild(badges);
    if (e.title || e.date) {
      var body = document.createElement("div"); body.className = "card-body";
      body.innerHTML = (e.title ? "<h3>" + esc(e.title) + "</h3>" : "") + (e.date ? '<p class="card-meta">' + esc(fmtDate(e.date)) + "</p>" : "");
      a.appendChild(body);
    }
    return a;
  }
  function render() {
    visible = sortList(entries.filter(matches));
    renderControls();
    var grid = $("#grid");
    grid.replaceChildren.apply(grid, visible.map(cardNode));
    wheelSet(visible);
    $("#empty").hidden = visible.length > 0 || !entries.length;
    if (!entries.length) { var p = $("#empty"); p.hidden = false; p.textContent = "No media yet."; }
  }

  /* ---------- viewer ---------- */
  function navList() {
    return visible.some(function (e) { return e.id === current; }) ? visible : sortList(entries);
  }
  function openDetail(id) {
    var e = byId[id];
    if (!e) { closeDetail(true); return; }
    var wasOpen = !$("#detail").hidden;
    if (!wasOpen) lastFocus = document.activeElement;
    current = id;
    $("#detail").hidden = false;
    document.body.classList.add("lock");
    renderMedia(e);
    renderInfo(e);
    document.title = (e.title ? e.title + " · " : "") + "Yuuki Gallery";
    var list = navList(), i = list.findIndex(function (x) { return x.id === id; });
    [list[i - 1], list[i + 1]].forEach(function (n) { if (n && n.kind === "image") { var im = new Image(); im.src = n.src; } });
    if (!wasOpen) $(".close").focus({ preventScroll: true });
  }
  function renderMedia(e) {
    var frame = $("#media-frame");
    if (e.kind === "video") {
      frame.innerHTML = '<video controls playsinline loop autoplay preload="metadata" src="' + esc(e.src) + '"></video>';
    } else {
      frame.innerHTML = '<a href="' + esc(e.src) + '" target="_blank" rel="noopener" title="Open full image"><img src="' + esc(e.src) + '" alt="' + esc(e.title || e.id) + '"></a>';
    }
    var multi = navList().length > 1;
    $$(".nav").forEach(function (b) { b.hidden = !multi; });
  }
  function link(href, text) { return href ? '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(text) + "</a>" : ""; }
  function section(title, inner) { return inner ? '<div class="d-section"><h4>' + title + "</h4>" + inner + "</div>" : ""; }
  function renderInfo(e) {
    var h = [];
    if (e.kind === "video") h.push('<div class="d-kicker"><span class="badge video">▶ Clip</span></div>');
    if (e.title) h.push('<h2 id="d-title">' + esc(e.title) + "</h2>");
    if (e.date) h.push('<p class="d-sub">' + esc(fmtDate(e.date)) + "</p>");
    if (e.description) h.push(section("Description", '<p class="d-desc">' + esc(e.description) + "</p>"));
    if (e.tool) h.push(section("Details", '<dl class="facts"><dt>Tool</dt><dd>' + esc(e.tool) + "</dd></dl>"));
    if (e.tags.length) {
      h.push(section("Tags", '<div class="tags">' + e.tags.map(function (t) {
        return '<button class="tag" data-tag="' + esc(t) + '">#' + esc(t) + "</button>";
      }).join("") + "</div>"));
    }
    if (e.prompt) {
      h.push(section("Prompt", '<details class="prompt"' + (state.q ? " open" : "") + '><summary><span>Full prompt</span><span class="preview">' + esc(e.prompt.slice(0, 90)) +
        '…</span><button class="copy" data-copy="prompt">Copy</button></summary><p class="prompt-text">' + esc(e.prompt) + "</p></details>"));
    }
    if (e.link) h.push(section("Link", '<div class="links">' + link(e.link, e.linkLabel) + "</div>"));
    var info = $("#detail-info");
    var has = h.length > 0;
    $(".detail-panel").classList.toggle("no-info", !has);
    if (has) h.push('<p class="hint">← → to browse · Esc to close · swipe on mobile</p>');
    info.innerHTML = h.join("");
    info.scrollTop = 0;
    if (window.matchMedia("(max-width: 900px)").matches) $(".detail-panel").scrollTop = 0;
  }
  function closeDetail(replace) {
    if ($("#detail").hidden) return;
    $("#detail").hidden = true;
    document.body.classList.remove("lock");
    var v = $("#media-frame video"); if (v) v.pause();
    $("#media-frame").innerHTML = "";
    var id = current; current = null;
    document.title = "Yuuki Gallery";
    if (location.hash) {
      if (!replace && history.state && history.state.fromGrid) history.back();
      else history.replaceState(null, "", location.pathname + location.search);
    }
    var card = id && $('.card[data-id="' + CSS.escape(id) + '"]');
    if (card) card.focus({ preventScroll: false }); else if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function step(dir) {
    if (!current) return;
    var list = navList(), i = list.findIndex(function (x) { return x.id === current; });
    var n = list[(i + dir + list.length) % list.length];
    if (!n) return;
    history.replaceState(history.state, "", location.pathname + location.search + "#/" + encodeURIComponent(n.id));
    openDetail(n.id);
  }
  function route() {
    var m = location.hash.match(/^#\/(.+)$/);
    if (m) openDetail(decodeURIComponent(m[1]));
    else closeDetail(true);
  }

  /* ---------- featured wheel ---------- */
  // Shuffled once per load (a random rank per image), then follows the active search and filters. Animated with
  // requestAnimationFrame: the item list is doubled so the strip loops seamlessly; the item nearest the centre is
  // drawn a little larger and brighter. Pauses on hover, touch, drag, a hidden tab or when collapsed.
  var wheel = { rank: {}, items: [], offset: 0, half: 0, hover: false, touchUntil: 0, dragging: false,
    justDragged: false, last: 0, raf: 0, speed: 38, key: "" };
  var reducedMq = window.matchMedia("(prefers-reduced-motion: reduce)");
  function wheelOn() { return !$("#wheel").classList.contains("off"); }
  function wheelSet(list) {
    var key = list.map(function (e) { return e.id; }).join(",");
    if (key === wheel.key) return;
    wheel.key = key;
    var pics = list.filter(function (e) { return e.kind === "image"; }).sort(function (a, b) {
      return wheel.rank[a.id] - wheel.rank[b.id];
    });
    $("#wheel").hidden = pics.length < 3;
    var reduced = reducedMq.matches;
    var seq = reduced ? pics : pics.concat(pics);
    var frag = document.createDocumentFragment();
    seq.forEach(function (e, i) {
      var a = document.createElement("a");
      a.className = "wheel-item";
      a.href = "#/" + encodeURIComponent(e.id);
      a.dataset.id = e.id;
      a.title = e.title;
      a.draggable = false;
      if (i >= pics.length) { a.tabIndex = -1; a.setAttribute("aria-hidden", "true"); }
      var img = document.createElement("img");
      img.alt = i >= pics.length ? "" : (e.title || e.id);
      img.loading = i < 8 ? "eager" : "lazy";
      img.decoding = "async";
      img.draggable = false;
      img.src = e.src;
      a.appendChild(img);
      frag.appendChild(a);
    });
    $("#wheel-track").replaceChildren(frag);
    wheel.items = Array.prototype.slice.call($("#wheel-track").children);
    $("#wheel").classList.toggle("reduced", reduced);
    wheel.offset = 0;
    wheelMeasure();
    wheelPaint();
  }
  function wheelMeasure() {
    var n = wheel.items.length / 2;
    wheel.half = n && wheel.items[n] ? wheel.items[n].offsetLeft - wheel.items[0].offsetLeft : 0;
  }
  function wheelPaint() {
    if (reducedMq.matches || !wheel.items.length) return;
    if (!wheel.half) wheelMeasure();
    if (wheel.half) wheel.offset = ((wheel.offset % wheel.half) + wheel.half) % wheel.half;
    $("#wheel-track").style.transform = "translate3d(" + (-wheel.offset).toFixed(1) + "px,0,0)";
    var vp = $("#wheel-viewport"), mid = vp.clientWidth / 2, span = Math.max(240, vp.clientWidth * 0.55), best = null, bestD = 1e9;
    wheel.items.forEach(function (it) {
      var c = it.offsetLeft + it.offsetWidth / 2 - wheel.offset, d = Math.abs(c - mid);
      if (c < -400 || c > vp.clientWidth + 400) return;
      var k = Math.max(0, 1 - d / span); // 1 at the centre, 0 towards the edges
      it.style.setProperty("--s", (0.84 + 0.18 * k * k).toFixed(3));
      it.style.setProperty("--b", (0.62 + 0.42 * k).toFixed(3));
      if (d < bestD) { bestD = d; best = it; }
    });
    wheel.items.forEach(function (it) { it.classList.toggle("center", it === best); });
  }
  function wheelPausedNow() {
    return wheel.hover || wheel.dragging || Date.now() < wheel.touchUntil || document.hidden || !wheelOn() ||
      !$("#detail").hidden || reducedMq.matches;
  }
  function wheelLoop(t) {
    wheel.raf = requestAnimationFrame(wheelLoop);
    var dt = wheel.last ? Math.min(0.05, (t - wheel.last) / 1000) : 0;
    wheel.last = t;
    if (wheelPausedNow()) return;
    var r = $("#wheel").getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return; // off screen: no work
    wheel.offset += wheel.speed * dt;
    wheelPaint();
  }
  function wheelSetOpen(open, save) {
    $("#wheel").classList.toggle("off", !open);
    $("#wheel-toggle").setAttribute("aria-expanded", String(open));
    $(".wheel-toggle-label", $("#wheel-toggle")).textContent = open ? "Hide" : "Show";
    $("#wheel-body").inert = !open;
    if (save) try { localStorage.setItem("yuuki-wheel", open ? "1" : "0"); } catch (err) { /* private mode */ }
    if (open) requestAnimationFrame(function () { wheelMeasure(); wheelPaint(); });
  }
  function wheelInit() {
    entries.forEach(function (e) { wheel.rank[e.id] = Math.random(); });
    var saved = null;
    try { saved = localStorage.getItem("yuuki-wheel"); } catch (err) { /* ignore */ }
    wheelSetOpen(saved !== "0", false);
    $("#wheel-toggle").addEventListener("click", function () { wheelSetOpen(!wheelOn(), true); });
    var vp = $("#wheel-viewport"), startX = 0, startOff = 0, down = false, pid = null;
    vp.addEventListener("mouseenter", function () { wheel.hover = true; });
    vp.addEventListener("mouseleave", function () { wheel.hover = false; });
    vp.addEventListener("pointerdown", function (ev) {
      if (reducedMq.matches || (ev.pointerType === "mouse" && ev.button !== 0)) return;
      down = true; pid = ev.pointerId; startX = ev.clientX; startOff = wheel.offset; wheel.justDragged = false;
      wheel.touchUntil = Date.now() + 1e9;
    });
    vp.addEventListener("pointermove", function (ev) {
      if (!down || ev.pointerId !== pid) return;
      var dx = ev.clientX - startX;
      if (!wheel.dragging && Math.abs(dx) > 6) {
        wheel.dragging = true; vp.classList.add("dragging");
        try { vp.setPointerCapture(pid); } catch (err) { /* ignore */ }
      }
      if (wheel.dragging) { wheel.offset = startOff - dx; wheelPaint(); }
    });
    function end(ev) {
      if (!down || (ev && ev.pointerId !== pid)) return;
      down = false;
      if (wheel.dragging) { wheel.justDragged = true; setTimeout(function () { wheel.justDragged = false; }, 60); }
      wheel.dragging = false; vp.classList.remove("dragging");
      wheel.touchUntil = Date.now() + (ev && ev.pointerType === "mouse" ? 0 : 2500); // touch: resume after a moment
    }
    vp.addEventListener("pointerup", end);
    vp.addEventListener("pointercancel", end);
    window.addEventListener("resize", function () { wheelMeasure(); wheelPaint(); });
    reducedMq.addEventListener && reducedMq.addEventListener("change", function () { wheel.key = ""; wheelSet(visible); });
    document.addEventListener("visibilitychange", function () { wheel.last = 0; });
    wheel.raf = requestAnimationFrame(wheelLoop);
  }

  /* ---------- collapsible sticky panel ---------- */
  var collapsed = false, hasFilters = false;
  function setAria() {
    [$("#mini"), $("#toggle-filters")].forEach(function (el) { el.setAttribute("aria-expanded", String(!collapsed)); });
    $("#toggle-filters").setAttribute("aria-label", collapsed ? "Show filters" : "Collapse filters");
    $("#mini").tabIndex = collapsed ? 0 : -1;
  }
  function syncExpandHeight() {
    var ex = $("#expand");
    ex.style.maxHeight = ex.scrollHeight + "px";
  }
  // Opens and closes only on the user's click / tap (collapsed by default) and stays as it is while scrolling.
  function setPanel(open) {
    if (open === !collapsed) return;
    var ex = $("#expand"), controls = $(".controls");
    if (!open) { ex.style.maxHeight = ex.scrollHeight + "px"; void ex.offsetHeight; }
    collapsed = !open;
    controls.classList.toggle("collapsed", collapsed);
    if (open) { ex.removeAttribute("aria-hidden"); ex.inert = false; syncExpandHeight(); }
    else { ex.style.maxHeight = "0px"; ex.setAttribute("aria-hidden", "true"); ex.inert = true; }
    setAria();
  }

  /* ---------- events ---------- */
  function toggleValue(facet, value) {
    var arr = state[facet], i = arr.indexOf(value);
    if (i >= 0) arr.splice(i, 1); else arr.push(value);
  }
  function copyText(text, btn) {
    var done = function () { btn.classList.add("done"); btn.textContent = "Copied"; setTimeout(function () { btn.classList.remove("done"); btn.textContent = "Copy"; }, 1400); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
    function fallback() {
      var ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); done(); } catch (err) { /* ignore */ } ta.remove();
    }
  }

  function bind() {
    var qTimer;
    $("#q").addEventListener("input", function (ev) {
      clearTimeout(qTimer);
      qTimer = setTimeout(function () { state.q = ev.target.value; render(); }, 120);
    });
    $("#sort").addEventListener("change", function (ev) { state.sort = ev.target.value; render(); });
    $("#toggle-filters").addEventListener("click", function (ev) { ev.stopPropagation(); setPanel(collapsed); });
    $(".controls").addEventListener("click", function (ev) {
      var chip = ev.target.closest(".chip");
      if (chip) { toggleValue(chip.dataset.facet, chip.dataset.value); render(); return; }
      var pill = ev.target.closest(".pill");
      if (pill) {
        if (pill.dataset.remove === "q") { state.q = ""; $("#q").value = ""; }
        else toggleValue(pill.dataset.remove, pill.dataset.value);
        render(); return;
      }
      // collapsed row: a click anywhere except the search box expands the panel
      if (hasFilters && collapsed && !ev.target.closest(".search")) setPanel(true);
    });
    $(".controls").addEventListener("keydown", function (ev) {
      if (collapsed && ev.target === $("#mini") && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); setPanel(true); }
      else if (!collapsed && hasFilters && ev.key === "Escape" && ev.target !== $("#q")) { ev.preventDefault(); setPanel(false); $("#toggle-filters").focus(); }
    });
    window.addEventListener("resize", function () { if (!collapsed) syncExpandHeight(); });
    document.addEventListener("click", function (ev) {
      var clear = ev.target.closest('[data-action="clear"]');
      if (clear) { state.q = ""; state.media = []; state.tag = []; $("#q").value = ""; render(); return; }
      var card = ev.target.closest(".card, .wheel-item");
      if (card && card.classList.contains("wheel-item") && wheel.justDragged) { ev.preventDefault(); return; }
      if (card && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && ev.button === 0) {
        ev.preventDefault();
        history.pushState({ fromGrid: true }, "", location.pathname + location.search + "#/" + encodeURIComponent(card.dataset.id));
        openDetail(card.dataset.id);
      }
    });
    $("#detail").addEventListener("click", function (ev) {
      var t = ev.target;
      var act = t.closest("[data-action]");
      if (act) {
        var a = act.dataset.action;
        if (a === "close") closeDetail(); else if (a === "prev") step(-1); else if (a === "next") step(1);
        return;
      }
      var tag = t.closest(".tag");
      if (tag) {
        state.tag = [tag.dataset.tag]; state.media = []; state.q = ""; $("#q").value = "";
        closeDetail(true);
        render();
        window.scrollTo({ top: $("#grid").offsetTop - 160, behavior: "smooth" });
        return;
      }
      var copy = t.closest(".copy");
      if (copy) { ev.preventDefault(); ev.stopPropagation(); copyText(byId[current].prompt, copy); }
    });
    document.addEventListener("keydown", function (ev) {
      var inField = /^(INPUT|TEXTAREA|SELECT)$/.test((ev.target.tagName || ""));
      if (!$("#detail").hidden) {
        if (ev.key === "Escape") { ev.preventDefault(); closeDetail(); }
        else if (ev.key === "ArrowLeft" && !inField) { ev.preventDefault(); step(-1); }
        else if (ev.key === "ArrowRight" && !inField) { ev.preventDefault(); step(1); }
        return;
      }
      if (ev.key === "/" && !inField) { ev.preventDefault(); $("#q").focus(); }
      else if (ev.key === "Escape" && ev.target === $("#q") && state.q) { state.q = ""; $("#q").value = ""; render(); }
    });
    var sx = 0, sy = 0, st = 0;
    var media = $(".detail-media");
    media.addEventListener("touchstart", function (ev) { var t = ev.changedTouches[0]; sx = t.clientX; sy = t.clientY; st = Date.now(); }, { passive: true });
    media.addEventListener("touchend", function (ev) {
      var t = ev.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (Date.now() - st < 700 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
    }, { passive: true });
    window.addEventListener("hashchange", route);
    window.addEventListener("popstate", route);
  }

  function init() {
    var data = JSON.parse($("#gallery-data").textContent);
    entries = data.items;
    entries.forEach(function (e) { e._h = haystack(e); byId[e.id] = e; });
    ["image", "video"].forEach(function (k) { if (entries.some(function (e) { return e.kind === k; })) kinds.push(k); });
    entries.forEach(function (e) { e.tags.forEach(function (t) { if (allTags.indexOf(t) < 0) allTags.push(t); }); });
    allTags.sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
    hasFilters = kinds.length > 1 || allTags.length > 0;
    $("#filters").hidden = !hasFilters;
    $("#toggle-filters").hidden = !hasFilters;
    $("#mini").hidden = !hasFilters;
    if (!entries.length) $(".searchbar").hidden = true;
    bind();
    wheelInit();
    render();
    if (hasFilters) setPanel(false); // start collapsed so the first images are on the first screen
    setAria();
    route();
  }
  init();
})();
