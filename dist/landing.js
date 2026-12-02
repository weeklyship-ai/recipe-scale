// 首頁：用同一份 core.js 做示範卡，確保畫面和 App 的數字一致。
(() => {
  'use strict';
  const R = self.RecipeScale;
  const list = document.getElementById('demoList');
  if (!R || !list) return;
  const lines = ['去骨雞腿排 2片', '奶油 30g', '蒜頭 4瓣', '白酒 60ml', '鮮奶油 1/2杯', '鹽 1/2小匙', '橄欖油 1大匙']
    .map(R.parseLine);
  const stamp = document.getElementById('demoStamp');
  const btns = document.querySelectorAll('#demoScale button');
  let first = true;
  function draw(f) {
    const prev = [...list.children].map((li) => li.lastChild && li.lastChild.textContent);
    list.textContent = '';
    lines.forEach((p, i) => {
      const r = R.renderLine(p, f, {});
      const li = document.createElement('li');
      const nm = document.createElement('span'); nm.textContent = r.name;
      const amt = document.createElement('span'); amt.className = 'amt'; amt.textContent = (r.approx ? '約' : '') + r.amount;
      if (!first && prev[i] !== amt.textContent) amt.classList.add('flash');
      li.append(nm, amt); list.append(li);
    });
    stamp.textContent = '×' + String(parseFloat(f.toFixed(2)));
    btns.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.f) === f)));
    first = false;
  }
  btns.forEach((b) => b.addEventListener('click', () => draw(Number(b.dataset.f))));
  draw(1);
})();
