#!/usr/bin/env python3
"""Build sitemap.html, the human-readable site map for paramtatv.github.io.

Run from the repo root:

    python3 -I tools/build-sitemap.py            # dry run: report only
    python3 -I tools/build-sitemap.py --write    # rewrite sitemap.html

Sources:
  * every <loc> in sitemap-pages.xml and panini/sitemap.xml;
  * the KoshaDB pages, found by crawling /kosha/ on the live site
    (KoshaDB and Sassembly are served from their own repos, so their titles
    are read from the live site; everything else is read from this repo).

The dry run also lists KoshaDB or Sassembly pages that are live but missing
from sitemap-pages.xml, so they can be added there by hand.
"""
import html
import pathlib
import posixpath
import re
import sys
import urllib.request

SITE = "https://paramtatv.github.io"
ROOT = pathlib.Path.cwd()

# Labels used instead of the page title. The two speed posts are relabelled
# because their titles use wording we keep out of new site copy.
OVERRIDES = {
    "/": "Home — परमतत्त्वम्",
    "/blog/": "Blog — all posts",
    "/blog/en/": "All English posts",
    "/blog/hi/": "सभी हिन्दी लेख",
    "/blog/sa/": "सर्वे संस्कृतलेखाः",
    "/blog/speed/": "Past 2 GIPS — Sassembly at 2.25 billion instructions a second",
    "/blog/speed-hi/": "2 GIPS के पार — Sassembly की रफ़्तार 2.25 अरब निर्देश प्रति सेकंड",
    "/kosha/": "KoshaDB home",
}
BANNED = re.compile(r"native|parameter-free|validated|theorem-grade|cross-validation", re.I)

SECTIONS = [  # key, Devanagari name, heading, lang
    ("home", "परमतत्त्वम्", "Home", "en"),
    ("blog-idx", "लेखाः", "Blog", "en"),
    ("blog-en", None, "Blog posts in English", "en"),
    ("blog-hi", None, "हिन्दी लेख", "hi"),
    ("blog-sa", None, "संस्कृतलेखाः", "sa"),
    ("uk", "विश्वज्ञानम्", "Universal knowledge", "en"),
    ("sas", "संस्कृतयन्त्रम्", "Sassembly", "en"),
    ("kosha", "कोषDB", "KoshaDB", "en"),
    ("panini", "अष्टाध्यायी", "Pāṇini’s Aṣṭādhyāyī, sūtra by sūtra", "en"),
]
DESC = ("Every page on paramtatv.github.io: Pāṇini’s sūtras, the blog in English, Hindi "
        "and Sanskrit, Sassembly, KoshaDB and universal knowledge.")


def fetch(url):
    try:
        with urllib.request.urlopen(url, timeout=20) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except Exception as e:  # noqa: BLE001 - report and carry on
        return getattr(e, "code", 0), ""


def title_of(text):
    m = re.search(r"<title>([^<]*)", text)
    return m.group(1) if m else ""


def clean(t):
    t = html.unescape(t)
    t = re.sub(r"\s+[—·]\s+(Paramtatv|KoshaDB)$", "", t).strip()
    if len(t) > 1 and t[0] == t[-1] == '"':
        t = t[1:-1]
    return t


def sitemap_urls():
    urls = []
    for f in ("sitemap-pages.xml", "panini/sitemap.xml"):
        for u in re.findall(r"<loc>([^<]+)</loc>", (ROOT / f).read_text(encoding="utf-8")):
            if u not in urls:
                urls.append(u)
    return urls


def local_file(path):
    rel = path.lstrip("/")
    if rel == "" or rel.endswith("/"):
        rel += "index.html"
    f = ROOT / rel
    return f if f.is_file() else None


def page_title(url):
    f = local_file(url[len(SITE):])
    if f:
        return title_of(f.read_text(encoding="utf-8"))
    return title_of(fetch(url)[1])


def crawl(base, start="index.html", limit=80):
    """Pages under base reachable by relative links. Returns [(path, title)]."""
    todo, seen, found = [start], set(), []
    while todo and len(seen) < limit:
        p = todo.pop(0)
        if p in seen:
            continue
        seen.add(p)
        code, text = fetch(base + p)
        if code != 200:
            continue
        found.append((p, title_of(text)))
        d = posixpath.dirname(p)
        for href in re.findall(r'href="([^"#?]+)"', text):
            if re.match(r"(https?:|mailto:|//|/)", href):
                continue
            if not (href.endswith(".html") or href.endswith("/")):
                continue
            n = posixpath.normpath(posixpath.join(d, href))
            if n.startswith(".."):
                continue
            if href.endswith("/"):
                n += "/index.html"
            todo.append(n)
    return found


def pretty(path):
    return re.sub(r"(^|/)index\.html$", r"\1", path)


