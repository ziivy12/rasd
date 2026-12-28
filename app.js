/* رَصْد — نسخة الإشارة المرجعية | إعداد: محمد الريسي */
/*
 * رَصْد — المنطق الأساسي (قراءة الإكسل، الجمع، المطابقة)
 * إعداد: محمد الريسي
 * هذا الملف لا يلمس صفحة البوابة؛ يعمل في المتصفح وفي Node للاختبار.
 */
(function (root) {
  'use strict';

  /* ---------------- أدوات نصية ---------------- */
  function toLatin(v) {
    return String(v == null ? '' : v)
      .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06F0));
  }
  function cleanText(v) {
    if (v == null) return '';
    return toLatin(v).replace(/[​-‏‪-‮⁦-⁩ ﻿]/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function normName(v) {
    let s = cleanText(v)
      .replace(/[ً-ٰٟـ]/g, '')        // تشكيل وتطويل
      .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
      .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .replace(/[یيۍې]/g, 'ي').replace(/[کڪ]/g, 'ك').replace(/[ۀەۃ]/g, 'ه').replace(/ﻻ|ﻼ/g, 'لا')
      .replace(/[^ء-يa-zA-Z0-9 ]/g, ' ')
      .replace(/\s+/g, ' ').trim().toLowerCase();
    s = ' ' + s + ' ';
    for (let i = 0; i < 3; i++) s = s.replace(/ (بن|بنت|ابن|ابنه|ولد) /g, ' ');
    s = s.replace(/ (عبد|ابو) (?=\S)/g, ' $1');            // "عبد الله" = "عبدالله"
    return s.replace(/\s+/g, ' ').trim();
  }
  function normNumber(v) {
    if (v == null) return '';
    let s;
    if (typeof v === 'number') {
      if (!isFinite(v) || v < 0 || !Number.isInteger(v)) return '';
      s = v.toFixed(0);
    } else s = toLatin(v).replace(/\D/g, '');
    s = s.replace(/^0+/, '');
    return s.length >= 6 ? s : '';
  }
  function r2(x) { return Math.round((x + (x >= 0 ? 1e-9 : -1e-9)) * 100) / 100; }

  /** يحوّل قيمة خانة إلى درجة: {value} أو {empty:true} أو {bad:'نص'} */
  function parseScore(v) {
    if (v === null || v === undefined) return { empty: true };
    if (typeof v === 'number') return isFinite(v) ? { value: r2(v) } : { bad: String(v) };
    if (typeof v === 'boolean' || v instanceof Date) return { bad: String(v) };
    let s = cleanText(v);
    if (s === '') return { empty: true };
    s = s.replace(/[٫،,]/g, '.').replace(/\s/g, '');
    if (/^\+?\d+(\.\d+)?$/.test(s)) return { value: r2(parseFloat(s)) };
    if (/^\+?\.\d+$/.test(s)) return { value: r2(parseFloat(s)) };
    return { bad: cleanText(v) };
  }

  function colLetter(c) {
    let s = ''; c++;
    while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); }
    return s;
  }

  /* ---------------- تحليل ورقة الإكسل ---------------- */
  const NAME_H = /[اإأآ]سم|name/i;
  const NUM_H = /رقم|السجل|المدني|هوي[هة]|الطالب.*رقم|student\s*id|^id$/i;
  const SERIAL_H = /^\s*(م|م\.|ت|#|ن|no\.?|s\.?n\.?|تسلسل|مسلسل|الرقم التسلسلي|التسلسل)\s*$/i;
  const TOTAL_H = /مجموع|الاجمالي|الإجمالي|اجمالي|إجمالي|total|sum|النهائي|النهائيه|النهائية|الكلي|الكليه|الكلية|التقويم المستمر/i;
  const IGNORE_H = /عبار[هة]|وصفي|ملاحظ|التقدير|تقدير|المستوى|مستوى|الحضور|الغياب|الشعب[هة]|^الصف|الجنس|نسب[هة]|المئوي|%|grade|level|note|remark|percent/i;
  const FOOTER_NAME = /^(المجموع|المتوسط|متوسط|الاجمالي|العدد|النسبه|المعدل|عدد|اجمالي|التوقيع|توقيع|اسم المعلم|المعلم)/;

  function parseHeaderMax(label) {
    const s = toLatin(label);
    const m = s.match(/[(\[（]\s*(\d+(?:\.\d+)?)\s*[)\]）]/) || s.match(/من\s*(\d+(?:\.\d+)?)/) ||
      s.match(/\/\s*(\d+(?:\.\d+)?)/) || s.match(/(\d+(?:\.\d+)?)\s*(درجه|درجة|درجات)/);
    if (!m) return null;
    const n = parseFloat(m[1]);
    return n > 0 && n <= 100 ? n : null;
  }

  // اسم طالب بالإنجليزية: 3 كلمات فأكثر، حروف فقط، وليس عنوان عمود
  const LATIN_HDR = /\b(name|total|test|tests|exam|class|speaking|reading|writing|listening|grammar|vocabulary|assessment|semester|can|and|understand|write|average|teacher|school|subject|grade|marks?|student|sign(ature)?)\b/i;
  function isLatinName(t) {
    return /^[A-Za-z][A-Za-z'’‘`´.\- ]+$/.test(t.replace(/^['’‘`´]/, '')) && t.split(/[ \-]+/).length >= 3 && !LATIN_HDR.test(t);
  }

  // صف طالب = فيه رقم طويل، أو اسم من 3 كلمات ومعه درجة رقمية (العناوين والترويسة لا تنطبق)
  function isStudentLike(row) {
    if (row.some(c => normNumber(c).length >= 8)) return true;
    if (row.some(c => { const t = cleanText(c); return t.length <= 30 && NAME_H.test(t) && !/[0-9]/.test(t); })) return false;   // صف العناوين
    if (row.some(c => /[:：]|استمار|كشف|سجل|الشعب[هة]|الصف/.test(cleanText(c)) && /[ء-ي]/.test(cleanText(c)))) return false;
    const hasName = row.some(c => {
      const t = cleanText(c);
      if (isLatinName(t)) return true;
      return /[ء-ي]/.test(t) && t.split(' ').length >= 3 && t.split(' ').length <= 9 && !/[()]/.test(t) &&
        !FOOTER_NAME.test(normName(t)) && !NAME_H.test(t) && !TOTAL_H.test(t) && !IGNORE_H.test(t);
    });
    const hasScore = row.some(c => parseScore(c).value != null);
    return hasName && hasScore;
  }

  /**
   * aoa: مصفوفة صفوف (من sheet_to_json header:1)
   * يرجع وصف الأعمدة والصفوف وطريقة الحساب المقترحة
   */
  function analyze(aoa, opts) {
    const PMAX = (opts && opts.portalMax) || 60;   // الدرجة العظمى من البوابة (60 أو 100 ...)
    const rows = (aoa || []).map(r => (r || []).map(c => (c instanceof Date ? String(c) : c)));
    const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
    const cell = (r, c) => (rows[r] ? rows[r][c] : null);

    // 1) صف العناوين
    let headerRow = -1;
    const lim = Math.min(rows.length, 40);
    for (let i = 0; i < lim && headerRow < 0; i++) {
      if (isStudentLike(rows[i])) break;
      if (rows[i].some(c => typeof c === 'string' && NAME_H.test(cleanText(c)) && cleanText(c).length <= 30)) headerRow = i;
    }
    if (headerRow < 0) {
      let best = -1, bestHits = 1;
      for (let i = 0; i < lim; i++) {
        if (isStudentLike(rows[i])) break;
        const hits = rows[i].filter(c => typeof c === 'string' && (NUM_H.test(c) || TOTAL_H.test(c) || SERIAL_H.test(cleanText(c)))).length;
        if (hits > bestHits) { best = i; bestHits = hits; }
      }
      headerRow = best;
    }

    const labels = [];
    for (let c = 0; c < width; c++) labels[c] = headerRow >= 0 ? cleanText(cell(headerRow, c)) : '';
    // عناوين مدمجة أفقياً: انسخ العنوان للخانات الفارغة التي تحتها عناوين فرعية
    const maxRow = [];
    if (headerRow > 0) {
      const up0 = rows[headerRow - 1] || [];
      const upTexts = up0.filter(c => cleanText(c) && parseScore(c).value == null);
      const up = upTexts.length >= 2 && upTexts.every(c => cleanText(c).length <= 30) ? up0 : [];   // صف مجموعات حقيقي، لا عنوان
      let carry = '';
      for (let c = 0; c < width; c++) {
        const u = cleanText(up[c]);
        if (u && parseScore(up[c]).value == null) carry = u;
        else if (u) carry = '';
        const own = cell(headerRow, c);
        const sc = typeof own === 'number' || /^\s*[0-9٠-٩]+(\.[0-9]+)?\s*$/.test(String(own == null ? '' : own)) ? parseScore(own).value : null;
        if (sc != null) { maxRow[c] = sc; labels[c] = carry || ''; }
        else if (labels[c] && carry && !SERIAL_H.test(labels[c]) && !NAME_H.test(labels[c]) && u === '' && carry !== labels[c]) labels[c] = carry + ' - ' + labels[c];
        else if (labels[c] && u && u !== labels[c] && !SERIAL_H.test(labels[c]) && !NAME_H.test(labels[c])) labels[c] = u + ' - ' + labels[c];
        if (!u && !cleanText(own)) carry = '';
      }
      let grp = '';
      for (let c = 0; c < width; c++) {
        if (labels[c] && !TOTAL_H.test(labels[c]) && !SERIAL_H.test(labels[c]) && !NAME_H.test(labels[c])) grp = labels[c].split(' - ')[0];
        else if (labels[c] && /^(المجموع|مجموع)$/.test(labels[c]) && grp && c >= 2 &&
          labels[c - 1].startsWith(grp) && labels[c - 2].startsWith(grp)) labels[c] = grp + ' - المجموع';
      }
    }
    let dataStart = headerRow + 1;
    if (headerRow >= 0) {
      for (let k = 0; k < 3; k++) {
        const r = dataStart;
        if (!rows[r] || isStudentLike(rows[r])) break;
        const sub = rows[r];
        const nonEmpty = sub.filter(c => cleanText(c) !== '');
        if (nonEmpty.length === 0) { dataStart++; continue; }
        let carry = '';
        const top = labels.slice();
        for (let c = 0; c < width; c++) {
          if (top[c]) carry = top[c];
          const raw = sub[c];
          const t = cleanText(raw);
          if (!t) continue;
          const sc = parseScore(raw);
          if (sc.value != null) { maxRow[c] = sc.value; continue; }
          if (/عظمى|العظمى|الدرجه|الدرجة/.test(t) && !top[c]) continue;
          labels[c] = top[c] ? (top[c] + ' - ' + t) : (carry ? carry + ' - ' + t : t);
        }
        dataStart++;
      }
    }
    for (let c = 0; c < width; c++) if (!labels[c]) labels[c] = 'العمود ' + colLetter(c);

    // 2) إحصاءات الأعمدة
    const cand = [];
    for (let r = Math.max(0, dataStart); r < rows.length; r++) if (rows[r].some(c => cleanText(c) !== '')) cand.push(r);
    const stat = [];
    for (let c = 0; c < width; c++) {
      const s = { nonEmpty: 0, numeric: 0, longDigits: 0, multiWord: 0 };
      for (const r of cand) {
        const v = cell(r, c); const t = cleanText(v);
        if (!t) continue;
        s.nonEmpty++;
        if (normNumber(v).length >= 8) s.longDigits++;
        else if (parseScore(v).value != null) s.numeric++;
        if ((/[ء-ي]/.test(t) && t.split(' ').length >= 2 && parseScore(v).value == null) || isLatinName(t)) s.multiWord++;
      }
      stat[c] = s;
    }

    // 3) عمود الاسم
    let nameCol = -1, bestMW = 0;
    for (let c = 0; c < width; c++) if (NAME_H.test(labels[c]) && stat[c].multiWord > bestMW) { nameCol = c; bestMW = stat[c].multiWord; }
    if (nameCol < 0) {
      for (let c = 0; c < width; c++) if (stat[c].multiWord > bestMW) { nameCol = c; bestMW = stat[c].multiWord; }
      if (bestMW < 2) nameCol = -1;
    }

    // 4) عمود الرقم
    let numberCol = -1, bestLD = 0;
    for (let c = 0; c < width; c++) {
      if (c === nameCol) continue;
      const s = stat[c];
      if (s.longDigits && s.longDigits >= 0.6 * s.nonEmpty) {
        const score = s.longDigits + (NUM_H.test(labels[c]) ? 1000 : 0);
        if (score > bestLD) { numberCol = c; bestLD = score; }
      }
    }

    // 5) صفوف الطلاب
    const studentRows = [];
    for (const r of cand) {
      const nm = nameCol >= 0 ? normName(cell(r, nameCol)) : '';
      const nb = numberCol >= 0 ? normNumber(cell(r, numberCol)) : '';
      if (nm && FOOTER_NAME.test(nm)) continue;
      if ((nm && nm.split(' ').length >= 2) || nb) studentRows.push(r);
    }

    // 6) أعمدة الدرجات
    const scoreCols = [];
    const serialCols = [];
    for (let c = 0; c < width; c++) {
      if (c === nameCol || c === numberCol) continue;
      if (IGNORE_H.test(labels[c]) && !TOTAL_H.test(labels[c])) continue;
      let ne = 0, num = 0, ints = [], longD = 0;
      for (const r of studentRows) {
        const v = cell(r, c);
        if (cleanText(v) === '') continue;
        ne++;
        if (normNumber(v).length >= 8) { longD++; continue; }
        const p = parseScore(v);
        if (p.value != null) { num++; ints.push(p.value); }
      }
      if (!ne || longD) continue;
      if (SERIAL_H.test(labels[c])) { serialCols.push(c); continue; }
      // تسلسل 1..n ؟
      if (ints.length >= 3 && ints.length === ne) {
        let seq = 0;
        for (let i = 1; i < ints.length; i++) if (ints[i] === ints[i - 1] + 1) seq++;
        if (seq >= 0.8 * (ints.length - 1) && ints[0] <= 2) { serialCols.push(c); continue; }
      }
      if (num / ne >= 0.6) scoreCols.push(c);
    }

    const colMax = c => (maxRow[c] != null ? maxRow[c] : parseHeaderMax(labels[c]));
    const rowsNum = (r, cols) => cols.map(c => parseScore(cell(r, c)).value);

    // 6ب) أعمدة تفصيلية: 2-4 أعمدة متجاورة مجموعها = العمود الذي بعدها (مثل L + R = Short Test 1)
    //     تُستبعد حتى لا تُحسب مرتين
    const subParts = [];
    // عمود مجموع عظماه = عظمى البوابة، ويساوي كل الأعمدة التي قبله: لا يُستبعد أي عمود منها
    const goodSum = (tc, comps) => {
      let n = 0, ok = 0;
      for (const r of studentRows) {
        const t = parseScore(cell(r, tc)).value, vs = rowsNum(r, comps);
        if (t == null || vs.some(v => v == null)) continue;
        n++; if (Math.abs(r2(vs.reduce((a, b) => a + b, 0)) - t) < 0.005) ok++;
      }
      return n >= 2 && ok >= 0.9 * n;
    };
    const fits = scoreCols.filter(c => TOTAL_H.test(labels[c]) && colMax(c) === PMAX);
    const fit = fits.length === 1 ? fits[0] : -1;
    let fitComps = null;
    if (fit >= 0) {
      const before = scoreCols.filter(c => c < fit);
      const prevT = before.filter(c => TOTAL_H.test(labels[c])).pop();
      const run = before.filter(c => (prevT == null || c > prevT));
      if (run.length && goodSum(fit, run)) fitComps = run;
      else {
        const tots = before.filter(c => TOTAL_H.test(labels[c]));
        if (tots.length >= 2 && goodSum(fit, tots)) fitComps = tots;
      }
    }
    const fitRun = !!fitComps && !fitComps.some(c => TOTAL_H.test(labels[c]));
    if (!fitRun) {
      const cols = scoreCols.slice();
      const drop = new Set();
      for (let yi = 0; yi < cols.length; yi++) {
        const y = cols[yi];
        if (TOTAL_H.test(labels[y])) continue;
        for (let k = 2; k <= 4; k++) {
          if (yi - k < 0) break;
          const parts = cols.slice(yi - k, yi);
          if (parts.some(p => drop.has(p))) continue;
          if (parts[0] !== y - k || parts[k - 1] !== y - 1) continue;      // متجاورة فعلاً
          if (parts.length >= cols.length - 1) continue;                     // ليست كل الأعمدة (هذا مجموع كلي)
          const pm = parts.map(colMax), ym = colMax(y);
          if (ym != null && pm.every(x => x != null) && Math.abs(pm.reduce((a, b) => a + b, 0) - ym) > 0.005) continue;
          let complete = 0, ok = 0;
          for (const r of studentRows) {
            const yv = parseScore(cell(r, y)).value;
            const vs = rowsNum(r, parts);
            if (yv == null || vs.some(v => v == null)) continue;
            complete++;
            if (Math.abs(r2(vs.reduce((a, b) => a + b, 0)) - yv) < 0.005) ok++;
          }
          if (complete >= 2 && ok >= 0.9 * complete) { parts.forEach(p => drop.add(p)); subParts.push({ of: y, parts }); break; }
        }
      }
      for (let i = scoreCols.length - 1; i >= 0; i--) if (drop.has(scoreCols[i])) scoreCols.splice(i, 1);
    }

    // 7) عمود المجموع
    let totalCol = -1;
    const sumMatches = (tc) => {
      const comps = scoreCols.filter(c => c !== tc);
      let complete = 0, ok = 0;
      if (!comps.length) return { complete, ok };
      for (const r of studentRows) {
        const t = parseScore(cell(r, tc)).value;
        const vs = rowsNum(r, comps);
        if (t == null || vs.some(v => v == null)) continue;
        complete++;
        if (Math.abs(r2(vs.reduce((a, b) => a + b, 0)) - t) < 0.005) ok++;
      }
      return { complete, ok };
    };
    const sumOf = (tc, comps) => {
      let complete = 0, ok = 0;
      if (!comps.length) return { complete, ok };
      for (const r of studentRows) {
        const t = parseScore(cell(r, tc)).value;
        const vs = rowsNum(r, comps);
        if (t == null || vs.some(v => v == null)) continue;
        complete++;
        if (Math.abs(r2(vs.reduce((a, b) => a + b, 0)) - t) < 0.005) ok++;
      }
      return { complete, ok };
    };
    let leftComps = null;
    // عمود فيه كسور (مثل 92.5) لا يُختار مجموعاً ما دام هناك عمود مجموع بأرقام صحيحة
    const hasFrac = c => studentRows.some(r => { const v = parseScore(cell(r, c)).value; return v != null && Math.abs(v - Math.round(v)) > 1e-9; });
    let named = scoreCols.filter(c => TOTAL_H.test(labels[c]));
    if (named.some(c => !hasFrac(c))) named = named.filter(c => !hasFrac(c));
    if (fit >= 0 && named.length > 1 && !hasFrac(fit)) { totalCol = fit; leftComps = fitComps || []; }
    else if (named.length === 1) totalCol = named[0];
    else if (named.length > 1) {
      // مجاميع متداخلة: كل مجموع فرعي يستهلك الأعمدة التي قبله، والمجموع الكلي = مجموع ما تبقى
      const good = m => m.complete >= 2 && m.ok >= 0.9 * m.complete;
      const consumed = new Set();
      let lastHit = -1, lastComps = null;
      for (const t of named) {
        const avail = scoreCols.filter(x => x < t && !consumed.has(x));
        const prevT = named.filter(x => x < t).pop();
        const run = avail.filter(x => prevT == null || x > prevT).filter(x => !TOTAL_H.test(labels[x]));
        let comps = null;
        if (run.length && good(sumOf(t, run))) comps = run;
        else if (avail.length && good(sumOf(t, avail))) comps = avail;
        if (comps) { comps.forEach(x => consumed.add(x)); lastHit = t; lastComps = comps; }
      }
      // المجموع الكلي = صاحب أكبر درجة عظمى (الأيمن عند التساوي)، حتى لو لم يطابق التفاصيل في كل الطلاب
      let grand = -1;
      for (const c of named) { const m = colMax(c); if (m != null && (grand < 0 || m > colMax(grand) || (m === colMax(grand) && c > grand))) grand = c; }
      if (grand >= 0 && grand !== lastHit && (lastHit < 0 || colMax(grand) > (colMax(lastHit) || 0))) {
        totalCol = grand; leftComps = scoreCols.filter(x => x < grand && !consumed.has(x));
      } else if (lastHit >= 0) { totalCol = lastHit; leftComps = lastComps; }
      else {
        let best = -1, bestOk = -1;
        for (const c of named) { const m = sumMatches(c); if (m.ok > bestOk || (m.ok === bestOk && c > best)) { best = c; bestOk = m.ok; } }
        totalCol = best;
      }
    } else if (scoreCols.length === 1) {
      totalCol = scoreCols[0];
    } else {
      const sixty = scoreCols.filter(c => colMax(c) === PMAX);
      if (sixty.length === 1) totalCol = sixty[0];
      else if (scoreCols.length >= 3) {
        for (const c of scoreCols) {
          const m = sumMatches(c);
          if (m.complete >= 2 && m.ok >= 0.9 * m.complete) { totalCol = c; break; }
        }
      }
    }
    const components = leftComps || scoreCols.filter(c => c !== totalCol);
    let crossCheck = false;
    if (totalCol >= 0 && components.length) {
      const m = sumOf(totalCol, components);
      const maxes = components.map(colMax);
      const tmax = colMax(totalCol) != null ? colMax(totalCol) : PMAX;
      const maxesFit = maxes.every(x => x != null) && Math.abs(maxes.reduce((a, b) => a + b, 0) - tmax) < 0.005;
      crossCheck = m.complete > 0 && (m.ok >= 0.5 * m.complete || maxesFit);
    }

    return {
      width, headerRow, dataStart, labels, maxRow, nameCol, numberCol,
      scoreCols, serialCols, subParts, totalCol, components, crossCheck, studentRows,
      colMax: colMax,
    };
  }

  function defaultSettings(an) {
    return {
      nameCol: an.nameCol, numberCol: an.numberCol,
      totalCol: an.totalCol,
      components: an.totalCol >= 0 ? (an.crossCheck ? an.components.slice() : []) : an.components.slice(),
      crossCheck: an.crossCheck,
      decimals: 'block',      // block | round | keep
      emptyAsZero: false,
    };
  }

  /* ---------------- حساب درجة كل طالب ---------------- */
  function compute(aoa, an, st, rowOffset) {
    const out = [];
    const off = rowOffset || 0;
    const cell = (r, c) => (aoa[r] ? aoa[r][c] : null);
    const lab = c => an.labels[c] || ('العمود ' + colLetter(c));
    for (const r of an.studentRows) {
      const row = { sheetRow: r + 1 + off, name: st.nameCol >= 0 ? cleanText(cell(r, st.nameCol)) : '',
        number: st.numberCol >= 0 ? normNumber(cell(r, st.numberCol)) : '',
        rawNumber: st.numberCol >= 0 ? cleanText(cell(r, st.numberCol)) : '',
        value: null, empty: false, issues: [], parts: [] };
      const err = m => row.issues.push({ level: 'error', msg: m });
      const warn = m => row.issues.push({ level: 'warn', msg: m });
      const comps = (st.components || []).map(c => ({ c, p: parseScore(cell(r, c)), max: an.colMax(c) }));
      row.parts = comps.map(x => ({ label: lab(x.c), value: x.p.value, max: x.max }));

      for (const x of comps) {
        if (x.p.value != null && x.max != null && x.p.value > x.max + 1e-9) err('«' + lab(x.c) + '» = ' + x.p.value + ' أكبر من درجتها العظمى ' + x.max);
      }

      if (st.totalCol >= 0) {
        const p = parseScore(cell(r, st.totalCol));
        if (p.empty) row.empty = true;
        else if (p.bad != null) err('قيمة غير رقمية في «' + lab(st.totalCol) + '»: "' + p.bad + '"');
        else {
          row.value = p.value; row.colMax = an.colMax(st.totalCol); row.colLabel = lab(st.totalCol);
          if (st.crossCheck && comps.length) {
            const bad = comps.filter(x => x.p.bad != null);
            const miss = comps.filter(x => x.p.empty);
            if (bad.length) err('قيمة غير رقمية في «' + lab(bad[0].c) + '»: "' + bad[0].p.bad + '"');
            else if (!miss.length) {
              const s = r2(comps.reduce((a, x) => a + x.p.value, 0));
              if (Math.abs(s - p.value) > 0.005) err('المجموع في الملف ' + p.value + ' لا يساوي مجموع الأعمدة ' + s);
            } else warn('بعض أعمدة التفاصيل فارغة، تم الاعتماد على عمود المجموع');
          }
        }
      } else {
        if (!comps.length) err('لم يتم تحديد أعمدة الدرجات');
        else if (comps.every(x => x.p.empty)) row.empty = true;
        else {
          let sum = 0, ok = true;
          for (const x of comps) {
            if (x.p.bad != null) { err('قيمة غير رقمية في «' + lab(x.c) + '»: "' + x.p.bad + '"'); ok = false; }
            else if (x.p.empty) {
              if (st.emptyAsZero) warn('«' + lab(x.c) + '» فارغة واعتُبرت صفراً');
              else { err('خانة فارغة: «' + lab(x.c) + '»'); ok = false; }
            } else sum += x.p.value;
          }
          if (ok) row.value = r2(sum);
        }
      }

      if (row.value != null) {
        if (row.value < 0) err('درجة سالبة');
        if (!Number.isInteger(row.value)) {
          if (st.decimals === 'round') { const o = row.value; row.value = Math.round(row.value); warn('تم تقريب ' + o + ' إلى ' + row.value); }
          else if (st.decimals !== 'keep') err('الدرجة فيها كسر عشري (' + row.value + ')');
        }
      }
      out.push(row);
    }
    return out;
  }

  /* ---------------- المطابقة مع طلاب البوابة ---------------- */
  const tokKey = t => t.length > 4 && t.startsWith('ال') ? t.slice(2) : t;   // "البلوشي" = "بلوشي"
  function lcsLen(a, b) {
    const dp = Array(b.length + 1).fill(0);
    for (let i = 1; i <= a.length; i++) {
      let prev = 0;
      for (let j = 1; j <= b.length; j++) {
        const tmp = dp[j];
        dp[j] = a[i - 1] === b[j - 1] ? prev + 1 : Math.max(dp[j], dp[j - 1]);
        prev = tmp;
      }
    }
    return dp[b.length];
  }
  /* درجة التشابه بين اسمين: 0 = لا تطابق. يشترط نفس الاسم الأول وكلمتين مشتركتين على الأقل،
     ويقبل: فرق كلمة واحدة (ناقصة/زائدة/مختلفة) أو اسم مختصر كلماته كلها موجودة بالترتيب في الآخر. */
  function nameScore(x, y) {
    const a = normName(x), b = normName(y);
    if (!a || !b) return 0;
    if (a === b) return 100;
    const ta = a.split(' ').map(tokKey), tb = b.split(' ').map(tokKey);
    if (ta.join(' ') === tb.join(' ')) return 99;
    if (ta[0] !== tb[0]) return 0;
    const l = lcsLen(ta, tb), mn = Math.min(ta.length, tb.length), mx = Math.max(ta.length, tb.length);
    if (l < 2) return 0;
    const oneWord = mx - l <= 1;                    // فرق كلمة واحدة فقط
    const shortInLong = l === mn && mn >= 2 && (mn >= 3 || ta[ta.length - 1] === tb[tb.length - 1]);
    if (!oneWord && !shortInLong) return 0;
    return l * 10 - (mx - l);
  }
  /* ---- اسم إنجليزي مقابل اسم عربي: مقارنة بالنطق حرفاً حرفاً ----
     كل حرف عربي له كتابات إنجليزية مقبولة وكلفة لكل منها (0 = مطابق تماماً) */
  const isLatin = s => /[A-Za-z]/.test(s) && !/[ء-ي]/.test(s);
  const isArabic = s => /[ء-ي]/.test(s);
  const V0 = { a: 0, e: 0, i: 0, o: 0, u: 0 };
  const SND = {
    'ا': { a: 0, e: 0, i: .1, o: .1, u: .05, '': .2 }, 'ع': Object.assign({ '': 0 }, V0), 'ء': Object.assign({ '': 0 }, V0),
    'ب': { b: 0, p: .1 }, 'ت': { t: 0 }, 'ث': { th: 0, t: .3, s: .5 }, 'ج': { j: 0, g: .1, dj: 0 }, 'ح': { h: 0 },
    'خ': { kh: 0, k: .4, h: .5 }, 'د': { d: 0 }, 'ذ': { dh: 0, th: 0, d: .2, z: .2 }, 'ر': { r: 0 }, 'ز': { z: 0 },
    'س': { s: 0, sh: .4, c: .3 }, 'ش': { sh: 0, ch: .1, s: .4 }, 'ص': { s: 0 }, 'ض': { dh: 0, d: 0, z: .4 }, 'ط': { t: 0 },
    'ظ': { dh: 0, z: 0, th: 0, d: .2 }, 'غ': { gh: 0, g: .1, q: .5 }, 'ف': { f: 0, ph: 0, v: .1 }, 'ق': { q: 0, k: 0, g: .1, gh: .3 },
    'ك': { k: 0, c: 0, q: .3 }, 'ل': { l: 0 }, 'م': { m: 0 }, 'ن': { n: 0 }, 'ه': { h: 0, '': .3 },
    'و': { w: 0, u: 0, o: 0, ou: 0, uo: .1, v: .1, '': .6 }, 'ي': { y: 0, i: 0, e: 0, ei: 0, ai: 0, ie: 0, ee: 0, '': .6 },
  };
  const INS = { a: .1, e: .1, i: .2, o: .15, u: .15, y: .5, w: .5, h: .5 };       // حرف زائد في الإنجليزي (حركات)
  const undouble = s => s.replace(/(.)\1+/g, '$1');
  const sndMemo = new Map();
  function soundSim(ar, la) {
    const key = ar + '|' + la;
    let v = sndMemo.get(key);
    if (v == null) {
      v = rawSim(ar, la);
      // «ال» التعريف: تُقارن الكلمتان بدونها أيضاً
      if (/^ال..../.test(ar) && /^al.../.test(la)) v = Math.max(v, rawSim(ar.slice(2), la.slice(2)));
      sndMemo.set(key, v);
    }
    return v;
  }
  function rawSim(ar, la) {
    if (ar === 'محمد' && /^(md|mohd|muhd|mhd)$/.test(la)) return .8;
    const a = undouble(ar), b = undouble(la), n = a.length, m = b.length;
    const D = Array.from({ length: n + 1 }, () => Array(m + 1).fill(Infinity));
    D[0][0] = 0;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      const d = D[i][j]; if (d === Infinity) continue;
      if (j < m) {                                                // حرف إنجليزي زائد
        let c = INS[b[j]] == null ? 1 : INS[b[j]];
        if (j === 0 && 'aeiou'.includes(b[0])) c = .8;            // حركة في أول الكلمة ليست زائدة (AHMED ليست حمد)
        if (d + c < D[i][j + 1]) D[i][j + 1] = d + c;
      }
      if (i < n) {
        const map = SND[a[i]] || {}, last = i === n - 1;
        const skip = i === 0 && a[0] === 'ا' ? .8 : map[''] == null ? 1 : last && a[i] === 'ه' ? 0 : map[''];
        if (d + skip < D[i + 1][j]) D[i + 1][j] = d + skip;
        for (const L in map) if (L && b.startsWith(L, j) && d + map[L] < D[i + 1][j + L.length]) D[i + 1][j + L.length] = d + map[L];
        if (last && (a[i] === 'ي' || a[i] === 'ه') && b[j] === 'a' && d < D[i + 1][j + 1]) D[i + 1][j + 1] = d;     // عيسى = ISSA
        if (j < m && d + 1 < D[i + 1][j + 1]) D[i + 1][j + 1] = d + 1;
      }
    }
    const cons = a.replace(/[اعءوي]/g, '').length + .5 * a.replace(/[^اعءوي]/g, '').length;
    return Math.max(0, 1 - D[n][m] / Math.max(2, cons));
  }
  function latinTokens(s) {
    const t = cleanText(s).toLowerCase().replace(/['’‘`´.]/g, '').replace(/[^a-z]+/g, ' ').trim().split(' ')
      .filter(x => x && !/^(bin|bint|ibn)$/.test(x));
    const out = [];
    for (let i = 0; i < t.length; i++) {
      if (/^(al|el)$/.test(t[i]) && i + 1 < t.length) { out.push('al' + t[++i]); }
      else out.push(t[i]);
    }
    return out;
  }
  const MIN_WORD = .6;
  /* محاذاة كلمات الاسمين بالترتيب. كلمة عربية = كلمة إنجليزية أو كلمتان (ABDUL AZIZ = عبدالعزيز) */
  function crossAlign(arName, laName) {
    const A = normName(arName).split(' '), B = latinTokens(laName), n = A.length, m = B.length;
    const D = Array.from({ length: n + 1 }, () => Array(m + 1).fill(null));
    D[0][0] = { v: 0, p: [] };
    const put = (i, j, v, p) => { if (!D[i][j] || v > D[i][j].v + 1e-12) D[i][j] = { v, p }; };
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      const c = D[i][j]; if (!c) continue;
      if (i < n) put(i + 1, j, c.v - .3, c.p);
      if (j < m) put(i, j + 1, c.v - .5, c.p);
      for (let k = 1; k <= 2 && i < n && j + k <= m; k++) {
        const sim = soundSim(A[i], B.slice(j, j + k).join(''));
        if (sim >= MIN_WORD) put(i + 1, j + k, c.v + sim, c.p.concat({ i, j, k, sim }));
      }
    }
    const { v, p } = D[n][m];
    const used = p.reduce((x, q) => x + q.k, 0), f = p[0], l = p[p.length - 1];
    const gapA = n - p.length, gapL = m - used, min = p.length ? Math.min(...p.map(q => q.sim)) : 0;
    const first = f && f.i === 0 && f.j === 0 ? f.sim : 0;
    const lastSim = l && l.i === n - 1 && l.j + l.k === m ? l.sim : 0;
    let level = 0;                                                // 0 لا يطابق، 1 يحتاج تأكيد، 2 مؤكد
    if (first >= .7 && ((p.length >= 3 && gapA + gapL <= 2 && gapL <= 1) || (p.length >= 4 && gapA + gapL <= 3))) level = 1;
    if (level && first >= .88 && lastSim >= .75 && min >= .7 && gapL === 0 && gapA <= 1 && p.length >= 4) level = 2;
    return { v, level };
  }
  const MARGIN = .35;
  /* لكل اسم إنجليزي في الملف: الطالب العربي الأقرب، بشرط ألا ينافسه طالب آخر ولا يأخذه اسم آخر أقرب */
  function crossMatch(names, students) {
    const M = names.map(nm => students.map(s => (isLatin(nm) && isArabic(s.name) ? crossAlign(s.name, nm) : null)));
    return names.map((nm, r) => {
      if (!isLatin(nm)) return null;
      const c = M[r].map((o, k) => ({ o, k })).filter(x => x.o).sort((p, q) => q.o.v - p.o.v);
      if (!c.length || !c[0].o.level) return { none: true };
      const b = c[0], close = c.filter(x => x !== b && x.o.v > b.o.v - MARGIN);
      if (close.length) return { ambiguous: [b].concat(close).map(x => students[x.k]) };
      const rival = M.findIndex((row, q) => q !== r && row[b.k] && row[b.k].v > b.o.v - MARGIN);
      if (rival >= 0) return M[rival][b.k].v > b.o.v + MARGIN ? { none: true } : { rival: names[rival], s: students[b.k] };
      return { s: students[b.k], sure: b.o.level === 2 };
    });
  }

  function nameRelation(x, y) {
    if (isLatin(x) !== isLatin(y) && (isArabic(x) || isArabic(y))) {
      const lv = isLatin(x) ? crossAlign(y, x).level : crossAlign(x, y).level;
      return lv === 2 ? 'exact' : lv ? 'partial' : 'none';
    }
    const sc = nameScore(x, y);
    return sc >= 99 ? 'exact' : sc > 0 ? 'partial' : 'none';
  }
  function bestByName(name, students) {
    const sc = students.map(x => ({ x, v: nameScore(name, x.name) })).filter(o => o.v > 0).sort((p, q) => q.v - p.v);
    if (!sc.length) return { none: true };
    if (sc.length > 1 && sc[1].v === sc[0].v) return { ambiguous: sc.filter(o => o.v === sc[0].v).map(o => o.x) };
    return { s: sc[0].x, exact: sc[0].v >= 99 };
  }

  function chooseInput(stu) {
    const ins = stu.inputs || [];
    if (ins.length === 1) return { input: ins[0] };
    const ca = ins.filter(i => /التقويم المستمر/.test(i.label || ''));
    if (ca.length === 1) return { input: ca[0] };
    return { error: ins.length ? 'للطالب أكثر من خانة درجات في الصفحة' : 'لا توجد خانة درجة لهذا الطالب' };
  }

  /**
   * excelRows: من compute ، portal: {students:[{skey,name,number,inputs:[{key,label,max,current,disabled}]}]}
   */
  function plan(excelRows, portal, opts) {
    opts = opts || {};
    const students = portal.students || [];
    const byNumber = new Map(), byName = new Map();
    for (const s of students) {
      const n = normNumber(s.number); if (n) byNumber.set(n, s);
      const k = normName(s.name); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(s);
    }
    // إذا لا يوجد أي رقم في الملف يطابق أرقام البوابة (مثلاً الرقم المدني بدل رقم الطالب) نتجاهل عمود الرقم
    const numberIgnored = excelRows.some(r => r.number) && !excelRows.some(r => r.number && byNumber.has(r.number));
    const cross = crossMatch(excelRows.map(r => r.name || ''), students);
    const rows = excelRows.map((er0, idx) => {
      const er = numberIgnored ? Object.assign({}, er0, { number: '' }) : er0;
      const row = Object.assign({}, er, { issues: er.issues.slice(), student: null, input: null, matchType: null, status: null, replace: null, needsConfirm: false });
      const err = m => row.issues.push({ level: 'error', msg: m });
      const warn = m => row.issues.push({ level: 'warn', msg: m });

      // المطابقة
      let s = null;
      if (er.number && byNumber.has(er.number)) {
        s = byNumber.get(er.number); row.matchType = 'number';
        if (er.name) {
          const rel = nameRelation(er.name, s.name);
          if (rel === 'none') { row.wrongStudent = true; err('الرقم في الملف يخص طالباً آخر في البوابة: ' + s.name); }
          else if (rel === 'partial') row.matchType = 'number';
        }
      } else {
        const k = normName(er.name);
        const exact = k ? (byName.get(k) || []) : [];
        if (exact.length === 1) {
          s = exact[0]; row.matchType = 'name';
          if (er.number) warn('الرقم في الملف (' + er.rawNumber + ') غير موجود، تمت المطابقة بالاسم الكامل');
        } else if (exact.length > 1) {
          err('يوجد أكثر من طالب بنفس الاسم في البوابة، أضف رقم الطالب في الملف');
        } else if (cross[idx] && students.some(x => isArabic(x.name))) {
          const cm = cross[idx];
          if (cm.rival) err('اسمان في الملف قريبان من نفس الطالب (' + cm.s.name + '): ' + er.name + ' و ' + cm.rival);
          else if (cm.ambiguous) err('الاسم يطابق أكثر من طالب: ' + cm.ambiguous.map(x => x.name).join('، '));
          else if (cm.s) {
            s = cm.s; row.matchType = cm.sure ? 'name' : 'partial';
            if (!cm.sure) { row.needsConfirm = true; warn('الاسم قريب لكنه غير مطابق تماماً. تأكد أن ' + er.name + ' هو ' + s.name); }
          } else { row.notFound = true; err('ليس ضمن الطلاب المعروضين الآن في صفحة البوابة (' + students.length + ')'); }
        } else if (k) {
          const bm = bestByName(er.name, students);
          if (bm.s) {
            s = bm.s; row.matchType = bm.exact ? 'name' : 'partial';
            if (!bm.exact) warn('طُوبق مع اسم البوابة: ' + s.name);
          } else if (bm.ambiguous) err('الاسم يطابق أكثر من طالب: ' + bm.ambiguous.map(x => x.name).join('، '));
          else { row.notFound = true; err('ليس ضمن الطلاب المعروضين الآن في صفحة البوابة (' + students.length + ')'); }
        } else err('لا يوجد اسم أو رقم للطالب في هذا الصف');
      }
      row.student = s;

      if (s) {
        const ch = chooseInput(s);
        if (ch.error) err(ch.error);
        else {
          row.input = ch.input;
          if (ch.input.disabled) err('خانة الدرجة مقفلة في البوابة');
          if (ch.input.max == null) err('تعذّرت قراءة الدرجة العظمى من البوابة لهذا الطالب');
          if (row.colMax != null && ch.input.max != null && row.colMax !== ch.input.max) err('عمود «' + row.colLabel + '» من ' + row.colMax + ' ودرجة البوابة من ' + ch.input.max + '، اختر العمود الصحيح');
          if (row.value != null && ch.input.max != null && row.value > ch.input.max + 1e-9) err('الدرجة ' + row.value + ' أكبر من الدرجة العظمى ' + ch.input.max);
          const cur = parseScore(ch.input.current);
          if (row.value != null && cur.value != null) {
            if (Math.abs(cur.value - row.value) < 1e-9) row.same = true;
            else row.replace = { from: cur.value, to: row.value };
          }
        }
      }
      return row;
    });

    // تكرار نفس الطالب
    const seen = new Map();
    for (const r of rows) if (r.student) {
      const k = r.student.skey; seen.set(k, (seen.get(k) || 0) + 1);
    }
    for (const r of rows) if (r.student && seen.get(r.student.skey) > 1) r.wrongStudent = true, r.issues.push({ level: 'error', msg: 'الطالب مكرر في الملف أكثر من مرة' });

    for (const r of rows) {
      if (r.issues.some(i => i.level === 'error')) r.status = 'error';
      else if (r.empty) r.status = 'empty';
      else if (r.needsConfirm) r.status = 'confirm';
      else if (r.same) r.status = 'same';
      else if (r.issues.length) r.status = 'warn';
      else r.status = 'ok';
    }
    const matched = new Set(rows.filter(r => r.student && r.status !== 'error').map(r => r.student.skey));
    const anyMatched = new Set(rows.filter(r => r.student).map(r => r.student.skey));
    const missing = students.filter(s => !anyMatched.has(s.skey));
    const count = st => rows.filter(r => r.status === st).length;
    return {
      rows, missing, matchedCount: matched.size, numberIgnored,
      counts: { ok: count('ok'), warn: count('warn'), confirm: count('confirm'), same: count('same'), error: count('error'), empty: count('empty'), missing: missing.length },
    };
  }

  /* صف فيه خطأ يمكن للمعلم اعتماده: الطالب معروف والدرجة مقروءة وتقبلها خانة البوابة */
  function forceable(r) {
    return r.status === 'error' && !!r.student && !r.wrongStudent && !!r.input && !r.input.disabled &&
      r.value != null && r.value >= 0 && r.input.max != null && r.value <= r.input.max + 1e-9;
  }
  function fillable(p, acceptPartial, acceptErrors) {
    return p.rows.filter(r => r.input && r.value != null &&
      (r.status === 'ok' || r.status === 'warn' || (r.status === 'confirm' && acceptPartial) ||
        (acceptErrors && forceable(r) && (!r.needsConfirm || acceptPartial))));
  }

  // دائماً أرقام إنجليزية 0-9 (حتى لو كانت الدرجة في الملف بأرقام عربية)
  function formatValue(v) {
    const s = Number.isInteger(v) ? v.toFixed(0) : String(r2(v));
    return toLatin(s);
  }

  // مسميات الاختبار تختلف بين القائمة والجدول («امتحان نهاية الفصل الدراسي الأول» يظهر «اختبار»)، فنقارن بالمعنى لا بالنص
  const EXAM_WORDS = [
    [/^(اختبار|اختبارات|امتحان|امتحانات|exam|exams|test|tests)$/, 'exam'],
    [/^(نهايه|نهائي|نهائيه|ختامي|ختاميه|final)$/, 'final'],
    [/^(منتصف|نصف|نصفي|نصفيه|mid|midterm)$/, 'mid'],
    [/^(قصير|قصيره|quiz)$/, 'short'],
    [/^(اول|اولي|1|first)$/, '1'],
    [/^(ثاني|ثانيه|2|second)$/, '2'],
  ];
  const EXAM_NOISE = /^(درجه|درجات|علامه|علامات|فصل|دراسي|دراسيه|ماده|في|من|semester|term|mark|marks|the|of)$/;
  function examTokens(v) {
    const words = toLatin(v).toLowerCase().normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640\u0300-\u036f]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').split(/[^0-9a-z\u0621-\u064a]+/).filter(Boolean);
    const out = new Set();
    for (let w of words) {
      w = w.replace(/^لل(?=..)/, '').replace(/^[وب]?ال(?=...)/, '');
      if (EXAM_NOISE.test(w)) continue;
      const k = EXAM_WORDS.find(x => x[0].test(w));
      out.add(k ? k[1] : w);
    }
    return out;
  }
  // متوافقان إذا كان أحد المسميين اختصاراً للآخر؛ «اختبار قصير» مع «امتحان نهاية الفصل» يبقى مختلفاً
  function sameExam(a, b) {
    const A = examTokens(a), B = examTokens(b);
    if (!A.size || !B.size) return true;
    const [s, l] = A.size <= B.size ? [A, B] : [B, A];
    return [...s].every(t => l.has(t));
  }

  const api = { sameExam, toLatin, cleanText, normName, normNumber, parseScore, parseHeaderMax, analyze, defaultSettings,
    compute, plan, fillable, forceable, nameRelation, crossMatch, crossAlign, soundSim, latinTokens, formatValue, colLetter, r2 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RasdCore = api;
})(typeof self !== 'undefined' ? self : this);

