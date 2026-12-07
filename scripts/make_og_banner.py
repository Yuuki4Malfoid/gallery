#!/usr/bin/env python3
"""Make the social link-preview banner (Open Graph / Twitter card) for the gallery site.

Writes site/og-banner.jpg (1200x630 JPG): six of the pictures as tall portrait panels side by side, cropped around
the face, with the "Yuuki Gallery" title on a dark gradient band. Needs Pillow (only for making the banner, not for the
site build). The font is Georgia (macOS) or DejaVu Serif when Georgia is missing.

    python3 scripts/make_og_banner.py            # -> site/og-banner.jpg
    python3 scripts/make_og_banner.py --debug    # also draws the face boxes, to check the crops
"""
import argparse
import os

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

W, H = 1200, 630
GAP = 4
FACE_Y = 0.25      # where the face centre sits in a panel (fraction of panel height), well above the title band
BAND_TOP = 330     # the dark gradient starts here

BG = (13, 9, 7)
BAND = (8, 5, 4)
HAIRLINE = (240, 222, 200, 70)
AMBER = (242, 165, 76)

# Face boxes, checked by eye, as fractions of each source image: (centre x, centre y, face width).
# `zoom` > 1 crops tighter (for full-body shots where she is small in the frame). Panel order is left to right.
PANELS = [
    ("IMG_7680.jpg", dict(cx=0.50, cy=0.17, fw=0.18, zoom=1.0)),
    ("IMG_7694.jpg", dict(cx=0.52, cy=0.17, fw=0.08, zoom=2.0)),
    ("IMG_7709.jpg", dict(cx=0.52, cy=0.28, fw=0.26, zoom=1.0)),
    ("IMG_7710.jpg", dict(cx=0.52, cy=0.17, fw=0.12, zoom=1.7)),
    ("IMG_7711.jpg", dict(cx=0.445, cy=0.32, fw=0.12, zoom=1.6)),
    ("IMG_7742.jpg", dict(cx=0.50, cy=0.23, fw=0.14, zoom=1.4)),
]

FONT_DIRS = ["/System/Library/Fonts/Supplemental", "/Library/Fonts", os.path.expanduser("~/.fonts"),
             "/usr/share/fonts/truetype/dejavu"]


def font(italic, size):
    names = ["Georgia Bold Italic.ttf" if italic else "Georgia Bold.ttf", "DejaVuSerif-Italic.ttf" if italic else "DejaVuSerif.ttf"]
    for name in names:
        for d in FONT_DIRS:
            path = os.path.join(d, name)
            if os.path.exists(path):
                return ImageFont.truetype(path, size)
    return ImageFont.load_default(size)


def crop_panel(img, pw, ph, cx, cy, fw, zoom, debug=False):
    """Crop a pw:ph window that keeps the whole face box inside, with the face centre at FACE_Y."""
    iw, ih = img.size
    ch = min(ih, iw * ph / pw) / zoom  # crop height in source pixels
    cw = ch * pw / ph
    left = min(max(cx * iw - cw / 2, 0), iw - cw)
    top = min(max(cy * ih - FACE_Y * ch, 0), ih - ch)
    # face-safety check: the face box must be fully inside the crop and above the title band
    fx0, fx1 = (cx - fw / 2) * iw, (cx + fw / 2) * iw
    fy0, fy1 = (cy - fw * iw / ih * 0.6) * ih, (cy + fw * iw / ih * 0.6) * ih
    band = top + ch * (BAND_TOP + 60) / ph
    assert left <= fx0 and fx1 <= left + cw, "face cut horizontally"
    assert top <= fy0 and fy1 <= band, "face cut vertically or under the title band"
    out = img.crop((round(left), round(top), round(left + cw), round(top + ch))).resize((pw, ph), Image.LANCZOS)
    if debug:
        s = pw / cw
        ImageDraw.Draw(out).rectangle([(fx0 - left) * s, (fy0 - top) * s, (fx1 - left) * s, (fy1 - top) * s], outline="red", width=2)
    return out


