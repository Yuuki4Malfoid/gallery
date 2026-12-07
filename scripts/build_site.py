#!/usr/bin/env python3
"""Build the gallery page into _site/. Standard library only, no required fields.

Everything is optional:
  images/   any .jpg/.jpeg/.png/.webp/.gif, shown in the grid
  videos/   any .mp4/.webm/.mov, shown in the grid with player controls
  captions.txt   optional, one line per file:  FILENAME | Title (text after the | is optional)

    python3 scripts/build_site.py      # writes _site/index.html and copies images/ and videos/
"""
import html
import os
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "_site")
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


def media_files(folder, exts):
    src = os.path.join(ROOT, folder)
    if not os.path.isdir(src):
        return []
    return sorted(n for n in os.listdir(src) if os.path.splitext(n)[1].lower() in exts)


def render(images, videos, captions):
    items = []
    for name in images:
        items.append(("image", name))
    for name in videos:
        items.append(("video", name))

    cards = []
    for kind, name in items:
        rel = f"{'images' if kind == 'image' else 'videos'}/{name}"
        esc_rel = html.escape(rel, quote=True)
        title = captions.get(name, "")
        label = html.escape(title or name)
        if kind == "image":
            media = f'<img src="{esc_rel}" alt="{label}" loading="lazy">'
        else:
            media = f'<video src="{esc_rel}" controls playsinline preload="metadata"></video>'
        caption = f'<figcaption>{html.escape(title)}</figcaption>' if title else ""
        cards.append(f'<figure data-kind="{kind}" data-src="{esc_rel}">{media}{caption}</figure>')

    body = "\n".join(cards) if cards else "<p class=\"empty\">No media yet.</p>"
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Gallery</title>
<style>
  body {{ margin: 0; font-family: system-ui, sans-serif; background: #111; color: #eee; }}
  h1 {{ font-size: 1.2rem; font-weight: 600; margin: 1rem; }}
  .grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 6px; padding: 0 6px 6px; }}
  figure {{ margin: 0; background: #222; border-radius: 6px; overflow: hidden; cursor: pointer; }}
  figure img, figure video {{ display: block; width: 100%; height: 220px; object-fit: cover; }}
  figcaption {{ font-size: .85rem; padding: 6px 8px; }}
  .empty {{ margin: 1rem; }}
  dialog {{ border: 0; padding: 0; background: transparent; max-width: 100vw; max-height: 100vh; }}
  dialog::backdrop {{ background: rgba(0, 0, 0, .9); }}
  dialog img, dialog video {{ max-width: 100vw; max-height: 100vh; display: block; margin: auto; }}
  dialog button {{ position: fixed; top: 8px; right: 8px; font-size: 1.5rem; background: #000a; color: #fff; border: 0; border-radius: 4px; padding: 0 .6rem; }}
</style>
</head>
<body>
<h1>Gallery</h1>
<main class="grid">
{body}
</main>
<dialog id="viewer"><button id="close" aria-label="Close">&times;</button><div id="slot"></div></dialog>
<script>
  const dialog = document.getElementById("viewer");
  const slot = document.getElementById("slot");
  document.querySelectorAll("figure").forEach((fig) => {{
    fig.addEventListener("click", () => {{
      const src = fig.dataset.src;
      slot.innerHTML = "";
      const el = document.createElement(fig.dataset.kind === "video" ? "video" : "img");
      el.src = src;
      if (fig.dataset.kind === "video") {{ el.controls = true; el.autoplay = true; }}
      slot.appendChild(el);
      dialog.showModal();
    }});
  }});
  document.getElementById("close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => {{ if (e.target === dialog) dialog.close(); }});
  dialog.addEventListener("close", () => {{ slot.innerHTML = ""; }});
</script>
</body>
</html>
"""


def main():
    images = media_files("images", IMAGE_EXT)
    videos = media_files("videos", VIDEO_EXT)
    captions = read_captions()

    if os.path.exists(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)
    for folder in ("images", "videos"):
        src = os.path.join(ROOT, folder)
        if os.path.isdir(src):
            shutil.copytree(src, os.path.join(OUT, folder))
    with open(os.path.join(OUT, "index.html"), "w", encoding="utf-8") as f:
        f.write(render(images, videos, captions))
    with open(os.path.join(OUT, ".nojekyll"), "w") as f:
        f.write("")
    print(f"Built {len(images)} images and {len(videos)} videos into {OUT}")


if __name__ == "__main__":
    main()