;(function () {
  'use strict';
  const RASD_CSS = "/* رَصْد — إعداد: محمد الريسي */\n:host { all: initial; }\n.rasd {\n  --ink: #0f2638;\n  --ink-2: #1c3d57;\n  --paper: #f6f3ec;\n  --card: #ffffff;\n  --line: #e6e0d3;\n  --text: #1d2a33;\n  --muted: #6b7680;\n  --gold: #e8b23a;\n  --ok: #138a63;   --ok-bg: #e3f6ec;\n  --warn: #b97a06; --warn-bg: #fff4dc;\n  --err: #cf3f3f;  --err-bg: #fdeaea;\n  --blue: #2f6fb0; --blue-bg: #e8f1fb;\n  font-family: \"Segoe UI\", \"Tahoma\", \"Arial\", sans-serif;\n  font-size: 13px; line-height: 1.55; color: var(--text);\n  direction: rtl; text-align: right;\n  -webkit-font-smoothing: antialiased;\n}\n.rasd *, .rasd *::before, .rasd *::after { box-sizing: border-box; }\n/* :where() keeps this reset at low specificity so .primary / .icon / .launcher colours win */\n.rasd :where(button, select, input) { font: inherit; color: inherit; }\n\n/* ---------- زر التصغير ---------- */\n.launcher {\n  position: fixed; bottom: 22px; display: flex; align-items: center; gap: 8px;\n  padding: 8px 16px 8px 10px; border: 0; border-radius: 999px; cursor: pointer;\n  background: var(--ink); color: #fff; font-weight: 700; font-size: 15px;\n  box-shadow: 0 10px 30px rgba(15, 38, 56, .35);\n  transition: transform .15s ease;\n}\n.launcher:hover { transform: translateY(-2px); }\n.launcher svg { width: 30px; height: 30px; color: #fff; }\n.side-left .launcher { left: 22px; }\n.side-right .launcher { right: 22px; }\n\n/* ---------- اللوحة ---------- */\n.panel {\n  position: fixed; top: 16px; bottom: 16px; width: 384px; max-width: calc(100vw - 32px);\n  display: flex; flex-direction: column; overflow: hidden;\n  background: var(--paper); border-radius: 18px;\n  box-shadow: 0 24px 60px rgba(15, 38, 56, .28), 0 0 0 1px rgba(15, 38, 56, .08);\n  animation: rasd-in .22s ease-out;\n}\n.side-left .panel { left: 16px; }\n.side-right .panel { right: 16px; }\n@keyframes rasd-in { from { opacity: 0; transform: translateY(8px) scale(.98); } to { opacity: 1; transform: none; } }\n\n.top {\n  display: flex; align-items: center; justify-content: space-between; gap: 8px;\n  padding: 14px 16px; color: #fff;\n  background:\n    radial-gradient(120% 140% at 100% 0%, rgba(232, 178, 58, .22), transparent 55%),\n    linear-gradient(135deg, var(--ink), var(--ink-2));\n}\n.brand { display: flex; align-items: center; gap: 10px; }\n.brand svg { width: 40px; height: 40px; color: #fff; flex: none; }\n.brand h1 { margin: 0; font-size: 21px; font-weight: 800; letter-spacing: .3px; line-height: 1.1; }\n.brand p { margin: 2px 0 0; font-size: 12px; opacity: .78; }\n.tools { display: flex; gap: 6px; }\n.icon {\n  width: 30px; height: 30px; border-radius: 9px; border: 0; cursor: pointer;\n  background: rgba(255, 255, 255, .12); color: #fff; font-weight: 700;\n}\n.icon:hover { background: rgba(255, 255, 255, .22); }\n\n.body { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 10px; }\n.body::-webkit-scrollbar { width: 8px; }\n.body::-webkit-scrollbar-thumb { background: #d8d1c2; border-radius: 8px; }\n\n.card { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 12px; }\n.card-h { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }\n.card-h h2 { margin: 0; font-size: 14.5px; font-weight: 700; }\n.step {\n  width: 22px; height: 22px; border-radius: 7px; display: grid; place-items: center;\n  background: var(--ink); color: var(--gold); font-weight: 800; font-size: 12px;\n}\n\n/* ---------- سياق الصفحة ---------- */\n.ctx { padding: 10px; }\n.ctx-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }\n.kv { background: var(--paper); border-radius: 9px; padding: 6px 8px; min-width: 0; }\n.kv span { display: block; font-size: 10.5px; color: var(--muted); }\n.kv b { display: block; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }\n\n.note { margin-top: 8px; padding: 8px 10px; border-radius: 10px; font-size: 12px; }\n.note.warn { background: var(--warn-bg); color: #7a5200; }\n.note.err { background: var(--err-bg); color: #9b2323; }\n\n.link { border: 0; background: none; padding: 0; margin-top: 8px; cursor: pointer; color: var(--blue); font-size: 12px; font-weight: 600; }\n.link:hover { text-decoration: underline; }\n\n/* ---------- الملف ---------- */\n.drop {\n  display: flex; flex-direction: column; align-items: center; gap: 4px; cursor: pointer;\n  padding: 22px 12px; border: 2px dashed #cfc6b3; border-radius: 12px; background: #fbfaf6;\n  transition: background .15s, border-color .15s;\n}\n.drop:hover, .drop.over { border-color: var(--gold); background: #fff8e8; }\n.drop-ic {\n  width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center;\n  background: var(--ink); color: var(--gold); font-size: 18px; margin-bottom: 4px;\n}\n.drop b { font-size: 14px; }\n.drop small { color: var(--muted); }\n\n.file { display: flex; align-items: center; gap: 10px; }\n.file-ic {\n  flex: none; width: 38px; height: 38px; border-radius: 10px; display: grid; place-items: center;\n  background: #1f7a4c; color: #fff; font-size: 10.5px; font-weight: 800; letter-spacing: .5px;\n}\n.file-n { flex: 1; min-width: 0; }\n.file-n b { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }\n.file-n small { color: var(--muted); }\n.file .link { margin: 0; color: var(--err); }\n\n.row-f { display: flex; align-items: center; gap: 8px; margin-top: 8px; }\n.row-f span { flex: none; width: 92px; font-size: 12px; color: var(--muted); }\n.row-f select {\n  flex: 1; min-width: 0; padding: 6px 8px; border: 1px solid var(--line); border-radius: 9px; background: #fff;\n}\n\n.mode { margin-top: 10px; padding: 10px; border-radius: 12px; background: var(--paper); }\n.mode-h { display: flex; align-items: center; gap: 8px; font-weight: 600; flex-wrap: wrap; }\n.mode-s { margin: 6px 0 0; font-size: 12px; color: var(--ok); }\n.mode-i { margin: 8px 0 0; padding: 6px 9px; border-radius: 9px; background: var(--blue-bg); color: #24578c; font-size: 11.5px; }\n.badge { padding: 2px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; }\n.badge.sum { background: var(--ok-bg); color: var(--ok); }\n.badge.add { background: var(--blue-bg); color: var(--blue); }\n.parts { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-top: 8px; }\n.parts span { background: #fff; border: 1px solid var(--line); padding: 2px 8px; border-radius: 8px; font-size: 12px; }\n.parts i { font-style: normal; color: var(--muted); font-size: 11px; }\n.parts em { font-style: normal; color: var(--muted); font-weight: 700; }\n\n.cols { margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--line); }\n.checks { margin-top: 8px; display: flex; flex-direction: column; gap: 3px; }\n.checks > span { font-size: 12px; color: var(--muted); }\n.ck { display: flex; align-items: center; gap: 7px; font-size: 12.5px; cursor: pointer; margin-top: 4px; }\n.ck i { font-style: normal; color: var(--muted); }\n.ck input { width: 15px; height: 15px; accent-color: var(--ink); margin: 0; }\n\n/* ---------- المراجعة ---------- */\n.stats { display: grid; grid-template-columns: repeat(5, 1fr); gap: 5px; }\n.st { border-radius: 10px; padding: 6px 2px; text-align: center; }\n.st b { display: block; font-size: 18px; line-height: 1.2; font-variant-numeric: tabular-nums; }\n.st span { font-size: 10.5px; }\n.st.ok { background: var(--ok-bg); color: var(--ok); }\n.st.same { background: var(--blue-bg); color: var(--blue); }\n.st.err { background: var(--err-bg); color: var(--err); }\n.st.empty, .st.miss { background: var(--warn-bg); color: var(--warn); }\n.st.zero { background: #f2f0ea; color: #a39d90; }\n.confirm-ck { margin-top: 10px; padding: 8px 10px; border-radius: 10px; background: var(--warn-bg); }\n\n.tabs { display: flex; gap: 4px; margin: 12px 0 6px; padding: 3px; background: var(--paper); border-radius: 10px; }\n.tabs button { flex: 1; border: 0; background: none; padding: 6px; border-radius: 8px; cursor: pointer; font-size: 12px; color: var(--muted); }\n.tabs button.on { background: #fff; color: var(--text); font-weight: 700; box-shadow: 0 1px 3px rgba(0, 0, 0, .08); }\n\n.list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }\n.it {\n  display: flex; gap: 8px; align-items: flex-start; padding: 8px 10px; border-radius: 10px;\n  border: 1px solid transparent; border-inline-start: 3px solid var(--ok); background: #fcfbf8; cursor: pointer;\n}\n.it:hover { background: #fff; box-shadow: 0 0 0 1px var(--line); }\n.it.st-warn { border-inline-start-color: var(--warn); }\n.it.st-confirm { border-inline-start-color: var(--warn); background: #fffaf0; }\n.it.st-same { border-inline-start-color: var(--blue); }\n.it.st-error { border-inline-start-color: var(--err); background: #fff7f7; }\n.it.st-empty, .it.st-miss { border-inline-start-color: #cdb88a; }\n.it-m { flex: 1; min-width: 0; }\n.it-m b { display: block; font-size: 12.5px; font-weight: 600; }\n.it-m small { color: var(--muted); font-size: 11px; }\n.iss { list-style: none; margin: 4px 0 0; padding: 0; }\n.iss li { font-size: 11.5px; }\n.iss li.error { color: var(--err); }\n.iss li.warn { color: var(--warn); }\n.iss li::before { content: \"• \"; }\n.rep { margin-top: 3px; font-size: 11.5px; color: var(--blue); font-weight: 600; }\n.it-v { flex: none; display: flex; flex-direction: column; align-items: center; gap: 3px; min-width: 70px; }\n.val { font-size: 19px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.1; color: var(--ink); }\n.pill { font-size: 10px; font-weight: 700; padding: 1px 7px; border-radius: 999px; white-space: nowrap; }\n.pill.ok { background: var(--ok-bg); color: var(--ok); }\n.pill.warn, .pill.confirm, .pill.empty, .pill.miss { background: var(--warn-bg); color: var(--warn); }\n.pill.same { background: var(--blue-bg); color: var(--blue); }\n.pill.err { background: var(--err-bg); color: var(--err); }\n\n/* ---------- الإجراء ---------- */\n.actions { padding: 12px; border-top: 1px solid var(--line); background: #fff; }\n.ack { display: flex; gap: 8px; align-items: flex-start; margin-bottom: 10px; font-size: 12px; color: #7a5200; cursor: pointer; }\n.ack.force { padding: 8px 10px; border-radius: 10px; background: var(--warn-bg); font-weight: 700; }\n.ack input { margin-top: 2px; width: 15px; height: 15px; accent-color: var(--warn); flex: none; }\n.primary {\n  width: 100%; padding: 12px; border: 0; border-radius: 12px; cursor: pointer;\n  background: linear-gradient(135deg, var(--ink), var(--ink-2)); color: #fff;\n  font-size: 15px; font-weight: 700; box-shadow: 0 6px 16px rgba(15, 38, 56, .25);\n  transition: transform .12s, box-shadow .12s;\n}\n.primary:hover:not([disabled]) { transform: translateY(-1px); box-shadow: 0 10px 22px rgba(15, 38, 56, .3); }\n.primary[disabled] { background: #d9d4c8; color: #5d574c; box-shadow: none; cursor: not-allowed; }\n.hint { margin: 8px 0 0; font-size: 11.5px; color: var(--muted); text-align: center; }\n\n.res { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border-radius: 12px; margin-bottom: 10px; }\n.res p { margin: 4px 0 0; font-size: 12px; }\n.res ul { margin: 6px 0 0; padding-inline-start: 18px; font-size: 12px; }\n.res.good { background: var(--ok-bg); color: #0c5c42; }\n.res.bad { background: var(--err-bg); color: #8e2020; display: block; }\n.big {\n  flex: none; width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center;\n  background: var(--ok); color: #fff; font-size: 18px; font-weight: 800;\n}\n.row-b { display: flex; gap: 8px; margin-top: 8px; }\n.ghost {\n  flex: 1; padding: 9px; border-radius: 10px; cursor: pointer; font-weight: 600; font-size: 12.5px;\n  border: 1px solid var(--line); background: #fff;\n}\n.ghost:hover { background: var(--paper); }\n\n.post { font-size: 12.5px; }\n.post p { margin: 4px 0 0; }\n.post.good { background: var(--ok-bg); border-color: #bfe8d3; color: #0c5c42; }\n.post.bad { background: var(--warn-bg); border-color: #f0dcae; color: #7a5200; }\n\n/* ---------- الحقوق ---------- */\n.credit {\n  padding: 8px 12px; text-align: center; font-size: 11.5px; color: rgba(255, 255, 255, .75);\n  background: var(--ink); letter-spacing: .2px;\n}\n.credit b { color: var(--gold); font-weight: 700; }\n";

  const chrome = {
    storage: { local: {
      get(k, cb) { const o = {}; (Array.isArray(k) ? k : [k]).forEach(x => { try { const v = localStorage.getItem('rasd:' + x); if (v != null) o[x] = JSON.parse(v); } catch (e) {} }); cb(o); },
      set(o, cb) { for (const x in o) { try { localStorage.setItem('rasd:' + x, JSON.stringify(o[x])); } catch (e) {} } cb && cb(); },
      remove(k, cb) { (Array.isArray(k) ? k : [k]).forEach(x => { try { localStorage.removeItem('rasd:' + x); } catch (e) {} }); cb && cb(); },
    } },
    runtime: { getURL: p => p },
  };

/*
 * رَصْد — لوحة إدخال درجات التقويم المستمر داخل صفحة البوابة التعليمية
 * إعداد: محمد الريسي
 */
(() => {
  'use strict';
  if (window.__rasdLoaded) return;
  const C = window.RasdCore;
  const isMarksPage = () => !!(document.getElementById('ddlExam') || document.querySelector('input[id^="rptrStudentsMarks_"][id$="_tbMark"]'));
  if (!C || !isMarksPage()) return;
  window.__rasdLoaded = true;

  const VER = '1.2.3';
  const TTL = 12 * 3600 * 1000;
  const K_FILE = 'rasd_file', K_FILL = 'rasd_fill', K_UI = 'rasd_ui';
  const store = {
    get: k => new Promise(r => { try { chrome.storage.local.get(k, v => r(v || {})); } catch (e) { r({}); } }),
    set: o => new Promise(r => { try { chrome.storage.local.set(o, () => r()); } catch (e) { r(); } }),
    del: k => new Promise(r => { try { chrome.storage.local.remove(k, () => r()); } catch (e) { r(); } }),
  };

  /* ============ قراءة صفحة البوابة ============ */
  function selText(id) {
    const e = document.getElementById(id);
    if (!e) return '';
    if (e.tagName === 'SELECT') return e.selectedOptions[0] ? e.selectedOptions[0].text.trim() : '';
    return e.textContent.trim();
  }

  function scanPage() {
    const inputs = [...document.querySelectorAll('input[id^="rptrStudentsMarks_"][id$="_tbMark"]')];
    const map = new Map();
    const problems = [];
    const labels = new Set();
    for (const inp of inputs) {
      const p = inp.id.replace(/_tbMark$/, '');
      const sm = inp.id.match(/^rptrStudentsMarks_(ctl\d+)_/);
      const skey = sm ? sm[1] : p;
      let n = inp, info = null;
      for (let k = 0; k < 15 && n; k++) {
        n = n.parentElement;
        if (!n) break;
        const t = (n.innerText || '').replace(/\s+/g, ' ');
        if (!/اسم الطالب/.test(t)) continue;
        const occurrences = (t.match(/اسم الطالب/g) || []).length;
        const m = t.match(/اسم الطالب\s*:?\s*(.+?)\s*-\s*([0-9٠-٩]{6,})/);
        if (occurrences === 1 && m) info = { name: m[1].trim(), number: C.toLatin(m[2]) };
        break;
      }
      if (!info) { problems.push(inp.id); continue; }
      const tr = inp.closest('tr');
      const label = tr && tr.cells[0] ? tr.cells[0].innerText.trim() : '';
      if (label) labels.add(label);
      const maxTxt = (document.getElementById(p + '_lblMaxMark') || {}).textContent || '';
      const max = C.parseScore(maxTxt).value;
      if (!map.has(skey)) map.set(skey, { skey, name: info.name, number: info.number, inputs: [] });
      const s = map.get(skey);
      if (s.number !== info.number) { problems.push(inp.id); continue; }
      s.inputs.push({ key: inp.id, label, max: max != null ? max : null, current: inp.value, disabled: inp.disabled || inp.readOnly });
    }
    const students = [...map.values()];
    const pageSel = document.querySelector('select[id$="ddlCurrentPage"]');
    const perPage = document.querySelector('select[id$="ddlItemsPerPage"]');
    const exam = selText('ddlExam');
    const maxes = new Set(students.flatMap(s => s.inputs.map(i => i.max)));
    const bodyText = document.body ? document.body.innerText : '';
    return {
      students, problems, loading: document.readyState === 'loading',
      context: {
        subject: selText('ddlSubject'), exam, cls: selText('ddlClass'),
        grade: selText('SchoolFilterCtrl1_ddlGrades'), term: selText('ddlTerm'),
      },
      gridLabels: [...labels],
      examMismatch: labels.size > 0 && exam && ![...labels].some(l => l.includes(exam) || exam.includes(l) || C.sameExam(l, exam)),
      max: maxes.size === 1 ? [...maxes][0] : null,
      pages: pageSel ? pageSel.options.length : 1,
      perPage: perPage ? perPage.value : null,
      noGrace: /لا يمكن ادخال درجات|لا يمكن إدخال درجات/.test(bodyText),
      hasSave: !!document.getElementById('btnSave'),
      fingerprint: students.map(s => s.skey + ':' + s.number + ':' + s.inputs.map(i => i.key).join(',')).join('|'),
    };
  }

  /* ============ الكتابة في الخانات ============ */
  const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  const marked = new Map();
  function writeValue(el, str) {
    // أحداث مباشرة بدون تحريك التركيز، حتى تعمل دوال البوابة (مثل CheckWhenLeaving) دائماً
    el.dispatchEvent(new FocusEvent('focus'));
    valueSetter.call(el, str);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('blur'));
  }
  function mark(el, kind) {
    if (!marked.has(el)) marked.set(el, { bg: el.style.backgroundColor, ol: el.style.outline });
    const c = { ok: ['#e3f6ec', '2px solid #138a63'], error: ['#fdeaea', '2px solid #cf3f3f'], zero: ['#fff4dc', '2px solid #c98a0b'] }[kind];
    el.style.backgroundColor = c[0]; el.style.outline = c[1];
  }
  function clearMarks() {
    for (const [el, o] of marked) { el.style.backgroundColor = o.bg; el.style.outline = o.ol; }
    marked.clear();
  }

  function doFill(entries, fingerprint) {
    const scan = scanPage();
    if (scan.fingerprint !== fingerprint) return { aborted: 'تغيّرت الصفحة (صف أو شعبة أو طلاب مختلفين). أعد المراجعة قبل الإدخال.' };
    const byKey = new Map();
    for (const s of scan.students) for (const i of s.inputs) byKey.set(i.key, { s, i });
    // تحقق مسبق لكل الخانات قبل كتابة أي شيء
    for (const e of entries) {
      const hit = byKey.get(e.key);
      const el = document.getElementById(e.key);
      if (!hit || !el) return { aborted: 'لم يتم العثور على خانة الطالب ' + e.name };
      if (C.normNumber(hit.s.number) !== C.normNumber(e.number)) return { aborted: 'رقم الطالب لا يطابق الخانة: ' + e.name };
      if (el.disabled || el.readOnly) return { aborted: 'خانة مقفلة: ' + e.name };
      if (!(e.value >= 0) || hit.i.max == null || e.value > hit.i.max) return { aborted: 'درجة خارج المدى: ' + e.name };
    }
    // البوابة تستقبل أرقاماً إنجليزية فقط: تأكد أن كل قيمة بالصيغة 0-9 قبل كتابة أي شيء
    for (const e of entries) {
      if (!/^[0-9]+(\.[0-9]+)?$/.test(C.formatValue(e.value))) return { aborted: 'قيمة غير صالحة للإدخال: ' + e.name };
    }
    clearMarks();
    const prev = [];
    for (const e of entries) {
      const el = document.getElementById(e.key);
      prev.push({ key: e.key, value: el.value });
      writeValue(el, C.formatValue(e.value));
    }
    return Object.assign({ prev }, verify(entries));
  }

  function verify(entries) {
    const bad = [], zeros = [];
    let okCount = 0;
    for (const e of entries) {
      const el = document.getElementById(e.key);
      const got = el ? C.parseScore(el.value).value : null;
      if (el && got != null && Math.abs(got - e.value) < 1e-9) {
        okCount++;
        mark(el, e.value === 0 ? 'zero' : 'ok');
        if (e.value === 0) zeros.push(e.name);
      } else {
        bad.push({ name: e.name, expected: e.value, got: el ? el.value : '—' });
        if (el) mark(el, 'error');
      }
    }
    return { okCount, bad, zeros, total: entries.length };
  }

  function undo(prev) {
    for (const p of prev) { const el = document.getElementById(p.key); if (el) writeValue(el, p.value); }
    clearMarks();
  }

  /* ============ الحالة ============ */
  const state = {
    open: true, side: 'left', scan: null, file: null, sheetName: null, an: null, st: null,
    excelRows: null, plan: null, acceptPartial: false, acceptErrors: false, ack: false, filter: 'all', showCols: false,
    result: null, postCheck: null, busy: false, msg: null,
  };

  /* ============ الواجهة ============ */
  const host = document.createElement('div');
  host.id = 'rasd-host';
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483000;top:0;left:0;width:0;height:0;';
  const shadow = host.attachShadow({ mode: 'open' });
  const css = document.createElement('style');
  css.textContent = RASD_CSS;
  shadow.appendChild(css);
  const app = document.createElement('div');
  app.className = 'rasd';
  app.setAttribute('dir', 'rtl');
  shadow.appendChild(app);
  document.documentElement.appendChild(host);

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = v => (v == null ? '—' : C.formatValue(v));
  // عدّ عربي: درجة واحدة، درجتان، 3 درجات، 11 درجة
  const cnt = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : (n % 100 >= 3 && n % 100 <= 10) ? n + ' ' + few : n + ' ' + many;
  const grades = n => cnt(n, 'درجة واحدة', 'درجتين', 'درجات', 'درجة');

  const LOGO = '<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="2" y="2" width="36" height="36" rx="11" fill="currentColor" opacity=".14"/><path d="M11 27.5l6-6 4 4 8.5-9.5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="29.5" cy="16" r="2.6" fill="#e8b23a"/></svg>';

  const forced = r => state.acceptErrors && C.forceable(r) && (!r.needsConfirm || state.acceptPartial);
  function statusPill(r) {
    if (forced(r)) return '<span class="pill warn">معتمدة</span>';
    const m = { ok: ['جاهز', 'ok'], warn: ['جاهز بملاحظة', 'warn'], confirm: ['يحتاج تأكيد', 'confirm'], same: ['مُدخلة مسبقاً', 'same'], error: ['خطأ', 'err'], empty: ['فارغ في الملف', 'empty'] }[r.status];
    return '<span class="pill ' + m[1] + '">' + m[0] + '</span>';
  }

  function render() {
    const s = state.scan;
    if (!state.open) {
      app.className = 'rasd side-' + state.side;
      app.innerHTML = '<button class="launcher" data-act="open" title="رَصْد — إدخال الدرجات">' + LOGO + '<span>رَصْد</span></button>';
      return;
    }
    app.className = 'rasd side-' + state.side;
    let h = '<section class="panel">';
    h += '<header class="top"><div class="brand">' + LOGO + '<div><h1>رَصْد</h1><p>إدخال درجات ' + esc(s && s.context.exam || 'التقويم المستمر') + '</p></div></div>' +
      '<div class="tools"><button class="icon" data-act="side" title="نقل اللوحة للجهة الأخرى">⇄</button><button class="icon" data-act="close" title="تصغير">—</button></div></header>';
    h += '<div class="body">';

    // ---- الصفحة
    if (s) {
      h += '<div class="card ctx"><div class="ctx-grid">' +
        chip('المادة', s.context.subject) + chip('الاختبار', s.context.exam) +
        chip('الصف', s.context.grade + (s.context.cls ? ' / ' + s.context.cls : '')) +
        chip('الطلاب', s.students.length) + chip('العظمى', s.max == null ? 'مختلفة' : s.max) + '</div>';
      if (s.students.length && s.max == null) h += note('err', 'الدرجة العظمى غير موحّدة أو غير مقروءة في الصفحة، راجع الجدول.');
      if (!s.students.length) h += note('warn', 'لا يوجد جدول درجات ظاهر. اختر الصف والمادة والاختبار ثم اضغط «عرض» في البوابة.');
      if (s.problems.length) h += note('err', 'تعذّرت قراءة ' + s.problems.length + ' خانة في الصفحة، لن يتم الإدخال فيها.');
      if (s.examMismatch) h += note('warn', 'الاختبار المختار «' + esc(s.context.exam) + '» يختلف عن الجدول الظاهر «' + esc(s.gridLabels.join('، ')) + '». اضغط «عرض» أولاً.');
      if (s.pages > 1) h += note('err', 'الطلاب موزّعون على ' + cnt(s.pages, 'صفحة واحدة', 'صفحتين', 'صفحات', 'صفحة') + '. غيّر «عرض» أسفل الجدول إلى 50 حتى يظهر الجميع في صفحة واحدة.');
      if (s.noGrace) h += note('warn', 'البوابة تقول: لا توجد فترة سماحية لإدخال الدرجات حالياً، فقد لا يُسمح بالحفظ.');
      h += '<button class="link" data-act="rescan">↻ إعادة قراءة الصفحة</button></div>';
    }

    // ---- بعد الحفظ
    if (state.postCheck) h += postCheckCard(state.postCheck);

    // ---- الملف
    h += '<div class="card"><div class="card-h"><span class="step">١</span><h2>ملف الدرجات</h2></div>';
    if (!state.file) {
      h += '<label class="drop" data-drop><input type="file" accept=".xlsx,.xls,.xlsm,.csv" data-file hidden>' +
        '<span class="drop-ic">⬆</span><b>اسحب ملف الإكسل هنا</b><small>أو اضغط لاختيار الملف (xlsx, xls, csv)</small></label>';
    } else {
      h += '<div class="file"><span class="file-ic">XLS</span><div class="file-n"><b>' + esc(state.file.name) + '</b><small>' + cnt(state.file.sheetNames.length, 'ورقة واحدة', 'ورقتان', 'أوراق', 'ورقة') + (state.autoSheet ? ' · ' + esc(state.autoSheet) : '') + '</small></div>' +
        '<button class="link" data-act="clearfile">إزالة</button></div>';
      if (state.file.sheetNames.length > 1) {
        h += '<label class="row-f"><span>الورقة</span><select data-sheet>' + state.file.sheetNames.map(n => '<option' + (n === state.sheetName ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></label>';
      }
      if (state.file.formulaWarn) h += note('err', 'الورقة فيها معادلات بدون قيم محفوظة. افتح الملف في إكسل واحفظه ثم ارفعه من جديد.');
      h += modeBox();
    }
    h += '</div>';

    // ---- المراجعة
    if (state.plan && s) h += reviewCard();

    h += '</div>';
    h += actionBar();
    h += '<footer class="credit">إعداد: <b>محمد الريسي</b></footer>';
    h += '</section>';
    app.innerHTML = h;
  }

  function chip(k, v) { return '<div class="kv"><span>' + esc(k) + '</span><b>' + esc(v == null || v === '' ? '—' : v) + '</b></div>'; }
  function note(kind, text) { return '<div class="note ' + kind + '">' + text + '</div>'; }

  function modeBox() {
    const an = state.an, st = state.st;
    if (!an) return '';
    if (!an.studentRows.length) return note('err', 'لم أجد أسماء طلاب في هذه الورقة.');
    const L = c => esc(an.labels[c]);
    let h = '<div class="mode">';
    if (st.totalCol >= 0) {
      h += '<div class="mode-h"><span class="badge sum">الدرجات مجموعة</span>تُدخل من عمود «' + L(st.totalCol) + '» مباشرة</div>';
      if (st.crossCheck && st.components.length) h += '<p class="mode-s">✓ وسيتم التأكد أن كل مجموع = ' + st.components.map(L).join(' + ') + '</p>';
    } else {
      const maxes = st.components.map(c => an.colMax(c));
      const known = maxes.every(x => x != null);
      const tot = known ? C.r2(maxes.reduce((a, b) => a + b, 0)) : null;
      h += '<div class="mode-h"><span class="badge add">غير مجموعة</span>سيتم جمع ' + st.components.length + ' أعمدة</div>';
      h += '<div class="parts">' + st.components.map(c => '<span>' + L(c) + (an.colMax(c) != null ? ' <i>' + an.colMax(c) + '</i>' : '') + '</span>').join('<em>+</em>') + '</div>';
      const pm = state.scan && state.scan.max;
      if (tot != null && pm != null && tot !== pm) h += note('warn', 'مجموع الدرجات العظمى للأعمدة = ' + tot + ' وليس ' + pm + '. تأكد من الأعمدة المختارة.');
    }
    if (an.subParts && an.subParts.length) {
      h += '<p class="mode-i">استُبعدت أعمدة تفصيلية حتى لا تُحسب مرتين: ' +
        an.subParts.map(s => s.parts.map(L).join(' + ') + ' = ' + L(s.of)).join('، ') + '</p>';
    }
    h += '<button class="link" data-act="cols">' + (state.showCols ? 'إخفاء إعدادات الأعمدة ▲' : 'تعديل الأعمدة ▼') + '</button>';
    if (state.showCols) h += colsEditor();
    h += '</div>';
    return h;
  }

  function colsEditor() {
    const an = state.an, st = state.st;
    const opts = (sel, none) => '<option value="-1"' + (sel < 0 ? ' selected' : '') + '>' + none + '</option>' +
      an.labels.map((l, c) => '<option value="' + c + '"' + (c === sel ? ' selected' : '') + '>' + esc(l) + '</option>').join('');
    let h = '<div class="cols">';
    h += '<label class="row-f"><span>عمود الاسم</span><select data-set="nameCol">' + opts(st.nameCol, '— لا يوجد —') + '</select></label>';
    h += '<label class="row-f"><span>عمود الرقم</span><select data-set="numberCol">' + opts(st.numberCol, '— لا يوجد —') + '</select></label>';
    h += '<label class="row-f"><span>عمود المجموع</span><select data-set="totalCol">' + opts(st.totalCol, '— لا يوجد، اجمع الأعمدة —') + '</select></label>';
    const cands = [...new Set(an.scoreCols.concat(st.components))].filter(c => c !== st.totalCol && c !== st.nameCol && c !== st.numberCol).sort((a, b) => a - b);
    h += '<div class="checks"><span>' + (st.totalCol >= 0 ? 'أعمدة للتحقق من المجموع' : 'الأعمدة التي تُجمع') + '</span>' +
      an.labels.map((l, c) => c).filter(c => cands.includes(c) || an.scoreCols.includes(c)).map(c =>
        '<label class="ck"><input type="checkbox" data-comp="' + c + '"' + (st.components.includes(c) ? ' checked' : '') + '>' + esc(an.labels[c]) +
        (an.colMax(c) != null ? ' <i>(' + an.colMax(c) + ')</i>' : '') + '</label>').join('') + '</div>';
    if (st.totalCol >= 0) h += '<label class="ck"><input type="checkbox" data-set-bool="crossCheck"' + (st.crossCheck ? ' checked' : '') + '>تحقق أن المجموع = مجموع الأعمدة المختارة</label>';
    h += '<label class="row-f"><span>الكسور العشرية</span><select data-set="decimals">' +
      [['block', 'امنعها (أوقف الطالب)'], ['round', 'قرّب لأقرب عدد صحيح'], ['keep', 'أدخلها كما هي']].map(o => '<option value="' + o[0] + '"' + (st.decimals === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>';
    if (st.totalCol < 0) h += '<label class="ck"><input type="checkbox" data-set-bool="emptyAsZero"' + (st.emptyAsZero ? ' checked' : '') + '>اعتبر الخانة الفارغة صفراً</label>';
    h += '</div>';
    return h;
  }

  function reviewCard() {
    const p = state.plan, c = p.counts;
    let h = '<div class="card"><div class="card-h"><span class="step">٢</span><h2>المراجعة</h2></div>';
    h += '<div class="stats">' +
      stat('ok', c.ok + c.warn, 'جاهز') + stat('same', c.same, 'مُدخل مسبقاً') +
      stat('err', c.error, 'أخطاء') + stat('empty', c.empty, 'فارغ') + stat('miss', c.missing, 'ليس في الملف') + '</div>';
    if (p.numberIgnored && state.st.numberCol >= 0) h += '<p class="mode-i">عمود «' + esc(state.an.labels[state.st.numberCol]) + '» لا يطابق أرقام الطلاب في البوابة، فتمت المطابقة بالاسم الكامل.</p>';
    const near = p.rows.filter(r => r.status === 'confirm' || (r.needsConfirm && C.forceable(r))).length;
    if (near) h += '<label class="ck confirm-ck"><input type="checkbox" data-accept-partial' + (state.acceptPartial ? ' checked' : '') + '>راجعت الأسماء القريبة (' + near + ') وأعتمدها. تجدها في «تحتاج انتباه»</label>';
    const issues = p.rows.filter(r => r.status !== 'ok' && r.status !== 'same').length + p.missing.length;
    h += '<div class="tabs"><button class="' + (state.filter === 'all' ? 'on' : '') + '" data-filter="all">الكل (' + p.rows.length + ')</button>' +
      '<button class="' + (state.filter === 'issues' ? 'on' : '') + '" data-filter="issues">تحتاج انتباه (' + issues + ')</button></div>';
    h += '<ol class="list">';
    for (const r of p.rows) {
      if (state.filter === 'issues' && (r.status === 'ok' || r.status === 'same')) continue;
      const nm = r.student ? r.student.name : (r.name || r.rawNumber || '—');
      h += '<li class="it st-' + r.status + '"' + (r.input ? ' data-goto="' + esc(r.input.key) + '"' : '') + '>' +
        '<div class="it-m"><b>' + esc(nm) + '</b><small>صف ' + r.sheetRow + (r.student ? ' · ' + esc(r.student.number) : '') +
        (r.student && r.name && C.normName(r.name) !== C.normName(r.student.name) ? ' · في الملف: ' + esc(r.name) : '') + '</small>' +
        (r.issues.length ? '<ul class="iss">' + r.issues.map(i => '<li class="' + i.level + '">' + esc(i.msg) + '</li>').join('') + '</ul>' : '') +
        (r.replace ? '<div class="rep">سيُستبدل ' + fmt(r.replace.from) + ' ← ' + fmt(r.replace.to) + '</div>' : '') +
        '</div><div class="it-v"><span class="val">' + fmt(r.value) + '</span>' + statusPill(r) + '</div></li>';
    }
    for (const s of p.missing) {
      h += '<li class="it st-miss" data-goto="' + esc(s.inputs[0] ? s.inputs[0].key : '') + '"><div class="it-m"><b>' + esc(s.name) + '</b><small>' + esc(s.number) +
        '</small><ul class="iss"><li class="warn">موجود في البوابة وغير موجود في الملف، لن تتغير درجته</li></ul></div><div class="it-v"><span class="val">' + fmt(C.parseScore(s.inputs[0] && s.inputs[0].current).value) + '</span><span class="pill miss">ليس في الملف</span></div></li>';
    }
    h += '</ol></div>';
    return h;
  }
  function stat(k, n, t) { return '<div class="st ' + k + (n ? '' : ' zero') + '"><b>' + n + '</b><span>' + t + '</span></div>'; }

  function blockers() {
    const p = state.plan; if (!p) return [];
    const b = [];
    const left = p.rows.filter(r => r.status === 'error' && !forced(r)).length;
    if (left) b.push(left + ' طالب فيه خطأ لن يُدخل');
    if (p.counts.confirm && !state.acceptPartial) b.push(p.counts.confirm + ' اسم قريب غير معتمد لن يُدخل');
    if (p.counts.missing) b.push(p.counts.missing + ' طالب في البوابة ليس في الملف');
    if (p.counts.empty) b.push(p.counts.empty + ' طالب درجته فارغة في الملف');
    return b;
  }

  function actionBar() {
    const s = state.scan;
    if (state.result) return resultBar();
    if (!state.plan || !s) return '';
    const list = C.fillable(state.plan, state.acceptPartial, state.acceptErrors);
    const bl = blockers();
    const hardStop = s.loading || s.pages > 1 || s.problems.length > 0 || s.examMismatch;
    const needAck = bl.length > 0;
    const can = list.length > 0 && !hardStop && (!needAck || state.ack) && !state.busy;
    let h = '<div class="actions">';
    const lost = state.plan.rows.filter(r => r.notFound).length;
    if (s.loading) h += note('warn', 'صفحة البوابة ما زالت تُحمَّل. قرأتُ ' + cnt(s.students.length, 'طالباً واحداً', 'طالبين', 'طلاب', 'طالباً') + ' حتى الآن، وستتحدث القائمة تلقائياً.');
    else if (s.pages > 1) h += note('err', 'الطلاب موزّعون على ' + cnt(s.pages, 'صفحة واحدة', 'صفحتين', 'صفحات', 'صفحة') + '. غيّر «عرض» أسفل جدول البوابة إلى 50 حتى يظهر الجميع.');
    else if (lost) h += note('warn', 'في صفحة البوابة الآن ' + cnt(s.students.length, 'طالب واحد', 'طالبان', 'طلاب', 'طالباً') + '، وفي ملفك ' + state.plan.rows.length + '. إن كان الباقون في صفحة أخرى من الجدول فاعرضهم معاً. <button class="link" data-act="rescan">↻ إعادة قراءة الصفحة</button>');
    const canForce = state.plan.rows.filter(C.forceable).length;
    if (canForce && !hardStop) {
      h += '<label class="ack force"><input type="checkbox" data-accept-errors' + (state.acceptErrors ? ' checked' : '') + '><span>أعتمد الدرجات التي عليها أخطاء (' + canForce + ') وأريد إدخالها كما هي في الملف.</span></label>';
    }
    if (needAck && list.length && !hardStop) {
      h += '<label class="ack"><input type="checkbox" data-ack' + (state.ack ? ' checked' : '') + '><span>انتبه: ' + bl.join('، ') + '. أريد إدخال ' + (state.acceptErrors ? 'بقية الدرجات' : 'الدرجات الصحيحة') + ' فقط.</span></label>';
    }
    h += '<button class="primary" data-act="fill"' + (can ? '' : ' disabled') + '>' +
      (list.length ? 'إدخال ' + grades(list.length) : (state.plan.counts.same ? 'كل الدرجات مُدخلة مسبقاً' : 'لا توجد درجات جاهزة')) + '</button>';
    h += '<p class="hint">الأداة تكتب الدرجات وتتحقق منها خانة خانة، والحفظ يكون منك بزر «حفظ» في البوابة.</p></div>';
    return h;
  }

  function resultBar() {
    const r = state.result;
    let h = '<div class="actions result">';
    if (r.aborted) {
      h += '<div class="res bad"><b>لم يتم إدخال أي درجة</b><p>' + esc(r.aborted) + '</p></div>';
      h += '<button class="primary" data-act="dismiss">رجوع للمراجعة</button>';
    } else if (!r.bad.length) {
      h += '<div class="res good"><span class="big">✓</span><div><b>تم إدخال ' + grades(r.okCount) + ' وتمت مطابقتها خانة خانة</b>' +
        '<p>الخطوة الأخيرة: راجع ثم اضغط <b>«حفظ»</b> أسفل جدول البوابة.</p></div></div>';
      if (r.zeros.length) h += note('warn', r.zeros.length + ' طالب درجته صفر (' + esc(r.zeros.slice(0, 4).join('، ')) + (r.zeros.length > 4 ? '…' : '') + '). البوابة قد تطلب اختيار «سبب الصفر» لهم.');
      h += '<div class="row-b"><button class="ghost" data-act="recheck">تحقق مرة ثانية</button><button class="ghost" data-act="undo">تراجع عن الإدخال</button></div>';
    } else {
      h += '<div class="res bad"><b>' + r.bad.length + ' خانة لم تطابق</b><ul>' + r.bad.map(b => '<li>' + esc(b.name) + ': المتوقع ' + fmt(b.expected) + '، الموجود "' + esc(b.got) + '"</li>').join('') + '</ul><p>لا تضغط حفظ قبل تصحيحها.</p></div>';
      h += '<div class="row-b"><button class="ghost" data-act="recheck">تحقق مرة ثانية</button><button class="ghost" data-act="undo">تراجع عن الإدخال</button></div>';
    }
    h += '</div>';
    return h;
  }

  function postCheckCard(pc) {
    if (pc.bad.length === 0) {
      return '<div class="card post good"><b>✓ الدرجات في الصفحة مطابقة لآخر إدخال (' + pc.okCount + '/' + pc.total + ')</b><p>إذا ضغطت «حفظ» فقد حُفظت بشكل صحيح.</p><button class="link" data-act="hidepost">إخفاء</button></div>';
    }
    return '<div class="card post bad"><b>' + pc.bad.length + ' من ' + pc.total + ' درجة غير موجودة في الصفحة</b><p>غالباً لم يتم الحفظ بعد الإدخال السابق، أو تمت إعادة تحميل الجدول. يمكنك الإدخال من جديد.</p><button class="link" data-act="hidepost">إخفاء</button></div>';
  }

  /* ============ المنطق ============ */
  function rebuild() {
    state.result = null; state.ack = false; state.acceptErrors = false;
    if (!state.file || !state.sheetName) { state.an = state.st = state.excelRows = state.plan = null; return; }
    const sh = state.file.sheets[state.sheetName];
    state.an = C.analyze(sh.aoa, { portalMax: state.scan && state.scan.max });
    // إعدادات الأعمدة المحفوظة تخص نسخة الأداة والدرجة العظمى التي حُفظت معها فقط
    const stKey = VER + '|' + (state.scan && state.scan.max);
    if (!state.st || state.st.key !== stKey) state.st = Object.assign(C.defaultSettings(state.an), { key: stKey });
    recompute();
  }
  function recompute() {
    state.result = null; state.ack = false; state.acceptErrors = false;
    const sh = state.file.sheets[state.sheetName];
    state.excelRows = C.compute(sh.aoa, state.an, state.st, sh.offset || 0);
    state.plan = state.scan ? C.plan(state.excelRows, state.scan) : null;
    state.file.formulaWarn = !!sh.formulaWarn;
  }

  function pickBestSheet() {
    let best = null, bestN = -1;
    for (const n of state.file.sheetNames) {
      const sh = state.file.sheets[n];
      const an = C.analyze(sh.aoa, { portalMax: state.scan && state.scan.max });
      if (!an.studentRows.length) continue;
      const rows = C.compute(sh.aoa, an, C.defaultSettings(an), sh.offset || 0);
      const p = state.scan ? C.plan(rows, state.scan) : null;
      const n2 = p ? p.rows.filter(r => r.student).length : an.studentRows.length;
      if (n2 > bestN) { best = n; bestN = n2; }
    }
    return best || state.file.sheetNames[0];
  }

  async function loadFile(f) {
    try {
      state.busy = true; state.msg = null;
      const buf = await f.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellDates: true, cellFormula: true });
      const sheets = {};
      for (const n of wb.SheetNames) {
        const ws = wb.Sheets[n];
        if (!ws || !ws['!ref']) { sheets[n] = { aoa: [], offset: 0 }; continue; }
        const rng = XLSX.utils.decode_range(ws['!ref']);
        let formulaWarn = false;
        for (const k in ws) if (k[0] !== '!' && ws[k] && ws[k].f && ws[k].v === undefined) { formulaWarn = true; break; }
        const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true })
          .map(r => r.map(c => (c instanceof Date ? 'تاريخ ' + c.toISOString().slice(0, 10) : c)));
        // ابدأ دائماً من العمود A حتى تتطابق أرقام الأعمدة
        const aoaFull = rng.s.c > 0 ? aoa.map(r => new Array(rng.s.c).fill(null).concat(r)) : aoa;
        sheets[n] = { aoa: aoaFull, offset: rng.s.r, formulaWarn };
      }
      state.file = { name: f.name, sheetNames: wb.SheetNames.slice(), sheets, savedAt: Date.now() };
      state.st = null;
      state.sheetName = pickBestSheet();
      state.autoSheet = state.file.sheetNames.length > 1 ? 'تم اختيار «' + state.sheetName + '» تلقائياً' : '';
      rebuild();
      await persistFile();
    } catch (e) {
      state.file = null;
      alertMsg('تعذّر قراءة الملف: ' + (e && e.message ? e.message : e));
    } finally { state.busy = false; render(); }
  }
  function alertMsg(m) { state.msg = m; render(); const d = shadow.querySelector('.body'); if (d) d.insertAdjacentHTML('afterbegin', note('err', esc(m))); }

  async function persistFile() {
    if (!state.file) return store.del(K_FILE);
    await store.set({ [K_FILE]: { file: state.file, sheetName: state.sheetName, st: state.st, autoSheet: state.autoSheet } });
  }

  function doFillClick() {
    const s = state.scan;
    const list = C.fillable(state.plan, state.acceptPartial, state.acceptErrors);
    const entries = list.map(r => ({ key: r.input.key, number: r.student.number, name: r.student.name, value: r.value }));
    state.busy = true;
    const res = doFill(entries, s.fingerprint);
    state.busy = false;
    state.result = res;
    state.lastEntries = entries;
    if (!res.aborted) {
      store.set({ [K_FILL]: { fingerprint: s.fingerprint, entries, prev: res.prev, at: Date.now() } });
      state.scan = scanPage();
    }
    render();
  }

  /* ============ الأحداث ============ */
  app.addEventListener('click', e => {
    const t = e.target.closest('[data-act],[data-filter],[data-goto]');
    if (!t) return;
    if (t.dataset.filter) { state.filter = t.dataset.filter; return render(); }
    if (t.dataset.goto !== undefined && !t.dataset.act) {
      const el = t.dataset.goto && document.getElementById(t.dataset.goto);
      if (el) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        el.animate([{ boxShadow: '0 0 0 0 rgba(232,178,58,.9)' }, { boxShadow: '0 0 0 10px rgba(232,178,58,0)' }], { duration: 900, iterations: 2 });
      }
      return;
    }
    const a = t.dataset.act;
    if (a === 'open') { state.open = true; store.set({ [K_UI]: { open: true, side: state.side } }); return render(); }
    if (a === 'close') { state.open = false; store.set({ [K_UI]: { open: false, side: state.side } }); return render(); }
    if (a === 'side') { state.side = state.side === 'left' ? 'right' : 'left'; store.set({ [K_UI]: { open: true, side: state.side } }); return render(); }
    if (a === 'rescan') { clearMarks(); state.scan = scanPage(); if (state.file) rebuild(); return render(); }
    if (a === 'clearfile') { state.file = null; state.st = null; state.plan = null; state.result = null; clearMarks(); store.del(K_FILE); return render(); }
    if (a === 'cols') { state.showCols = !state.showCols; return render(); }
    if (a === 'fill') return doFillClick();
    if (a === 'dismiss') { state.result = null; return render(); }
    if (a === 'recheck') { const r = verify(state.lastEntries || []); state.result = Object.assign({}, state.result, r); return render(); }
    if (a === 'undo') {
      if (state.result && state.result.prev) undo(state.result.prev);
      store.del(K_FILL);
      state.result = null; state.scan = scanPage(); recompute(); return render();
    }
    if (a === 'hidepost') { state.postCheck = null; store.del(K_FILL); return render(); }
  });

  app.addEventListener('change', e => {
    const t = e.target;
    if (t.matches('[data-file]') && t.files[0]) return loadFile(t.files[0]);
    if (t.matches('[data-sheet]')) { state.sheetName = t.value; state.st = null; state.autoSheet = ''; rebuild(); persistFile(); return render(); }
    if (t.matches('[data-set]')) {
      const k = t.dataset.set;
      state.st[k] = k === 'decimals' ? t.value : parseInt(t.value, 10);
      if (k === 'totalCol') {
        const tc = state.st.totalCol;
        state.st.components = state.st.components.filter(c => c !== tc);
        if (tc < 0 && !state.st.components.length) state.st.components = state.an.scoreCols.slice();
        if (tc >= 0) state.st.crossCheck = state.st.components.length > 0;
      }
      recompute(); persistFile(); return render();
    }
    if (t.matches('[data-set-bool]')) { state.st[t.dataset.setBool] = t.checked; recompute(); persistFile(); return render(); }
    if (t.matches('[data-comp]')) {
      const c = parseInt(t.dataset.comp, 10);
      const set = new Set(state.st.components);
      t.checked ? set.add(c) : set.delete(c);
      state.st.components = [...set].sort((a, b) => a - b);
      if (state.st.totalCol >= 0) state.st.crossCheck = state.st.components.length > 0;
      recompute(); persistFile(); return render();
    }
    if (t.matches('[data-accept-partial]')) { state.acceptPartial = t.checked; state.ack = false; return render(); }
    if (t.matches('[data-accept-errors]')) { state.acceptErrors = t.checked; state.ack = false; return render(); }
    if (t.matches('[data-ack]')) { state.ack = t.checked; return render(); }
  });

  // سحب وإفلات
  app.addEventListener('dragover', e => { const d = e.target.closest('[data-drop]'); if (d) { e.preventDefault(); d.classList.add('over'); } });
  app.addEventListener('dragleave', e => { const d = e.target.closest('[data-drop]'); if (d) d.classList.remove('over'); });
  app.addEventListener('drop', e => {
    const d = e.target.closest('[data-drop]'); if (!d) return;
    e.preventDefault();
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) loadFile(f);
  });

  /* ============ متابعة الصفحة ============
     الجدول قد يكتمل بعد فتح اللوحة (اتصال بطيء) أو يتبدّل بلا إعادة تحميل، فنعيد القراءة كلما تغيّر الطلاب */
  const pageKey = s => [s.fingerprint, s.pages, s.loading, s.problems.length, s.max, s.examMismatch].join('#');
  function refreshScan() {
    if (state.busy || !state.scan) return;
    const s = scanPage();
    if (pageKey(s) === pageKey(state.scan)) return;
    const sameStudents = s.fingerprint === state.scan.fingerprint;
    state.scan = s;
    if (state.file && !(sameStudents && state.result)) {
      if (state.autoSheet) {
        const best = pickBestSheet();
        if (best !== state.sheetName) { state.sheetName = best; state.st = null; state.autoSheet = 'تم اختيار «' + best + '» تلقائياً'; }
      }
      rebuild();
    }
    const top = (shadow.querySelector('.body') || {}).scrollTop;
    render();
    const body = shadow.querySelector('.body');
    if (body && top) body.scrollTop = top;
  }
  function watchPage() {
    let t = 0;
    const later = () => { if (!t) t = setTimeout(() => { t = 0; refreshScan(); }, 400); };
    new MutationObserver(later).observe(document.body || document.documentElement, { childList: true, subtree: true });
    document.addEventListener('readystatechange', later);
    window.addEventListener('load', later);
    later();
  }

  /* ============ البداية ============ */
  (async () => {
    state.scan = scanPage();
    const saved = await store.get([K_FILE, K_FILL, K_UI]);
    if (saved[K_UI]) { state.open = saved[K_UI].open !== false; state.side = saved[K_UI].side || 'left'; }
    const sf = saved[K_FILE];
    if (sf && sf.file && Date.now() - (sf.file.savedAt || 0) < TTL) {
      state.file = sf.file; state.sheetName = sf.sheetName; state.st = sf.st; state.autoSheet = sf.autoSheet || '';
      try { rebuild(); } catch (e) { state.file = null; }
    } else if (sf) store.del(K_FILE);
    const lf = saved[K_FILL];
    if (lf && Date.now() - lf.at < TTL && lf.fingerprint === state.scan.fingerprint) {
      state.postCheck = verify(lf.entries);
      state.lastEntries = lf.entries;
    }
    watchPage();
    render();
  })();
  window.RasdOpen = () => { state.open = true; store.set({ [K_UI]: { open: true, side: state.side } }); render(); };
})();

  // الجوال: صفحة البوابة تُعرض مصغّرة (تصميم كمبيوتر)، فنكبّر اللوحة ونملأ بها عرض الشاشة
  (function () {
    const fix = () => {
      const h = document.getElementById('rasd-host'); const sr = h && h.shadowRoot; if (!sr) return;
      const vv = window.visualViewport;
      const sw = Math.min(screen.width, screen.height);
      const phone = sw < 700 && 'ontouchstart' in window;
      let st = sr.getElementById('rasd-zoom');
      if (!st) { st = document.createElement('style'); st.id = 'rasd-zoom'; sr.appendChild(st); }
      if (!phone || !vv) { st.textContent = ''; return; }
      const z = Math.max(1, Math.min(4, vv.width / sw));          // كم مرة الصفحة مصغّرة
      const m = 6 * z;
      // zoom بدل transform: المتصفح يرسم الخط بحجمه الحقيقي فيبقى حاداً (transform يمطّ صورة صغيرة فتتضبب)
      const px = v => (v / z) + 'px!important';
      const css = (dx, dy, lx, ly) =>
        '.panel{animation:none!important;transform:none!important;zoom:' + z + ';right:auto!important;bottom:auto!important;' +
        'left:' + px(vv.offsetLeft + m + dx) + ';top:' + px(vv.offsetTop + m + dy) + ';' +
        'width:' + px(vv.width - 2 * m) + ';max-width:none!important;height:' + px(vv.height - 2 * m) + '}' +
        '.launcher{transform:none!important;zoom:' + z + ';right:auto!important;bottom:auto!important;' +
        'left:' + px(vv.offsetLeft + 12 * z + lx) + ';top:' + px(vv.offsetTop + vv.height - 70 * z + ly) + '}';
      st.textContent = css(0, 0, 0, 0);
      // صفحات اليمين لليسار تزيح العناصر الثابتة؛ نقيس ونصحح
      const p = sr.querySelector('.panel'), l = sr.querySelector('.launcher');
      const pr = p && p.getBoundingClientRect(), lr = l && l.getBoundingClientRect();
      const dx = pr ? (vv.offsetLeft + m) - pr.left : 0, dy = pr ? (vv.offsetTop + m) - pr.top : 0;
      const lx = lr ? (vv.offsetLeft + 12 * z) - lr.left : 0;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1 || Math.abs(lx) > 1) st.textContent = css(dx, dy, lx, 0);
    };
    let pend = 0;
    new MutationObserver(recs => {
      if (recs.every(r => { const t = r.target; return t.id === 'rasd-zoom' || (t.parentNode && t.parentNode.id === 'rasd-zoom'); })) return;
      if (!pend) pend = setTimeout(() => { pend = 0; fix(); }, 30);
    }).observe(document.getElementById('rasd-host').shadowRoot, { childList: true, subtree: true });
    fix(); setTimeout(fix, 300);
    if (window.visualViewport) { visualViewport.addEventListener('resize', fix); visualViewport.addEventListener('scroll', fix); }
    addEventListener('resize', fix);
  })();
})();
