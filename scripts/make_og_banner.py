#!/usr/bin/env python3
"""Make the social link-preview banner (Open Graph / Twitter card) for the gallery site.

Writes site/og-banner.jpg (1200x630 JPG) from Yuuki's own banner, site/yuuki-banner.jpg: it is scaled to 1200 px wide and
trimmed to 630 px (keeping the top, where the faces are), with the "Yuuki Gallery" title on a dark gradient band.
Needs Pillow (only for making the banner, not for the site build). The font is Georgia (macOS) or DejaVu Serif.

    python3 scripts/make_og_banner.py                  # -> site/og-banner.jpg
    python3 scripts/make_og_banner.py --no-title       # the banner without the title, for checking the crop
"""
import argparse
import os

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

W, H = 1200, 630
BAND_TOP = 300     # the dark gradient starts here
BAND = (8, 5, 4)
AMBER = (242, 165, 76)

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
    ap.add_argument("--source", default=os.path.join(ROOT, "site", "yuuki-banner.jpg"))
    ap.add_argument("--out", default=os.path.join(ROOT, "site", "og-banner.jpg"))
    ap.add_argument("--no-title", action="store_true", help="only crop the banner, to check the crop")
    args = ap.parse_args()

    src = Image.open(args.source).convert("RGB")
    scale = W / src.width
    resized = src.resize((W, round(src.height * scale)), Image.LANCZOS)
    canvas = resized.crop((0, 0, W, H)).convert("RGBA")  # keep the top; the band below covers the trimmed ground anyway

    if not args.no_title:
        # a dark gradient band for the title, plus a soft vignette at the top
        over = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        od = ImageDraw.Draw(over)
        for y in range(BAND_TOP, H):
            k = (y - BAND_TOP) / (H - BAND_TOP)
            od.line([(0, y), (W, y)], fill=BAND + (round(255 * min(1, 0.04 + 1.15 * k ** 1.1)),))
        for y in range(0, 40):
            od.line([(0, y), (W, y)], fill=BAND + (round(90 * (1 - y / 40)),))
        canvas = Image.alpha_composite(canvas, over)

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
