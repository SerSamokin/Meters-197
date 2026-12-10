'use strict';
/* ==== Счётчики: чистая логика (без DOM) ==== */

var COUNTERS = [
  { key: 'hv_toilet',  name: 'Холодная вода — туалет', short: 'ХВС туалет', unit: 'м³', res: 'cold', acc: '367312067' },
  { key: 'gv_toilet',  name: 'Горячая вода — туалет',  short: 'ГВС туалет', unit: 'м³', res: 'hot',  acc: '367301428' },
  { key: 'hv_kitchen', name: 'Холодная вода — кухня',  short: 'ХВС кухня',  unit: 'м³', res: 'cold', acc: '367310054' },
  { key: 'gv_kitchen', name: 'Горячая вода — кухня',   short: 'ГВС кухня',  unit: 'м³', res: 'hot',  acc: '367310044' },
  { key: 'elec',       name: 'Электроэнергия',         short: 'Свет',       unit: 'кВт·ч', res: 'elec', acc: '' },
  { key: 'gas',        name: 'Газ',                    short: 'Газ',        unit: 'м³', res: 'gas',  acc: '' }
];

var RESOURCES = {
  elec: { key: 'elec', name: 'Электроэнергия', short: 'Электро', unit: 'кВт·ч', priceKey: 'elec', color: '#d9b53c' },
  cold: { key: 'cold', name: 'Холодная вода (сумма)', short: 'ХВС', unit: 'м³', priceKey: 'cold', color: '#5aa9c9' },
  hot:  { key: 'hot',  name: 'Горячая вода (сумма)',  short: 'ГВС', unit: 'м³', priceKey: 'hot',  color: '#d0714f' },
  gas:  { key: 'gas',  name: 'Газ', short: 'Газ', unit: 'м³', priceKey: 'gas', color: '#9a8fd0' }
};
var RES_ORDER = ['elec', 'cold', 'hot', 'gas'];

var MONTHS_RU = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
var MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

function round(n, digits) {
  var f = Math.pow(10, digits === undefined ? 2 : digits);
  return Math.round(n * f) / f;
}

/* 'YYYY-MM' */
function monthKey(y, m) {
  m = Number(m);
  return y + '-' + (m < 10 ? '0' + m : '' + m);
}
function monthParts(mk) {
  var p = String(mk).split('-');
  return { y: Number(p[0]), m: Number(p[1]) };
}
function monthIndex(mk) {
  var p = monthParts(mk);
  return p.y * 12 + (p.m - 1);
}
function addMonths(mk, d) {
  var i = monthIndex(mk) + d;
  return monthKey(Math.floor(i / 12), (i % 12) + 1);
}
function monthLabel(mk) {
  var p = monthParts(mk);
  return MONTHS_RU[p.m - 1] + ' ' + p.y;
}
function monthShort(mk) {
  var p = monthParts(mk);
  return MONTHS_SHORT[p.m - 1] + ' ' + String(p.y).slice(2);
}
function currentMonth() {
  var d = new Date();
  return monthKey(d.getFullYear(), d.getMonth() + 1);
}

/* Ввод: "533,5" / "533.5" / "1 234,5" -> число | null */
function parseNum(v) {
  if (v === null || v === undefined) return null;
  var s = String(v).replace(/[\s\u00a0]/g, '').replace(',', '.');
  if (s === '') return null;
  if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
  var n = Number(s);
  return isFinite(n) ? n : NaN;
}

function sortedMonths(records) {
  return Object.keys(records)
    .filter(function (m) { return /^\d{4}-\d{2}$/.test(m); })
    .sort(function (a, b) { return monthIndex(a) - monthIndex(b); });
}

function hasData(records, mk) {
  var r = records[mk];
  if (!r) return false;
  return COUNTERS.some(function (c) { return typeof r[c.key] === 'number' && isFinite(r[c.key]); });
}

/* ближайший предыдущий месяц, где есть это показание */
function prevValue(records, mk, key) {
  var ms = sortedMonths(records);
  var target = monthIndex(mk);
  var best = null;
  for (var i = 0; i < ms.length; i++) {
    if (monthIndex(ms[i]) >= target) break;
    var v = records[ms[i]][key];
    if (typeof v === 'number' && isFinite(v)) best = { month: ms[i], value: v };
  }
  return best;
}

function usage(records, mk, key) {
  var r = records[mk];
  if (!r) return null;
  var cur = r[key];
  if (typeof cur !== 'number' || !isFinite(cur)) return null;
  var pv = prevValue(records, mk, key);
  if (!pv) return null;
  return round(cur - pv.value, 3);
}

