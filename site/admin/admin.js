/* Manage page: uploads, edits and deletes through the GitHub API, straight from the browser.
   Needs a fine-grained access token for this one repository (Contents: read and write), kept in this browser's localStorage.
   Every action is one commit on main; the Pages workflow then rebuilds the site. */
(function () {
  "use strict";

  var OWNER = "Yuuki4Malfoid", REPO = "gallery", BRANCH = "main";
  var API = "https://api.github.com/repos/" + OWNER + "/" + REPO;
  var TOKEN_KEY = "yuuki-gallery-token";
  var IMAGE_RE = /\.(jpe?g|png|webp|gif)$/i, VIDEO_RE = /\.(mp4|webm|mov)$/i;
  var MAX_BYTES = 90 * 1024 * 1024; // the GitHub API refuses blobs over 100 MB
  var FIELDS = ["title", "date", "tags", "description", "tool", "prompt", "link"];

  var token = "";
  var items = [];      // [{path, name, kind}] currently in the repo
  var info = {};       // info.json as an object
  var order = null;    // order.json as a list of names (null when there is none)
  var dirty = false;   // the list was dragged and the order is not saved yet
  var pending = [];    // files chosen but not uploaded yet
  var busy = false;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- status line ---------- */
  function say(msg, kind) {
    var el = $("#status");
    el.hidden = !msg;
    el.className = "status" + (kind ? " " + kind : "");
    el.innerHTML = msg || "";
    if (msg) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  function setBusy(b) {
    busy = b;
    document.querySelectorAll("button, input").forEach(function (el) { if (el.id !== "token") el.disabled = b; });
  }

  /* ---------- GitHub API ---------- */
  function gh(path, opts) {
    opts = opts || {};
    var url = path.indexOf("http") === 0 ? path : API + path;
    return fetch(url, {
      method: opts.method || "GET",
      headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + token,
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json"
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: "no-store"
    }).then(function (r) {
      return r.text().then(function (t) {
        var data = null;
        try { data = t ? JSON.parse(t) : null; } catch (e) { /* not JSON */ }
        if (!r.ok) {
          var err = new Error((data && data.message) || ("GitHub answered " + r.status));
          err.status = r.status;
          throw err;
        }
        return data;
      });
    });
  }
  function explain(err) {
    if (err.status === 401) return "GitHub did not accept the token. Sign out and paste a new one.";
    if (err.status === 403 || err.status === 404) return "The token cannot change this gallery. Check that it is for the repository “" + REPO + "” with Contents set to Read and write. (" + esc(err.message) + ")";
    if (err.status === 422 || err.status === 409) return "The gallery changed while you were working. Nothing was lost: reload this page and try again. (" + esc(err.message) + ")";
    if (err instanceof TypeError) return "No connection to GitHub. Check your network and try again.";
    return esc(err.message || String(err));
  }

  function b64ToText(b64) {
    var bin = atob(b64.replace(/\s/g, ""));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function fileToB64(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(",")[1]); };
      r.onerror = function () { reject(new Error("Could not read " + file.name)); };
      r.readAsDataURL(file);
    });
  }

  /* Read the current state of the repository: head commit, file list and info.json. */
  function load() {
    return gh("/git/ref/heads/" + BRANCH).then(function (ref) {
      var commitSha = ref.object.sha;
      return gh("/git/commits/" + commitSha).then(function (commit) {
        return gh("/git/trees/" + commit.tree.sha + "?recursive=1").then(function (tree) {
          var list = [], infoSha = null, orderSha = null;
          tree.tree.forEach(function (e) {
            if (e.type !== "blob") return;
            if (e.path === "info.json") infoSha = e.sha;
            if (e.path === "order.json") orderSha = e.sha;
            var m = e.path.match(/^(images|videos)\/([^/]+)$/);
            if (!m) return;
            if (m[1] === "images" ? IMAGE_RE.test(m[2]) : VIDEO_RE.test(m[2])) {
              list.push({ path: e.path, name: m[2], kind: m[1] === "images" ? "image" : "video" });
            }
          });
          list.sort(function (a, b) { return a.name < b.name ? 1 : -1; });
          var done = function (text, orderText) {
            order = null;
            try { var o = orderText ? JSON.parse(orderText) : null; if (Array.isArray(o)) order = o.map(String); } catch (e) { order = null; }
            try { info = text ? JSON.parse(text) : {}; } catch (e) { throw new Error("info.json in the gallery is not valid JSON"); }
            if (!info || typeof info !== "object" || Array.isArray(info)) info = {};
            items = list;
            dirty = false;
            return { commitSha: commitSha, treeSha: commit.tree.sha };
          };
          var getText = function (sha) { return sha ? gh("/git/blobs/" + sha).then(function (b) { return b64ToText(b.content); }) : Promise.resolve(""); };
          // the order the website currently shows, used until the first drag saves an order.json
          return Promise.all([getText(infoSha), getText(orderSha), siteNames()]).then(function (r) {
            var head = done(r[0], r[1]);
            sortItems(r[2]);
            return head;
          });
        });
      });
    });
  }

  /* The order the live website shows, read from its page; [] when it cannot be read. */
  function siteNames() {
    return fetch("../", { cache: "no-store" }).then(function (r) { return r.text(); }).then(function (html) {
      var m = html.match(/<script id="gallery-data"[^>]*>([\s\S]*?)<\/script>/);
      var data = m ? JSON.parse(m[1]) : [];
      var list = Array.isArray(data) ? data : (data.items || []);
      return list.slice().sort(function (a, b) { return a.order - b.order; }).map(function (e) { return e.id; });
    }).catch(function () { return []; });
  }
  /* Same rule as the build: files not in order.json come first, then the listed ones. Without order.json, follow the website. */
  function sortItems(siteList) {
    var rank = {}, base = order && order.length ? order : siteList;
    base.forEach(function (n, i) { rank[n] = i; });
    var fresh = items.filter(function (i) { return rank[i.name] === undefined; });
    var known = items.filter(function (i) { return rank[i.name] !== undefined; }).sort(function (a, b) { return rank[a.name] - rank[b.name]; });
    items = fresh.concat(known);
  }

  /* One commit with several changes: adds = [{path, b64 | text}], removes = [paths]; newInfo replaces info.json. */
  function commit(message, adds, removes, newInfo, onProgress) {
    return load().then(function (head) {
      var entries = [];
      var chain = Promise.resolve();
      var total = adds.length + 1, n = 0;
      adds.forEach(function (a) {
        chain = chain.then(function () {
          if (onProgress) onProgress(++n, total, a.path);
          return gh("/git/blobs", { method: "POST", body: a.text != null ? { content: a.text, encoding: "utf-8" } : { content: a.b64, encoding: "base64" } }).then(function (b) {
            entries.push({ path: a.path, mode: "100644", type: "blob", sha: b.sha });
          });
        });
      });
      chain = chain.then(function () {
        return gh("/git/blobs", { method: "POST", body: { content: JSON.stringify(newInfo, null, 2) + "\n", encoding: "utf-8" } }).then(function (b) {
          entries.push({ path: "info.json", mode: "100644", type: "blob", sha: b.sha });
        });
      });
      return chain.then(function () {
        removes.forEach(function (p) { entries.push({ path: p, mode: "100644", type: "blob", sha: null }); });
        return gh("/git/trees", { method: "POST", body: { base_tree: head.treeSha, tree: entries } });
      }).then(function (tree) {
        return gh("/git/commits", { method: "POST", body: { message: message, tree: tree.sha, parents: [head.commitSha] } });
      }).then(function (c) {
        return gh("/git/refs/heads/" + BRANCH, { method: "PATCH", body: { sha: c.sha } });
      });
    });
  }

  var DONE_MSG = "Saved. The website updates in about a minute.";

  /* ---------- info helpers ---------- */
  function cleanFields(raw) {
    var out = {};
    FIELDS.forEach(function (k) {
      var v = (raw[k] || "").trim();
      if (!v) return;
      out[k] = k === "tags" ? v.split(",").map(function (t) { return t.trim().replace(/^#/, ""); }).filter(Boolean) : v;
    });
    return out;
  }
  function tagsText(v) { return Array.isArray(v) ? v.join(", ") : (v || ""); }
  function readForm(form) {
    var raw = {};
    FIELDS.forEach(function (k) { var el = form.elements[k]; if (el) raw[k] = el.value; });
    return raw;
  }
  function fieldsHtml(f, idp) {
    f = f || {};
    return '<label>Title<input type="text" name="title" value="' + esc(f.title) + '" autocomplete="off"></label>' +
      '<label>Tags (separate with commas)<input type="text" name="tags" value="' + esc(tagsText(f.tags)) + '" autocomplete="off" autocapitalize="off"></label>' +
      '<details class="more"><summary>More details</summary><div class="fields">' +
      '<label>Date<input type="date" name="date" value="' + esc(f.date) + '"></label>' +
      '<label>Description<textarea name="description">' + esc(f.description) + '</textarea></label>' +
      '<label>Tool<input type="text" name="tool" value="' + esc(f.tool) + '" autocomplete="off"></label>' +
      '<label>Prompt<textarea name="prompt">' + esc(f.prompt) + '</textarea></label>' +
      '<label>Link (for example the X post)<input type="text" name="link" value="' + esc(f.link) + '" inputmode="url" autocapitalize="off" autocomplete="off"></label>' +
      "</div></details>";
  }
  function rawUrl(path) {
    return "https://raw.githubusercontent.com/" + OWNER + "/" + REPO + "/" + BRANCH + "/" + path.split("/").map(encodeURIComponent).join("/");
  }
  function thumbHtml(it, src) {
    return it.kind === "video"
      ? '<video class="thumb-sm" src="' + esc(src) + '#t=0.1" muted playsinline preload="metadata"></video>'
      : '<img class="thumb-sm" src="' + esc(src) + '" alt="" loading="lazy">';
  }

  /* ---------- upload ---------- */
  function safeName(name) {
    return name.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+\./g, ".").replace(/^[-.]+|-+$/g, "") || "file";
  }
  function uniqueName(name, taken) {
    if (!taken[name]) return name;
    var dot = name.lastIndexOf("."), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
    var stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12);
    var cand = base + "-" + stamp + ext, i = 2;
    while (taken[cand]) cand = base + "-" + stamp + "-" + (i++) + ext;
    return cand;
  }
  function renderPending() {
    var box = $("#pending");
    box.innerHTML = "";
    pending.forEach(function (p, i) {
      var d = document.createElement("div");
      d.className = "item";
      var url = URL.createObjectURL(p.file);
      d.innerHTML = '<div class="head">' + thumbHtml(p, url) + '<div class="meta"><div class="name">' + esc(p.name) + '</div><div class="sub">' +
        (p.file.size / 1048576).toFixed(1) + " MB · " + (p.kind === "video" ? "clip" : "picture") + '</div></div>' +
        '<button type="button" class="linkish" data-drop="' + i + '">Remove</button></div>' +
        '<form onsubmit="return false">' + fieldsHtml({}) + "</form>";
      p.form = $("form", d);
      box.appendChild(d);
    });
    $("#upload").hidden = pending.length === 0;
    $("#upload").textContent = "Upload " + pending.length + (pending.length === 1 ? " file" : " files");
  }
  function addFiles(fileList) {
    var taken = {};
    items.forEach(function (it) { taken[it.name] = true; });
    pending.forEach(function (p) { taken[p.name] = true; });
    var rejected = [];
    Array.prototype.forEach.call(fileList, function (file) {
      var name = safeName(file.name);
      var kind = IMAGE_RE.test(name) ? "image" : VIDEO_RE.test(name) ? "video" : null;
      if (!kind) { rejected.push(file.name + " (this file type is not supported)"); return; }
      if (file.size > MAX_BYTES) { rejected.push(file.name + " (over 90 MB)"); return; }
      name = uniqueName(name, taken);
      taken[name] = true;
      pending.push({ file: file, name: name, kind: kind });
    });
    renderPending();
    if (rejected.length) say("Skipped: " + rejected.map(esc).join("; "), "err"); else say("");
  }
  function upload() {
    if (!pending.length || busy) return;
    var batch = pending.slice();
    setBusy(true);
    say("Preparing " + batch.length + (batch.length === 1 ? " file…" : " files…"));
    var adds = [], newInfo = {};
    Object.keys(info).forEach(function (k) { newInfo[k] = info[k]; });
    var chain = Promise.resolve();
    batch.forEach(function (p) {
      chain = chain.then(function () { return fileToB64(p.file); }).then(function (b64) {
        var path = (p.kind === "image" ? "images/" : "videos/") + p.name;
        adds.push({ path: path, b64: b64 });
        var f = cleanFields(readForm(p.form));
        if (Object.keys(f).length) newInfo[p.name] = f;
      });
    });
    chain.then(function () {
      var msg = "Add " + batch.length + (batch.length === 1 ? " file" : " files") + " from the manage page";
      return commit(msg, adds, [], newInfo, function (n, total) { say("Uploading " + n + " of " + (total - 1) + "…"); });
    }).then(function () {
      pending = []; renderPending();
      return load();
    }).then(function () {
      renderItems(); say(DONE_MSG, "ok");
    }).catch(function (err) { say(explain(err), "err"); }).then(function () { setBusy(false); });
  }

  /* ---------- manage ---------- */
  function renderItems() {
    var box = $("#items");
    $("#count").textContent = items.length ? "(" + items.length + ")" : "";
    if (!items.length) { box.innerHTML = '<p class="hint">Nothing here yet. Add your first picture above.</p>'; return; }
    box.innerHTML = "";
    $("#order-bar").hidden = !dirty;
    items.forEach(function (it) {
      var f = info[it.name] || {};
      var d = document.createElement("details");
      d.className = "item";
      d.dataset.name = it.name;
      d.innerHTML = '<summary><span class="handle" title="Drag to reorder" aria-label="Drag to reorder">⠿</span>' + thumbHtml(it, rawUrl(it.path)) + '<div class="meta"><div class="name">' + esc(f.title || it.name) + '</div><div class="sub">' +
        esc(f.title ? it.name : (it.kind === "video" ? "clip" : "picture")) + (f.date ? " · " + esc(f.date) : "") + '</div></div></summary>' +
        '<form onsubmit="return false">' + fieldsHtml(f) +
        '<div class="actions"><button type="button" class="btn primary" data-save="' + esc(it.name) + '">Save</button>' +
        '<button type="button" class="btn danger" data-delete="' + esc(it.name) + '">Delete</button></div></form>';
      box.appendChild(d);
    });
  }
  /* ---------- drag to reorder (pointer events, so it works with a finger too) ---------- */
  var drag = null;
  function onDragStart(ev) {
    var h = ev.target.closest && ev.target.closest(".handle");
    if (!h || busy) return;
    var el = h.closest(".item");
    ev.preventDefault();
    drag = { el: el, id: ev.pointerId, y: ev.clientY };
    el.classList.add("dragging");
    h.setPointerCapture(ev.pointerId);
    drag.h = h;
    drag.timer = setInterval(autoScroll, 16);
  }
  function autoScroll() {
    if (!drag) return;
    var edge = 70, y = drag.y;
    if (y < edge) window.scrollBy(0, -Math.ceil((edge - y) / 5));
    else if (y > window.innerHeight - edge) window.scrollBy(0, Math.ceil((y - (window.innerHeight - edge)) / 5));
    moveTo(y);
  }
  function moveTo(y) {
    var box = $("#items");
    var sibs = Array.prototype.filter.call(box.children, function (c) { return c !== drag.el; });
    var before = null;
    for (var i = 0; i < sibs.length; i++) {
      var r = sibs[i].getBoundingClientRect();
      if (y < r.top + r.height / 2) { before = sibs[i]; break; }
    }
    if (before !== drag.el.nextSibling) box.insertBefore(drag.el, before);
  }
  function onDragMove(ev) { if (drag && ev.pointerId === drag.id) { drag.y = ev.clientY; moveTo(ev.clientY); } }
  function onDragEnd(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    clearInterval(drag.timer);
    drag.el.classList.remove("dragging");
    var names = Array.prototype.map.call($("#items").children, function (c) { return c.dataset.name; });
    var before = items.map(function (i) { return i.name; }).join("\n");
    if (names.join("\n") !== before) {
      items = names.map(find);
      dirty = true;
      $("#order-bar").hidden = false;
    }
    drag = null;
  }
  function saveOrder() {
    var names = items.map(function (i) { return i.name; });
    setBusy(true); say("Saving the order…");
    commit("Reorder the gallery", [{ path: "order.json", text: JSON.stringify(names, null, 2) + "\n" }], [], info).then(load).then(function () {
      renderItems(); say(DONE_MSG, "ok");
    }).catch(function (err) { say(explain(err), "err"); }).then(function () { setBusy(false); });
  }
  function cancelOrder() { setBusy(true); load().then(function () { renderItems(); say(""); }).catch(function (err) { say(explain(err), "err"); }).then(function () { setBusy(false); }); }

  function find(name) { return items.filter(function (i) { return i.name === name; })[0]; }
  function saveItem(name) {
    var form = $('#items details[data-name="' + CSS.escape(name) + '"] form');
    var newInfo = {};
    Object.keys(info).forEach(function (k) { newInfo[k] = info[k]; });
    var f = cleanFields(readForm(form));
    if (Object.keys(f).length) newInfo[name] = f; else delete newInfo[name];
    setBusy(true); say("Saving…");
    commit("Update details of " + name, [], [], newInfo).then(load).then(function () {
      renderItems(); say(DONE_MSG, "ok");
    }).catch(function (err) { say(explain(err), "err"); }).then(function () { setBusy(false); });
  }
  function deleteItem(name) {
    var it = find(name);
    if (!it || !window.confirm("Delete " + name + " from the gallery? This cannot be undone from this page.")) return;
    var newInfo = {};
    Object.keys(info).forEach(function (k) { if (k !== name) newInfo[k] = info[k]; });
    setBusy(true); say("Deleting…");
    var adds = order ? [{ path: "order.json", text: JSON.stringify(order.filter(function (n) { return n !== name; }), null, 2) + "\n" }] : [];
    commit("Delete " + name, adds, [it.path], newInfo).then(load).then(function () {
      renderItems(); say(DONE_MSG, "ok");
    }).catch(function (err) { say(explain(err), "err"); }).then(function () { setBusy(false); });
  }

  /* ---------- start ---------- */
  function showApp(login) {
    $("#setup").hidden = true;
    $("#app").hidden = false;
    $("#who").textContent = "Signed in as " + login;
    setBusy(true);
    say("Loading the gallery…");
    return load().then(function () {
      renderItems(); say("");
    }).catch(function (err) { say(explain(err), "err"); }).then(function () { setBusy(false); });
  }
  function signIn(newToken) {
    token = newToken;
    setBusy(true); say("Checking the token…");
    return gh("").then(function (repo) {
      if (!repo.permissions || !repo.permissions.push) throw Object.assign(new Error("the token has no write access"), { status: 403 });
      return gh("https://api.github.com/user");
    }).then(function (user) {
      try { localStorage.setItem(TOKEN_KEY, newToken); } catch (e) { /* private mode: stays for this visit only */ }
      setBusy(false);
      return showApp(user.login);
    }).catch(function (err) {
      token = ""; setBusy(false);
      $("#setup").hidden = false; $("#app").hidden = true;
      say(explain(err), "err");
    });
  }

  $("#token-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var t = $("#token").value.trim();
    if (t) signIn(t);
  });
  $("#files").addEventListener("change", function (ev) { addFiles(ev.target.files); ev.target.value = ""; });
  $("#upload").addEventListener("click", upload);
  $("#save-order").addEventListener("click", saveOrder);
  $("#cancel-order").addEventListener("click", cancelOrder);
  $("#items").addEventListener("pointerdown", onDragStart);
  $("#items").addEventListener("pointermove", onDragMove);
  $("#items").addEventListener("pointerup", onDragEnd);
  $("#items").addEventListener("pointercancel", onDragEnd);
  $("#items").addEventListener("click", function (ev) { if (ev.target.closest(".handle")) ev.preventDefault(); });
  $("#signout").addEventListener("click", function () {
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ }
    token = ""; pending = []; items = []; info = {}; order = null; dirty = false;
    $("#app").hidden = true; $("#setup").hidden = false; $("#token").value = "";
    $("#who").textContent = "Upload, describe and delete pictures and clips.";
    say("");
  });
  document.addEventListener("click", function (ev) {
    var t = ev.target;
    if (t.dataset && t.dataset.drop !== undefined) { pending.splice(+t.dataset.drop, 1); renderPending(); }
    else if (t.dataset && t.dataset.save) saveItem(t.dataset.save);
    else if (t.dataset && t.dataset.delete) deleteItem(t.dataset.delete);
  });

  var saved = null;
  try { saved = localStorage.getItem(TOKEN_KEY); } catch (e) { /* ignore */ }
  if (saved) signIn(saved); else $("#setup").hidden = false;
})();
