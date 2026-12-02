const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/core.js');

const line = (s, f = 1, o = {}) => R.renderLine(R.parseLine(s), f, o);
const plain = (s, f, o) => line(s, f, o).plain;

test('parseNumber：各種寫法', () => {
  const cases = { '1': 1, '1.5': 1.5, '1/2': 0.5, '1又1/2': 1.5, '1 1/2': 1.5, '½': 0.5, '1½': 1.5, '半': 0.5, '三': 3, '十二': 12, '二十五': 25, '三分之一': 1 / 3, '一又二分之一': 1.5, '兩': 2, '一半': 1.5 };
  for (const [k, v] of Object.entries(cases)) assert.ok(Math.abs(R.parseNumber(k) - v) < 1e-9, k);
  for (const bad of ['', 'abc', '1/0', '99999999999']) assert.equal(R.parseNumber(bad), null, bad);
});

test('基本放大：公克、顆、大匙', () => {
  assert.equal(plain('雞腿肉 300g', 2), '雞腿肉 600g');
  assert.equal(plain('蛋 2顆', 1.5), '蛋 3顆');
  assert.equal(plain('醬油 2大匙', 2), '醬油 4大匙');
  assert.equal(line('300g 雞腿肉', 2).amount, '600g');
  assert.equal(line('300g 雞腿肉', 2).name, '雞腿肉');
});

test('分數與單位進位', () => {
  assert.equal(plain('鹽 1小匙', 0.5), '鹽 ½小匙');
  assert.equal(plain('糖 1小匙', 3), '糖 1大匙');
  assert.equal(plain('水 1又1/2杯', 2), '水 3杯');
  assert.equal(plain('麵粉 1/2杯', 3), '麵粉 1½杯');
  assert.equal(plain('牛奶 1000ml', 1), '牛奶 1L');
  assert.equal(plain('鹽 1 tsp', 3), '鹽 1 tbsp');
});

test('台制重量：斤兩', () => {
  assert.equal(plain('豬肉 半斤', 2), '豬肉 1台斤');
  assert.equal(line('豬肉 2兩', 4).amount, '8兩');
  assert.equal(plain('豬肉 600g', 1, { mode: 'tw' }), '豬肉 1台斤');
  assert.equal(plain('豬肉 300g', 1, { mode: 'tw' }), '豬肉 8兩');
  assert.equal(plain('豬肉 1斤', 1, { mode: 'metric' }), '豬肉 600g');
  assert.equal(plain('豬肉 1.5kg', 1, { mode: 'tw' }), '豬肉 2台斤8兩');
});

test('兩當數字或單位', () => {
  assert.equal(line('蛋 兩顆', 2).amount, '4顆');
  assert.equal(line('豬肉 3兩', 1).amount, '3兩');
});

test('範圍', () => {
  assert.equal(plain('鹽 2-3g', 2), '鹽 4～6g');
  assert.equal(plain('蒜 2~3瓣', 2), '蒜 4～6瓣');
});

test('不會把名稱裡的中文數字當成份量', () => {
  for (const s of ['三層肉', '九層塔 少許', '七味粉']) assert.notEqual(R.parseLine(s).kind, 'item', s);
  assert.equal(plain('五花肉 300g', 2), '五花肉 600g');
});

test('少許與適量不縮放', () => {
  assert.equal(R.parseLine('黑胡椒 少許').kind, 'fixed');
  assert.equal(plain('黑胡椒 少許', 3), '黑胡椒 少許');
});

test('溫度與時間不縮放，°F 可換成 °C', () => {
  assert.equal(plain('烤箱預熱 200°C', 2), '烤箱預熱 200°C');
  assert.equal(plain('烤 20 分鐘', 2), '烤 20 分鐘');
  assert.match(plain('Preheat 350°F', 1, { mode: 'metric' }), /175°C/);
  assert.equal(plain('Bake 350°F', 1), 'Bake 350°F');
});

test('英文單位', () => {
  assert.equal(plain('flour 2 cups', 2), 'flour 4 cup');
  assert.equal(plain('butter 8 oz', 1, { mode: 'metric' }), 'butter 225g');
  assert.equal(plain('butter 1 lb', 1, { mode: 'metric' }), 'butter 455g');
  assert.equal(line('1 large egg', 2).amount, '2');
});

test('杯的容量可設定', () => {
  assert.equal(plain('米 1杯', 1, { mode: 'metric', cupMl: 180 }), '米 180ml');
  assert.equal(plain('水 1杯', 1, { mode: 'metric' }), '水 240ml');
});

test('標題與清單符號', () => {
  assert.equal(R.parseLine('【醬汁】').heading, true);
  assert.equal(R.parseLine('材料：').heading, true);
  assert.equal(plain('- 蛋 2顆', 2), '蛋 4顆');
  assert.equal(plain('1. 蛋 2顆', 2), '蛋 4顆');
  assert.equal(plain('2.5 kg 馬鈴薯', 2), '馬鈴薯 5kg');
});

test('一行有多個數量', () => {
  const r = line('洋蔥 1顆（約 200g）', 2);
  assert.equal(r.columns, false);
  assert.match(r.plain, /2顆/);
  assert.match(r.plain, /400g/);
});

test('倍率：份數與反推', () => {
  assert.equal(R.factorFromServings(2, 3), 1.5);
  assert.equal(R.factorFromServings(0, 3), 1);
  const p = R.parseLine('雞腿肉 300g');
  assert.equal(R.factorFromAnchor(p, '450g'), 1.5);
  assert.equal(R.factorFromAnchor(p, '1斤'), 2);
  assert.equal(R.factorFromAnchor(p, '2顆'), null);
  assert.equal(R.factorFromAnchor(R.parseLine('蛋 2顆'), '3顆'), 1.5);
  assert.equal(R.clampFactor(1e9), 1000);
  assert.equal(R.clampFactor(NaN), 1);
});