def gradient_text(text, fnt, top_rgb, bottom_rgb):
    """Text as an RGBA image with a vertical colour gradient, like the site's background-clip headings."""
    l, t, r, b = fnt.getbbox(text)
    mask = Image.new("L", (r - l + 4, b - t + 4), 0)
    ImageDraw.Draw(mask).text((-l + 2, -t + 2), text, font=fnt, fill=255)
    grad = Image.new("RGB", mask.size)
    gd = ImageDraw.Draw(grad)
    for y in range(mask.height):
        k = y / max(1, mask.height - 1)
        gd.line([(0, y), (mask.width, y)], fill=tuple(round(a + (c - a) * k) for a, c in zip(top_rgb, bottom_rgb)))
    out = grad.convert("RGBA")
    out.putalpha(mask)
    return out, t


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--out", default=os.path.join(ROOT, "site", "og-banner.jpg"))
    ap.add_argument("--debug", action="store_true", help="draw the face boxes")
    args = ap.parse_args()

    canvas = Image.new("RGB", (W, H), BG)
    n = len(PANELS)
    pw_base = (W - GAP * (n - 1)) / n
    x = 0.0
    for i, (name, f) in enumerate(PANELS):
        x1 = W if i == n - 1 else round(x + pw_base)
        pw = x1 - round(x)
        img = Image.open(os.path.join(ROOT, "images", name)).convert("RGB")
        canvas.paste(crop_panel(img, pw, H, debug=args.debug, **f), (round(x), 0))
        x = x1 + GAP

    # thin hairlines between panels, a dark gradient band for the title, and a soft vignette at the top
    over = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(over)
    x = 0.0
    for i in range(n - 1):
        x += pw_base
        od.rectangle([round(x), 0, round(x) + GAP - 1, H], fill=HAIRLINE)
        x += GAP
    for y in range(BAND_TOP, H):
        k = (y - BAND_TOP) / (H - BAND_TOP)
        od.line([(0, y), (W, y)], fill=BAND + (round(255 * min(1, 0.05 + 1.25 * k ** 1.25)),))
    for y in range(0, 40):
        od.line([(0, y), (W, y)], fill=BAND + (round(90 * (1 - y / 40)),))
    canvas = Image.alpha_composite(canvas.convert("RGBA"), over)

    # title: silver "Yuuki" + amber italic "Gallery", centred
    size = 104
    t1, top1 = gradient_text("Yuuki", font(False, size), (251, 246, 239), (150, 140, 130))
    t2, top2 = gradient_text("Gallery", font(True, size), (255, 208, 138), (224, 131, 43))
    space = round(size * 0.26)
    tw = t1.width + space + t2.width
    tx = (W - tw) // 2
    base_y = 462
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for t, xx, tp in ((t1, tx, top1), (t2, tx + t1.width + space, top2)):
        shadow = Image.new("RGBA", t.size, (0, 0, 0, 255))
        shadow.putalpha(t.getchannel("A"))
        glow.alpha_composite(shadow, (xx, base_y + tp - top1 + 3))
    canvas = Image.alpha_composite(canvas, glow.filter(ImageFilter.GaussianBlur(8)))
    canvas.alpha_composite(t1, (tx, base_y))
    canvas.alpha_composite(t2, (tx + t1.width + space, base_y + top2 - top1))

    d = ImageDraw.Draw(canvas)
    # amber hairline and subtitle
    line_y = base_y + t1.height + 18
    for xx in range(W // 2 - 70, W // 2 + 70):
        a = 1 - abs(xx - W // 2) / 70
        d.point((xx, line_y), fill=AMBER + (round(255 * a),))
    sub = "PICTURES AND CLIPS  ·  @YUUKI4MALFOID"
    sf = font(False, 21)
    spacing = 3
    widths = [d.textlength(ch, font=sf) for ch in sub]
    sw = sum(widths) + spacing * (len(sub) - 1)
    sx = (W - sw) / 2
    for ch, w in zip(sub, widths):
        d.text((sx, line_y + 14), ch, font=sf, fill=(220, 215, 209, 235))
        sx += w + spacing

    canvas.convert("RGB").save(args.out, "JPEG", quality=88, optimize=True, progressive=True)
    print("wrote %s (%d KB)" % (os.path.relpath(args.out), os.path.getsize(args.out) // 1024))


if __name__ == "__main__":
    main()
