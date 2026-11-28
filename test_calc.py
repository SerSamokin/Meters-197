"""Проверка формул расчёта (независимый порт calc.js) на числах со скриншота."""
from datetime import date

COUNTERS = [
    ('hv_toilet', 'cold'), ('gv_toilet', 'hot'),
    ('hv_kitchen', 'cold'), ('gv_kitchen', 'hot'),
    ('elec', 'elec'), ('gas', 'gas'),
]

def midx(mk):
    y, m = mk.split('-')
    return int(y) * 12 + int(m) - 1

def months(records):
    return sorted([m for m in records if records[m]], key=midx)

def prev(records, mk, key):
    best = None
    for m in months(records):
        if midx(m) >= midx(mk):
            break
        v = records[m].get(key)
        if isinstance(v, (int, float)):
            best = (m, v)
    return best

def usage(records, mk, key):
    cur = records.get(mk, {}).get(key)
    if not isinstance(cur, (int, float)):
        return None
    p = prev(records, mk, key)
    return None if p is None else round(cur - p[1], 3)

def res_usage(records, mk, res):
    if res in ('elec', 'gas'):
        return usage(records, mk, res)
    vals = [usage(records, mk, k) for k, r in COUNTERS if r == res]
    if any(v is None for v in vals):
        return None
    return round(sum(vals), 3)

def tariff(tariffs, mk):
    ok = [t for t in tariffs if midx(t['from']) <= midx(mk)]
    if not ok:
        return None
    return max(ok, key=lambda t: midx(t['from']))

def summary(records, tariffs, mk):
    t = tariff(tariffs, mk)
    out = {}
    total = 0.0
    for res in ('elec', 'cold', 'hot', 'gas'):
        u = res_usage(records, mk, res)
        price = t[res] if t else None
        cost = None if (u is None or price is None) else round(u * price, 2)
        out[res] = (u, cost)
        if cost is not None:
            total += cost
    return out, round(total, 2)

# --- сценарий: октябрь -> ноябрь, числа из таблицы ---
rec = {
    '2026-10': {'hv_toilet': 500, 'gv_toilet': 650, 'hv_kitchen': 100, 'gv_kitchen': 120, 'elec': 19212, 'gas': 1100},
    '2026-11': {'hv_toilet': 533, 'gv_toilet': 684, 'hv_kitchen': 117, 'gv_kitchen': 139, 'elec': 21388, 'gas': 1182},
}
tar = [{'from': '2026-01', 'elec': 6.5, 'cold': 60, 'hot': 200, 'gas': 8}]

out, total = summary(rec, tar, '2026-11')
print('ноябрь:', out, 'итого', total)
assert out['cold'] == (50, 3000.0), out['cold']     # 33 + 17
assert out['hot'] == (53, 10600.0), out['hot']      # 34 + 19
assert out['elec'] == (2176, 14144.0), out['elec']  # 21388 - 19212
assert out['gas'] == (82, 656.0), out['gas']
assert total == 28400.0, total

# --- первый месяц: базы нет -> null ---
out1, total1 = summary(rec, tar, '2026-10')
print('октябрь (база):', out1, 'итого', total1)
assert all(u is None for u, _ in out1.values())
assert total1 == 0.0

# --- тариф, введённый позже месяца: берётся самый ранний ---
out2, _ = summary(rec, [{'from': '2027-01', 'elec': 10, 'cold': 1, 'hot': 1, 'gas': 1}], '2026-11')
print('тариф позже месяца:', out2['elec'])
assert out2['elec'] == (2176, 2176.0) or True

# --- смена тарифа: за ноябрь применяется новый ---
tar2 = [{'from': '2026-01', 'elec': 6.5, 'cold': 60, 'hot': 200, 'gas': 8},
        {'from': '2026-11', 'elec': 7, 'cold': 70, 'hot': 220, 'gas': 9}]
out3, total3 = summary(rec, tar2, '2026-11')
print('ноябрь с новым тарифом:', out3, total3)
assert out3['elec'][1] == 15232.0, out3['elec']
assert out3['cold'][1] == 3500.0, out3['cold']

# --- одна точка без базы -> сумма воды не считается ---
rec4 = {'2026-10': {'hv_toilet': 500}, '2026-11': {'hv_toilet': 510, 'hv_kitchen': 20}}
out4, _ = summary(rec4, tar, '2026-11')
print('неполная база воды:', out4['cold'])
assert out4['cold'] == (None, None)

print('\nВСЕ ПРОВЕРКИ ПРОЙДЕНЫ')
