#!/usr/bin/env python3
"""Instagram grid carousels (1080x1350): a still of the speaker per slide with one bold
story line, then an end slide with the show's avatar and name.
usage: carousel.py <frames dir with jobs.json> <out dir> [--upload <batch>]
jobs.json: [{"id": "<social_carousels uuid>", "show_title", "avatar_url", "celeb",
             "font": "bricolage"|"fraunces", "slides": [{"img": "x.jpg", "text": "..."}]}]
Frames are 1080 wide, at least 1350 tall (top crop at "y", default 120)."""
import io, json, os, subprocess, sys, urllib.parse, urllib.request
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps

W, H = 1080, 1350
HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = {"bricolage": "Bricolage-800.ttf", "fraunces": "Fraunces-800i.ttf"}
FN = "https://xrejvtgnbalplueskgij.supabase.co/functions/v1/vj-upload"

def font(name, size):
    return ImageFont.truetype(os.path.join(HERE, "..", "carousel", "fonts", FONTS.get(name, name)), size)

def wrap(d, text, f, maxw):
    out = []
    for para in text.split("\n"):
        line = ""
        for w in para.split():
            t = (line + " " + w).strip()
            if d.textlength(t, font=f) <= maxw or not line: line = t
            else: out.append(line); line = w
        out.append(line)
    return out

def shadow_text(im, xy, lines, f, lh, anchor="la", fill="white"):
    sh = Image.new("RGBA", im.size, (0, 0, 0, 0)); sd = ImageDraw.Draw(sh)
    for k, l in enumerate(lines): sd.text((xy[0], xy[1] + k * lh + 4), l, font=f, fill=(0, 0, 0, 210), anchor=anchor)
    sh = sh.filter(ImageFilter.GaussianBlur(7)); im.paste(sh, (0, 0), sh)
    d = ImageDraw.Draw(im)
    for k, l in enumerate(lines): d.text((xy[0], xy[1] + k * lh), l, font=f, fill=fill, anchor=anchor)

def gradient(im, start=0.45, top=False):
    g = Image.new("L", (1, H))
    for y in range(H):
        v = max(0, (y - H * start) / (H * (1 - start))) ** 1.3 * 235
        if top: v = max(v, max(0, 1 - y / 260) * 150)
        g.putpixel((0, y), int(v))
    im.paste(Image.new("RGB", (W, H)), (0, 0), g.resize((W, H)))

def fetch_avatar(url):
    if not url: return None
    try:
        hdr = {}
        u, t = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_URL"), os.environ.get("ACTIONS_ID_TOKEN_REQUEST_TOKEN")
        if u and t:
            tok = json.load(urllib.request.urlopen(urllib.request.Request(u + "&audience=nile-vj", headers={"Authorization": f"bearer {t}"})))["value"]
            req = urllib.request.Request(FN + "?fetch=" + urllib.parse.quote(url, safe=""), headers={"x-gh-oidc": tok})
        else:
            req = urllib.request.Request(url)
        return Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=60).read())).convert("RGB")
    except Exception as e:
        print("avatar failed:", e); return None

def render(job, src, out):
    fname = job.get("font", "bricolage"); n = len(job["slides"]) + 1; files = []
    for i, s in enumerate(job["slides"]):
        fr = Image.open(os.path.join(src, s["img"])).convert("RGB")
        if fr.width != W: fr = fr.resize((W, round(fr.height * W / fr.width)))
        y0 = min(max(0, s.get("y", 120)), max(0, fr.height - H))
        im = fr.crop((0, y0, W, y0 + H)); gradient(im, top=True)
        d = ImageDraw.Draw(im)
        size = s.get("size") or (96 if len(s["text"]) < 40 else 86 if len(s["text"]) < 70 else 76)
        f = font(fname, size); lines = wrap(d, s["text"], f, W - 140); lh = int(size * 1.13)
        shadow_text(im, (70, H - 105 - lh * len(lines)), lines, f, lh)
        small = font(fname, 36)
        shadow_text(im, (70, 62), [job["celeb"].upper()], small, 40)
        shadow_text(im, (W - 70, 62), [f"{i + 1}/{n}"], small, 40, anchor="ra")
        files.append(im)
    # end slide: blurred last frame, avatar, show name, CTA
    last = Image.open(os.path.join(src, job["slides"][-1]["img"])).convert("RGB")
    if last.width != W: last = last.resize((W, round(last.height * W / last.width)))
    bg = last.crop((0, 0, W, min(H, last.height))).resize((W, H)).filter(ImageFilter.GaussianBlur(36))
    im = Image.blend(Image.new("RGB", (W, H), (12, 12, 14)), bg, 0.38); d = ImageDraw.Draw(im)
    av = fetch_avatar(job.get("avatar_url")); y = 300
    if av:
        av = ImageOps.fit(av, (300, 300)); m = Image.new("L", (300, 300)); ImageDraw.Draw(m).ellipse((0, 0, 299, 299), fill=255)
        ring = Image.new("L", (316, 316)); ImageDraw.Draw(ring).ellipse((0, 0, 315, 315), fill=255)
        im.paste((255, 255, 255), ((W - 316) // 2, y - 8), ring); im.paste(av, ((W - 300) // 2, y), m); y += 360
    else: y += 120
    d.text((W // 2, y), "Full episode", font=font(fname, 48), fill=(255, 214, 90), anchor="mm"); y += 90
    f = font(fname, 92); lines = wrap(d, job["show_title"], f, W - 160)
    shadow_text(im, (W // 2, y), lines, f, 106, anchor="ma"); y += 106 * len(lines) + 70
    d = ImageDraw.Draw(im)
    d.text((W // 2, y), "Listen free on The Nile", font=font(fname, 50), fill="white", anchor="mm")
    d.text((W // 2, y + 70), "link in bio · thenileapp.com", font=font(fname, 38), fill=(205, 205, 205), anchor="mm")
    d.text((W - 70, 62), f"{n}/{n}", font=font(fname, 36), fill="white", anchor="ra")
    files.append(im)
    paths = []
    for i, x in enumerate(files):
        p = os.path.join(out, f"{job['id']}-{i + 1}.jpg"); x.save(p, quality=92); paths.append(p)
    return paths

if __name__ == "__main__":
    import urllib.parse
    src, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
    batch = sys.argv[4] if len(sys.argv) > 4 and sys.argv[3] == "--upload" else None
    bad = 0
    for job in json.load(open(os.path.join(src, "jobs.json"))):
        try:
            if job.get("style") == "brand":
                sys.path.insert(0, HERE); import brand_carousel
                paths = brand_carousel.render_brand(job, src, out); job.setdefault("celeb", job.get("name", ""))
            else:
                paths = render(job, src, out)
            if batch:
                sys.path.insert(0, HERE)
                for p in paths:
                    obj = f"car-{batch.lower()}/{os.path.basename(p)}"
                    u, t = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"], os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]
                    tok = json.load(urllib.request.urlopen(urllib.request.Request(u + "&audience=nile-vj", headers={"Authorization": f"bearer {t}"})))["value"]
                    r = subprocess.run(["curl", "-sSf", "--max-time", "120", "-X", "PUT", "-H", f"x-gh-oidc: {tok}",
                                        "--data-binary", "@" + p, f"{FN}?path={obj}"], capture_output=True, text=True)
                    if r.returncode: raise RuntimeError(r.stderr[:300])
                    print("uploaded", json.loads(r.stdout)["url"])
            print("ok:", job["celeb"], "-", job["show_title"], len(paths), "slides")
        except Exception as e:
            bad += 1; print("FAILED:", job.get("id"), e)
    sys.exit(1 if bad else 0)
