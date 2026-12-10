"""Проверка разбора фото: независимый порт ocr* из calc.js на Python.

Кейсы реальные: табло с подписью, заводской номер рядом с показаниями, дробная часть,
лицевой счёт, нечитаемый снимок.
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


def is_serial(digits, before, after):
    """Заводской номер счётчика: 9+ цифр или подпись «№», «зав.», «сер.», «номер»."""
    if len(digits) >= 9:
        return True
    if re.search(r'№|ЗАВ|СЕР\.?\s|НОМЕР|СЧЕТЧИК', before):
        return True
    if re.match(r'ЗАВ|СЕР|НОМ', after):
        return True
    return False


def numbers(text):
    t = norm(text)
    t = re.sub(r'(\d{3,8})[.,]\d{1,3}(?!\d)', r'\1', t)
    t = re.sub(r'(\d)[\s ](\d{3})(?!\d)', r'\1\2', t)
    out = []
    prev_end = 0
    for m in re.finditer(r'\d+', t):
        digits = m.group(0)
        # подпись «№» относится только к ближайшему числу: смотрим текст между числами
        before = t[prev_end:m.start()]
        after = t[m.end():m.end() + 12]
        prev_end = m.end()
        num = int(digits)
        if len(digits) < 4 or len(digits) > 12:
            continue
        if re.search(r'Л/С|ЛИЦ|ТЕЛ', before):
            continue
        if len(digits) == 4 and 1900 <= num <= 2100:
            continue
        out.append({'value': num, 'digits': digits, 'index': m.start(),
                    'serial': is_serial(digits, before, after)})
    return out


def pick_reading(text, prev=None):
    all_nums = numbers(text)
    nums = [n for n in all_nums if not n['serial']]
    if not nums:
        return None
    serials = [n['digits'] for n in all_nums if n['serial']]

    def pack(best):
        return {'value': best['value'], 'digits': best['digits'], 'serials': serials}

    if isinstance(prev, (int, float)) and prev and prev > 0:
        plausible = [n for n in nums if len(n['digits']) <= 8 and prev <= n['value'] < prev * 10]
        if plausible:
            plausible.sort(key=lambda n: (-len(n['digits']), -n['value']))
            return pack(plausible[0])

    usual = [n for n in nums if 5 <= len(n['digits']) <= 7]
    if usual:
        usual.sort(key=lambda n: (-len(n['digits']), -n['value']))
        return pack(usual[0])

    rest = [n for n in nums if len(n['digits']) <= 8]
    if not rest:
        return None
    rest.sort(key=lambda n: (-len(n['digits']), -n['value']))
    return pack(rest[0])


def parse(text, prev=None):
    key, candidates = guess_counter(text)
    pick = pick_reading(text, prev)
    return {'key': key, 'candidates': candidates,
            'value': pick['value'] if pick else None,
            'digits': pick['digits'] if pick else '',
            'serials': pick['serials'] if pick else []}


def check(text, parsed, meta=None):
    """Годен ли снимок. Кривое фото — ошибка с просьбой переснять, а не «нет показаний»."""
    t = norm(text)
    letters = len(re.findall(r'[А-ЯA-Z]', t))
    digits = len(re.findall(r'\d', t))
    m = meta or {}
    if m.get('width') and m['width'] < 480:
        return False, 'снимок слишком мелкий'
    if m.get('sharp') and m['sharp'] < 4 and digits < 6:
        return False, 'снимок смазан'
    if letters + digits < 8:
        return False, 'на фото почти нет текста'
    if digits < 4:
        return False, 'цифры табло не видны'
    if not parsed or parsed['value'] is None:
        return False, 'показания не нашлись'
    return True, ''


CASES = [
    ('ГВС КУХНЯ 00123', 'gv_kitchen', 123, []),
    ('Холодная вода туалет 000456', 'hv_toilet', 456, []),
    ('ЭЛЕКТРОЭНЕРГИЯ 056789 кВт·ч', 'elec', 56789, []),
    ('ГАЗ 00123,456', 'gas', 123, []),
    ('Л/С 367312067 ХВС КУХНЯ 00120', 'hv_kitchen', 120, []),
    ('ГВС КУХНЯ 00120 2025', 'gv_kitchen', 120, []),
    ('Горячая вода 001234', None, 1234, []),
    ('ХОЛОДНАЯ ВОДА САНУЗЕЛ 000123 , 456', 'hv_toilet', 123, []),
    # заводской номер на фото: 8 цифр с подписью «№» и 9 знаков без подписи
    ('ГВС КУХНЯ №12345678 00123', 'gv_kitchen', 123, ['12345678']),
    ('ХВС ТУАЛЕТ СЕР. 98765432 000456', 'hv_toilet', 456, ['98765432']),
    ('ГАЗ 00123,456 СЧЕТЧИК 44556677', 'gas', 123, ['44556677']),
    ('ЭЛЕКТРО 00123456 ЗАВ 401234567', 'elec', 123456, ['401234567']),
]


def main():
    bad = 0
    for text, want_key, want_val, want_serials in CASES:
        got = parse(text)
        ok = got['key'] == want_key and got['value'] == want_val and got['serials'] == want_serials
        print(('OK  ' if ok else 'FAIL'), repr(text), '->', got['key'], got['value'],
              'номера:', got['serials'],
              '' if ok else ('ожидалось %s %s %s' % (want_key, want_val, want_serials)))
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

    # читаемость снимка: кривое фото — ошибка, а не «нет показаний»
    good = parse('ГВС КУХНЯ 00123')
    checks = [
        ('нормальный снимок', 'ГВС КУХНЯ 00123', good, {'width': 3000, 'sharp': 22}, True),
        ('мелкий', 'ГВС КУХНЯ 00123', good, {'width': 320, 'sharp': 22}, False),
        ('смазанный', 'ГВС КУХНЯ 00123', good, {'width': 3000, 'sharp': 2}, False),
        ('пустой кадр', '', None, {'width': 3000, 'sharp': 22}, False),
        ('только буквы', 'СЧЕТЧИК ВОДА', None, {'width': 3000, 'sharp': 22}, False),
        ('нет показаний', 'ГВС КУХНЯ АБВ', None, {'width': 3000, 'sharp': 22}, False),
    ]
    for name, text, parsed, meta, want in checks:
        ok_flag, reason = check(text, parsed, meta)
        ok = ok_flag == want
        print(('OK  ' if ok else 'FAIL'), 'читаемость:', name, '->', ok_flag, reason)
        bad += 0 if ok else 1

    print('ВСЕ ПРОВЕРКИ ПРОЙДЕНЫ' if not bad else 'ПРОВАЛОВ: %d' % bad)
    return 0 if not bad else 1


if __name__ == '__main__':
    raise SystemExit(main())
