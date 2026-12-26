// Zone X 回歸測試：把 tests/corpus.json 裡每一段原文貼進網頁、按「繪製禁航區」，
// 結果（形狀、點、半徑、時間、提醒）要跟語料庫記的一模一樣，有一筆不同就失敗。
//
// 用法（在 tests 資料夾裡）：
//   npm ci                       第一次先裝 jsdom
//   node run-corpus.js           全部跑一次
//   node run-corpus.js --show ID 印出某一筆現在的結果（JSON），改預期答案時可以照抄
const path = require('path');
const { loadPage } = require('./zx-page.js');
const corpus = require('./corpus.json');
const page = loadPage(path.join(__dirname, '..', 'index.html'));
const near = (a, b) => Math.abs(a - b) < 0.0006;

function diff(got, want) {
  const out = [];
  const ga = got.areas, wa = want.areas || [];
  if (ga.length !== wa.length) out.push(`畫出 ${ga.length} 區，應該是 ${wa.length} 區`);
  wa.forEach((w, i) => {
    const g = ga[i];
    if (!g) return;
    const tag = wa.length > 1 ? `第 ${i + 1} 區` : '';
    if (g.type !== w.type) out.push(`${tag}形狀是 ${g.type}，應該是 ${w.type}`);
    if (g.points.length !== w.points.length) out.push(`${tag}讀到 ${g.points.length} 點，應該是 ${w.points.length} 點`);
    else g.points.forEach((p, j) => { if (!near(p[0], w.points[j][0]) || !near(p[1], w.points[j][1])) out.push(`${tag}第 ${j + 1} 點是 ${p.join(',')}，應該是 ${w.points[j].join(',')}`); });
    if ((w.radiusNM || 0) !== (g.radiusNM || 0) && Math.abs((w.radiusNM || 0) - (g.radiusNM || 0)) > 0.02) out.push(`${tag}半徑 ${g.radiusNM}，應該是 ${w.radiusNM}`);
    if ((g.time || '') !== (w.time || '')) out.push(`${tag}時間是「${g.time}」，應該是「${w.time}」`);
    for (const k of ['timeMissing', 'timeConflict', 'coordMissing', 'qRangeOut']) if (JSON.stringify(g[k] || []) !== JSON.stringify(w[k] || [])) out.push(`${tag}${({ timeMissing: '時間沒讀完整提醒', timeConflict: '兩個時段提醒', coordMissing: '座標沒讀完整提醒', qRangeOut: '超出 Q) 範圍提醒' })[k]}是 ${JSON.stringify(g[k] || [])}，應該是 ${JSON.stringify(w[k] || [])}`);
  });
  const gp = JSON.stringify(got.pending || []), wp = JSON.stringify(want.pending || []);
  if (gp !== wp) out.push(`沒畫出來等確認的卡片是 ${gp}，應該是 ${wp}`);
  return out;
}

setTimeout(() => {
  const showIdx = process.argv.indexOf('--show');
  if (showIdx > 0) {
    const c = corpus.find(x => x.id === process.argv[showIdx + 1]);
    if (!c) { console.error('找不到這筆：' + process.argv[showIdx + 1]); process.exit(2); }
    const r = page.draw([c.text], { now: Date.parse(c.now) });
    const expect = { areas: r.areas }; if (r.pending.length) expect.pending = r.pending;
    console.log(JSON.stringify(expect, null, 1));
    process.exit(0);
  }
  let fail = 0;
  for (const c of corpus) {
    const r = page.draw([c.text], { now: Date.parse(c.now) });
    const d = diff(r, c.expect);
    if (d.length) { fail++; console.log(`✗ ${c.id}（${c.source}）\n    ${d.join('\n    ')}`); }
  }
  if (page.state.errors.length) { console.log('網頁執行時出錯：', page.state.errors.slice(0, 5)); fail++; }
  console.log(fail ? `\n${fail} 筆結果和語料庫不同（共 ${corpus.length} 筆）` : `\n全部 ${corpus.length} 筆都和語料庫一樣 ✓`);
  process.exit(fail ? 1 : 0);
}, 300);
