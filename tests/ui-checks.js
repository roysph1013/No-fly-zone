// 介面流程檢查（語料庫只比對畫出來的形狀，這裡檢查按鈕和視窗的流程）
// 跑法：cd tests && node ui-checks.js；有任何一項不對就以代碼 1 結束
const path = require('path');
const { loadPage } = require('./zx-page.js');
const HTML = path.join(__dirname, '..', 'index.html');
const SHARED = 'AKfycbwB0hjK', REPORT = 'AKfycbyJZdVJ';
const results = [];
const check = (name, ok, detail) => results.push({ name, ok: !!ok, detail });
const wait = ms => new Promise(r => setTimeout(r, ms));
const ZONE = `浙航警9998/26，東海，12月23日1130時至1600時在25-30N 121-30E、25-00N 122-00E、24-30N 121-00E諸點連線範圍內水域，禁止駛入。`;
const FAIL = `浙航警9999/26，東海，12月23日1130時至1600時在甲點、乙點、丙點諸點連線範圍內水域，禁止駛入。`;
const posts = (P, id) => P.state.fetches.filter(f => f.method === 'POST' && f.url.includes(id)).length;

(async () => {
  // 1. 預覽版（不是正式網址）：畫成功不分享、讀不到不回報
  {
    const P = loadPage(HTML, { realReport: true });
    await wait(400);
    const d = P.w.document;
    check('預覽版會標示不分享', P.run('IS_PREVIEW_SITE') === true && !d.getElementById('previewSiteNote').hidden);
    P.draw([ZONE], { now: Date.UTC(2026, 11, 20) });
    P.draw([FAIL]);
    await wait(1800);
    check('預覽版畫成功不上傳共享地圖', posts(P, SHARED) === 0 && P.run("localStorage.getItem('nofly-shared-queue')") === null, P.state.fetches);
    check('預覽版讀不到不送錯誤回報', posts(P, REPORT) === 0, P.state.fetches);
  }
  // 2. 正式網址：照常分享和回報
  {
    const P = loadPage(HTML, { url: 'https://roysph1013.github.io/No-fly-zone/', realReport: true });
    await wait(400);
    const d = P.w.document;
    check('正式版沒有預覽版標示', P.run('IS_PREVIEW_SITE') === false && d.getElementById('previewSiteNote').hidden);
    P.draw([ZONE], { now: Date.UTC(2026, 11, 20) });
    await wait(1800);
    check('正式版畫成功會上傳共享地圖', posts(P, SHARED) >= 1, P.state.fetches);
    P.draw([FAIL]);
    check('正式版讀不到會送錯誤回報', posts(P, REPORT) >= 1, P.state.fetches);
  }
  // 3. 手動補點
  {
    const P = loadPage(HTML);
    await wait(400);
    const d = P.w.document;
    const inputs = () => [...d.querySelectorAll('#manualPtsRows .manual-row input')];
    P.draw([FAIL], { now: Date.UTC(2026, 11, 20) });
    const id = d.querySelector('.area-card').id;
    check('讀不到時有手動補點按鈕', /手動補點/.test(d.getElementById('status-' + id).textContent));
    P.run(`openManualPoints('${id}')`);
    check('手動補點視窗打開、至少 3 行', !d.getElementById('manualPtsModal').hidden && inputs().length >= 3);
    ['25.5, 121.5', '25-00N 122-00E', 'N2430E12100'].forEach((v, i) => { inputs()[i].value = v; inputs()[i].dispatchEvent(new P.w.Event('input')); });
    const reads = [...d.querySelectorAll('.manual-read')].map(e => e.textContent);
    check('每行即時顯示讀成什麼', reads.length >= 3 && reads.slice(0, 3).every(t => /讀成/.test(t)), reads);
    P.run('manualPtsApply()');
    const areas = P.run('allParsedAreas').map(a => [a.type, a.points.length]);
    check('按畫出來就畫成多邊形 3 點', JSON.stringify(areas) === '[["polygon",3]]', areas);
    check('卡片標示這些點是手動補的', /手動補的/.test(d.getElementById('status-' + id).textContent));
    P.run(`openManualPoints('${id}')`); P.run(`manualAddRow('亂打')`); P.run('manualPtsApply()');
    check('讀不懂的行會擋下並說是第幾點', !d.getElementById('manualPtsModal').hidden && /第 4 點/.test(d.getElementById('manualPtsErr').textContent));
    P.run(`closeModal('manualPtsModal')`);
    const ws = P.run('JSON.stringify(collectWorkspace())');
    P.run(`loadWorkspace(JSON.parse(${JSON.stringify(ws)}))`);
    check('存專案後再打開，手動補的點還在', /"manual"/.test(ws) && JSON.stringify(P.run('allParsedAreas').map(a => [a.type, a.points.length])) === '[["polygon",3]]');
    P.draw([`1234 ${FAIL}`]);
    const id2 = d.querySelector('.area-card').id;
    P.run(`openManualPoints('${id2}')`);
    while (inputs().length < 4) P.run(`manualAddRow('')`);
    ['25-30N 121-30E', '25-00N 122-00E', '24-30N 121-00E', '25-10N 131-30E'].forEach((v, i) => { inputs()[i].value = v; });
    P.run('manualPtsApply()');
    check('手填打錯一點會被離群點檢查擋下', P.run('allParsedAreas').length === 0);
    check('沒有程式錯誤', P.state.errors.length === 0, P.state.errors);
  }
  let bad = 0;
  for (const r of results) { console.log((r.ok ? '✓ ' : '✗ ') + r.name); if (!r.ok) { bad++; if (r.detail !== undefined) console.log('   ', JSON.stringify(r.detail).slice(0, 400)); } }
  console.log(bad ? `\n${bad} 項不對` : `\n介面流程 ${results.length} 項都對 ✓`);
  process.exit(bad ? 1 : 0);
})();
