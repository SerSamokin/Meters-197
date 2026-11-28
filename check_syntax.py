import esprima, sys, pathlib
base = pathlib.Path(__file__).parent / 'src'
ok = True
for f in ('calc.js', 'app.js'):
    s = (base / f).read_text(encoding='utf-8')
    try:
        esprima.parseScript(s)
        print(f, 'OK', len(s), 'байт')
    except Exception as e:
        ok = False
        print(f, 'FAIL', e)
sys.exit(0 if ok else 1)
