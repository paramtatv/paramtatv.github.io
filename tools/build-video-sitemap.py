#!/usr/bin/env python3
"""Build sitemap-videos.xml from the VideoObject JSON-LD in the site's pages.

Run from the repo root: python3 tools/build-video-sitemap.py
Every page with a VideoObject (name, thumbnailUrl, uploadDate, duration, embedUrl)
gets one <url> with a <video:video> entry. Rerun after a video changes.
"""
import html
import json
import pathlib
import re
import sys

SITE = "https://paramtatva.org"
ROOT = pathlib.Path(".")
OUT = ROOT / "sitemap-videos.xml"


def videos(obj):
    if isinstance(obj, dict):
        if obj.get("@type") == "VideoObject":
            yield obj
        for v in obj.values():
            yield from videos(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from videos(v)


def seconds(iso):
    m = re.fullmatch(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", iso or "")
    if not m:
        return None
    h, mi, s = (int(x or 0) for x in m.groups())
    return h * 3600 + mi * 60 + s


def page_url(path):
    rel = path.as_posix()
    if rel.endswith("index.html"):
        rel = rel[: -len("index.html")]
    return f"{SITE}/{rel}"


def main():
    if not (ROOT / "sitemap-pages.xml").is_file():
        sys.exit("run from the repo root (sitemap-pages.xml not found)")
    entries = []
    for path in sorted(ROOT.glob("**/*.html")):
        if ".git" in path.parts:
            continue
        text = path.read_text(encoding="utf-8", errors="replace")
        if "VideoObject" not in text:
            continue
        for block in re.findall(r'<script type="application/ld\+json">(.*?)</script>', text, re.S):
            try:
                data = json.loads(block)
            except ValueError:
                continue
            for v in videos(data):
                thumb = v.get("thumbnailUrl")
                thumb = thumb[0] if isinstance(thumb, list) else thumb
                need = [v.get("name"), thumb, v.get("uploadDate"), v.get("embedUrl")]
                if not all(need):
                    print("skipped (missing fields):", path)
                    continue
                entries.append((page_url(path), v, thumb))
    e = lambda s: html.escape(str(s), quote=False)
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'
           ' xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">']
    for loc, v, thumb in entries:
        desc = (v.get("description") or v["name"])[:2048]
        dur = seconds(v.get("duration"))
        out.append(f"<url><loc>{e(loc)}</loc><video:video>"
                   f"<video:thumbnail_loc>{e(thumb)}</video:thumbnail_loc>"
                   f"<video:title>{e(v['name'][:100])}</video:title>"
                   f"<video:description>{e(desc)}</video:description>"
                   f"<video:player_loc>{e(v['embedUrl'])}</video:player_loc>"
                   + (f"<video:duration>{dur}</video:duration>" if dur else "")
                   + f"<video:publication_date>{e(v['uploadDate'])}</video:publication_date>"
                   "<video:family_friendly>yes</video:family_friendly>"
                   "<video:requires_subscription>no</video:requires_subscription>"
                   "<video:live>no</video:live>"
                   "</video:video></url>")
    out.append("</urlset>")
    OUT.write_text("\n".join(out) + "\n", encoding="utf-8")
    print(f"wrote {OUT} with {len(entries)} videos")


if __name__ == "__main__":
    main()
