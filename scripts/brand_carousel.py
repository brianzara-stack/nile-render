#!/usr/bin/env python3
"""Branded Nile carousels (1080x1350), NYT-opinion style.
usage: brand_carousel.py jobs.json outdir
job: {id, kicker, headline, name, show_title, cover_img, cover_y, slides:[{quote, speaker}]}"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "carousel", "brand")
W, H = 1080, 1350
NAVY = (22, 27, 58)
GRAD = [(76, 175, 80), (255, 112, 32), (125, 80, 200), (30, 100, 230)]  # logo green, orange, purple, blue
LOGO = Image.open(os.path.join(HERE, "nile-logo.png")).convert("RGBA")


def F(name, size):
    return ImageFont.truetype(os.path.join(HERE, name), size)


def wrap(d, text, f, maxw):
    words, lines, line = text.split(), [], ""
    for w in words:
        t = (line + " " + w).strip()
        if d.textlength(t, font=f) <= maxw or not line:
            line = t
        else:
            lines.append(line); line = w
    lines.append(line)
    return lines


def fit(d, text, fname, maxw, maxh, start, minsize, lh=1.08):
    for s in range(start, minsize - 1, -4):
        f = F(fname, s); ls = wrap(d, text, f, maxw)
        if len(ls) * s * lh <= maxh:
            return f, ls, int(s * lh)
    f = F(fname, minsize); return f, wrap(d, text, f, maxw), int(minsize * lh)


def gradient_bar(im, y, h):
    bar = Image.new("RGB", (W, h)); px = bar.load()
    for x in range(W):
        t = x / (W - 1) * (len(GRAD) - 1); i = min(int(t), len(GRAD) - 2); u = t - i
        c = tuple(int(GRAD[i][k] * (1 - u) + GRAD[i + 1][k] * u) for k in range(3))
        for yy in range(h): px[x, yy] = c
    im.paste(bar, (0, y))


def brand_mark(im, x, y, size=64, text=True, color=(255, 255, 255)):
    lg = LOGO.resize((size, size), Image.LANCZOS)
    plate = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    m = Image.new("L", (size, size), 0); ImageDraw.Draw(m).ellipse((0, 0, size - 1, size - 1), fill=255)
    wbg = Image.new("RGBA", (size, size), (255, 255, 255, 255)); plate.paste(wbg, (0, 0), m)
    plate.alpha_composite(lg)
    im.paste(plate, (x, y), plate)
    if text:
        d = ImageDraw.Draw(im)
        d.text((x + size + 16, y + size // 2), "THE NILE", font=F("inter-latin-900-normal.ttf", 30), fill=color, anchor="lm")


def tracked(d, xy, text, f, fill, track=6, anchor_center=False):
    widths = [d.textlength(c, font=f) + track for c in text]
    total = sum(widths) - track
    x = xy[0] - total / 2 if anchor_center else xy[0]
    for c, w in zip(text, widths):
        d.text((x, xy[1]), c, font=f, fill=fill); x += w


def cover(job, src_dir):
    im = Image.open(os.path.join(src_dir, job["cover_img"])).convert("RGB")
    sc = W / im.width; im = im.resize((W, int(im.height * sc)), Image.LANCZOS)
    y0 = min(max(0, job.get("cover_y", 0)), im.height - H); im = im.crop((0, y0, W, y0 + H))
    im = ImageEnhance.Brightness(im).enhance(0.55)
    shade = Image.new("L", (W, H))
    for y in range(H):
        v = int(max(0, (y - H * 0.25) / (H * 0.75)) ** 1.2 * 235)
        ImageDraw.Draw(shade).line([(0, y), (W, y)], fill=v)
    im.paste(Image.new("RGB", (W, H), (0, 0, 0)), (0, 0), shade)
    d = ImageDraw.Draw(im)
    f, ls, lh = fit(d, job["headline"].upper(), "oswald-latin-700-normal.ttf", W - 140, 420, 118, 64, 1.04)
    total = len(ls) * lh; y = H - 230 - total
    tracked(d, (W / 2, y - 70), job.get("kicker", "PODCAST MOMENTS").upper(), F("inter-latin-800-normal.ttf", 28), (255, 255, 255), 6, True)
    for l in ls:
        d.text((W / 2, y), l, font=f, fill="white", anchor="ma"); y += lh
    tracked(d, (W / 2, y + 48), job["name"].upper(), F("inter-latin-800-normal.ttf", 34), (255, 255, 255), 7, True)
    gradient_bar(im, H - 14, 14)
    brand_mark(im, 56, 56, 64)
    return im


def quote_slide(s):
    im = Image.new("RGB", (W, H), NAVY); d = ImageDraw.Draw(im)
    q = "“" + s["quote"].strip().strip('"“”') + "”"
    f, ls, lh = fit(d, q, "fraunces-700.ttf", W - 170, 860, 86, 48, 1.16)
    y = 170
    for k, l in enumerate(ls):
        x = 85 - (d.textlength("“", font=f) if k == 0 else 0) * 0
        d.text((85 if k == 0 else 85 + d.textlength("“", font=f) * 0.0, y), l, font=f, fill=(246, 241, 230)); y += lh
    tracked(d, (85, max(y + 70, H - 330)), s["speaker"].upper(), F("inter-latin-800-normal.ttf", 34), (255, 255, 255), 6)
    if s.get("context"):
        d.text((85, max(y + 70, H - 330) + 56), s["context"], font=F("inter-latin-500-normal.ttf", 28), fill=(175, 182, 214))
    gradient_bar(im, H - 14, 14)
    brand_mark(im, W - 85 - 56, H - 85 - 56, 56, text=False)
    return im


def end_slide(job):
    im = Image.new("RGB", (W, H), NAVY); d = ImageDraw.Draw(im)
    lg = LOGO.resize((300, 300), Image.LANCZOS)
    plate = Image.new("RGBA", (380, 380), (0, 0, 0, 0)); ImageDraw.Draw(plate).ellipse((0, 0, 379, 379), fill=(255, 255, 255, 255))
    plate.alpha_composite(lg, (40, 40)); im.paste(plate, ((W - 380) // 2, 300), plate)
    d.text((W / 2, 760), "Hear the full episode", font=F("fraunces-700.ttf", 72), fill=(246, 241, 230), anchor="ma")
    d.text((W / 2, 850), "free on The Nile", font=F("fraunces-700.ttf", 72), fill=(246, 241, 230), anchor="ma")
    tracked(d, (W / 2, 990), job["show_title"].upper(), F("inter-latin-800-normal.ttf", 28), (175, 182, 214), 5, True)
    tracked(d, (W / 2, 1060), "LINK IN BIO", F("inter-latin-900-normal.ttf", 30), (255, 255, 255), 8, True)
    gradient_bar(im, H - 14, 14)
    return im


def render_brand(job, src, out):
    slides = [cover(job, src)] + [quote_slide(s) for s in job["slides"]] + [end_slide(job)]
    paths = []
    for n, im in enumerate(slides, 1):
        p = os.path.join(out, f"{job['id']}-{n}.jpg"); im.save(p, quality=92); paths.append(p)
    return paths


if __name__ == "__main__":
    jobs = json.load(open(sys.argv[1])); out = sys.argv[2]; src = os.path.dirname(os.path.abspath(sys.argv[1]))
    os.makedirs(out, exist_ok=True)
    for job in jobs:
        slides = [cover(job, src)] + [quote_slide(s) for s in job["slides"]] + [end_slide(job)]
        for n, im in enumerate(slides, 1):
            im.save(os.path.join(out, f"{job['id']}-{n}.jpg"), quality=92)
        print("ok:", job["name"], len(slides), "slides")
