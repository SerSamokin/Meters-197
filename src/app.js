'use strict';
/* ==== Счётчики: интерфейс ==== */

/* Ловим ошибки, чтобы приложение не «висело» молча */
window.addEventListener('error', function (ev) {
  try {
    var s = document.getElementById('splash');
    if (s) s.classList.add('gone');
    var box = document.getElementById('errbox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'errbox';
      box.style.cssText = 'position:fixed;left:8px;right:8px;bottom:92px;z-index:2000;background:#5a1f1f;color:#ffeeee;padding:10px 12px;border-radius:10px;font:12px/1.4 monospace;white-space:pre-wrap;max-height:38vh;overflow:auto';
      document.body.appendChild(box);
      box.addEventListener('click', function () { box.remove(); });
    }
    box.textContent = 'Ошибка: ' + (ev.message || ev.error) + '\n' + (ev.filename || '').split('/').pop() + ' : ' + (ev.lineno || '');
  } catch (e) {}
});

var LS_KEY = 'meters_v1';
var storageOk = true;

function defaultData() {
  return {
    v: 1,
    records: {},
    tariffs: [{ from: currentMonth(), elec: 6.5, cold: 60, hot: 200, gas: 8 }],
    accounts: {
      hv_toilet: '367312067', gv_toilet: '367301428',
      hv_kitchen: '367310054', gv_kitchen: '367310044'
    },
    settings: { splash: true, flat: '' }
  };
}

function loadData() {
  try {
    var raw = localStorage.getItem(LS_KEY);
    if (raw) {
      var d = JSON.parse(raw);
      if (d && typeof d === 'object') {
        d.records = d.records || {};
        d.tariffs = (d.tariffs && d.tariffs.length) ? d.tariffs : defaultData().tariffs;
        d.accounts = d.accounts || defaultData().accounts;
        d.settings = d.settings || { splash: true, flat: '' };
        /* у данных прошлых версий номера квартиры нет — это кв. 197 */
        if (typeof d.settings.flat !== 'string') d.settings.flat = '197';
        return d;
      }
    }
  } catch (e) { storageOk = false; }
  return defaultData();
}

var state = {
  data: loadData(),
  tab: 'input',
  month: currentMonth(),
  chartRes: 'total',
  open: {}
};

function persist() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(state.data)); storageOk = true; }
  catch (e) { storageOk = false; }
  autosave();
}

/* авто-копия данных в «Загрузки» — переживает удаление/переустановку приложения */
function autosave() {
  try {
    if (!window.AndroidSave || typeof window.AndroidSave.save !== 'function') return;
    /* не затираем существующую авто-копию пустыми данными */
    if (!Object.keys(state.data.records || {}).length &&
        window.AndroidSave.hasAutobackup && window.AndroidSave.hasAutobackup()) return;
    window.AndroidSave.save('schetchiki-autobackup.json', JSON.stringify({
      app: 'schetchiki-197', v: 1, exportedAt: new Date().toISOString(),
      records: state.data.records, tariffs: state.data.tariffs,
      accounts: state.data.accounts, settings: state.data.settings
    }));
  } catch (e) {}
}

/* поднять данные из авто-копии, если в приложении их нет */
function restoreAutobackup(silent) {
  try {
    if (!window.AndroidSave || typeof window.AndroidSave.loadAutobackup !== 'function') {
      if (!silent) toast('Авто-копия доступна только в приложении');
      return false;
    }
    var txt = window.AndroidSave.loadAutobackup();
    if (!txt) { if (!silent) toast('Авто-копия не найдена'); return false; }
    var d = JSON.parse(txt);
    if (!d || !d.records || !Object.keys(d.records).length) {
      if (!silent) toast('В авто-копии нет записей');
      return false;
    }
    state.data = {
      v: 1,
      records: d.records,
      tariffs: (d.tariffs && d.tariffs.length) ? d.tariffs : defaultData().tariffs,
      accounts: d.accounts || defaultData().accounts,
      settings: d.settings || { splash: true, flat: '' }
    };
    if (typeof state.data.settings.flat !== 'string') state.data.settings.flat = '';
    try { localStorage.setItem(LS_KEY, JSON.stringify(state.data)); } catch (e) {}
    applyFlatChrome(); render();
    if (!silent) toast('Восстановлено записей: ' + Object.keys(d.records).length);
    return true;
  } catch (e) { return false; }
}

/* ---------- номер квартиры ---------- */
function flatNo() {
  var f = state.data.settings && state.data.settings.flat;
  return (typeof f === 'string') ? f : '';
}
function flatDisp() { return flatNo() || '—'; }
function flatValid(v) { return /^[0-9A-Za-zА-Яа-яЁё\-\/]{1,6}$/.test(v); }

/* метаданные сборки: версия и дата из <meta name="app-version"> */
function meta(name) {
  var m = document.querySelector('meta[name="' + name + '"]');
  return m ? m.getAttribute('content') : '';
}

/* номер в заголовке вкладки, на табличке заставки и в подписи */
function applyFlatChrome() {
  var f = flatNo();
  try { document.title = f ? 'Счётчики · кв. ' + f : 'Счётчики · показания и оплата'; } catch (e) {}
  var p = document.getElementById('splashPlate');
  if (p && f) p.textContent = f;
  var h = document.getElementById('splashHint');
  if (h) h.textContent = f ? 'Счётчики · кв. ' + f : 'Счётчики';
}

function $(id) { return document.getElementById(id); }
function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function numOr0(n) { return (typeof n === 'number' && isFinite(n)) ? n : 0; }