/* расход по ресурсу; для воды — сумма двух точек по тем, где есть база */
function resourceUsage(records, mk, res) {
  if (res === 'elec' || res === 'gas') return usage(records, mk, res);
  var keys = COUNTERS.filter(function (c) { return c.res === res; }).map(function (c) { return c.key; });
  var total = 0, any = false;
  keys.forEach(function (k) {
    var u = usage(records, mk, k);
    if (u !== null) { total += u; any = true; }
  });
  return any ? round(total, 3) : null;
}

/* все ли точки ресурса имеют базу (для пометки «неполная сумма») */
function resComplete(records, mk, res) {
  if (res === 'elec' || res === 'gas') return usage(records, mk, res) !== null;
  return COUNTERS.filter(function (c) { return c.res === res; })
    .every(function (c) { return usage(records, mk, c.key) !== null; });
}

/* СУММА ПОКАЗАНИЙ ресурса: туалет + кухня (как в таблице на бумаге) */
function readingsSum(records, mk, res) {
  var r = records[mk] || {};
  var keys = COUNTERS.filter(function (c) { return c.res === res; }).map(function (c) { return c.key; });
  var known = keys.map(function (k) { return r[k]; })
    .filter(function (v) { return typeof v === 'number' && isFinite(v); });
  return {
    sum: known.length ? round(known.reduce(function (a, b) { return a + b; }, 0), 3) : null,
    count: known.length,
    of: keys.length
  };
}

/* сумма показаний по произвольным значениям (для живого пересчёта в форме) */
function sumValues(vals) {
  var known = vals.filter(function (v) { return typeof v === 'number' && isFinite(v); });
  return { sum: known.length ? round(known.reduce(function (a, b) { return a + b; }, 0), 3) : null, count: known.length, of: vals.length };
}

/* тариф, действующий в месяце: последняя версия с from <= month */
function tariffFor(tariffs, mk) {
  if (!tariffs || !tariffs.length) return null;
  var idx = monthIndex(mk);
  var best = null;
  tariffs.forEach(function (t) {
    if (!t || !t.from) return;
    if (monthIndex(t.from) <= idx) {
      if (!best || monthIndex(t.from) > monthIndex(best.from)) best = t;
    }
  });
  if (!best) {
    var sorted = tariffs.slice().filter(function (t) { return t && t.from; })
      .sort(function (a, b) { return monthIndex(a.from) - monthIndex(b.from); });
    best = sorted[0] || null;
  }
  return best;
}

/* Полный расчёт месяца */
function monthSummary(data, mk) {
  var records = data.records || {};
  var tariffs = data.tariffs || [];
  var t = tariffFor(tariffs, mk);
  var out = { month: mk, readings: {}, usage: {}, res: {}, total: 0, complete: true, tariff: t, hasRecord: hasData(records, mk) };

  COUNTERS.forEach(function (c) {
    var r = records[mk] || {};
    out.readings[c.key] = (typeof r[c.key] === 'number' && isFinite(r[c.key])) ? r[c.key] : null;
    out.usage[c.key] = usage(records, mk, c.key);
  });

  var sum = 0;
  RES_ORDER.forEach(function (rk) {
    var u = resourceUsage(records, mk, rk);
    var price = t ? t[RESOURCES[rk].priceKey] : null;
    var cost = null;
    if (u !== null && typeof price === 'number' && isFinite(price)) cost = round(u * price, 2);
    out.res[rk] = { usage: u, price: (typeof price === 'number' ? price : null), cost: cost,
                    complete: resComplete(records, mk, rk),
                    readings: readingsSum(records, mk, rk) };
    if (cost === null) out.complete = false; else sum += cost;
  });
  out.total = out.hasRecord ? round(sum, 2) : null;
  if (out.total === 0 && !out.complete) out.total = null;
  return out;
}

function series(data) {
  return sortedMonths(data.records || {}).map(function (m) { return monthSummary(data, m); });
}

/* статистика по выбранному ряду */
function statsFor(data, key) {
  var list = series(data).map(function (s) {
    if (key === 'total') return { month: s.month, value: s.total };
    return { month: s.month, value: s.res[key] ? s.res[key].usage : null };
  }).filter(function (p) { return p.value !== null && p.value !== undefined; });

  if (!list.length) return { values: [], avg: null, last: null, prev: null, delta: null };
  var sum = list.reduce(function (a, p) { return a + p.value; }, 0);
  var last = list[list.length - 1], prev = list.length > 1 ? list[list.length - 2] : null;
  return {
    values: list,
    avg: round(sum / list.length, 2),
    last: last,
    prev: prev,
    delta: prev && prev.value ? round((last.value - prev.value) / prev.value * 100, 1) : null
  };
}