def build():
    groups = {k: [] for k, *_ in SECTIONS}
    listed = set()
    for u in sitemap_urls():
        p = u[len(SITE):] or "/"
        if p.startswith("/kosha/"):
            continue  # KoshaDB comes from the crawl below
        listed.add(p)
        label = OVERRIDES.get(p) or clean(page_title(u))
        if p == "/":
            groups["home"].append((p, label))
        elif p in ("/blog/", "/blog/en/", "/blog/hi/", "/blog/sa/"):
            groups["blog-idx"].append((p, label))
        elif p.startswith("/blog/"):
            tail = p.rstrip("/")
            key = "blog-hi" if tail.endswith("-hi") else "blog-sa" if tail.endswith("-sa") else "blog-en"
            groups[key].append((p, label))
        elif p.startswith("/universal-knowledge/"):
            groups["uk"].append((p, label))
        elif p.startswith("/sassembly/"):
            groups["sas"].append((p, label))
        elif p.startswith("/panini/"):
            label = re.sub(r"^Aṣṭādhyāyī ", "", label)
            label = re.sub(r": meaning, examples, algorithm$", "", label)
            groups["panini"].append((p, label))
        elif p != "/sitemap.html":
            print("unsorted, skipped:", p)

    for path, t in crawl(SITE + "/kosha/"):
        p = "/kosha/" + pretty(path)
        groups["kosha"].append((p, OVERRIDES.get(p) or clean(t)))

    idx = ["/blog/", "/blog/en/", "/blog/hi/", "/blog/sa/"]
    groups["blog-idx"].sort(key=lambda x: idx.index(x[0]))
    groups["uk"].sort(key=lambda x: len(x[0]))
    groups["panini"].sort(key=lambda x: [int(n) for n in re.findall(r"\d+", x[0])] or [0])
    first = ["KoshaDB home", "Guides", "Benchmarks", "Full reference"]
    groups["kosha"].sort(key=lambda x: (first.index(x[1]) if x[1] in first else 9, x[1]))

    missing = [p for p, _ in groups["kosha"] if p not in listed and
               f"<loc>{SITE}{p}</loc>" not in (ROOT / "sitemap-pages.xml").read_text(encoding="utf-8")]
    for path, _ in crawl(SITE + "/sassembly/"):
        p = "/sassembly/" + pretty(path)
        if p not in listed:
            missing.append(p)
    return groups, missing


def render(groups):
    e = html.escape
    body, n = [], 0
    for key, deva, heading, lang in SECTIONS:
        items = groups[key]
        if not items:
            continue
        n += len(items)
        h = f"<h2>{e(heading)}" + (f' <span class="deva">{deva}</span>' if deva else "") + "</h2>"
        li = "".join(f'<li><a href="{e(p)}">{e(label)}</a></li>' for p, label in items)
        body.append(f'<section lang="{lang}">{h}<ul class="sm">{li}</ul></section>')
    ld = ('{"@context":"https://schema.org","@type":"WebPage","name":"Site map","url":"' + SITE
          + '/sitemap.html","inLanguage":"en","isPartOf":{"@type":"WebSite","name":"Paramtatva","url":"'
          + SITE + '/"}}')
    page = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Site map — Paramtatv</title><meta name="description" content="{e(DESC)}">
<link rel="canonical" href="{SITE}/sitemap.html">
<meta property="og:title" content="Site map — Paramtatv">
<meta property="og:description" content="{e(DESC)}">
<meta property="og:url" content="{SITE}/sitemap.html">
<meta property="og:type" content="website">
<meta property="og:image" content="{SITE}/assets/og-card-v2.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@sanskritAI">
<script type="application/ld+json">{ld}</script>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Serif+Devanagari:wght@400;600&family=Spectral:ital,wght@0,300;0,400;0,600;0,700;1,400&family=Tiro+Devanagari+Sanskrit&family=IBM+Plex+Mono:wght@400;500&display=swap">
<link rel="icon" href="/assets/favicon.ico" sizes="any">
<link rel="stylesheet" href="/blog/assets/blog.css">
<style>.sm{{list-style:none;padding:0;margin:0 0 1.6em}}.sm li{{padding:.28em 0;border-bottom:1px solid var(--rule)}}h2{{margin:1.6em 0 .4em;font-size:1.25em}}h2 .deva{{font-family:var(--deva);color:var(--madder);font-weight:400;margin-left:.3em}}.xml{{color:var(--ink-3);font-size:.9em}}</style>
<script src="/assets/theme.js"></script></head>
<body><header class="bh"><div class="bw"><a class="brand" href="/"><span class="deva">परमतत्त्वम्</span> Paramtatv</a>
<span class="mark" aria-hidden="true">॥</span><a href="/blog/">Blog</a><a href="/sassembly/">Sassembly</a><a href="/kosha/">KoshaDB</a></div></header>
<main class="bw"><h1>Site map</h1><p>{e(DESC)} {n} pages.</p>
<p class="xml">For search engines: <a href="/sitemap.xml">sitemap.xml</a></p>
{"".join(body)}
</main></body></html>
'''
    return page, n


def main():
    if not (ROOT / "sitemap-pages.xml").is_file():
        sys.exit("run from the repo root (sitemap-pages.xml not found)")
    groups, missing = build()
    page, n = render(groups)
    hits = sorted(set(m.group(0) for m in BANNED.finditer(page)))
    if hits:
        sys.exit(f"stopped: banned wording in labels {hits}; add an entry to OVERRIDES")
    out = ROOT / "sitemap.html"
    same = out.is_file() and out.read_text(encoding="utf-8") == page
    print(f"{n} pages; sitemap.html {'unchanged' if same else 'would change'}")
    for p in missing:
        print("live but not in sitemap-pages.xml:", p)
    if "--write" in sys.argv and not same:
        out.write_text(page, encoding="utf-8")
        print("wrote sitemap.html")


if __name__ == "__main__":
    main()
