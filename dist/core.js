// 食譜份量換算：核心邏輯（純函式，瀏覽器與 Node 測試共用）。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RecipeScale = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- 單位表 ----------
  // cls: mass（公克）/ vol（毫升）/ count（個數）/ temp / time；base: 換成公克或毫升的係數
  const UNITS = {
    g: { cls: 'mass', base: 1, zh: 'g', en: 'g', labels: ['公克', '克', 'g', 'gram', 'grams'] },
    kg: { cls: 'mass', base: 1000, zh: 'kg', en: 'kg', labels: ['公斤', 'kg'] },
    jin: { cls: 'mass', base: 600, zh: '台斤', en: '台斤', labels: ['台斤', '斤'] },
    liang: { cls: 'mass', base: 37.5, zh: '兩', en: '兩', labels: ['台兩', '兩'] },
    qian: { cls: 'mass', base: 3.75, zh: '錢', en: '錢', labels: ['錢'] },
    oz: { cls: 'mass', base: 28.3495, zh: 'oz', en: 'oz', labels: ['盎司', 'oz', 'ounce', 'ounces'] },
    lb: { cls: 'mass', base: 453.592, zh: 'lb', en: 'lb', labels: ['磅', 'lbs', 'lb', 'pound', 'pounds'] },
    ml: { cls: 'vol', base: 1, zh: 'ml', en: 'ml', labels: ['毫升', 'ml', 'cc', 'c.c.'] },
    l: { cls: 'vol', base: 1000, zh: 'L', en: 'L', labels: ['公升', '升', 'l', 'liter', 'liters', 'litre', 'litres'] },
    cup: { cls: 'vol', base: 240, zh: '杯', en: 'cup', labels: ['杯', 'cups', 'cup'] },
    tbsp: { cls: 'vol', base: 15, zh: '大匙', en: 'tbsp', labels: ['大湯匙', '大匙', '湯匙', 'tablespoons', 'tablespoon', 'tbsp', 'tbs'] },
    tsp: { cls: 'vol', base: 5, zh: '小匙', en: 'tsp', labels: ['小茶匙', '小匙', '茶匙', 'teaspoons', 'teaspoon', 'tsp'] },
    c: { cls: 'temp', zh: '°C', en: '°C', labels: ['°C', '℃', '度C', '度c', '度'] },
    f: { cls: 'temp', zh: '°F', en: '°F', labels: ['°F', '℉', 'F度'] },
    time: { cls: 'time', zh: '', en: '', labels: ['小時', '分鐘', '秒鐘', '分', '秒', 'minutes', 'minute', 'mins', 'min', 'hours', 'hour', 'hrs', 'hr', 'seconds', 'second', 'secs', 'sec'] },
    count: { cls: 'count', zh: '', en: '', labels: ['顆', '個', '隻', '片', '條', '瓣', '根', '粒', '包', '塊', '把', '枝', '支', '張', '盒', '罐', '碗', '尾', '朵', '撮', '份', '匙', 'pieces', 'piece', 'pcs', 'pc', 'cloves', 'clove', 'slices', 'slice', 'sticks', 'stick', 'cans', 'can'] },
  };
  const LABEL_TO_KEY = new Map();
  for (const [key, u] of Object.entries(UNITS)) for (const l of u.labels) LABEL_TO_KEY.set(l.toLowerCase(), key);
  const LABELS_SORTED = [...LABEL_TO_KEY.keys()].sort((a, b) => b.length - a.length);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const UNIT_RE = '(?:' + LABELS_SORTED.map(esc).join('|') + ')(?![A-Za-z])';

  const FRAC_CHARS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 };
  const FRAC_CLASS = '[½¼¾⅓⅔⅛⅜⅝⅞]';
  const CN = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const MAX_VALUE = 1e7;

  // ---------- 數字解析 ----------
  function parseCnInt(s) {
    if (!s) return null;
    if (s === '十') return 10;
    let m = s.match(/^([一二兩三四五六七八九])?十([一二三四五六七八九])?$/);
    if (m) return (m[1] ? CN[m[1]] : 1) * 10 + (m[2] ? CN[m[2]] : 0);
    if (/^[零〇一二兩三四五六七八九]$/.test(s)) return CN[s];
    return null;
  }
  // 解析「1」「1.5」「1/2」「1又1/2」「1 1/2」「1½」「½」「半」「三」「十二」「三分之一」「一又二分之一」
  function parseNumber(str) {
    const s = String(str).trim();
    if (!s || s.length > 20) return null;
    let m;
    if (s === '半') return 0.5;
    if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(s)) return parseNumber(s.replace(/,/g, ''));
    if ((m = s.match(/^(\d+)(?:\s*又\s*|\s+and\s+|\s+)(\d+)\s*\/\s*(\d+)$/i))) return frac(+m[2], +m[3], +m[1]);
    if ((m = s.match(/^(\d+)\s*\/\s*(\d+)$/))) return frac(+m[1], +m[2], 0);
    if ((m = s.match(new RegExp('^(\\d+)\\s*(' + FRAC_CLASS + ')$')))) return +m[1] + FRAC_CHARS[m[2]];
    if ((m = s.match(new RegExp('^(' + FRAC_CLASS + ')$')))) return FRAC_CHARS[m[1]];
    if (/^\d*\.?\d+$/.test(s)) { const n = parseFloat(s); return Number.isFinite(n) && n <= MAX_VALUE ? n : null; }
    if ((m = s.match(/^(.+?)又(.+?)分之(.+)$/))) {
      const w = parseCnInt(m[1]); const d = parseCnInt(m[2]); const n = parseCnInt(m[3]);
      return w != null && d && n != null ? w + n / d : null;
    }
    if ((m = s.match(/^(.+?)分之(.+)$/))) {
      const d = parseCnInt(m[1]); const n = parseCnInt(m[2]);
      return d && n != null ? n / d : null;
    }
    if ((m = s.match(/^(.+?)(?:又)?半$/))) { const w = parseCnInt(m[1]); return w != null ? w + 0.5 : null; }
    return parseCnInt(s);
  }
  function frac(n, d, whole) {
    if (!d || d > 64 || n > 1e6) return null;
    return whole + n / d;
  }

  // ---------- 一行食材的解析 ----------
  const CNN = '(?:兩|[零〇一二三四五六七八九十半]+)'; // 「兩」只能單獨當數字，避免吃掉「三兩」的單位
  const NUM_RE = '(?:\\d+(?:\\s*又\\s*|\\s+and\\s+|\\s+)\\d+\\s*/\\s*\\d+|\\d+\\s*/\\s*\\d+|\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d*\\.\\d+\\s*' + FRAC_CLASS + '?|\\d+\\s*' + FRAC_CLASS + '?|' + FRAC_CLASS + '|' + CNN + '(?:又' + CNN + ')?分之' + CNN + '|' + CNN + '又' + CNN + '?|' + CNN + ')';
  const SEP = '(?:\\s*(?:[-~～–—]|到|至)\\s*|\\s*to\\s+)';
  const QTY_RE = new RegExp('(' + NUM_RE + ')(?:' + SEP + '(' + NUM_RE + '))?\\s*(' + UNIT_RE + ')?(\\s*半)?', 'gi');
  const FIXED_RE = /少許|適量|適當|依喜好|隨意|些許|一小撮|一點點|\bpinch\b|\bdash\b|to taste/i;
  const MARK_RE = /^\s*(?:[-*•·●▪◦►▶]|\d+[.)、]\s+)\s*/;

  // 全形數字、英文字母與「／」「．」轉半形（不動 ½ 之類的分數字元）
  function fullToHalf(t) {
    return t.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/／/g, '/').replace(/．/g, '.');
  }
  function parseLine(raw) {
    const line = fullToHalf(String(raw)).replace(/\s+$/g, '');
    const out = { raw: line, kind: 'text', segs: [], heading: false };
    if (!line.trim()) { out.kind = 'blank'; return out; }
    if (line.length > 200) { out.segs = [{ type: 'text', text: line }]; return out; }
    const body = line.replace(MARK_RE, '');
    if (/^\s*[【\[#＃]/.test(body) || /[:：]\s*$/.test(body)) {
      out.heading = true; out.segs = [{ type: 'text', text: body.replace(/^\s*[#＃]+\s*/, '') }]; return out;
    }
    const cands = [];
    QTY_RE.lastIndex = 0;
    let m;
    while ((m = QTY_RE.exec(body))) {
      if (m[0].length === 0) { QTY_RE.lastIndex++; continue; }
      cands.push({ index: m.index, end: m.index + m[0].length, numA: m[1], numB: m[2] || null, unitText: m[3] || null, half: !!m[4], text: m[0] });
    }
    const ok = [];
    for (const c of cands) {
      const lo = parseNumber(c.numA);
      const hi = c.numB ? parseNumber(c.numB) : null;
      if (lo == null || (c.numB && hi == null)) continue;
      if (/^[%％]/.test(body.slice(c.end))) continue;
      // 前後緊鄰數字、逗號、小數點（例如「1,5」）：無法確定的寫法，整段不換算
      if (/[\d.,]/.test(body.charAt(c.index - 1) || '') || /^[.,]\d/.test(body.slice(c.end))) continue;
      if (c.numB && hi < lo) continue;
      const unitKey = c.unitText ? LABEL_TO_KEY.get(c.unitText.toLowerCase()) : null;
      // 「兩」當數字還是單位：「兩顆」→ 2 顆；「2兩」→ 2 兩（由 NUM_RE 先吃掉「兩」再看後面單位，已涵蓋）
      let cc = { ...c, lo, hi, unitKey };
      if (c.half && unitKey) cc = { ...cc, lo: lo + 0.5, hi: hi != null ? hi + 0.5 : null };
      else if (c.half) { // 沒有單位的「半」結尾：不是份量
        continue;
      }
      ok.push(cc);
    }
    // 有單位的優先；沒有單位的阿拉伯數字只在行首或行尾才算（例如「蛋 2」）
    let chosen = ok.filter((c) => c.unitKey);
    if (!chosen.length) {
      const bare = ok.filter((c) => !c.unitKey && /^\d/.test(c.numA) && (c.index <= 0 || body.slice(c.end).trim() === ''));
      chosen = bare.slice(-1);
    }
    // 排除與其他候選重疊者
    const picked = [];
    let last = -1;
    for (const c of chosen.sort((a, b) => a.index - b.index)) { if (c.index >= last) { picked.push(c); last = c.end; } }
    // 中文數字不含單位（如「三層肉」）已在 chosen 之外
    if (picked.length && FIXED_RE.test(body) && picked.every((c) => !c.unitKey)) picked.length = 0; // 「1 pinch salt」不縮放
    if (!picked.length) { out.segs = [{ type: 'text', text: body }]; if (FIXED_RE.test(body)) out.kind = 'fixed'; return out; }
    let pos = 0;
    for (const c of picked) {
      if (c.index > pos) out.segs.push({ type: 'text', text: body.slice(pos, c.index) });
      const key = c.unitKey || 'count';
      const u = UNITS[key];
      out.segs.push({ type: 'qty', lo: c.lo, hi: c.hi, key, cls: u.cls, unitText: c.unitText || '', raw: c.text.trim() });
      pos = c.end;
    }
    if (pos < body.length) out.segs.push({ type: 'text', text: body.slice(pos) });
    out.kind = 'item';
    return out;
  }
  const MAX_LINES = 300;
  function parseRecipe(text, maxLines = MAX_LINES) {
    return String(text).split(/\r?\n/).slice(0, maxLines).map(parseLine);
  }

  // ---------- 取整與顯示 ----------
  const GRID = {
    tsp: [0, 1 / 8, 1 / 4, 1 / 3, 3 / 8, 1 / 2, 2 / 3, 3 / 4, 1],
    tbsp: [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1],
    cup: [0, 1 / 8, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1],
    q: [0, 1 / 4, 1 / 2, 3 / 4, 1],
    half: [0, 1 / 2, 1],
  };
  const FRAC_GLYPH = [[1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾']];
  function snapFraction(x, grid) {
    const whole = Math.floor(x + 1e-9);
    const r = x - whole;
    let best = 0; let bd = Infinity;
    for (const g of grid) { const d = Math.abs(r - g); if (d < bd) { bd = d; best = g; } }
    return whole + best;
  }
  function fmtFraction(v) {
    const whole = Math.floor(v + 1e-9);
    const r = v - whole;
    if (r < 1e-6) return String(whole);
    const hit = FRAC_GLYPH.find(([g]) => Math.abs(g - r) < 1e-6);
    if (!hit) return trimNum(v);
    return (whole ? String(whole) : '') + hit[1];
  }
  function trimNum(v, d = 2) { return String(parseFloat(v.toFixed(d))); }
  function stepRound(x, step) { return Math.round(x / step) * step; }
  function roundMetric(x) { // g / ml
    if (x < 10) return stepRound(x, 0.5);
    if (x < 100) return Math.round(x);
    return stepRound(x, 5);
  }
  const fmtInt = (v) => trimNum(v, 2);

  function toBase(seg, v, opts) {
    const u = UNITS[seg.key];
    if (seg.key === 'cup' && /杯/.test(seg.unitText || '') && !/cup/i.test(seg.unitText || '')) return v * cupMl(opts);
    return v * (u.base || 1);
  }
  function cupMl(opts) { const c = opts && opts.cupMl; return c === 180 ? 180 : 240; }

  // 把「基準值」（公克或毫升）在指定單位下取整並顯示。回傳 { text, value(取整後換回基準值), err }
  function show(key, valueBase, opts, style) {
    const u = UNITS[key];
    const unitBase = key === 'cup' && style !== 'en' ? cupMl(opts) : (u.base || 1);
    const label = style === 'en' ? u.en : u.zh;
    const v = valueBase / unitBase;
    let r; let txt;
    if (key === 'g' || key === 'ml') { r = roundMetric(v); txt = fmtInt(r); }
    else if (key === 'kg' || key === 'l') { r = stepRound(v, 0.05); txt = fmtInt(r); }
    else if (key === 'liang' || key === 'qian') { r = stepRound(v, 0.5); txt = fmtFraction(r); }
    else if (key === 'jin' || key === 'oz' || key === 'lb') { r = snapFraction(v, GRID.q); txt = fmtFraction(r); }
    else if (key === 'tsp' || key === 'tbsp' || key === 'cup') { r = snapFraction(v, GRID[key]); txt = fmtFraction(r); }
    else { r = snapFraction(v, GRID.half); txt = fmtFraction(r); }
    if (r <= 0) return { text: '少許', value: 0, err: 1, tiny: true };
    const sp = ['g', 'kg', 'ml', 'l', 'count'].includes(key) ? '' : (/^[a-z]/i.test(label) ? ' ' : '');
    return { text: txt + sp + label, value: r * unitBase, err: Math.abs(r * unitBase - valueBase) / valueBase };
  }

  // 依模式決定要用哪個單位（回傳單位 key）
  function pickUnit(seg, G, mode, opts) {
    const key = seg.key;
    const cls = seg.cls;
    const en = /^[a-z]/i.test(seg.unitText || '');
    if (cls === 'mass') {
      if (mode === 'metric') return G >= 1000 ? 'kg' : 'g';
      if (mode === 'tw') return G < 37.5 ? 'g' : G < 600 ? 'liang' : 'jin';
      if (key === 'g' || key === 'kg') return G >= 1000 ? 'kg' : 'g';
      if (key === 'jin') return G < 300 ? 'liang' : 'jin';
      if (key === 'liang') return G >= 600 ? 'jin' : 'liang';
      if (key === 'qian') return G >= 37.5 ? 'liang' : 'qian';
      if (key === 'oz' || key === 'lb') return G >= 453.592 ? 'lb' : 'oz';
      return key;
    }
    if (cls === 'vol') {
      const ml = G;
      if (mode === 'metric') return ml >= 1000 ? 'l' : 'ml';
      if (key === 'ml' || key === 'l') return ml >= 1000 ? 'l' : 'ml';
      const cupV = en ? 240 : cupMl(opts);
      if (key === 'tsp') return ml >= 15 ? 'tbsp' : 'tsp';
      if (key === 'tbsp') return ml >= cupV ? 'cup' : ml < 7.5 ? 'tsp' : 'tbsp';
      if (key === 'cup') return ml < 30 ? (ml < 7.5 ? 'tsp' : 'tbsp') : 'cup';
    }
    return key;
  }

  // 其他制度的對照（提示用）：回傳字串或 ''
  function altText(unitKey, valueBase, opts, cls) {
    if (cls === 'mass') {
      if (unitKey === 'g' || unitKey === 'kg' || unitKey === 'oz' || unitKey === 'lb') {
        if (valueBase < 18.75) return '';
        const s = twWeight(valueBase);
        return s ? '約 ' + s : '';
      }
      if (unitKey === 'jin' || unitKey === 'liang' || unitKey === 'qian') return '約 ' + trimNum(valueBase >= 1000 ? valueBase / 1000 : valueBase, valueBase >= 1000 ? 2 : 0) + (valueBase >= 1000 ? ' kg' : ' g');
    }
    if (cls === 'vol' && (unitKey === 'tbsp' || unitKey === 'cup')) {
      return '約 ' + trimNum(valueBase >= 1000 ? valueBase / 1000 : valueBase, valueBase >= 1000 ? 2 : 0) + (valueBase >= 1000 ? ' L' : ' ml');
    }
    return '';
  }
  function twWeight(G) {
    if (G < 37.5) return '';
    if (G < 600) { const r = show('liang', G, null); return r.text; }
    const jin = Math.floor(G / 600 + 1e-9);
    const rest = G - jin * 600;
    const liang = stepRound(rest / 37.5, 0.5);
    if (liang <= 0) return jin + '台斤';
    if (liang >= 16) return (jin + 1) + '台斤';
    return jin + '台斤' + fmtFraction(liang) + '兩';
  }

  // 格式化一個數量片段。回傳 { text, approx, alt }
  function formatQty(seg, factor, opts) {
    opts = opts || {};
    const mode = opts.mode === 'metric' || opts.mode === 'tw' ? opts.mode : 'keep';
    const f = Number.isFinite(factor) && factor > 0 ? factor : 1;
    const cls = seg.cls;
    if (cls === 'time') return { text: seg.raw, approx: false, alt: '', fixed: true };
    if (cls === 'temp') {
      if (seg.key === 'f' && mode !== 'keep') {
        const cs = (v) => Math.round(((v - 32) * 5) / 9 / 5) * 5;
        const t = seg.hi != null ? cs(seg.lo) + '～' + cs(seg.hi) : String(cs(seg.lo));
        return { text: t + '°C', approx: true, alt: seg.raw, fixed: true };
      }
      return { text: seg.raw, approx: false, alt: '', fixed: true };
    }
    const en = /^[a-z]/i.test(seg.unitText || '');
    const style = en ? 'en' : 'zh';
    if (cls === 'count' || seg.key === 'count') {
      const one = (v) => show('count', v, opts, style);
      const a = one(seg.lo * f);
      const label = seg.unitText || '';
      const sp = /^[a-z]/i.test(label) ? ' ' : '';
      const num = (r) => r.tiny ? '少許' : r.text;
      if (seg.hi != null) {
        const b = one(seg.hi * f);
        if (a.tiny && b.tiny) return { text: '少許', approx: false, alt: '' };
        return { text: num(a) + '～' + num(b) + sp + label, approx: a.err > 0.06 || b.err > 0.06, alt: '' };
      }
      return { text: a.tiny ? '少許' : a.text + sp + label, approx: a.err > 0.06, alt: '' };
    }
    const baseLo = toBase(seg, seg.lo, opts) * f;
    const baseHi = seg.hi != null ? toBase(seg, seg.hi, opts) * f : null;
    const ref = baseHi != null ? baseHi : baseLo;
    // 台制的「斤兩」複合顯示（單值）
    let key = pickUnit(seg, ref, mode, opts);
    if (cls === 'mass' && mode === 'tw' && baseHi == null && ref >= 600) {
      const t = twWeight(ref);
      return { text: t, approx: false, alt: '約 ' + show('g', ref, opts, style).text.replace(/^(\d+)g$/, '$1 g') };
    }
    let a = show(key, baseLo, opts, style);
    // 取整後可能剛好跨過進位門檻（999g → 1000g → 1kg），用取整後的值再選一次單位
    if (!a.tiny) { const k2 = pickUnit(seg, baseHi != null ? show(key, baseHi, opts, style).value : a.value, mode, opts); if (k2 !== key) { key = k2; a = show(key, baseLo, opts, style); } }
    if (baseHi != null) {
      const b = show(key, baseHi, opts, style);
      const lab = a.text.replace(/^[\d.½¼¾⅓⅔⅛⅜⅝⅞]+/, '');
      const na = a.tiny ? '少許' : a.text.slice(0, a.text.length - lab.length);
      return { text: na + '～' + b.text, approx: a.err > 0.03 || b.err > 0.03, alt: '' };
    }
    return { text: a.text, approx: a.err > 0.03, alt: a.tiny ? '' : altText(key, ref, opts, cls) };
  }

  // 一行轉成顯示用資料：{ kind, heading, name, amount[], alt, inline[], text }
  function renderLine(parsed, factor, opts) {
    if (parsed.kind === 'blank') return { kind: 'blank' };
    if (parsed.kind !== 'item') return { kind: parsed.kind, heading: parsed.heading, text: parsed.segs.map((s) => s.text).join(''), plain: parsed.raw.trim() };
    const pieces = [];
    let scalable = false; let approx = false; let alt = '';
    for (const s of parsed.segs) {
      if (s.type === 'text') { pieces.push({ type: 'text', text: s.text }); continue; }
      const r = formatQty(s, factor, opts);
      if (!r.fixed) scalable = true;
      if (r.approx) approx = true;
      if (r.alt && !alt) alt = r.alt;
      pieces.push({ type: 'qty', text: r.text, fixed: !!r.fixed, approx: r.approx });
    }
    const qtys = pieces.filter((p) => p.type === 'qty');
    const texts = pieces.filter((p) => p.type === 'text').map((p) => p.text.replace(/^[\s:：、,，\-–—·•]+|[\s:：、,，\-–—·•]+$/g, '')).filter(Boolean);
    const columns = qtys.length === 1 && texts.length <= 1;
    const name = texts.join(' ');
    const plain = columns
      ? (name ? name + ' ' : '') + qtys[0].text
      : pieces.map((p) => p.text).join('');
    return { kind: 'item', scalable, approx, alt, pieces, columns, name, amount: qtys[0] ? qtys[0].text : '', plain: plain.trim() };
  }

  function renderRecipe(parsedLines, factor, opts) {
    return parsedLines.map((p) => renderLine(p, factor, opts));
  }

  // ---------- 倍率 ----------
  function factorFromServings(orig, target) {
    const a = Number(orig); const b = Number(target);
    if (!(a > 0) || !(b > 0)) return 1;
    return clampFactor(b / a);
  }
  function clampFactor(f) {
    if (!Number.isFinite(f) || f <= 0) return 1;
    return Math.min(Math.max(f, 0.01), 1000);
  }
  // 例如「手邊只有雞腿肉 450g」：依該行第一個可縮放數量反推倍率。回傳 null 表示不能用。
  function factorFromAnchor(parsedLine, typed, opts) {
    if (!parsedLine || parsedLine.kind !== 'item') return null;
    const seg = parsedLine.segs.find((s) => s.type === 'qty' && (s.cls === 'mass' || s.cls === 'vol' || s.cls === 'count'));
    if (!seg) return null;
    const typedStr = String(typed).slice(0, 60);
    if (/^\s*[-−–]/.test(typedStr) || /\de\d/i.test(typedStr)) return null;
    const t = parseLine(typedStr);
    const q = t.segs.find((s) => s.type === 'qty');
    if (!q || q.cls !== seg.cls) return null;
    const have = seg.cls === 'count' ? q.lo : toBase(q, q.lo, opts);
    const need = seg.cls === 'count' ? seg.lo : toBase(seg, seg.lo, opts);
    if (!(have > 0) || !(need > 0)) return null;
    return clampFactor(have / need);
  }

  // ---------- 快速換算 ----------
  const QUICK = {
    mass: ['g', 'kg', 'jin', 'liang', 'qian', 'oz', 'lb'],
    vol: ['ml', 'l', 'cup', 'tbsp', 'tsp'],
  };
  function quickConvert(value, key, opts) {
    const u = UNITS[key];
    const v = Number(value);
    if (!u || !Number.isFinite(v) || v < 0 || v > MAX_VALUE) return null;
    if (u.cls === 'temp') {
      const c = key === 'c' ? v : ((v - 32) * 5) / 9;
      const fh = key === 'f' ? v : (v * 9) / 5 + 32;
      return [{ key: 'c', text: trimNum(c, 1) + ' °C' }, { key: 'f', text: trimNum(fh, 1) + ' °F' }];
    }
    const list = QUICK[u.cls];
    if (!list) return null;
    const base = key === 'cup' ? v * cupMl(opts) : v * u.base;
    return list.filter((k) => k !== key).map((k) => {
      const ub = k === 'cup' ? cupMl(opts) : UNITS[k].base;
      const x = base / ub;
      const digits = x >= 100 ? 0 : x >= 10 ? 1 : 2;
      return { key: k, text: trimNum(x, digits) + ' ' + UNITS[k].zh };
    });
  }

  // ---------- 文字輸出與分享連結 ----------
  function toPlainText(title, orig, target, factor, rendered) {
    const head = [];
    if (title) head.push(title);
    head.push(`份量：${trimNum(orig, 2)} 人份 → ${trimNum(target, 2)} 人份（×${trimNum(factor, 2)}）`);
    const body = rendered.map((r) => (r.kind === 'blank' ? '' : r.kind === 'item' ? r.plain : r.text));
    return head.concat([''], body).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }
  const LIMITS = { text: 3000, title: 60, orig: 1000 };
  function encodeShare(state) {
    const o = { v: 1, t: String(state.title || '').slice(0, LIMITS.title), r: String(state.text || '').slice(0, LIMITS.text), a: Number(state.orig) || 1, b: Number(state.target) || 1, m: state.mode || 'keep', c: state.cupMl === 180 ? 180 : 240 };
    const bytes = new TextEncoder().encode(JSON.stringify(o));
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function sanitizeState(o) {
    if (!o || typeof o !== 'object') return null;
    const num = (x, d) => { const n = Number(x); return Number.isFinite(n) && n > 0 && n <= LIMITS.orig ? n : d; };
    return {
      title: typeof o.t === 'string' ? o.t.slice(0, LIMITS.title) : (typeof o.title === 'string' ? o.title.slice(0, LIMITS.title) : ''),
      text: typeof o.r === 'string' ? o.r.slice(0, LIMITS.text) : (typeof o.text === 'string' ? o.text.slice(0, LIMITS.text) : ''),
      orig: num(o.a != null ? o.a : o.orig, 1),
      target: num(o.b != null ? o.b : o.target, 1),
      mode: ['keep', 'metric', 'tw'].includes(o.m != null ? o.m : o.mode) ? (o.m != null ? o.m : o.mode) : 'keep',
      cupMl: (o.c != null ? o.c : o.cupMl) === 180 ? 180 : 240,
    };
  }
  function decodeShare(s) {
    try {
      if (typeof s !== 'string' || s.length > 24576 || !/^[A-Za-z0-9_-]+$/.test(s)) return null;
      const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
      const bin = atob(b64);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      return sanitizeState(JSON.parse(new TextDecoder().decode(bytes)));
    } catch (e) { return null; }
  }

  const SAMPLE = {
    title: '蒜香奶油雞腿排',
    orig: 2,
    text: '【主食材】\n去骨雞腿排 2片（約 500g）\n鹽 1/2 小匙\n黑胡椒 少許\n橄欖油 1 大匙\n\n【醬汁】\n奶油 30g\n蒜頭 4瓣\n白酒 60ml\n鮮奶油 1/2 杯\n檸檬汁 1 又 1/2 小匙\n\n烤箱預熱 200°C\n煎 5 分鐘',
  };

  return { UNITS, parseNumber, parseLine, parseRecipe, formatQty, renderLine, renderRecipe, factorFromServings, factorFromAnchor, clampFactor, quickConvert, toPlainText, encodeShare, decodeShare, sanitizeState, fmtFraction, twWeight, SAMPLE, LIMITS };
});