/* ---------- тост ---------- */
var toastTimer = null;
function toast(msg) {
  var t = $('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
}

/* ================= ФОТО-РАСПОЗНАВАНИЕ ПОКАЗАНИЙ ================= */
/* Работает только в APK: мост AndroidOcr + офлайн ML Kit на устройстве.
   В браузере/PWA моста нет — плашка «Фото» просто не показывается. */

var ocrReadyCache = null;
function ocrReady() {
  if (ocrReadyCache === null) {
    try {
      ocrReadyCache = !!(window.AndroidOcr &&
        typeof window.AndroidOcr.isAvailable === 'function' &&
        window.AndroidOcr.isAvailable());
    } catch (e) { ocrReadyCache = false; }
  }
  return ocrReadyCache;
}

/* название счётчика по ключу */
function counterName(key) {
  for (var i = 0; i < COUNTERS.length; i++) {
    if (COUNTERS[i].key === key) return COUNTERS[i].name;
  }
  return key;
}

/* вытащить показание из распознанного текста: целая часть, дробь отбрасывается */
function extractReading(t) {
  var s = String(t || '')
    .replace(/\d{4}[./-]\d{1,2}[./-]\d{1,2}/g, ' ')
    .replace(/\d{1,2}[./-]\d{1,2}[./-]\d{2,4}/g, ' ')
    .replace(/\d{1,2}:\d{2}(:\d{2})?/g, ' ');

  var re = /\d[\d.,]*/g;
  var cands = [];
  var m;
  while ((m = re.exec(s)) !== null) {
    var tok = m[0].replace(/[.,]$/, '');
    if (!/^\d+([.,]\d{1,3})?$/.test(tok)) continue;

    /* вокруг числа не должно быть признаков счёта/серии/телефона/даты */
    var before = s.slice(Math.max(0, m.index - 30), m.index);
    var after = s.slice(m.index + m[0].length, m.index + m[0].length + 30);
    var ctx = (before + ' ' + after).toLowerCase();
    if (/л\/с|лицев|серийн|заводск|снилс|инн|паспорт|тел|телефон|номер|№|год|дата|месяц/.test(ctx)) continue;

    var intPart = tok.split(/[.,]/)[0];
    if (intPart.length < 2 || intPart.length > 8) continue;
    /* «год» 1950–2100 из четырёх цифр за показание не считаем */
    if (intPart.length === 4) {
      var y = Number(intPart);
      if (y >= 1950 && y <= 2100) continue;
    }
    cands.push({ digits: intPart, len: intPart.length, index: m.index });
  }

  if (!cands.length) return '';
  /* самое длинное целое; при равной длине — последнее по тексту */
  cands.sort(function (a, b) { return (b.len - a.len) || (b.index - a.index); });
  return cands[0].digits.replace(/^0+/, '') || '0';
}

/* определить счётчик(и) по ключевым словам; keys.length > 1 — нужно уточнить */
function parseOcr(text) {
  var t = String(text || '').toLowerCase();

  var gas = /\bгаз\b|газа|газу/.test(t);
  var elec = /электр|квт|квт\.ч|кв\.ч|кв·ч|свет|освещ|kwh|\bkw\b/.test(t);
  var cold = /хвс|холодн|\bхол\b/.test(t);
  var hot = /гвс|горяч|\bгор\b/.test(t);
  var kitchen = /кухн|кух\./.test(t);
  var toilet = /туалет|туал\.|ванн|санузл|унитаз/.test(t);
  var water = /вод[аыуое]/.test(t) || cold || hot || kitchen || toilet;

  var keys;
  if (gas && !elec && !water) {
    keys = ['gas'];
  } else if (elec && !gas && !water) {
    keys = ['elec'];
  } else if (water) {
    /* вода: сужаем по температуре и месту; обеих признаков нет — показываем варианты */
    var tempKnown = (cold || hot) && !(cold && hot);
    var locKnown = (kitchen || toilet) && !(kitchen && toilet);
    keys = [];
    for (var i = 0; i < COUNTERS.length; i++) {
      var c = COUNTERS[i];
      if (c.res !== 'cold' && c.res !== 'hot') continue;
      var isCold = c.res === 'cold';
      var isKitchen = c.key.indexOf('kitchen') >= 0;
      if (tempKnown && ((cold && !isCold) || (hot && isCold))) continue;
      if (locKnown && ((kitchen && !isKitchen) || (toilet && isKitchen))) continue;
      keys.push(c.key);
    }
    if (!keys.length) keys = ['hv_toilet', 'gv_toilet', 'hv_kitchen', 'gv_kitchen'];
  } else {
    keys = ['hv_toilet', 'gv_toilet', 'hv_kitchen', 'gv_kitchen', 'elec', 'gas'];
  }
  return { keys: keys, value: extractReading(t) };
}

var ocrInput = null;   /* скрытый <input type=file> на время съёмки */
var ocrResult = null;  /* результат разбора текущего диалога */

function photoButtonHTML() {
  if (!ocrReady()) return '';
  return '<button class="btn ghost photo" data-act="photo">📷 Фото — сфотографировать счётчик</button>';
}

function takePhoto() {
  if (!ocrReady()) { toast('Распознавание доступно только в приложении'); return; }
  try {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.setAttribute('capture', 'environment');
    input.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0';
    input.onchange = function () { /* результат придёт через window.__onOcrText */ };
    document.body.appendChild(input);
    ocrInput = input;
    input.click();
  } catch (e) {
    toast('Не удалось открыть камеру');
  }
}

/* Java-мост вызывает эту функцию с распознанным текстом (или пустой строкой) */
window.__onOcrText = function (text) {
  if (ocrInput) { try { ocrInput.parentNode.removeChild(ocrInput); } catch (e) {} ocrInput = null; }
  var r = parseOcr(text);
  if (r.keys.length === 1 && !r.value) {
    toast('Показание не распознано — впишите вручную');
  }
  showOcrDialog(r);
};

function showOcrDialog(r) {
  ocrResult = r;
  var old = $('ocrBox'); if (old) old.remove();
  var box = document.createElement('div');
  box.id = 'ocrBox';
  var single = r.keys.length === 1;

  var selHtml;
  if (single) {
    selHtml = '<div class="ocrname">' + esc(counterName(r.keys[0])) + '</div>';
  } else {
    var opts = '';
    for (var i = 0; i < r.keys.length; i++) {
      opts += '<option value="' + r.keys[i] + '">' + esc(counterName(r.keys[i])) + '</option>';
    }
    selHtml = '<select id="ocrSel">' + opts + '</select>';
  }

  var valHtml = r.value
    ? '<div class="ocrval">' + esc(r.value) + '</div>'
    : '<input type="text" inputmode="decimal" id="ocrValue" placeholder="показание" autocomplete="off">';

  box.innerHTML =
    '<div class="ocrwrap">' +
      '<h2>Показание с фото</h2>' +
      '<div class="note">' + (single
        ? 'Проверьте счётчик и значение, затем вставьте в поле.'
        : 'Счётчик не определён однозначно — выберите нужный.') + '</div>' +
      selHtml + valHtml +
      '<div class="btnrow">' +
        '<button class="btn" data-act="ocr-insert">Вставить</button>' +
        '<button class="btn ghost" data-act="ocr-cancel">Отмена</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(box);

  if (!r.value) {
    var vi = $('ocrValue');
    if (vi) setTimeout(function () { vi.focus(); }, 50);
  }
}

/* ================= ШАПКА ================= */
function renderHeader() {
  var h = $('appHeader');
  if (!h) return;
  if (state.tab === 'input') {
    h.innerHTML =
      '<div class="brand">' +
        '<div class="plate">' + esc(flatDisp()) + '</div>' +
        '<div><h1>Счётчики</h1><small>ХВС, ГВС, свет, газ</small></div>' +
      '</div>' +
      '<div class="monthbar">' +
        '<button class="nav" data-act="prev-month" aria-label="Предыдущий месяц">‹</button>' +
        '<button class="mbtn" data-act="pick-month">' + esc(monthLabel(state.month)) + '</button>' +
        '<button class="nav" data-act="next-month" aria-label="Следующий месяц">›</button>' +
      '</div>';
  } else if (state.tab === 'archive') {
    h.innerHTML =
      '<div class="brand"><div class="plate">' + esc(flatDisp()) + '</div>' +
      '<div><h1>Архив</h1><small>Все месяцы и суммы</small></div></div>';
  } else if (state.tab === 'chart') {
    h.innerHTML =
      '<div class="brand"><div class="plate">' + esc(flatDisp()) + '</div>' +
      '<div><h1>График</h1><small>Расход и стоимость по месяцам</small></div></div>';
  } else {
    h.innerHTML =
      '<div class="brand"><div class="plate">' + esc(flatDisp()) + '</div>' +
      '<div><h1>Настройки</h1><small>Тарифы, лицевые счета, данные</small></div></div>';
  }
}

/* ================= ВВОД ================= */
function sumCard(s) {
  if (!s.hasRecord) return '';
  var rows = RES_ORDER.map(function (rk) {
    var r = s.res[rk], def = RESOURCES[rk];
    var detail = '';
    var sumLine = '';
    if (rk === 'cold' || rk === 'hot') {
      var parts = COUNTERS.filter(function (c) { return c.res === rk; }).map(function (c) {
        var u = s.usage[c.key];
        return (c.short.split(' ')[1] || '') + ' ' + (u === null ? '—' : fmt(u, Math.abs(u) % 1 < 0.0001 ? 0 : 2));
      });
      detail = 'расход: ' + parts.join(' + ');
      if (r.readings && r.readings.sum !== null) {
        var reads = COUNTERS.filter(function (c) { return c.res === rk; }).map(function (c) {
          return s.readings[c.key] === null ? '—' : fmt(s.readings[c.key], 0);
        });
        sumLine = '<div class="d" style="color:#d7c9b6">показания ' + fmt(r.readings.sum, 0) +
          ' <span class="muted">=' + esc(reads.join('+')) + '</span></div>';
      }
    } else {
      detail = r.usage === null ? 'нужна база за прошлый месяц' : def.unit + ' за месяц';
    }
    return '<div class="item">' +
      '<div class="k"><span class="dot" style="background:' + def.color + '"></span>' + esc(def.short) + '</div>' +
      '<div class="v">' + fmtMoney(r.cost) + '</div>' +
      '<div class="d">' + (r.usage === null ? '—' : fmtUsage(r.usage, def.unit)) +
        (r.complete ? '' : ' <span style="color:#e3a15b">(неполный)</span>') + '</div>' +
      sumLine +
      '<div class="d" style="opacity:.75">' + esc(detail) + '</div>' +
    '</div>';
  }).join('');

  return '<div class="card"><h2>Расчёт за ' + esc(monthLabel(s.month)) + '</h2>' +
    '<div class="sum">' + rows + '</div>' +
    '<div class="total"><span class="lbl">Итого к оплате</span><span class="val">' + fmtMoney(s.total) + '</span></div>' +
    (s.complete ? '' : '<div class="note" style="margin-top:6px">Итог без тех ресурсов, где пока нет базы за прошлый месяц.</div>') +
    (s.complete ? '' : '<div class="note" style="margin-top:8px">Часть сумм не посчитана: нет показаний за предыдущий месяц или не задан тариф. Внесите базу — дальше расход будет считаться автоматически.</div>') +
  '</div>';
}

function valOf(key) {
  var inp = $('in_' + key);
  if (!inp) return null;
  var n = parseNum(inp.value);
  return (n === null || isNaN(n)) ? null : n;
}

function liveSumsHTML() {
  var water = ['cold', 'hot'].map(function (rk) {
    var def = RESOURCES[rk];
    var parts = COUNTERS.filter(function (c) { return c.res === rk; });
    var vals = parts.map(function (c) { return valOf(c.key); });
    var s = sumValues(vals);
    var detail = parts.map(function (c, i) {
      return c.short.split(' ')[1] + ' ' + (vals[i] === null ? '—' : fmt(vals[i], 0));
    }).join(' + ');
    return '<div class="tline"><span class="nm"><span class="dot" style="background:' + def.color + ';margin-right:6px"></span>' +
      esc(def.short) + '</span>' +
      '<span style="font-weight:700;font-variant-numeric:tabular-nums">' +
      (s.sum === null ? '—' : fmt(s.sum, 2)) + ' ' + def.unit + '</span></div>' +
      '<div class="note" style="margin:-2px 0 8px">' + esc(detail) + '</div>';
  }).join('');
  var others = ['elec', 'gas'].map(function (rk) {
    var def = RESOURCES[rk], v = valOf(rk);
    return '<div class="tline"><span class="nm"><span class="dot" style="background:' + def.color + ';margin-right:6px"></span>' +
      esc(def.short) + '</span><span style="font-variant-numeric:tabular-nums">' +
      (v === null ? '—' : fmt(v, 0)) + ' ' + def.unit + '</span></div>';
  }).join('');
  return water + others;
}

function updateLiveSums() {
  var box = $('liveSums');
  if (box) box.innerHTML = liveSumsHTML();
}

function viewInput() {
  var mk = state.month;
  var rec = state.data.records[mk] || {};
  var has = hasData(state.data.records, mk);
  var prevMonth = null;
  var ms = sortedMonths(state.data.records).filter(function (m) { return monthIndex(m) < monthIndex(mk); });
  if (ms.length) prevMonth = ms[ms.length - 1];

  var fields = COUNTERS.map(function (c) {
    var v = (typeof rec[c.key] === 'number') ? String(rec[c.key]).replace('.', ',') : '';
    var pv = prevValue(state.data.records, mk, c.key);
    var acc = state.data.accounts[c.key] || '';
    return '<div class="field" data-field="' + c.key + '">' +
      '<div class="top"><div class="name">' + esc(c.name) + '</div>' +
      (acc ? '<div class="acc">л/с ' + esc(acc) + '</div>' : '') + '</div>' +
      '<div class="row">' +
        '<input type="text" inputmode="decimal" id="in_' + c.key + '" value="' + esc(v) + '" ' +
          'placeholder="' + (pv ? esc(String(pv.value).replace('.', ',')) : '—') + '" aria-label="' + esc(c.name) + '">' +
        '<div class="unit">' + esc(c.unit) + '</div>' +
      '</div>' +
      '<div class="prev"><span>Предыдущее: <b>' + (pv ? fmt(pv.value, Math.abs(pv.value) % 1 < 0.0001 ? 0 : 2) + ' (' + esc(monthShort(pv.month)) + ')' : 'нет') + '</b></span>' +
        '<span class="warn" id="warn_' + c.key + '"></span></div>' +
    '</div>';
  }).join('');

  var s = monthSummary(state.data, mk);

  return (storageOk ? '' : '<div class="banner">Браузер не даёт сохранить данные на диск. Работайте и сразу выгружайте бэкап в настройках.</div>') +
    (has ? '' : '<div class="banner">' + (prevMonth
      ? 'За ' + esc(monthLabel(mk)) + ' показаний ещё нет. Внесите их — расход посчитается от ' + esc(monthLabel(prevMonth)) + '.'
      : 'Это первый месяц. Внесите текущие показания как базу — расход появится со следующего месяца.') + '</div>') +
    '<div class="card"><h2>Показания</h2>' + photoButtonHTML() + fields + '</div>' +
    '<div class="card"><h2>Сумма показаний</h2><div id="liveSums"></div>' +
      '<div class="note" style="margin-top:6px">ХВС и ГВС складываются из двух точек: туалет + кухня. Пересчитывается сразу при вводе.</div></div>' +
    '<button class="btn" data-act="save">' + (has ? 'Обновить показания' : 'Сохранить показания') + '</button>' +
    (has ? '<div style="height:8px"></div><button class="btn danger sm" data-act="del-month">Удалить запись за ' + esc(monthLabel(mk)) + '</button>' : '') +
    '<div style="height:12px"></div>' +
    sumCard(s) +
    (has ? '' : '<div class="note">После сохранения все шесть значений попадут в архив, а расход и суммы посчитаются по тарифу, действующему в этом месяце.</div>');
}

/* ================= АРХИВ ================= */
function viewArchive() {
  var list = series(state.data).slice().reverse();
  if (!list.length) {
    return '<div class="card"><h2>Пока пусто</h2><div class="note">Внесите показания на вкладке «Ввод» — записи появятся здесь.</div></div>' +
      '<button class="btn" data-act="goto-input">Перейти к вводу</button>';
  }
  var cards = list.map(function (s) {
    var open = !!state.open[s.month];
    var rows = COUNTERS.map(function (c) {
      var v = s.readings[c.key];
      return '<tr><td>' + esc(c.short) + '</td><td>' + (v === null ? '—' : fmt(v, 0)) + ' ' + esc(c.unit) + '</td></tr>';
    }).join('');
    var res = RES_ORDER.map(function (rk) {
      var r = s.res[rk], def = RESOURCES[rk];
      return '<tr><td><span class="dot" style="background:' + def.color + ';margin-right:6px"></span>' + esc(def.short) +
        ' <span class="muted small">' + (r.usage === null ? '' : fmt(r.usage, 0) + ' ' + def.unit) + '</span></td>' +
        '<td>' + fmtMoney(r.cost) + '</td></tr>';
    }).join('');
    var sc = s.res.cold.readings, sh = s.res.hot.readings;
    var sumsLine = '';
    if ((sc && sc.sum !== null) || (sh && sh.sum !== null)) {
      sumsLine = '<div class="note" style="margin:9px 0 0">Сумма показаний: ХВС <b>' +
        (sc && sc.sum !== null ? fmt(sc.sum, 0) : '—') + '</b> · ГВС <b>' +
        (sh && sh.sum !== null ? fmt(sh.sum, 0) : '—') + '</b></div>';
    }
    return '<div class="arch' + (open ? ' open' : '') + '">' +
      '<div class="head" data-act="toggle-arch" data-month="' + s.month + '">' +
        '<div><div class="m">' + esc(monthLabel(s.month)) + '</div>' +
        '<div class="small muted">' + (s.total === null ? 'нет расчёта' : fmtMoney(s.total)) + '</div></div>' +
        '<div class="t">' + (s.total === null ? '—' : fmtMoney(s.total)) + '</div>' +
      '</div>' +
      '<div class="body">' + sumsLine +
        '<table>' + rows + '<tr class="grp"><td>Итого по ресурсам</td><td>' + fmtMoney(s.total) + '</td></tr>' + res + '</table>' +
        '<div class="acts">' +
          '<button class="btn ghost sm" data-act="edit-month" data-month="' + s.month + '">Изменить</button>' +
          '<button class="btn danger sm" data-act="del-record" data-month="' + s.month + '">Удалить</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join('');

  var sum = list.reduce(function (a, s) { return a + numOr0(s.total); }, 0);
  return '<div class="card"><h2>Всего записей: ' + list.length + '</h2>' +
    '<div class="total" style="margin:0;padding:0;border:0"><span class="lbl">Сумма за всё время</span>' +
    '<span class="val">' + fmtMoney(sum) + '</span></div></div>' +
    cards +
    '<button class="btn ghost sm" data-act="export-csv">Экспорт CSV</button>';
}

/* ================= ГРАФИК ================= */
function chartSVG() {
  var st = statsFor(state.data, state.chartRes);
  var pts = st.values.slice(-12);
  var isMoney = state.chartRes === 'total';
  var unit = isMoney ? '₽' : (state.chartRes === 'elec' ? 'кВт·ч' : 'м³');
  if (!pts.length) return '<div class="note">Нет данных для графика — нужно хотя бы два месяца с показаниями.</div>';

  var bw = 24, gap = 22, padX = 14, top = 26;
  var w = Math.max(pts.length * (bw + gap) + padX * 2, 320);
  var h = 220, plotH = h - 74;
  var maxv = 0;
  pts.forEach(function (p) { if (p.value > maxv) maxv = p.value; });
  if (!(maxv > 0)) maxv = 1;
  var scale = function (v) { return plotH * v / maxv; };
  var color = isMoney ? '#c9a227' : RESOURCES[state.chartRes].color;

  var grid = '';
  for (var g = 0; g <= 2; g++) {
    var y = top + plotH * g / 2;
    grid += '<line x1="' + padX + '" y1="' + y + '" x2="' + (w - padX) + '" y2="' + y + '" stroke="#453529" stroke-width="1" stroke-dasharray="3 4"/>';
    grid += '<text x="' + padX + '" y="' + (y - 4) + '" fill="#7d6d61" font-size="9">' + fmt(maxv * (1 - g / 2), 0) + '</text>';
  }

  var bars = pts.map(function (p, i) {
    var x = padX + i * (bw + gap);
    var bh = Math.max(2, scale(p.value));
    var y = top + plotH - bh;
    var lbl = '<text x="' + (x + bw / 2) + '" y="' + (h - 10) + '" text-anchor="middle" fill="#a8978a" font-size="10">' + esc(monthShort(p.month)) + '</text>';
    var val = pts.length <= 8
      ? '<text x="' + (x + bw / 2) + '" y="' + (y - 6) + '" text-anchor="middle" fill="#d7c9b6" font-size="9.5">' + fmt(p.value, 0) + '</text>'
      : '';
    return '<g><rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + bh + '" rx="4" fill="' + color + '" opacity="' + (i === pts.length - 1 ? '1' : '.72') + '"/>' + val + lbl + '</g>';
  }).join('');

  return '<div class="chartwrap"><svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="График">' +
    grid + bars + '</svg></div>' +
    '<div class="note" style="margin-top:6px">Единица: ' + esc(unit) + '. Последние ' + pts.length + ' мес. Суммы — по тарифу каждого месяца.</div>';
}

function viewChart() {
  var chips = [['total', 'Итого ₽']].concat(RES_ORDER.map(function (rk) { return [rk, RESOURCES[rk].short]; }));
  var chipHtml = chips.map(function (c) {
    return '<button class="chip' + (state.chartRes === c[0] ? ' on' : '') + '" data-act="chart-res" data-res="' + c[0] + '">' + esc(c[1]) + '</button>';
  }).join('');

  var st = statsFor(state.data, state.chartRes);
  var unit = state.chartRes === 'total' ? '₽' : (state.chartRes === 'elec' ? 'кВт·ч' : 'м³');
  var money = state.chartRes === 'total';

  var stats = '<div class="stats">' +
    '<div class="s"><div class="k">Среднее</div><div class="v">' + (st.avg === null ? '—' : (money ? fmtMoney(st.avg) : fmt(st.avg, 0) + ' ' + unit)) + '</div></div>' +
    '<div class="s"><div class="k">Последний</div><div class="v">' + (st.last ? (money ? fmtMoney(st.last.value) : fmt(st.last.value, 0) + ' ' + unit) : '—') + '</div></div>' +
    '<div class="s"><div class="k">К прошлому</div><div class="v" style="color:' + (st.delta === null ? '#a8978a' : (st.delta > 0 ? '#e3a15b' : '#8fbf63')) + '">' +
      (st.delta === null ? '—' : (st.delta > 0 ? '+' : '') + fmt(st.delta, 1) + '%') + '</div></div>' +
  '</div>';

  return '<div class="chips">' + chipHtml + '</div>' +
    '<div class="card">' + chartSVG() + stats + '</div>' +
    '<div class="card"><h2>Таблица значений</h2>' +
      (st.values.length ? '<table style="width:100%;border-collapse:collapse;font-size:13.5px">' +
        st.values.slice().reverse().map(function (p) {
          return '<tr><td style="padding:6px 0;border-bottom:1px solid #3a2d24">' + esc(monthLabel(p.month)) + '</td>' +
            '<td style="text-align:right;padding:6px 0;border-bottom:1px solid #3a2d24">' +
            (money ? fmtMoney(p.value) : fmt(p.value, 2) + ' ' + unit) + '</td></tr>';
        }).join('') + '</table>'
        : '<div class="note">Пока нет посчитанных месяцев.</div>') +
    '</div>';
}

/* ================= НАСТРОЙКИ ================= */
function viewSettings() {
  var t = state.data.tariffs.slice().sort(function (a, b) { return monthIndex(b.from) - monthIndex(a.from); });
  var tRows = t.map(function (v, i) {
    return '<div class="tver"><div><b style="text-transform:capitalize">с ' + esc(monthLabel(v.from)) + '</b><br>' +
      '<span class="muted">свет ' + fmt(v.elec, 2) + ' · ХВС ' + fmt(v.cold, 2) + ' · ГВС ' + fmt(v.hot, 2) + ' · газ ' + fmt(v.gas, 2) + '</span></div>' +
      '<button class="btn ghost sm" style="width:auto;padding:0 10px" data-act="edit-tariff" data-i="' + state.data.tariffs.indexOf(v) + '">Изм.</button></div>';
  }).join('');

  var accRows = ['hv_toilet', 'gv_toilet', 'hv_kitchen', 'gv_kitchen'].map(function (k) {
    var c = COUNTERS.filter(function (x) { return x.key === k; })[0];
    return '<div class="tline"><span class="nm">л/с · ' + esc(c.short) + '</span>' +
      '<input type="tel" data-acc="' + k + '" value="' + esc(state.data.accounts[k] || '') + '" style="width:140px;text-align:left"></div>';
  }).join('');

  var curTariff = tariffFor(state.data.tariffs, state.month) || { elec: 0, cold: 0, hot: 0, gas: 0 };

  return '' +
  '<div class="card"><h2>Тарифы, ₽</h2>' +
    '<div class="tline"><span class="nm">Электроэнергия, ₽/кВт·ч</span><input type="text" inputmode="decimal" id="t_elec" value="' + esc(String(curTariff.elec).replace('.', ',')) + '"></div>' +
    '<div class="tline"><span class="nm">Холодная вода, ₽/м³</span><input type="text" inputmode="decimal" id="t_cold" value="' + esc(String(curTariff.cold).replace('.', ',')) + '"></div>' +
    '<div class="tline"><span class="nm">Горячая вода, ₽/м³</span><input type="text" inputmode="decimal" id="t_hot" value="' + esc(String(curTariff.hot).replace('.', ',')) + '"></div>' +
    '<div class="tline"><span class="nm">Газ, ₽/м³</span><input type="text" inputmode="decimal" id="t_gas" value="' + esc(String(curTariff.gas).replace('.', ',')) + '"></div>' +
    '<div class="note" style="margin:10px 0">Новая версия применяется с выбранного месяца; для более ранних месяцев остаются прежние цены.</div>' +
    '<div class="tline"><span class="nm">Действует с</span><input type="month" id="t_from" value="' + esc(state.month) + '"></div>' +
    '<div style="height:10px"></div><button class="btn sm" data-act="save-tariff">Сохранить версию тарифа</button>' +
  '</div>' +
  '<div class="card"><h2>История тарифов</h2>' + (tRows || '<div class="note">Нет тарифов.</div>') + '</div>' +
  '<div class="card"><h2>Лицевые счета</h2>' + accRows + '</div>' +
  '<div class="card"><h2>Квартира</h2>' +
    '<div class="tline"><span class="nm">Номер квартиры</span>' +
    '<input type="text" inputmode="numeric" id="s_flat" maxlength="6" value="' + esc(flatNo()) + '" placeholder="197"></div>' +
    '<div style="height:10px"></div><button class="btn sm" data-act="save-flat">Сохранить квартиру</button>' +
    '<div class="note" style="margin-top:8px">Показывается в шапке, в заголовке вкладки и на табличке заставки.</div>' +
  '</div>' +
  '<div class="card"><h2>Данные</h2>' +
    '<div class="btnrow"><button class="btn ghost sm" data-act="export-json">Бэкап JSON</button>' +
    '<button class="btn ghost sm" data-act="import-json">Загрузить</button></div>' +
    '<div style="height:8px"></div>' +
    '<div class="btnrow"><button class="btn ghost sm" data-act="export-csv">Таблица CSV</button>' +
    '<button class="btn ghost sm" data-act="show-backup">Показать текст</button></div>' +
    '<div style="height:8px"></div>' +
    '<button class="btn ghost sm" data-act="import-paste">Вставить бэкап текстом</button>' +
    '<div style="height:8px"></div>' +
    '<button class="btn ghost sm" data-act="restore-auto">Восстановить авто-копию</button>' +
    '<div class="note" style="margin-top:10px">Данные хранятся только в этом браузере на телефоне. Раз в месяц выгружайте бэкап в папку «Загрузки» — очистка Chrome удалит показания.</div>' +
    '<div style="height:10px"></div><button class="btn danger sm" data-act="clear-all">Очистить всё</button>' +
  '</div>' +
  '<div class="card"><h2>Заставка</h2>' +
    '<div class="tline"><span class="nm">Показывать дверь при запуске</span>' +
    '<button class="btn ghost sm" style="width:auto;padding:0 14px" data-act="toggle-splash">' + (state.data.settings.splash ? 'Вкл' : 'Выкл') + '</button></div>' +
  '</div>' +
  '<div class="card"><h2>О приложении</h2>' +
    '<div class="tline"><span class="nm">Версия</span><span class="muted">' + esc(meta('app-version') || '—') + '</span></div>' +
    '<div class="tline"><span class="nm">Дата сборки</span><span class="muted">' + esc(meta('app-build') || '—') + '</span></div>' +
    '<div class="tline"><span class="nm">Автор</span><span class="muted">Сергей Самохин</span></div>' +
    '<div class="tline"><span class="nm">Исходный код</span><span class="muted">github.com/SerSamokin/Meters-197</span></div>' +
    '<div class="note" style="margin-top:8px">Работает офлайн, интернет не нужен. Авто-копия данных лежит в «Загрузках»: schetchiki-autobackup.json.</div>' +
  '</div>' +
  '<div class="note" style="text-align:center;padding:4px 0 8px">Счётчики · версия ' + esc(meta('app-version') || '') + '</div>';
}

/* ================= РЕНДЕР ================= */
function render() {
  renderHeader();
  var m = $('main');
  if (!m) return;
  if (state.tab === 'input') m.innerHTML = viewInput();
  else if (state.tab === 'archive') m.innerHTML = viewArchive();
  else if (state.tab === 'chart') m.innerHTML = viewChart();
  else m.innerHTML = viewSettings();
  renderTabs();
  bindFields();
  updateLiveSums();
}

var TABS = [
  { id: 'input', label: 'Ввод', icon: '<path d="M12 5v14M5 12h14"/>' },
  { id: 'archive', label: 'Архив', icon: '<path d="M4 7h16M6 7v12h12V7M9 4h6v3H9z"/><path d="M10 11h4M10 15h4"/>' },
  { id: 'chart', label: 'График', icon: '<path d="M4 19V5M4 19h16"/><path d="M8 15v-4M12 15V8M16 15v-6"/>' },
  { id: 'settings', label: 'Тарифы', icon: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>' }
];

function renderTabs() {
  var n = $('tabs');
  if (!n) return;
  n.innerHTML = TABS.map(function (t) {
    return '<button class="' + (state.tab === t.id ? 'on' : '') + '" data-act="tab" data-tab="' + t.id + '">' +
      '<svg viewBox="0 0 24 24">' + t.icon + '</svg><span>' + t.label + '</span></button>';
  }).join('');
}

/* ---------- проверка введённых значений ---------- */
function fmtTxt(n) { return fmt(n, Math.abs(n) % 1 < 0.0001 ? 0 : 2); }

/* шарик «Мои денюжки» улетает от кнопки */
/* ---- звук лопающегося шарика (Web Audio, без файлов) ---- */
var AC = null;

/* разблокировка звука внутри пользовательского жеста */
function unlockAudio() {
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    var b = AC.createBuffer(1, 1, AC.sampleRate);
    var s = AC.createBufferSource();
    s.buffer = b;
    s.connect(AC.destination);
    s.start(0);
  } catch (e) {}
}

function popSound(volume) {
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    var t0 = AC.currentTime;

    /* хлопок: короткий шумовой всплеск */
    var dur = 0.13;
    var len = Math.ceil(AC.sampleRate * dur);
    var buf = AC.createBuffer(1, len, AC.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      var k = 1 - i / len;
      data[i] = (Math.random() * 2 - 1) * Math.pow(k, 4);
    }
    var src = AC.createBufferSource();
    src.buffer = buf;
    var bp = AC.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1600 + Math.random() * 900;
    bp.Q.value = 0.9;
    var g = AC.createGain();
    g.gain.setValueAtTime(0.22 * (volume || 1), t0);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(AC.destination);
    src.start(t0);

    /* низкий «пуф» */
    var o = AC.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(240, t0);
    o.frequency.exponentialRampToValueAtTime(70, t0 + dur * 1.1);
    var g2 = AC.createGain();
    g2.gain.setValueAtTime(0.12 * (volume || 1), t0);
    g2.gain.exponentialRampToValueAtTime(0.0008, t0 + dur * 1.2);
    o.connect(g2);
    g2.connect(AC.destination);
    o.start(t0);
    o.stop(t0 + dur * 1.4);
  } catch (e) { /* звук не критичен */ }
}

/* ---- шарики: волны 3+4+2+5, разные цвета ---- */
var PALETTES = [
  ['#9df5b6', '#4cc96f', '#0f5f2c'],
  ['#ffb0b0', '#e05555', '#7d1f1f'],
  ['#a9cdff', '#4a86e8', '#173a73'],
  ['#ffe89a', '#e2b93c', '#7d6414'],
  ['#e6b8ff', '#a15cd8', '#4a1d73'],
  ['#ffcfae', '#e07a3c', '#7d3a12'],
  ['#a9f2ea', '#3cc9b5', '#12665a'],
  ['#ffc0e0', '#e05c9e', '#7d1f52']
];

function flyBalloon(k) {
  var pal = PALETTES[k % PALETTES.length];
  var dur = 4.2 + Math.random() * 1.6;          /* 4.2–5.8 c: успеваешь прочитать надпись */
  var left = 6 + Math.random() * 80;            /* % ширины */
  var drift = Math.round(Math.random() * 36 - 18);

  var b = document.createElement('div');
  b.className = 'balloon';
  b.style.left = left + 'vw';
  b.style.setProperty('--dur', dur.toFixed(2) + 's');
  b.style.setProperty('--drift', drift + 'px');
  b.style.setProperty('--c1', pal[0]);
  b.style.setProperty('--c2', pal[1]);
  b.style.setProperty('--c3', pal[2]);
  b.innerHTML =
    '<div class="balloon-body">' +
      '<span>Мои<br>денюжки</span>' +
      '<span class="knot"></span>' +
      '<svg class="mb-string" viewBox="0 0 20 52" aria-hidden="true">' +
        '<path d="M10 0 C 18 10, 2 18, 10 28 C 18 38, 4 44, 9 52" fill="none" stroke="' + pal[1] + '" stroke-width="1.6" stroke-linecap="round"/>' +
      '</svg>' +
    '</div>';
  document.body.appendChild(b);

  /* лопается у самого верха экрана */
  var popAt = dur * (0.84 + Math.random() * 0.1);
  setTimeout(function () {
    if (!b.parentNode) return;
    b.classList.add('pop');
    popSound(0.5);
    setTimeout(function () { if (b.parentNode) b.remove(); }, 260);
  }, popAt * 1000);

  setTimeout(function () { if (b.parentNode) b.remove(); }, dur * 1000 + 900);
}

function launchBalloons() {
  /* 24 шарика: стартуют вразнобой в течение ~2.2 с, лопаются у верха */
  for (var i = 0; i < 24; i++) {
    (function (idx) {
      setTimeout(function () { flyBalloon(idx); }, Math.random() * 2200);
    })(i);
  }
}

/* «проверка дурака»: меньше прошлого или скачок на порядок */
function validateReadings() {
  var issues = [];
  COUNTERS.forEach(function (c) {
    var inp = $('in_' + c.key);
    if (!inp) return;
    var raw = inp.value.trim();
    if (raw === '') return;
    var n = parseNum(raw);
    if (isNaN(n) || n < 0) { issues.push(c.short + ': не число'); return; }
    var pv = prevValue(state.data.records, state.month, c.key);
    if (!pv) return;
    if (n < pv.value) {
      issues.push(c.short + ': ' + fmtTxt(n) + ' меньше прошлого ' + fmtTxt(pv.value));
    } else if (pv.value > 0 && n >= pv.value * 10) {
      issues.push(c.short + ': ' + fmtTxt(n) + ' вместо ' + fmtTxt(pv.value) +
        ' — в ' + Math.round(n / pv.value) + ' раза больше');
    }
  });
  return issues;
}

function bindFields() {
  COUNTERS.forEach(function (c) {
    var inp = $('in_' + c.key);
    if (!inp) return;
    inp.addEventListener('input', function () {
      var warn = $('warn_' + c.key);
      var n = parseNum(inp.value);
      var pv = prevValue(state.data.records, state.month, c.key);
      inp.classList.remove('bad');
      inp.classList.remove('sus');
      if (warn) warn.textContent = '';
      updateLiveSums();
      if (!warn || inp.value.trim() === '') return;
      if (isNaN(n)) { warn.textContent = 'не число'; inp.classList.add('bad'); return; }
      if (n < 0) { warn.textContent = 'отрицательное'; inp.classList.add('bad'); return; }
      if (!pv) return;
      if (n < pv.value) {
        warn.textContent = 'меньше прошлого (' + fmtTxt(pv.value) + ') — проверьте';
        inp.classList.add('bad');
        return;
      }
      if (pv.value > 0 && n >= pv.value * 10) {
        warn.textContent = 'в ' + Math.round(n / pv.value) + ' раза больше (' + fmtTxt(pv.value) + ') — проверьте';
        inp.classList.add('sus');
      }
    });
  });
  var accs = document.querySelectorAll('[data-acc]');
  for (var i = 0; i < accs.length; i++) {
    accs[i].addEventListener('change', function (e) {
      state.data.accounts[e.target.getAttribute('data-acc')] = e.target.value.trim();
      persist();
      toast('Лицевой счёт сохранён');
    });
  }
}

/* ---------- сохранение показаний ---------- */
function saveReadings(btn) {
  var mk = state.month;
  var obj = {};
  var any = false, bad = false;
  COUNTERS.forEach(function (c) {
    var inp = $('in_' + c.key);
    if (!inp) return;
    var raw = inp.value.trim();
    if (raw === '') return;
    var n = parseNum(raw);
    if (isNaN(n) || n < 0) { bad = true; return; }
    obj[c.key] = round(n, 3);
    any = true;
  });
  if (bad) { toast('Проверьте выделенные поля'); return; }
  if (!any) { toast('Введите хотя бы одно показание'); return; }

  /* проверка дурака: подтверждение при подозрительных числах */
  var issues = validateReadings();
  if (issues.length) {
    if (!confirm('Проверьте показания:\n\n• ' + issues.join('\n• ') +
      '\n\nЕсли всё введено верно, нажмите ОК.')) {
      toast('Сохранение отменено');
      return;
    }
  }

  state.data.records[mk] = obj;
  persist();
  unlockAudio();
  launchBalloons();
  toast('Сохранено: ' + monthLabel(mk));
  render();
}

function deleteMonth(mk) {
  delete state.data.records[mk];
  persist();
  toast('Запись удалена');
  render();
}

/* ---------- скачивание файла ---------- */
function download(name, text, mime) {
  /* в APK (WebView) blob-ссылки не работают — пишем файл через мост AndroidSave */
  try {
    if (window.AndroidSave && typeof window.AndroidSave.save === 'function') {
      if (window.AndroidSave.save(name, text)) return true;
    }
  } catch (e) {}
  try {
    var blob = new Blob([text], { type: mime || 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    return true;
  } catch (e) { return false; }
}

function backupText() {
  return JSON.stringify({
    app: 'schetchiki-197', v: 1, exportedAt: new Date().toISOString(),
    records: state.data.records, tariffs: state.data.tariffs,
    accounts: state.data.accounts, settings: state.data.settings
  }, null, 2);
}

/* применение бэкапа — из файла или из вставленного текста */
function applyBackup(d) {
  var keepFlat = flatNo();
  state.data = {
    v: 1,
    records: d.records || {},
    tariffs: (d.tariffs && d.tariffs.length) ? d.tariffs : defaultData().tariffs,
    accounts: d.accounts || defaultData().accounts,
    settings: d.settings || { splash: true, flat: '' }
  };
  if (typeof state.data.settings.flat !== 'string' || !state.data.settings.flat) state.data.settings.flat = keepFlat;
  persist(); applyFlatChrome(); render();
}

/* ================= ДЕЙСТВИЯ ================= */
function act(name, el) {
  switch (name) {
    case 'tab':
      state.tab = el.getAttribute('data-tab');
      render();
      window.scrollTo(0, 0);
      break;

    case 'prev-month':
      state.month = addMonths(state.month, -1); render(); break;
    case 'next-month':
      state.month = addMonths(state.month, 1); render(); break;

    case 'pick-month': {
      var host = el.parentNode;
      host.innerHTML = '<input type="month" value="' + esc(state.month) + '">';
      var inp = host.querySelector('input');
      inp.focus();
      inp.addEventListener('change', function () {
        if (inp.value) state.month = inp.value;
        render();
      });
      inp.addEventListener('blur', function () { setTimeout(render, 120); });
      break;
    }

    case 'save': saveReadings(el); break;

    case 'photo': takePhoto(); break;

    case 'ocr-insert': {
      var r2 = ocrResult || { keys: [], value: '' };
      var key = null;
      var sel = $('ocrSel');
      if (sel) key = sel.value;
      else if (r2.keys.length === 1) key = r2.keys[0];
      var value = r2.value || '';
      var vinput = $('ocrValue');
      if (vinput) value = vinput.value.trim();
      if (!key) { toast('Выберите счётчик'); return; }
      var n = parseNum(value);
      if (n === null || isNaN(n) || n < 0) {
        toast('Введите показание числом');
        if (vinput) vinput.focus();
        return;
      }
      var finp = $('in_' + key);
      if (!finp) { toast('Поле не найдено'); return; }
      /* записываем значение, но НЕ сохраняем — человек сам жмёт «Сохранить показания» */
      finp.value = String(n).replace('.', ',');
      try { finp.dispatchEvent(new Event('input')); } catch (e) {}
      var obox = $('ocrBox'); if (obox) obox.remove();
      ocrResult = null;
      finp.focus();
      finp.scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast('Вставлено в «' + counterName(key) + '». Проверьте и сохраните.');
      break;
    }

    case 'ocr-cancel': {
      var cbox = $('ocrBox'); if (cbox) cbox.remove();
      ocrResult = null;
      break;
    }

    case 'del-month':
      if (confirm('Удалить показания за ' + monthLabel(state.month) + '?')) deleteMonth(state.month);
      break;

    case 'del-record': {
      var mk = el.getAttribute('data-month');
      if (confirm('Удалить запись за ' + monthLabel(mk) + '?')) deleteMonth(mk);
      break;
    }

    case 'goto-input': state.tab = 'input'; render(); break;

    case 'toggle-arch': {
      var m2 = el.getAttribute('data-month');
      state.open[m2] = !state.open[m2];
      render();
      break;
    }

    case 'edit-month':
      state.month = el.getAttribute('data-month');
      state.tab = 'input';
      render(); window.scrollTo(0, 0);
      break;

    case 'chart-res':
      state.chartRes = el.getAttribute('data-res');
      render();
      break;

    case 'save-tariff': {
      var from = $('t_from').value || state.month;
      var vals = {};
      var ok = true;
      ['elec', 'cold', 'hot', 'gas'].forEach(function (k) {
        var n = parseNum($('t_' + k).value);
        if (isNaN(n) || n < 0) ok = false;
        vals[k] = n;
      });
      if (!ok) { toast('Проверьте тарифы'); return; }
      vals.from = from;
      var idx = -1;
      state.data.tariffs.forEach(function (t, i) { if (t.from === from) idx = i; });
      if (idx >= 0) state.data.tariffs[idx] = vals; else state.data.tariffs.push(vals);
      persist();
      toast('Тариф с ' + monthLabel(from) + ' сохранён');
      render();
      break;
    }

    case 'edit-tariff': {
      var i2 = Number(el.getAttribute('data-i'));
      var t2 = state.data.tariffs[i2];
      if (!t2) return;
      $('t_elec').value = String(t2.elec).replace('.', ',');
      $('t_cold').value = String(t2.cold).replace('.', ',');
      $('t_hot').value = String(t2.hot).replace('.', ',');
      $('t_gas').value = String(t2.gas).replace('.', ',');
      $('t_from').value = t2.from;
      window.scrollTo(0, 0);
      toast('Заполнено — правьте и сохраняйте');
      break;
    }

    case 'export-json': {
      var fname = 'schetchiki-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      if (!download(fname, backupText(), 'application/json')) toast('Не удалось скачать — используйте «Показать текст»');
      else toast('Файл сохранён в «Загрузки»');
      break;
    }

    case 'export-csv': {
      var csv = '\ufeff' + toCSV(state.data);
      if (!download('schetchiki-' + new Date().toISOString().slice(0, 10) + '.csv', csv, 'text/csv;charset=utf-8')) toast('Не удалось скачать');
      else toast('CSV сохранён в «Загрузки»');
      break;
    }

    case 'show-backup': {
      var txt = backupText();
      var box = $('backupBox');
      if (box) box.remove();
      box = document.createElement('div');
      box.id = 'backupBox';
      box.className = 'card';
      box.innerHTML = '<h2>Текст бэкапа</h2><div class="note" style="margin-bottom:8px">Выделите всё, скопируйте и сохраните в заметки или отправьте себе.</div>' +
        '<textarea readonly style="width:100%;height:180px;border-radius:10px;border:1px solid #453529;background:#171210;color:#f2e9dc;padding:10px;font-size:11px">' + esc(txt) + '</textarea>' +
        '<div style="height:8px"></div><button class="btn ghost sm" data-act="close-backup">Закрыть</button>';
      $('main').prepend(box);
      box.scrollIntoView({ behavior: 'smooth' });
      break;
    }
    case 'close-backup': {
      var b = $('backupBox'); if (b) b.remove(); break;
    }

    case 'import-json': {
      var input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.onchange = function () {
        var f = input.files && input.files[0];
        if (!f) return;
        var fr = new FileReader();
        fr.onload = function () {
          try {
            var d = JSON.parse(String(fr.result));
            if (!d || typeof d !== 'object' || !d.records) throw new Error('bad');
            if (!confirm('Заменить текущие данные бэкапом (' + Object.keys(d.records).length + ' записей)?')) return;
            applyBackup(d);
            toast('Данные загружены');
          } catch (e) { toast('Файл не подходит'); }
        };
        fr.readAsText(f);
      };
      input.click();
      break;
    }

    case 'import-paste': {
      var oldBox = $('pasteBox'); if (oldBox) oldBox.remove();
      var box = document.createElement('div');
      box.id = 'pasteBox';
      box.className = 'card';
      box.innerHTML = '<h2>Бэкап текстом</h2>' +
        '<div class="note" style="margin-bottom:8px">Вставьте JSON, скопированный в старом приложении через «Показать текст».</div>' +
        '<textarea id="pasteText" style="width:100%;height:160px;border-radius:10px;border:1px solid #453529;background:#171210;color:#f2e9dc;padding:10px;font-size:11px" placeholder="вставьте сюда текст бэкапа"></textarea>' +
        '<div style="height:8px"></div>' +
        '<div class="btnrow"><button class="btn sm" data-act="import-paste-apply">Импортировать</button>' +
        '<button class="btn ghost sm" data-act="close-paste">Отмена</button></div>';
      $('main').prepend(box);
      box.scrollIntoView({ behavior: 'smooth' });
      break;
    }

    case 'import-paste-apply': {
      var ta = $('pasteText');
      var txt = ta ? ta.value.trim() : '';
      if (!txt) { toast('Сначала вставьте текст бэкапа'); return; }
      try {
        var pd = JSON.parse(txt);
        if (!pd || typeof pd !== 'object' || !pd.records) throw new Error('bad');
        if (!confirm('Заменить текущие данные бэкапом (' + Object.keys(pd.records).length + ' записей)?')) return;
        applyBackup(pd);
        var pb = $('pasteBox'); if (pb) pb.remove();
        toast('Данные загружены');
      } catch (e) { toast('Это не бэкап «Счётчиков»'); }
      break;
    }

    case 'close-paste': {
      var pb2 = $('pasteBox'); if (pb2) pb2.remove();
      break;
    }

    case 'restore-auto':
      restoreAutobackup(false);
      break;

    case 'clear-all':
      if (confirm('Удалить все показания, тарифы и счета? Действие нельзя отменить.')) {
        state.data = defaultData();
        /* стираем и внешнюю авто-копию, иначе она вернётся при следующем запуске */
        try {
          if (window.AndroidSave && typeof window.AndroidSave.save === 'function') {
            window.AndroidSave.save('schetchiki-autobackup.json', JSON.stringify({
              app: 'schetchiki-197', v: 1, exportedAt: new Date().toISOString(),
              records: {}, tariffs: state.data.tariffs,
              accounts: state.data.accounts, settings: state.data.settings
            }));
          }
        } catch (e) {}
        persist(); toast('Всё очищено'); render();
      }
      break;

    case 'save-flat': {
      var fi = $('s_flat');
      var fv = fi ? fi.value.trim() : '';
      if (!flatValid(fv)) { toast('Номер: 1–6 цифр или букв'); return; }
      var prevFlat = flatNo();
      if (fv !== prevFlat) {
        var hasAcc = false;
        Object.keys(state.data.accounts || {}).forEach(function (k) { if (state.data.accounts[k]) hasAcc = true; });
        if (hasAcc && confirm('Сейчас указаны лицевые счета кв. ' + (prevFlat || '—') + '. Очистить их для новой квартиры?')) {
          state.data.accounts = { hv_toilet: '', gv_toilet: '', hv_kitchen: '', gv_kitchen: '' };
        }
      }
      state.data.settings.flat = fv;
      persist(); applyFlatChrome(); render();
      toast('Квартира: ' + fv);
      break;
    }

    case 'gate-save': {
      var gi = $('gateFlat');
      var gv = gi ? gi.value.trim() : '';
      if (!flatValid(gv)) { toast('Введите номер квартиры'); if (gi) gi.focus(); return; }
      state.data.settings.flat = gv;
      persist();
      var gate = $('flatGate'); if (gate) gate.remove();
      if (!Object.keys(state.data.records || {}).length) restoreAutobackup(true);
      applyFlatChrome(); render();
      toast('Квартира: ' + gv);
      break;
    }

    case 'toggle-splash':
      state.data.settings.splash = !state.data.settings.splash;
      persist(); render();
      toast(state.data.settings.splash ? 'Заставка включена' : 'Заставка выключена');
      break;
  }
}

document.addEventListener('click', function (e) {
  var el = e.target.closest ? e.target.closest('[data-act]') : null;
  if (!el) return;
  var name = el.getAttribute('data-act');
  if (!name) return;
  e.preventDefault();
  act(name, el);
});

/* ================= ЗАСТАВКА ================= */
(function splash() {
  var sp = $('splash');
  if (!sp) return;
  if (state.data.settings && state.data.settings.splash === false) { sp.classList.add('gone'); return; }
  sp.addEventListener('click', function () { sp.classList.add('gone'); });
  /* страховка: даже если что-то пошло не так, заставка уйдёт сама */
  setTimeout(function () { sp.classList.add('gone'); }, 3400);
})();

/* ============ ВЫБОР КВАРТИРЫ ПРИ ПЕРВОМ ЗАПУСКЕ ============ */
function flatGate() {
  if (flatNo() || $('flatGate')) return;
  var d = document.createElement('div');
  d.id = 'flatGate';
  d.innerHTML =
    '<div class="gatebox">' +
      '<h2>Ваша квартира</h2>' +
      '<p class="note">Номер будет на табличке в шапке и на заставке. Потом его можно изменить во вкладке «Тарифы».</p>' +
      '<input type="text" inputmode="numeric" id="gateFlat" maxlength="6" placeholder="например, 197" autocomplete="off">' +
      '<div style="height:12px"></div>' +
      '<button class="btn" data-act="gate-save">Начать</button>' +
    '</div>';
  document.body.appendChild(d);
  var inp = $('gateFlat');
  if (inp) {
    inp.focus();
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); act('gate-save', d); }
    });
  }
}

/* хранилище пустое, но есть авто-копия — поднимаем её сами */
(function bootRestore() {
  try {
    if (Object.keys(state.data.records || {}).length) return;
    if (!flatNo()) return; /* первый запуск — сначала выбор квартиры */
    restoreAutobackup(true);
  } catch (e) {}
})();

render();
applyFlatChrome();
flatGate();
