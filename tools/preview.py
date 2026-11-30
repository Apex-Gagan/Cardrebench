"""Builds preview/ for the claude.ai artifact preview: same pages, relative links,
and index.html without its document wrapper (the artifact adds its own).
Run: python3 tools/preview.py"""
import os, re, shutil
root = os.path.join(os.path.dirname(__file__), '..')
src, out = os.path.join(root, 'site'), os.path.join(root, 'preview')
shutil.rmtree(out, ignore_errors=True)
shutil.copytree(src, out, ignore=shutil.ignore_patterns('.DS_Store', '404.html', 'robots.txt', 'sitemap.xml', '_redirects', '_headers', 'chat.js'))

def links(s):
    s = re.sub(r'href="/leaders(#[\w-]+)?"', lambda m: f'href="leaders.html{m.group(1) or ""}"', s)
    s = re.sub(r'href="/(#[\w-]+)"', r'href="index.html\1"', s)
    return s.replace('href="/"', 'href="index.html"')

for name in ['index.html']:
    f = os.path.join(out, name)
    s = links(open(f).read())
    if name == 'index.html':
        s = re.sub(r'<!doctype html>\s*<html[^>]*>\s*<head>\s*', '', s, flags=re.I)
        s = re.sub(r'<meta charset="utf-8">\s*<meta name="viewport"[^>]*>\s*', '', s)
        s = re.sub(r'<title>.*?</title>', '<title>CadreBench Website</title>', s)
        s = s.replace('</head>\n<body data-booking="">\n', '').replace('</body>\n</html>\n', '')
        # the chat needs the live site's /api/chat, so the preview goes without it
        s = s.replace('<script src="assets/js/chat.js" defer></script>\n', '')
    open(f, 'w').write(s)
print('\n'.join(sorted(os.path.relpath(os.path.join(d, x), out) for d, _, fs in os.walk(out) for x in fs)))
