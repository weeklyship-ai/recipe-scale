// 食譜份量換算 App：畫面與互動。所有計算在 core.js。
(() => {
  'use strict';
  const R = self.RecipeScale;
  const KEY = 'recipescale:state';
  const SAVED = 'recipescale:saved';
  const THEME = 'recipescale:theme';
  const MAX_SAVED = 30;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  let state = { title: '', text: '', orig: 2, target: 4, mode: 'keep', cupMl: 240, anchor: null, checked: [] };
  let parsed = [];
  let prevAmt = new Map();
  let wakeLock = null;

  // ---------- 儲存 ----------
  function sane(o) {
    const base = R.sanitizeState(o);
    if (!base) return null;
    const s = { ...base, anchor: null, checked: [] };
    if (o && Array.isArray(o.checked)) s.checked = o.checked.filter((x) => typeof x === 'string' && x.length <= 200).slice(0, 200);
    return s;
  }
  function load() {
    try { const s = sane(JSON.parse(localStorage.getItem(KEY) || 'null')); if (s) state = s; } catch (e) { /* 壞掉的存檔忽略 */ }
    if (!state.text) { state.title = R.SAMPLE.title; state.text = R.SAMPLE.text; state.orig = R.SAMPLE.orig; state.target = 4; }
  }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify({ title: state.title, text: state.text, orig: state.orig, target: state.target, mode: state.mode, cupMl: state.cupMl, checked: state.checked })); } catch (e) { /* 無痕模式 */ }
  }
  function readSaved() {
    try {
      const a = JSON.parse(localStorage.getItem(SAVED) || '[]');
      if (!Array.isArray(a)) return [];
      return a.map((x) => { const s = sane(x); return s && typeof x.id === 'string' ? { id: x.id.slice(0, 30), ...s } : null; }).filter(Boolean).slice(0, MAX_SAVED);
    } catch (e) { return []; }
  }
  function writeSaved(list) { try { localStorage.setItem(SAVED, JSON.stringify(list.map((s) => ({ id: s.id, title: s.title, text: s.text, orig: s.orig, target: s.target, mode: s.mode, cupMl: s.cupMl })))); return true; } catch (e) { return false; } }

  let toastTimer;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
  }

  // ---------- 計算 ----------
  const servingsFactor = () => R.factorFromServings(state.orig, state.target);
  const factor = () => (state.anchor ? state.anchor : servingsFactor());
  const opts = () => ({ mode: state.mode, cupMl: state.cupMl });
  const num = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 && n <= R.LIMITS.orig ? n : d; };
  const fmt = (n) => String(parseFloat(n.toFixed(2)));

  // ---------- 畫面 ----------
  function render() {
    parsed = R.parseRecipe(state.text);
    const f = factor();
    const rendered = R.renderRecipe(parsed, f, opts());
    const out = $('out');
    const next = new Map();
    out.textContent = '';
    const checked = new Set(state.checked);
    const seen = new Map();
    let items = 0; let done = 0;
    rendered.forEach((r, i) => {
      const base = parsed[i].raw.trim();
      const nth = seen.get(base) || 0; seen.set(base, nth + 1);
      const raw = nth ? base + '#' + nth : base;
      if (r.kind === 'blank') { out.append(el('li', 'gap')); return; }
      const li = el('li');
      if (r.kind === 'text' || (r.kind === 'fixed' && r.heading)) {
        li.className = r.heading ? 'head' : 'note';
        li.textContent = r.text;
        out.append(li); return;
      }
      if (r.kind === 'fixed') li.className = 'fixed';
      const cb = el('input', 'chk'); cb.type = 'checkbox'; cb.checked = checked.has(raw);
      cb.setAttribute('aria-label', '已備好：' + (r.plain || r.text));
      cb.addEventListener('change', () => {
        const s = new Set(state.checked);
        if (cb.checked) s.add(raw); else s.delete(raw);
        state.checked = [...s].slice(0, 200); persist();
        li.classList.toggle('done', cb.checked); progress();
      });
      items++; if (cb.checked) { done++; li.classList.add('done'); }
      li.append(cb);
      if (r.kind === 'fixed') {
        li.append(el('span', 'nm', r.text));
      } else if (r.columns) {
        li.append(el('span', 'nm', r.name || ' '));
        const a = el('span', 'amt');
        if (r.approx) a.append(el('span', 'ap', '約'));
        a.append(document.createTextNode(r.amount));
        if (r.alt) a.append(el('small', null, r.alt));
        li.append(a);
        next.set(i, r.amount + '|' + state.mode);
        if (prevAmt.has(i) && prevAmt.get(i) !== next.get(i)) { a.classList.add('flash'); }
      } else {
        const nm = el('span', 'nm');
        for (const p of r.pieces) {
          if (p.type === 'text') nm.append(document.createTextNode(p.text));
          else nm.append(el('span', 'qty' + (p.fixed ? ' fx' : ''), (p.approx ? '約' : '') + p.text));
        }
        li.append(nm);
        next.set(i, r.plain);
        if (prevAmt.has(i) && prevAmt.get(i) !== r.plain) nm.querySelectorAll('.qty:not(.fx)').forEach((q) => q.classList.add('flash'));
      }
      out.append(li);
    });
    prevAmt = next;
    if (state.text.split('\n').length > rendered.length) out.append(el('li', 'note', '（超過 ' + rendered.length + ' 行的部分未顯示）'));
    if (!items && !rendered.some((r) => r.kind !== 'blank')) {
      const e = el('li', 'empty'); const b = el('b', null, '還沒有食材'); e.append(b, document.createTextNode('在左邊貼上食材清單，或按「放入範例」。'));
      out.append(e);
    } else if (!items) {
      const e = el('li', 'empty'); const b = el('b', null, '沒有看到可換算的份量'); e.append(b, document.createTextNode('每行請寫成「食材 數量單位」，例如「雞腿肉 300g」。'));
      out.append(e);
    }
    progress(items, done);
    controls(f);
    fillAnchor();
  }
  function progress(items, done) {
    if (items == null) { items = document.querySelectorAll('#out .chk').length; done = document.querySelectorAll('#out .chk:checked').length; }
    $('prog').textContent = items ? `已備好 ${done} / ${items}` : '';
  }
  function controls(f) {
    $('factor').textContent = '×' + fmt(f);
    $('resMeta').textContent = state.anchor ? '依手邊食材反推' : `${fmt(state.orig)} 人份 → ${fmt(state.target)} 人份`;
    document.querySelectorAll('#quick button').forEach((b) => b.setAttribute('aria-pressed', String(Math.abs(Number(b.dataset.f) - f) < 1e-9)));
    document.querySelectorAll('#mode button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === state.mode)));
    document.querySelectorAll('#cup button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.c) === state.cupMl)));
  }
  function fillAnchor() {
    const sel = $('anchorSel');
    const cur = sel.value;
    sel.textContent = '';
    parsed.forEach((p, i) => {
      if (p.kind !== 'item') return;
      const seg = p.segs.find((s) => s.type === 'qty' && ['mass', 'vol', 'count'].includes(s.cls));
      if (!seg) return;
      const name = p.segs.filter((s) => s.type === 'text').map((s) => s.text).join(' ').replace(/[\s:：、,，\-–—·•]+/g, ' ').trim() || p.raw.trim();
      const o = el('option', null, `${name.slice(0, 20)}（原 ${seg.raw}）`); o.value = String(i); sel.append(o);
    });
    if ([...sel.options].some((o) => o.value === cur)) sel.value = cur;
  }
  function renderSaved() {
    const list = readSaved();
    const ul = $('saved'); ul.textContent = '';
    for (const s of list) {
      const li = el('li');
      const t = el('span', 't', s.title || '未命名食譜');
      t.append(el('small', null, `　${fmt(s.orig)}人份`));
      const open = el('button', 'btn sm', '開啟'); open.type = 'button';
      open.addEventListener('click', () => { state = { ...state, ...s, anchor: null, checked: [] }; syncInputs(); render(); persist(); toast('已開啟「' + (s.title || '未命名食譜') + '」'); scrollTo({ top: 0, behavior: 'smooth' }); });
      const del = el('button', 'btn sm ghost', '刪除'); del.type = 'button'; del.setAttribute('aria-label', '刪除食譜：' + (s.title || '未命名'));
      del.addEventListener('click', () => { writeSaved(readSaved().filter((x) => x.id !== s.id)); renderSaved(); toast('已刪除'); const h = $('hSaved'); h.tabIndex = -1; h.focus(); });
      li.append(t, open, del); ul.append(li);
    }
    $('savedEmpty').hidden = list.length > 0;
  }
  function syncInputs() {
    $('title').value = state.title; $('src').value = state.text;
    $('orig').value = fmt(state.orig); $('target').value = fmt(state.target);
  }

  // ---------- 事件 ----------
  function onServings() { state.anchor = null; persist(); render(); }
  function bindStepper(id, minus, plus, key) {
    const inp = $(id);
    inp.addEventListener('input', () => { state[key] = num(inp.value, state[key]); onServings(); });
    inp.addEventListener('blur', () => { inp.value = fmt(state[key]); });
    const step = (d) => { const v = Math.max(0.5, Math.min(R.LIMITS.orig, state[key] + d)); state[key] = v; inp.value = fmt(v); onServings(); };
    $(minus).addEventListener('click', () => step(Number.isInteger(state[key]) ? -1 : -0.5));
    $(plus).addEventListener('click', () => step(1));
  }
  bindStepper('orig', 'origM', 'origP', 'orig');
  bindStepper('target', 'targetM', 'targetP', 'target');
  $('title').addEventListener('input', (e) => { state.title = e.target.value.slice(0, R.LIMITS.title); persist(); });
  $('src').addEventListener('input', (e) => { state.text = e.target.value.slice(0, R.LIMITS.text); state.anchor = null; persist(); render(); });
  $('quick').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const f = Number(b.dataset.f);
    state.anchor = null; state.target = Math.max(0.5, Math.min(R.LIMITS.orig, +(state.orig * f).toFixed(2)));
    $('target').value = fmt(state.target); persist(); render();
  });
  $('mode').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; state.mode = b.dataset.m; persist(); render(); });
  $('cup').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; state.cupMl = Number(b.dataset.c) === 180 ? 180 : 240; state.anchor = null; persist(); render(); });
  $('sample').addEventListener('click', () => { state = { ...state, title: R.SAMPLE.title, text: R.SAMPLE.text, orig: R.SAMPLE.orig, target: 4, anchor: null, checked: [] }; syncInputs(); persist(); render(); });
  $('clear').addEventListener('click', () => { state = { ...state, title: '', text: '', anchor: null, checked: [] }; syncInputs(); persist(); render(); $('src').focus(); });
  $('anchorGo').addEventListener('click', () => {
    const msg = $('anchorMsg');
    const i = Number($('anchorSel').value);
    const f = R.factorFromAnchor(parsed[i], $('anchorVal').value, opts());
    if (f == null) { msg.textContent = '看不懂這個數量，或單位和該行不同類。請輸入像「450g」「2顆」這樣的寫法。'; return; }
    state.anchor = f; state.target = Math.max(0.5, Math.min(R.LIMITS.orig, +(state.orig * f).toFixed(2)));
    $('target').value = fmt(state.target);
    msg.textContent = `已換算，倍率 ×${fmt(f)}（約 ${fmt(state.target)} 人份）。`;
    persist(); render();
  });
  $('anchorVal').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('anchorGo').click(); });

  const currentText = () => R.toPlainText(state.title, state.orig, state.target, factor(), R.renderRecipe(parsed, factor(), opts()));
  async function copy(text, okMsg) {
    try { await navigator.clipboard.writeText(text); toast(okMsg); }
    catch (e) {
      const ta = el('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;top:0'; document.body.append(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      toast(ok ? okMsg : '無法複製，請手動選取文字');
      ta.remove();
    }
  }
  $('copy').addEventListener('click', () => copy(currentText(), '已複製，可以貼到筆記或訊息'));
  $('share').addEventListener('click', () => {
    const url = location.origin + location.pathname + '#r=' + R.encodeShare({ title: state.title, text: state.text, orig: state.orig, target: state.target, mode: state.mode, cupMl: state.cupMl });
    copy(url, '已複製分享連結（食譜內容在網址裡，不會上傳）');
  });
  $('print').addEventListener('click', () => { document.title = (state.title || '食譜') + '｜份量換算'; print(); });
  $('save').addEventListener('click', () => {
    if (!state.text.trim()) { toast('先貼上食材再儲存'); return; }
    const list = readSaved();
    const title = state.title.trim() || '未命名食譜';
    const entry = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title, text: state.text, orig: state.orig, target: state.target, mode: state.mode, cupMl: state.cupMl };
    const idx = list.findIndex((s) => s.title === title);
    if (idx >= 0) { entry.id = list[idx].id; list[idx] = entry; } else list.unshift(entry);
    if (!writeSaved(list.slice(0, MAX_SAVED))) { toast('儲存失敗：瀏覽器不允許寫入（無痕模式？）'); return; }
    renderSaved(); toast(idx >= 0 ? '已更新「' + title + '」' : '已儲存「' + title + '」');
  });

  // 快速換算
  function quick() {
    const out = $('qout'); out.textContent = '';
    const r = R.quickConvert($('qv').value, $('qu').value, { cupMl: state.cupMl });
    if (!r) { out.append(el('span', null, '請輸入大於等於 0 的數字')); return; }
    for (const x of r) out.append(el('span', null, '= ' + x.text));
  }
  $('qv').addEventListener('input', quick); $('qu').addEventListener('change', quick);

  // 螢幕保持開啟
  const wakeBtn = $('wake');
  if ('wakeLock' in navigator) {
    wakeBtn.hidden = false;
    const setWake = (on) => { wakeBtn.setAttribute('aria-pressed', String(on)); wakeBtn.textContent = on ? '螢幕保持開啟中（再按取消）' : '保持螢幕不熄滅'; };
    let busy = false;
    const acquire = async () => { try { wakeLock = await navigator.wakeLock.request('screen'); return true; } catch (e) { setWake(false); toast('這個瀏覽器目前無法保持螢幕開啟'); return false; } };
    wakeBtn.addEventListener('click', async () => {
      if (busy) return; busy = true;
      const on = wakeBtn.getAttribute('aria-pressed') !== 'true';
      setWake(on);
      if (on) await acquire(); else { try { await wakeLock?.release(); } catch (e) { /* 忽略 */ } wakeLock = null; }
      busy = false;
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && wakeBtn.getAttribute('aria-pressed') === 'true') acquire(); });
  }

  // 主題、安裝、service worker
  $('theme').addEventListener('click', () => {
    const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(THEME, next); } catch (e) { /* 忽略 */ }
  });
  let deferred;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('install').hidden = false; });
  $('install').addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; $('install').hidden = true; });
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    addEventListener('load', () => navigator.serviceWorker.register('/recipe-scale/sw.js', { scope: '/recipe-scale/' }).catch(() => {}));
  }

  // ---------- 啟動 ----------
  load();
  const m = /^#r=([A-Za-z0-9_-]+)$/.exec(location.hash);
  if (m) {
    const shared = R.decodeShare(m[1]);
    if (shared && shared.text) { state = { ...state, ...shared, anchor: null, checked: [] }; persist(); setTimeout(() => toast('已載入分享的食譜'), 400); }
    else setTimeout(() => toast('分享連結無法讀取，已顯示你上次的內容'), 400);
    history.replaceState(null, '', location.pathname);
  }
  syncInputs(); render(); renderSaved(); quick();
})();
