#!/usr/bin/env python3
"""Build the gallery page into _site/. Standard library only.

Everything is optional:
  images/   any .jpg/.jpeg/.png/.webp/.gif
  videos/   any .mp4/.webm/.mov
  info.json optional details per file (title, date, tags, description, tool, prompt, link), written by the
            /admin/ page. Anything left out is simply not shown.

Order: newest first, by `date` if given, else by the git commit that added the file; ties are ordered by name.
order.json (optional, written by the /admin/ page when files are dragged into place) is a list of file names, top first.
Files named there come after files not named there (new uploads), in the listed order.
The page itself lives in site/ (index.html, style.css, app.js); the data is embedded into index.html.

    python3 scripts/build_site.py      # writes _site/
"""
import datetime
import html
import json
import os
import shutil
import subprocess
import sys
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "site")
OUT = os.path.join(ROOT, "_site")
SITE_URL = "https://yuuki4malfoid.github.io/gallery/"
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
VIDEO_EXT = {".mp4", ".webm", ".mov"}
FIELDS = ("title", "date", "tags", "description", "tool", "prompt", "link")


def fail(message):
    print(f"error: {message}", file=sys.stderr)
    sys.exit(1)


def text(value):
    return "" if value is None else str(value).strip()


def read_info():
    path = os.path.join(ROOT, "info.json")
    if not os.path.exists(path):
        return {}
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except ValueError as err:
        fail(f"info.json is not valid JSON: {err}")
    if not isinstance(data, dict):
        fail("info.json must be an object with one entry per file name")
    info = {}
    for name, fields in data.items():
        if fields is None:
            continue
        if not isinstance(fields, dict):
            fail(f"info.json: the entry for {name} must be an object such as {{\"title\": \"...\"}}")
        for key in fields:
            if key not in FIELDS:
                print(f"warning: info.json: {name}: unknown field '{key}' ignored (known: {', '.join(FIELDS)})", file=sys.stderr)
        info[str(name)] = fields
    return info


def read_order():
    path = os.path.join(ROOT, "order.json")
    if not os.path.exists(path):
        return []
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except ValueError as err:
        fail(f"order.json is not valid JSON: {err}")
    if not isinstance(data, list):
        fail("order.json must be a list of file names")
    return [str(n) for n in data]


def parse_date(value):
    """Return (iso string, unix time) for a date like 2026-12-01, or ('', None) when absent or unreadable."""
    if value is None or text(value) == "":
        return "", None
    if isinstance(value, datetime.datetime):
        value = value.date()
    if isinstance(value, datetime.date):
        d = value
    else:
        try:
            d = datetime.date.fromisoformat(text(value)[:10])
        except ValueError:
            print(f"warning: info.json: date '{value}' ignored (use YYYY-MM-DD)", file=sys.stderr)
            return "", None
    ts = int(datetime.datetime(d.year, d.month, d.day, tzinfo=datetime.timezone.utc).timestamp())
    return d.isoformat(), ts


def parse_tags(value):
    if value is None:
        return []
    items = value.split(",") if isinstance(value, str) else value
    tags = []
    for t in items:
        t = text(t).lstrip("#").strip()
        if t and t.lower() not in [x.lower() for x in tags]:
            tags.append(t)
    return tags


def link_label(url):
    host = urllib.parse.urlparse(url).netloc.lower().removeprefix("www.")
    names = {"x.com": "Post on X", "twitter.com": "Post on X", "instagram.com": "Post on Instagram",
             "tiktok.com": "Post on TikTok", "youtube.com": "Video on YouTube", "youtu.be": "Video on YouTube"}
    return names.get(host, "Link")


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
    info = read_info()
    items = []
    for folder, kind, exts in (("images", "image", IMAGE_EXT), ("videos", "video", VIDEO_EXT)):
        src = os.path.join(ROOT, folder)
        if not os.path.isdir(src):
            continue
        for name in os.listdir(src):
            if os.path.splitext(name)[1].lower() not in exts:
                continue
            rel = f"{folder}/{name}"
            fields = info.get(name, {})
            date, date_ts = parse_date(fields.get("date"))
            ts = date_ts if date_ts is not None else times.get(rel, int(os.path.getmtime(os.path.join(src, name))))
            link = text(fields.get("link"))
            items.append({
                "id": name,
                "kind": kind,
                "src": urllib.parse.quote(rel),
                "ts": ts,
                "date": date,
                "title": text(fields.get("title")),
                "description": text(fields.get("description")),
                "tags": parse_tags(fields.get("tags")),
                "tool": text(fields.get("tool")),
                "prompt": text(fields.get("prompt")),
                "link": link,
                "linkLabel": link_label(link) if link else "",
            })
    unknown = sorted(set(info) - {i["id"] for i in items})
    for name in unknown:
        print(f"warning: info.json: no file named '{name}' in images/ or videos/", file=sys.stderr)
    items.sort(key=lambda i: (-i["ts"], i["kind"] != "image", i["id"]))
    manual = {name: n for n, name in reversed(list(enumerate(read_order())))}
    if manual:  # stable sort: files not in order.json keep the default order and come first
        items.sort(key=lambda i: manual.get(i["id"], -1))
    for n, item in enumerate(items):
        item["order"] = n  # position in the "Newest" order; the page reverses it for "Oldest"
    return items


def main():
    items = collect()

    if os.path.exists(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)
    for folder in ("images", "videos"):
        src = os.path.join(ROOT, folder)
        if os.path.isdir(src):
            shutil.copytree(src, os.path.join(OUT, folder))
    for name in ("style.css", "app.js"):
        shutil.copy(os.path.join(SRC, name), os.path.join(OUT, name))
    shutil.copytree(os.path.join(SRC, "admin"), os.path.join(OUT, "admin"))

    og = ""
    if os.path.exists(os.path.join(SRC, "og-banner.jpg")):  # made by scripts/make_og_banner.py
        shutil.copy(os.path.join(SRC, "og-banner.jpg"), os.path.join(OUT, "og-banner.jpg"))
        url = html.escape(SITE_URL + "og-banner.jpg", quote=True)
        og = (f'<meta property="og:image" content="{url}">\n'
              '<meta property="og:image:width" content="1200">\n'
              '<meta property="og:image:height" content="630">\n'
              '<meta property="og:image:alt" content="Six pictures side by side above the title Yuuki Gallery">\n'
              f'<meta name="twitter:image" content="{url}">')

    data = json.dumps({"items": items}, ensure_ascii=False).replace("</", "<\\/")
    with open(os.path.join(SRC, "index.html"), encoding="utf-8") as f:
        page = f.read()
    page = page.replace("@@SITE_URL@@", SITE_URL).replace("@@OG_IMAGE@@", og).replace("@@DATA@@", data)
    with open(os.path.join(OUT, "index.html"), "w", encoding="utf-8") as f:
        f.write(page)
    with open(os.path.join(OUT, ".nojekyll"), "w") as f:
        f.write("")
    print(f"Built {len(items)} items into {OUT}")


if __name__ == "__main__":
    main()
