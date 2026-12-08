#!/usr/bin/env python3
"""Upload clips rendered by clip-robot (DRY_RUN + RESULTS_FILE) to The Nile through its
vj-upload edge function, then record them. Auth: inside GitHub Actions (with
id-token: write) a fresh OIDC token per request; otherwise env VJ_TOKEN.
usage: vj_upload.py results.json <status>"""
import json, os, re, subprocess, sys
FN = os.environ.get("VJ_URL", "https://xrejvtgnbalplueskgij.supabase.co/functions/v1/vj-upload")
import urllib.request

def auth_header():
    u, t = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_URL"), os.environ.get("ACTIONS_ID_TOKEN_REQUEST_TOKEN")
    if u and t:
        req = urllib.request.Request(u + "&audience=nile-vj", headers={"Authorization": f"bearer {t}"})
        return "x-gh-oidc: " + json.load(urllib.request.urlopen(req))["value"]
    return "x-vj-token: " + os.environ["VJ_TOKEN"]
slug = lambda s: re.sub(r"^-|-$", "", re.sub(r"[^a-z0-9]+", "-", str(s).lower()))[:60]
key = lambda i: re.sub(r"[^A-Za-z0-9_-]", "-", str(i))

def curl(*a):
    out = subprocess.run(["curl", "-sS", "--max-time", "600", "-H", auth_header(), *a, "-w", "\n%{http_code}"],
                         capture_output=True, text=True)
    body, code = out.stdout.rsplit("\n", 1)
    if code != "200":
        raise RuntimeError(f"HTTP {code}: {body[:300]} {out.stderr[:200]}")
    return body

res = json.load(open(sys.argv[1])); status = sys.argv[2]; bad = 0
for r in res:
    try:
        obj = f"{slug(r['show_title'])}/{key(r['particle_clip_id'])}.mp4"
        r["video_path"] = obj
        if os.path.getsize(r["file"]) > 40 * 1024 * 1024:
            # big file: signed upload URL straight to storage (bucket allows 200 MB since Dec 7, 2026)
            sg = json.loads(curl(f"{FN}?sign={obj}"))
            up = subprocess.run(["curl", "-sS", "--max-time", "900", "-X", "PUT", "-H", "Content-Type: video/mp4", "-H", "x-upsert: true",
                                 "--data-binary", "@" + r["file"], sg["signedUrl"], "-w", "\n%{http_code}"], capture_output=True, text=True)
            if up.stdout.rsplit("\n", 1)[-1] != "200":
                raise RuntimeError(f"signed upload: {up.stdout[-300:]} {up.stderr[-200:]}")
            r["video_url"] = sg["url"]
        else:
            r["video_url"] = json.loads(curl("-X", "PUT", "--data-binary", "@" + r["file"], f"{FN}?path={obj}"))["url"]
        cov = r["file"].replace(".mp4", "-cover.jpg")
        if os.path.exists(cov):
            r["cover_url"] = json.loads(curl("-X", "PUT", "--data-binary", "@" + cov, f"{FN}?path={obj[:-4]}-cover.jpg"))["url"]
        r["status"] = status
        curl("-X", "POST", "-H", "Content-Type: application/json",
             "--data", json.dumps({k: v for k, v in r.items() if k != "file"}), f"{FN}?record=1")
        print("uploaded:", r["show_title"], "-", r["title"])
    except Exception as e:
        bad += 1
        print("FAILED:", r.get("title"), e)
sys.exit(1 if bad else 0)