/* Форматирование чисел по-русски */
function fmt(n, digits) {
  if (n === null || n === undefined || !isFinite(n)) return '—';
  var d = digits === undefined ? 2 : digits;
  var neg = n < 0 ? '−' : '';
  var s = Math.abs(n).toFixed(d);
  var parts = s.split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  var out = parts[0];
  if (d > 0) out += ',' + parts[1];
  return neg + out;
}
function fmtMoney(n) {
  if (n === null || n === undefined || !isFinite(n)) return '—';
  return fmt(n, 2) + '\u00a0₽';
}
function fmtUsage(n, unit) {
  if (n === null || n === undefined || !isFinite(n)) return '—';
  var digits = Math.abs(n) % 1 < 0.0001 ? 0 : 2;
  return fmt(n, digits) + '\u00a0' + unit;
}

/* CSV-экспорт */
function toCSV(data) {
  var rows = [];
  rows.push(['Месяц'].concat(COUNTERS.map(function (c) { return c.name + ', ' + c.unit; }))
    .concat(RES_ORDER.map(function (r) { return 'Расход ' + RESOURCES[r].name; }))
    .concat(RES_ORDER.map(function (r) { return 'Сумма ' + RESOURCES[r].name + ', ₽'; }))
    .concat(['Итого, ₽']));
  series(data).forEach(function (s) {
    var row = [s.month];
    COUNTERS.forEach(function (c) { row.push(s.readings[c.key] === null ? '' : String(s.readings[c.key]).replace('.', ',')); });
    RES_ORDER.forEach(function (r) { row.push(s.res[r].usage === null ? '' : String(s.res[r].usage).replace('.', ',')); });
    RES_ORDER.forEach(function (r) { row.push(s.res[r].cost === null ? '' : String(s.res[r].cost).replace('.', ',')); });
    row.push(s.total === null ? '' : String(s.total).replace('.', ','));
    rows.push(row);
  });
  return rows.map(function (r) {
    return r.map(function (cell) {
      var v = String(cell);
      return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }).join(';');
  }).join('\r\n');
}

/* ================= Распознавание фото счётчика ================= */
/* Текст с фото приходит из OCR (ML Kit). Здесь только разбор:
   какой это счётчик и какое на табло показание. Чистые функции — без DOM,
   чтобы их можно было проверить отдельно (см. test_ocr.py). */

var OCR_KEYWORDS = {
  cold: /(ХОЛОД|ХВС|ХОЛ[.\s]|ХОЛ$)/,
  hot:  /(ГОРЯЧ|ГВС|ГОР[.\s]|ГОР$)/,
  elec: /(ЭЛЕКТР|КВТ|СВЕТ|ЭНЕРГ)/,
  gas:  /(ГАЗ)/
};

function ocrNorm(text) {
  return String(text || '').toUpperCase().replace(/Ё/g, 'Е').replace(/\s+/g, ' ');
}

/* какой счётчик на фото: key, либо candidates при неоднозначности */
function ocrGuessCounter(text) {
  var t = ocrNorm(text);
  var cold = OCR_KEYWORDS.cold.test(t);
  var hot = OCR_KEYWORDS.hot.test(t);
  var elec = OCR_KEYWORDS.elec.test(t);
  var gas = OCR_KEYWORDS.gas.test(t);
  var kitchen = /(КУХН|КУХ)/.test(t);
  var toilet = /(ТУАЛЕТ|ТУАЛ|САНУЗЕЛ|С\/У)/.test(t);

  if (elec) return { key: 'elec', candidates: ['elec'], resource: 'elec' };
  if (gas) return { key: 'gas', candidates: ['gas'], resource: 'gas' };

  if (cold && kitchen) return { key: 'hv_kitchen', candidates: ['hv_kitchen'], resource: 'cold' };
  if (cold && toilet)  return { key: 'hv_toilet',  candidates: ['hv_toilet'],  resource: 'cold' };
  if (hot && kitchen)  return { key: 'gv_kitchen', candidates: ['gv_kitchen'], resource: 'hot' };
  if (hot && toilet)   return { key: 'gv_toilet',  candidates: ['gv_toilet'],  resource: 'hot' };

  /* вода без точки — не угадываем, даём выбрать */
  if (cold) return { key: null, candidates: ['hv_toilet', 'hv_kitchen'], resource: 'cold' };
  if (hot)  return { key: null, candidates: ['gv_toilet', 'gv_kitchen'], resource: 'hot' };

  /* просто «вода/водомер» — четыре водяных точки, не электро и не газ */
  if (/(ВОДА|ВОДЫ|ВОДОМЕР)/.test(t)) {
    return { key: null, candidates: ['hv_toilet', 'gv_toilet', 'hv_kitchen', 'gv_kitchen'], resource: null };
  }

  return { key: null, candidates: COUNTERS.map(function (c) { return c.key; }), resource: null };
}

/* Номер счётчика — не показания: 9+ цифр, либо рядом подпись «№», «зав.», «сер.»,
   «номер», «счётчик». Такие числа не выбрасываем молча: их видно в диалоге. */
