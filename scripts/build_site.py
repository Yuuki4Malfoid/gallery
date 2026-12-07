#!/usr/bin/env python3
"""Build the gallery page into _site/. Standard library only, no required fields.

Everything is optional:
  images/   any .jpg/.jpeg/.png/.webp/.gif, shown in the grid
  videos/   any .mp4/.webm/.mov, shown in the grid and played in the viewer
  captions.txt   optional, one line per file:  FILENAME | Title

Order: newest upload first (by the git commit that added the file); files added together are ordered by name.
The page itself lives in site/ (index.html, style.css, app.js).

    python3 scripts/build_site.py      # writes _site/
"""
import html
import os
import shutil
import subprocess
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "site")
OUT = os.path.join(ROOT, "_site")
SITE_URL = "https://yuuki4malfoid.github.io/gallery/"
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
VIDEO_EXT = {".mp4", ".webm", ".mov"}


def read_captions():
    path = os.path.join(ROOT, "captions.txt")
    captions = {}
    if not os.path.exists(path):
        return captions
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "|" not in line:
                continue
            name, title = line.split("|", 1)
            captions[name.strip()] = title.strip()
    return captions


def added_times():
    """Unix time of the commit that added each file, or {} when git history is not available."""
    try:
        out = subprocess.run(
            ["git", "-c", "core.quotepath=off", "log", "--diff-filter=A", "--name-only", "--format=@%ct"],
            cwd=ROOT, capture_output=True, text=True, check=True).stdout
    except (OSError, subprocess.CalledProcessError):
        return {}
    times, stamp = {}, 0
    for line in out.splitlines():
        if line.startswith("@"):
            stamp = int(line[1:])
        elif line.strip() and line not in times:  # log runs newest first; keep the newest add
            times[line] = stamp
    return times


def collect():
    times = added_times()
    items = []
    for folder, kind, exts in (("images", "image", IMAGE_EXT), ("videos", "video", VIDEO_EXT)):
        src = os.path.join(ROOT, folder)
        if not os.path.isdir(src):
            continue
        for name in os.listdir(src):
            if os.path.splitext(name)[1].lower() not in exts:
                continue
            rel = f"{folder}/{name}"
            ts = times.get(rel)
            if ts is None:
                ts = int(os.path.getmtime(os.path.join(src, name)))
            items.append({"kind": kind, "name": name, "rel": rel, "ts": ts})
    items.sort(key=lambda i: (-i["ts"], i["kind"] != "image", i["name"]))
    return items


def card(item, title):
    rel = html.escape(urllib.parse.quote(item["rel"]), quote=True)
    label = html.escape(title or item["name"], quote=True)
    if item["kind"] == "image":
        thumb = f'<img src="{rel}" alt="{label}" loading="lazy" decoding="async">'
        badge = ""
    else:
        thumb = f'<video src="{rel}#t=0.1" muted playsinline preload="metadata" aria-label="{label}"></video>'
        badge = '<span class="badge video">▶ Clip</span>'
    body = f'<div class="card-body"><h3>{html.escape(title)}</h3></div>' if title else ""
    return (f'    <a class="card" href="#/{html.escape(urllib.parse.quote(item["name"]), quote=True)}" '
            f'data-kind="{item["kind"]}" data-src="{rel}" data-title="{html.escape(title, quote=True)}">'
            f'<div class="thumb">{thumb}</div><div class="card-badges">{badge}</div>{body}</a>')


def chips(items):
    images = sum(1 for i in items if i["kind"] == "image")
    videos = len(items) - images
    if not images or not videos:
        return ""
    def chip(key, text, n, on=False):
        return f'<button type="button" class="chip" data-filter="{key}" aria-pressed="{str(on).lower()}">{text}<span class="n">{n}</span></button>'
    return ('<div class="chips" role="group" aria-label="Media type">'
            + chip("all", "All", len(items), True) + chip("image", "Images", images) + chip("video", "Clips", videos)
            + "</div>")


def main():
    items = collect()
    captions = read_captions()

    if os.path.exists(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)
    for folder in ("images", "videos"):
        src = os.path.join(ROOT, folder)
        if os.path.isdir(src):
            shutil.copytree(src, os.path.join(OUT, folder))
    for name in ("style.css", "app.js"):
        shutil.copy(os.path.join(SRC, name), os.path.join(OUT, name))

    first_image = next((i for i in items if i["kind"] == "image"), None)
    og = ""
    if first_image:
        url = html.escape(SITE_URL + urllib.parse.quote(first_image["rel"]), quote=True)
        og = (f'<meta property="og:image" content="{url}">\n'
              f'<meta name="twitter:image" content="{url}">')

    with open(os.path.join(SRC, "index.html"), encoding="utf-8") as f:
        page = f.read()
    page = (page.replace("@@SITE_URL@@", SITE_URL)
                .replace("@@OG_IMAGE@@", og)
                .replace("@@CHIPS@@", chips(items))
                .replace("@@CARDS@@", "\n".join(card(i, captions.get(i["name"], "")) for i in items)))
    with open(os.path.join(OUT, "index.html"), "w", encoding="utf-8") as f:
        f.write(page)
    with open(os.path.join(OUT, ".nojekyll"), "w") as f:
        f.write("")
    print(f"Built {len(items)} items into {OUT}")


if __name__ == "__main__":
    main()
