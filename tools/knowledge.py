"""Writes netlify/functions/chat/knowledge.mjs: the text of site/index.html that the chat assistant answers from.
Leaves out scripts, styles, drawings, the menu, the footer, the dialogs (booking and form) and the illustrative leaders
card, which is an example, not a real roster. Run after any copy change: python3 tools/knowledge.py"""
import html, json, os, re
from html.parser import HTMLParser

root = os.path.join(os.path.dirname(__file__), '..')
src = open(os.path.join(root, 'site', 'index.html'), encoding='utf-8').read()

SKIP = {'script', 'style', 'svg', 'dialog', 'head', 'noscript', 'canvas', 'header', 'footer'}
BLOCK = {'p', 'h1', 'h2', 'h3', 'h4', 'li', 'section', 'div', 'header', 'footer', 'nav', 'br', 'ul', 'main'}

class Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.out, self.skip, self.roster = [], 0, 0
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if self.roster:
            if tag == 'div': self.roster += 1
            return
        if tag == 'div' and 'roster-wrap' in (a.get('class') or ''):
            self.roster = 1; return
        if tag in SKIP: self.skip += 1
        if self.skip: return
        if tag == 'span': self.out.append(' ')   # list rows hold a name and a status in separate spans
        elif tag in ('h1', 'h2', 'h3'): self.out.append('\n\n' + '#' * int(tag[1]) + ' ')
        elif tag == 'li': self.out.append('\n- ')
        elif tag in BLOCK: self.out.append('\n')
    def handle_endtag(self, tag):
        if self.roster:
            if tag == 'div': self.roster -= 1
            return
        if tag in SKIP and self.skip: self.skip -= 1
        elif tag in BLOCK and not self.skip: self.out.append('\n')
    def handle_data(self, d):
        if not self.skip and not self.roster: self.out.append(d)

p = Text(); p.feed(src)
t = html.unescape(''.join(p.out))
t = re.sub(r'[ \t]+', ' ', t)
t = re.sub(r' *\n *', '\n', t)
t = re.sub(r'\n{3,}', '\n\n', t).strip()
t = t.replace('Skip to content\n', '')
out = os.path.join(root, 'netlify', 'functions', 'chat', 'knowledge.mjs')
open(out, 'w', encoding='utf-8').write(
    '// Written by tools/knowledge.py from site/index.html. Do not edit by hand: change the page and run the script.\n'
    'export const KNOWLEDGE = ' + json.dumps(t, ensure_ascii=False) + ';\n')
print(t)