function ocrIsSerial(digits, before, after) {
  if (digits.length >= 9) return true;
  if (/(№|ЗАВ|СЕР\.?\s|НОМЕР|СЧЕТЧИК)/.test(before)) return true;
  if (/^(ЗАВ|СЕР|НОМ)/.test(after)) return true;
  return false;
}

/* числа с фото: целая часть, дробная отбрасывается (00123,456 -> 00123).
   Каждому числу ставим признак «это заводской номер», а не показание. */
function ocrNumbers(text) {
  var t = ocrNorm(text);
  /* 00123,456 и 00123.456 -> 00123 ; 1 234 567 -> 1234567 */
  t = t.replace(/(\d{3,8})[.,]\d{1,3}(?!\d)/g, '$1');
  t = t.replace(/(\d)[\s ](\d{3})(?!\d)/g, '$1$2');
  var out = [];
  var re = /\d+/g, m;
  var prevEnd = 0;
  while ((m = re.exec(t)) !== null) {
    var digits = m[0];
    var num = parseInt(digits, 10);
    /* подпись «№» относится только к ближайшему числу: смотрим текст ПОСЛЕ
       предыдущего числа, иначе «№ 12345678 00123» пометит номером оба */
    var before = t.slice(prevEnd, m.index);
    var after = t.slice(m.index + digits.length, m.index + digits.length + 12);
    prevEnd = m.index + digits.length;
    if (digits.length < 4 || digits.length > 12) continue;   /* мелочь и телефоны */
    if (/Л\/С|ЛИЦ|ТЕЛ/.test(before)) continue;                /* лицевой счёт */
    if (digits.length === 4 && num >= 1900 && num <= 2100) continue; /* год */
    out.push({ value: num, digits: digits, index: m.index,
               serial: ocrIsSerial(digits, before, after) });
  }
  return out;
}

function ocrPack(best, all) {
  return {
    value: best.value,
    digits: best.digits,
    serials: all.filter(function (n) { return n.serial; }),
    all: all
  };
}

/* лучшее показание. Порядок: продолжение прошлого -> обычный формат табло (5–7 цифр)
   -> любое оставшееся. Заводской номер (8–12 цифр) так не выигрывает у показаний. */
function ocrPickReading(text, prevValue) {
  var all = ocrNumbers(text);
  var nums = all.filter(function (n) { return !n.serial; });
  if (!nums.length) return null;

  if (typeof prevValue === 'number' && isFinite(prevValue) && prevValue > 0) {
    var plausible = nums.filter(function (n) {
      return n.digits.length <= 8 && n.value >= prevValue && n.value < prevValue * 10;
    });
    if (plausible.length) {
      plausible.sort(function (a, b) { return (b.digits.length - a.digits.length) || (b.value - a.value); });
      return ocrPack(plausible[0], all);
    }
  }

  var usual = nums.filter(function (n) { return n.digits.length >= 5 && n.digits.length <= 7; });
  if (usual.length) {
    usual.sort(function (a, b) { return (b.digits.length - a.digits.length) || (b.value - a.value); });
    return ocrPack(usual[0], all);
  }

  var rest = nums.filter(function (n) { return n.digits.length <= 8; });
  if (!rest.length) return null;
  rest.sort(function (a, b) { return (b.digits.length - a.digits.length) || (b.value - a.value); });
  return ocrPack(rest[0], all);
}

/* Годен ли снимок вообще. Кривое/смазанное/мелкое фото — это ошибка с просьбой
   переснять, а не «показаний нет»: иначе человек вставит мусор или уйдёт ни с чем. */
function ocrCheck(text, parsed, meta) {
  var t = ocrNorm(text);
  var letters = (t.match(/[А-ЯA-Z]/g) || []).length;
  var digits = (t.match(/\d/g) || []).length;
  var m = meta || {};

  if (m.width && m.width < 480) return { ok: false, reason: 'снимок слишком мелкий', retry: true };
  if (m.sharp && m.sharp < 4 && digits < 6) return { ok: false, reason: 'снимок смазан', retry: true };
  if (letters + digits < 8) return { ok: false, reason: 'на фото почти нет текста', retry: true };
  if (digits < 4) return { ok: false, reason: 'цифры табло не видны', retry: true };
  if (!parsed || parsed.value === null) return { ok: false, reason: 'показания не нашлись', retry: true };
  return { ok: true, reason: '' };
}

/* один вызов: текст с фото + прошлое показание -> что вставлять */
function ocrParse(text, prevValue) {
  var guess = ocrGuessCounter(text);
  var pick = ocrPickReading(text, prevValue);
  return {
    key: guess.key,
    candidates: guess.candidates,
    resource: guess.resource,
    value: pick ? pick.value : null,
    digits: pick ? pick.digits : '',
    serials: pick ? pick.serials : [],
    numbers: pick ? pick.all : []
  };
}