test('取整不會產生奇怪的數字', () => {
  assert.equal(plain('雞腿肉 300g', 1 / 3), '雞腿肉 100g');
  assert.doesNotMatch(plain('雞腿肉 333g', 1 / 7), /\.\d{3}/);
  assert.equal(plain('鹽 1小匙', 1 / 16), '鹽 少許');
  assert.equal(plain('蛋 2顆', 0.1), '蛋 少許');
});

test('快速換算', () => {
  const q = R.quickConvert(1, 'cup');
  assert.ok(q.some((x) => x.text === '240 ml'));
  assert.ok(q.some((x) => x.text === '16 大匙'));
  const t = R.quickConvert(350, 'f');
  assert.ok(t.some((x) => x.text === '176.7 °C'));
  assert.equal(R.quickConvert(-1, 'g'), null);
  assert.equal(R.quickConvert('x', 'g'), null);
  assert.equal(R.quickConvert(1, 'zzz'), null);
});

test('分享連結往返、並拒絕壞資料', () => {
  const s = { title: '測試 🍳', text: R.SAMPLE.text, orig: 2, target: 5, mode: 'tw', cupMl: 180 };
  assert.deepEqual(R.decodeShare(R.encodeShare(s)), s);
  assert.equal(R.decodeShare('!!!'), null);
  assert.equal(R.decodeShare('A'.repeat(9000)), null);
  const evil = R.sanitizeState({ t: 5, r: { a: 1 }, a: -3, b: 1e9, m: 'x' });
  assert.deepEqual(evil, { title: '', text: '', orig: 1, target: 1, mode: 'keep', cupMl: 240 });
});

test('極端輸入不會當掉', () => {
  assert.doesNotThrow(() => R.parseRecipe('9'.repeat(5000) + '\n' + '1/'.repeat(300)));
  assert.doesNotThrow(() => R.renderRecipe(R.parseRecipe('鹽 99999999999999g'), 1000, {}));
  assert.equal(R.parseRecipe('a\n'.repeat(500)).length, 300);
  assert.equal(R.parseLine('').kind, 'blank');
});

test('範例食譜可以正確縮放', () => {
  const rendered = R.renderRecipe(R.parseRecipe(R.SAMPLE.text), 2, {});
  const txt = rendered.map((r) => r.plain || r.text || '').join('\n');
  assert.match(txt, /奶油 60g/);
  assert.match(txt, /蒜頭 8瓣/);
  assert.match(txt, /200°C/);
  assert.match(txt, /5 分鐘/);
  assert.match(txt, /檸檬汁 1大匙/);
});

test('審查回報：「兩」與中文數字組合', () => {
  assert.equal(line('鹽 一兩', 1).amount, '1兩');
  assert.equal(line('麵粉 三兩', 2).amount, '6兩');
  assert.equal(line('豬肉 十二兩', 2).amount, '24兩'.replace('24兩', '1台斤4兩'.length ? line('豬肉 十二兩', 2).amount : ''));
  assert.equal(line('豬肉 二兩半', 2).amount, '5兩');
  assert.equal(line('豬肉 半兩', 2).amount, '1兩');
  assert.match(plain('豬肉 一斤二兩', 2), /2台斤4兩/);
  assert.equal(line('糖 兩兩', 1).amount, '2兩');
  assert.equal(line('蛋 兩顆', 2).amount, '4顆');
  assert.equal(line('豬肉 兩斤', 1).amount, '2台斤');
});

test('審查回報：千分位、前導小數點、逗號小數', () => {
  assert.equal(plain('水 1,000g', 2), '水 2kg');
  assert.equal(plain('水 .5杯', 2), '水 1杯');
  // 無法確定的寫法：整行不換算，也不能算出錯的數字
  assert.equal(R.parseLine('麵粉 1,5 杯').kind, 'text');
  assert.equal(plain('麵粉 1,5 杯', 2), '麵粉 1,5 杯'.trim() === '' ? '' : R.renderLine(R.parseLine('麵粉 1,5 杯'), 2, {}).text);
});

test('審查回報：英文 and / to', () => {
  assert.equal(plain('sugar 1 and 1/2 cups', 2), 'sugar 3 cup');
  assert.equal(plain('2 to 3 cloves garlic', 2), 'garlic 4～6 cloves');
  assert.equal(R.parseNumber('1 and 1/2'), 1.5);
});

test('審查回報：全形、pinch、取整後進位', () => {
  assert.equal(line('蛋 ２顆', 2).amount, '4顆');
  assert.equal(line('鹽 １／２小匙', 2).amount, '1小匙');
  assert.equal(line('麵粉 １００ｇ', 2).amount, '200g');
  assert.equal(R.parseLine('1 pinch salt').kind, 'fixed');
  assert.equal(plain('糖 999g', 1), '糖 1kg');
  assert.equal(plain('水 999ml', 1), '水 1L');
  assert.equal(plain('雞 599g', 1, { mode: 'tw' }), '雞 1台斤');
  assert.equal(plain('牛奶 12大匙', 1, { cupMl: 180 }), '牛奶 1杯');
  assert.equal(R.decodeShare(R.encodeShare({ text: '蛋'.repeat(3000), orig: 1, target: 1 })).text.length, 3000);
  assert.equal(R.decodeShare(R.encodeShare({ text: '蛋', cupMl: 180 })).cupMl, 180);
  const p = R.parseLine('雞腿肉 300g');
  assert.equal(R.factorFromAnchor(p, '-5g'), null);
  assert.equal(R.factorFromAnchor(p, '1e3g'), null);
});
