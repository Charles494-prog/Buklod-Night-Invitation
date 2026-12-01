"""Inlines src/cinema.js into index.html (between the CINEMA markers) so the page works when opened
straight from disk (browsers block module imports from file://). Run: python3 tools/build.py"""
import re
html = open('index.html').read()
js = open('src/cinema.js').read()
start, end = '/*CINEMA*/', '/*/CINEMA*/'
if end not in html:
    html = html.replace(start, start + '\n' + end)
a = html.index(start) + len(start); b = html.index(end)
html = html[:a] + '\n' + js + '\n' + html[b:]
open('index.html', 'w').write(html)
print('inlined', len(js), 'chars')
