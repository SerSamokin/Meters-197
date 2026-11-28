"""Проверка обновлённой математики: суммы показаний + частичные суммы расхода."""
COUNTERS = [
    ('hv_toilet', 'cold'), ('gv_toilet', 'hot'),
    ('hv_kitchen', 'cold'), ('gv_kitchen', 'hot'),
    ('elec', 'elec'), ('gas', 'gas'),
]

def midx(mk):
    y, m = mk.split('-')
    return int(y) * 12 + int(m) - 1

def months(rec):
    return sorted([m for m in rec if rec[m]], key=midx)

def prev(rec, mk, key):
    best = None
    for m in months(rec):
        if midx(m) >= midx(mk):
            break
        v = rec[m].get(key)
        if isinstance(v, (int, float)):
            best = v
    return best

def usage(rec, mk, key):
    cur = rec.get(mk, {}).get(key)
    if not isinstance(cur, (int, float)):
        return None
    p = prev(rec, mk, key)
    return None if p is None else round(cur - p, 3)

def res_usage(rec, mk, res):
    if res in ('elec', 'gas'):
        return usage(rec, mk, res)
    vals = [usage(rec, mk, k) for k, r in COUNTERS if r == res]
    known = [v for v in vals if v is not None]
    return round(sum(known), 3) if known else None

def readings_sum(rec, mk, res):
    vals = [rec.get(mk, {}).get(k) for k, r in COUNTERS if r == res]
    known = [v for v in vals if isinstance(v, (int, float))]
    return round(sum(known), 3) if known else None

# --- ноябрь по числам со скриншота ---
rec = {
    '2026-10': {'hv_toilet': 500, 'gv_toilet': 650, 'hv_kitchen': 100, 'gv_kitchen': 120, 'elec': 19212, 'gas': 1100},
    '2026-11': {'hv_toilet': 533, 'gv_toilet': 684, 'hv_kitchen': 117, 'gv_kitchen': 139, 'elec': 21388, 'gas': 1182},
}
print('сумма показаний ноябрь: ХВС', readings_sum(rec, '2026-11', 'cold'),
      'ГВС', readings_sum(rec, '2026-11', 'hot'))
assert readings_sum(rec, '2026-11', 'cold') == 650, 'ХВС = 533+117'
assert readings_sum(rec, '2026-11', 'hot') == 823, 'ГВС = 684+139'

print('расход ноябрь:', {r: res_usage(rec, '2026-11', r) for r in ('elec', 'cold', 'hot', 'gas')})
assert res_usage(rec, '2026-11', 'cold') == 50
assert res_usage(rec, '2026-11', 'hot') == 53

# --- частичная база: расход по известной точке всё равно считается ---
rec2 = {'2026-10': {'hv_toilet': 500}, '2026-11': {'hv_toilet': 510, 'hv_kitchen': 20}}
print('частичный расход ХВС:', res_usage(rec2, '2026-11', 'cold'))
assert res_usage(rec2, '2026-11', 'cold') == 10, 'кухня без базы — берём только туалет'

# --- сумма показаний работает и без базы ---
assert readings_sum(rec2, '2026-11', 'cold') == 530, '510+20'

# --- первый месяц: расхода нет, сумма показаний есть ---
assert res_usage(rec, '2026-10', 'cold') is None
assert readings_sum(rec, '2026-10', 'cold') == 600, '500+100'

# --- пустые значения не считаются нулями ---
assert readings_sum({'2026-11': {'hv_toilet': 5}}, '2026-11', 'cold') == 5
assert readings_sum({}, '2026-11', 'cold') is None

print('\nВСЕ ПРОВЕРКИ ПРОЙДЕНЫ')
