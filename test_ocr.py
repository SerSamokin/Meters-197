"""Проверка разбора фото: независимый порт ocrParse из calc.js на Python.

Тесты на числах и подписях, которые OCR реально выдаёт с табло счётчиков.
Если правка в calc.js меняет поведение — эти кейсы должны упасть первыми.
"""
import re

COUNTERS = ['hv_toilet', 'gv_toilet', 'hv_kitchen', 'gv_kitchen', 'elec', 'gas']


def norm(text):
    return re.sub(r'\s+', ' ', str(text or '').upper().replace('Ё', 'Е'))


def guess_counter(text):
    t = norm(text)
    cold = re.search(r'ХОЛОД|ХВС|ХОЛ[.\s]|ХОЛ$', t) is not None
    hot = re.search(r'ГОРЯЧ|ГВС|ГОР[.\s]|ГОР$', t) is not None
    elec = re.search(r'ЭЛЕКТР|КВТ|СВЕТ|ЭНЕРГ', t) is not None
    gas = re.search(r'ГАЗ', t) is not None
    kitchen = re.search(r'КУХН|КУХ', t) is not None
    toilet = re.search(r'ТУАЛЕТ|ТУАЛ|САНУЗЕЛ|С/У', t) is not None

    if elec:
        return 'elec', ['elec']
    if gas:
        return 'gas', ['gas']
    if cold and kitchen:
        return 'hv_kitchen', ['hv_kitchen']
    if cold and toilet:
        return 'hv_toilet', ['hv_toilet']
    if hot and kitchen:
        return 'gv_kitchen', ['gv_kitchen']
    if hot and toilet:
        return 'gv_toilet', ['gv_toilet']
    if cold:
        return None, ['hv_toilet', 'hv_kitchen']
    if hot:
        return None, ['gv_toilet', 'gv_kitchen']
    if re.search(r'ВОДА|ВОДЫ|ВОДОМЕР', t):
        return None, ['hv_toilet', 'gv_toilet', 'hv_kitchen', 'gv_kitchen']
    return None, list(COUNTERS)


def numbers(text):
    t = norm(text)
    t = re.sub(r'(\d{3,8})[.,]\d{1,3}(?!\d)', r'\1', t)
    t = re.sub(r'(\d)[\s ](\d{3})(?!\d)', r'\1\2', t)
    out = []
    for m in re.finditer(r'\d+', t):
        digits = m.group(0)
        before = t[max(0, m.start() - 6):m.start()]
        num = int(digits)
        if len(digits) < 4 or len(digits) > 8:
            continue
        if re.search(r'Л/С|ЛИЦ|№|ТЕЛ', before):
            continue
        if len(digits) == 4 and 1900 <= num <= 2100:
            continue
        out.append({'value': num, 'digits': digits, 'index': m.start()})
    return out


def pick_reading(text, prev=None):
    nums = numbers(text)
    if not nums:
        return None
    nums.sort(key=lambda n: (-len(n['digits']), -n['value']))
    best = nums[0]
    if isinstance(prev, (int, float)) and prev and prev > 0:
        plausible = [n for n in nums if prev <= n['value'] < prev * 10]
        if plausible:
            best = plausible[0]
    return best


def parse(text, prev=None):
    key, candidates = guess_counter(text)
    pick = pick_reading(text, prev)
    return {'key': key, 'candidates': candidates,
            'value': pick['value'] if pick else None,
            'digits': pick['digits'] if pick else ''}


CASES = [
    ('ГВС КУХНЯ 00123', 'gv_kitchen', 123),
    ('Холодная вода туалет 000456', 'hv_toilet', 456),
    ('ЭЛЕКТРОЭНЕРГИЯ 056789 кВт·ч', 'elec', 56789),
    ('ГАЗ 00123,456', 'gas', 123),
    ('Л/С 367312067 ХВС КУХНЯ 00120', 'hv_kitchen', 120),
    ('ГВС КУХНЯ 00120 2025', 'gv_kitchen', 120),
    ('Горячая вода 001234', None, 1234),
    ('ХОЛОДНАЯ ВОДА САНУЗЕЛ 000123 , 456', 'hv_toilet', 123),
]


def main():
    bad = 0
    for text, want_key, want_val in CASES:
        got = parse(text)
        ok = got['key'] == want_key and got['value'] == want_val
        print(('OK  ' if ok else 'FAIL'), repr(text), '->', got['key'], got['value'],
              '' if ok else ('ожидалось %s %s' % (want_key, want_val)))
        bad += 0 if ok else 1

    # неоднозначная вода: тип не угадываем, предлагаем водяные точки
    amb = parse('ВОДА 000777')
    ok = amb['key'] is None and amb['candidates'] == ['hv_toilet', 'gv_toilet', 'hv_kitchen', 'gv_kitchen']
    print(('OK  ' if ok else 'FAIL'), 'неоднозначная вода ->', amb['key'], amb['candidates'])
    bad += 0 if ok else 1

    # правдоподобность: из двух чисел берём то, что больше прошлого
    pr = parse('ЭЛЕКТРО 00120 000998', 500)
    ok = pr['value'] == 998
    print(('OK  ' if ok else 'FAIL'), 'выбор по прошлому ->', pr['value'])
    bad += 0 if ok else 1

    print('ВСЕ ПРОВЕРКИ ПРОЙДЕНЫ' if not bad else 'ПРОВАЛОВ: %d' % bad)
    return 0 if not bad else 1


if __name__ == '__main__':
    raise SystemExit(main())
