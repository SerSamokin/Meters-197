#!/usr/bin/env python3
"""Собирает один самодостаточный index.html из src/."""
import pathlib, re, sys, datetime

BASE = pathlib.Path(__file__).parent
SRC = BASE / 'src'
OUT = BASE / 'dist'

def read(name):
    return (SRC / name).read_text(encoding='utf-8')

# версию берём из того же файла, что и APK, чтобы не расходились
version = '?'
gradle = BASE / 'apk' / 'app' / 'build.gradle'
if gradle.exists():
    m = re.search(r"versionName\s+'([^']+)'", gradle.read_text(encoding='utf-8'))
    if m:
        version = m.group(1)

tpl = read('template.html')
parts = {
    'STYLES': read('styles.css'),
    'SPLASH': read('splash.html'),
    'CALC': read('calc.js'),
    'APP': read('app.js'),
    'VERSION': version,
    'BUILD_DATE': datetime.date.today().isoformat(),
}
for k, v in parts.items():
    marker = '{{%s}}' % k
    if marker not in tpl:
        sys.exit('нет маркера ' + marker)
    tpl = tpl.replace(marker, v)

if '{{' in tpl:
    sys.exit('остались маркеры: ' + str(re.findall(r'\{\{\w+\}\}', tpl)))

OUT.mkdir(exist_ok=True)
(OUT / 'index.html').write_text(tpl, encoding='utf-8')
print('index.html:', len(tpl), 'байт')

import shutil
for name in ('manifest.json', 'sw.js'):
    shutil.copyfile(SRC / name, OUT / name)
    print(name, '-> dist')
for png in OUT.glob('icon-*.png'):
    print(png.name, 'ready')
