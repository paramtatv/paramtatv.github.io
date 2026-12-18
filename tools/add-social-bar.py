"""Insert the 'Follow Paramtatva' social links bar into every real page of the site.

    python3 tools/add-social-bar.py            # dry run: list what would change
    python3 tools/add-social-bar.py --apply    # write the changes

Idempotent: pages that already contain class="social-bar" are skipped, so it is safe to run
after any page build (Pāṇini build.py, learn-path builders, new explorer or blog pages).
Skips redirect stubs (meta refresh) and the Search Console verification file.
Placement: just before </footer> if the page has one, else before </main>, else before </body>.
"""
import pathlib, sys

LINKS = [
    ("X", "https://x.com/sanskritAI"),
    ("Facebook", "https://www.facebook.com/SanskritTech/"),
    ("LinkedIn", "https://www.linkedin.com/company/107551600/"),
    ("Instagram", "https://www.instagram.com/fastbuilderai/"),
    ("YouTube", "https://www.youtube.com/@paramtatvaorg"),
    ("Discord", "https://discord.gg/XvYvXR8HAh"),
]
BAR = ('<div class="social-bar" style="max-width:1100px;margin:.8rem auto 0;padding:.5rem 1rem;'
       'text-align:center;font-size:.92rem;line-height:1.9;opacity:.92">Follow Paramtatva: '
       + ' · '.join(f'<a href="{u}" rel="noopener">{n}</a>' for n, u in LINKS) + '</div>\n')

ROOT = pathlib.Path(__file__).resolve().parent.parent


def target(html: str):
    for tag in ("</footer>", "</main>", "</body>"):
        i = html.rfind(tag)
        if i != -1:
            return i
    return None


def main(apply: bool) -> int:
    changed, skipped = [], 0
    for p in sorted(ROOT.rglob("*.html")):
        rel = p.relative_to(ROOT).as_posix()
        if rel.startswith(("google", "tools/")):
            continue
        s = p.read_text(encoding="utf-8")
        if 'http-equiv="refresh"' in s or 'class="social-bar"' in s:
            skipped += 1
            continue
        i = target(s)
        if i is None:
            print("  no anchor:", rel); continue
        changed.append(rel)
        if apply:
            p.write_text(s[:i] + BAR + s[i:], encoding="utf-8")
    print(f"{'changed' if apply else 'would change'} {len(changed)} page(s); skipped {skipped}")
    for r in changed:
        print("  ", r)
    return 0


if __name__ == "__main__":
    sys.exit(main("--apply" in sys.argv))
