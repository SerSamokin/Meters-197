"""Санитарная проверка собранного index.html."""
import pathlib, re, esprima, sys

p = pathlib.Path(__file__).parent / 'dist' / 'index.html'
html = p.read_text(encoding='utf-8')

errs = []
if '{{' in html:
    errs.append('остались маркеры ' + str(re.findall(r'\{\{\w+\}\}', html)))
if 'id="splash"' not in html:
    errs.append('нет заставки')
if 'id="appHeader"' not in html or 'id="main"' not in html or 'id="tabs"' not in html:
    errs.append('нет каркаса')
if html.count('<script') != html.count('</script>'):
    errs.append('несбалансированные script-теги')

scripts = re.findall(r'<script>(.*?)</script>', html, re.S)
print('скриптов:', len(scripts))
for i, s in enumerate(scripts):
    try:
        esprima.parseScript(s)
        print(' script', i, 'OK', len(s))
    except Exception as e:
        errs.append('script %d: %s' % (i, e))

styles = re.findall(r'<style>(.*?)</style>', html, re.S)
for i, s in enumerate(styles):
    if s.count('{') != s.count('}'):
        errs.append('style %d: несбалансированные скобки %d/%d' % (i, s.count('{'), s.count('}')))

if html.count('<body') != 1 or html.count('</body>') != 1:
    errs.append('body теги')

print('размер:', len(html), 'байт')
if errs:
    print('ОШИБКИ:'); [print(' -', e) for e in errs]; sys.exit(1)
print('HTML OK')
