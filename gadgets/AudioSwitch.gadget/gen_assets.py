#!/usr/bin/env python
# Generate background PNGs (theme x size x radius) and recolored speaker/list icons
# for the "Audio Switch" sidebar gadget. Host = legacy IE: no CSS border-radius/rgba/flex,
# no border/outline/text-shadow on chrome. All edges + icon tints baked into PNGs.
import os, math, struct
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), "images")
os.makedirs(OUT, exist_ok=True)

# (R,G,B,A) inner fill per theme; ring color baked per theme too.
THEMES = {
    "glass": dict(rgba=(26, 40, 64, 150), ring=(150, 200, 230, 90),  fill="#4dd0e1"),
    "dark":  dict(rgba=(18, 26, 42, 255), ring=(120, 170, 210, 150), fill="#39c0d6"),
    "black": dict(rgba=(14, 14, 18, 255),  ring=(120, 140, 170, 150), fill="#82b1ff"),
    "light": dict(rgba=(233, 237, 242, 255), ring=(150, 160, 175, 150), fill="#2f8fe0"),
}
SIZES = {
    "small":  (152, 80),
    "medium": (214, 108),
    "large":  (272, 136),
}
RADII = [0, 8, 14, 22]

def rounded(draw, box, r, fill):
    if r <= 0:
        draw.rectangle(box, fill=fill)
    else:
        draw.rounded_rectangle(box, radius=r, fill=fill)

def gen_bg():
    for tk, t in THEMES.items():
        rgba = t["rgba"]; ring = t["ring"]
        for sk, (w, h) in SIZES.items():
            for r in RADII:
                img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
                d = ImageDraw.Draw(img)
                if r > 0:
                    rounded(d, [0, 0, w - 1, h - 1], r, ring)
                    inset = 1
                    rounded(d, [inset, inset, w - 1 - inset, h - 1 - inset], max(r - 1, 1), rgba)
                else:
                    d.rectangle([0, 0, w - 1, h - 1], fill=ring)
                    d.rectangle([1, 1, w - 2, h - 2], fill=rgba)
                fn = os.path.join(OUT, "bg_%s_%s_%d.png" % (tk, sk, r))
                img.save(fn)
    print("backgrounds: wrote", len(THEMES) * len(SIZES) * len(RADII), "png")

# ---- speaker icon sprite (drawn vector, then recolored) ----
def draw_speaker(color, mute=False, size=64):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    s = size / 64.0
    c = tuple(color)
    # speaker body (trapezoid via polygon)
    bx0, by0, bx1, by1, bx2, by2, bx3, by3 = (
        12 * s, 26 * s, 22 * s, 18 * s, 22 * s, 46 * s, 12 * s, 38 * s)
    d.polygon([(bx0, by0), (bx1, by1), (bx2, by2), (bx3, by3)], fill=c)
    d.rectangle([22 * s, 22 * s, 28 * s, 42 * s], fill=c)
    # waves
    cx, cy = 40 * s, 32 * s
    for i, rad in enumerate([8, 13, 18]):
        w1 = (rad - 2.5) * s
        w2 = rad * s
        d.arc([cx - w2, cy - w2 - 6 * s, cx + w2, cy + w2 - 6 * s],
              200, 340, fill=c, width=max(2, int(3 * s)))
    if mute:
        # X mark
        m = 16 * s
        mx, my = 44 * s, 30 * s
        d.line([(mx, my), (mx + m, my + m)], fill=c, width=max(3, int(4 * s)))
        d.line([(mx + m, my), (mx, my + m)], fill=c, width=max(3, int(4 * s)))
    return img

def draw_list(color, size=64):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    c = tuple(color)
    s = size / 64.0
    for i, y in enumerate([16, 30, 44]):
        d.ellipse([10 * s, y * s, (10 + 8) * s, (y + 8) * s], fill=c)
        lw = (34 - i * 6) * s
        d.rounded_rectangle([24 * s, (y + 2) * s, (24 + lw) * s, (y + 6) * s],
                            radius=2 * s, fill=c)
    return img

def gen_icons():
    tint = {
        "glass": (255, 255, 255),
        "dark":  (225, 245, 255),
        "black": (225, 235, 255),
        "light": (40, 55, 75),
    }
    for tk, t in THEMES.items():
        base = tint[tk]
        draw_speaker(base, mute=False).save(os.path.join(OUT, "spk_%s.png" % tk))
        draw_speaker(base, mute=True).save(os.path.join(OUT, "spk_%s_mute.png" % tk))
        draw_list(base).save(os.path.join(OUT, "list_%s.png" % tk))
    # a glow sprite for the volume fill cap (accent)
    print("icons: wrote", len(THEMES) * 3, "png")

if __name__ == "__main__":
    gen_bg()
    gen_icons()
    print("done ->", OUT)
