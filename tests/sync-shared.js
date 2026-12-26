// 每天由 GitHub Actions（.github/workflows/corpus-sync.yml）執行：
// 把「共享禁航區」裡新的真實原文補進 tests/corpus.json，讓之後每次改網站都會拿它們檢查。
//
// 只補符合這些條件的：
//   - 沒有被撤銷、標題不是測試資料
//   - 上傳滿 MIN_AGE_DAYS 天（給大家時間發現畫錯、撤銷）
//   - 語料庫裡還沒有同一筆（同一個 id 或一字不差的原文）
//   - 用現在的網頁重新畫一次，形狀、每個點、半徑、起訖時間都跟共享表上存的一樣，
//     而且沒有任何提醒（沒讀完整、超出 Q) 範圍、某點特別遠、疑似多區）
// 對不上的不補，列在執行結果裡，給人看要不要修網站或撤銷那一筆。
//
// 本機測試：ZX_SHARED_JSON=某個檔案.json node sync-shared.js（用檔案代替向伺服器下載）
const fs = require('fs');
const path = require('path');
const { loadPage } = require('./zx-page.js');

const HTML = path.join(__dirname, '..', 'index.html');
const CORPUS = path.join(__dirname, 'corpus.json');
const MIN_AGE_DAYS = 2;
const DAY_MS = 864e5;

const near = (a, b, tol) => Math.abs(a - b) <= tol;

async function loadZones() {
  if (process.env.ZX_SHARED_JSON) return JSON.parse(fs.readFileSync(process.env.ZX_SHARED_JSON, 'utf8')).zones;
  const html = fs.readFileSync(HTML, 'utf8');
  const m = html.match(/const SHARED_ZONES_URL = '([^']+)'/);
  if (!m) throw new Error('index.html 裡找不到 SHARED_ZONES_URL');
  const res = await fetch(m[1] + (m[1].includes('?') ? '&' : '?') + 't=' + Date.now(), { redirect: 'follow' });
  if (!res.ok) throw new Error('下載共享禁航區失敗：HTTP ' + res.status);
  const data = await res.json();
  if (!data || !Array.isArray(data.zones)) throw new Error('共享禁航區回傳的格式不對');
  return data.zones;
}

function sameGeom(area, geom) {
  if (!area || !geom) return false;
  if (geom.c) {
    return area.type === 'circle' && near(area.points[0][0], geom.c[0], 1e-3) && near(area.points[0][1], geom.c[1], 1e-3) &&
      near(+area.radiusNM, +geom.r, 0.05);
  }
  if (!Array.isArray(geom.p) || area.type === 'circle') return false;
  return area.points.length === geom.p.length &&
    area.points.every((p, i) => near(p[0], geom.p[i][0], 1e-3) && near(p[1], geom.p[i][1], 1e-3));
}

(async () => {
  const zones = await loadZones();
  const corpus = JSON.parse(fs.readFileSync(CORPUS, 'utf8'));
  const haveIds = new Set(corpus.map(c => String(c.source || '')).filter(s => s.startsWith('共享禁航區 ')).map(s => s.slice('共享禁航區 '.length).trim()));
  const haveTexts = new Set(corpus.map(c => String(c.text || '').trim()));
  const page = loadPage(HTML);
  await new Promise(r => setTimeout(r, 400));   // 等航路點對照表載入

  const added = [], skipped = [];
  const nowMs = Date.now();
  for (const z of zones) {
    const id = String(z.id || '');
    const text = String(z.text || '').trim();
    if (!id || !text) continue;
    if (z.revoked) continue;
    if (/測試|测试/.test(String(z.title || ''))) continue;
    if (!(z.created <= nowMs - MIN_AGE_DAYS * DAY_MS)) continue;
    if (haveIds.has(id) || haveTexts.has(text)) continue;

    const nowIso = new Date(z.created).toISOString();
    const r = page.draw([text], { now: z.created });
    const why = [];
    if (r.areas.length !== 1) why.push(`畫出 ${r.areas.length} 個區`);
    if (r.pending.length) why.push('有提醒、沒有直接畫出來');
    const a = r.areas[0];
    if (a) {
      if (a.timeMissing || a.coordMissing || a.qRangeOut) why.push('有沒讀完整或超出 Q) 範圍的提醒');
      if (!sameGeom(a, z.geom)) why.push('形狀或座標跟共享表不一樣');
      const t = a.time ? page.run(`sharedParseTimeRange(${JSON.stringify(a.time)}, ${Number(z.created)})`) : null;
      if (!t || !near(t.start, z.start, 60e3) || !near(t.end, z.end, 60e3)) why.push('起訖時間跟共享表不一樣');
    }
    if (why.length) { skipped.push(`${id.slice(0, 8)} ${z.title || ''}：${why.join('、')}`); continue; }

    const expect = { areas: r.areas };
    corpus.push({
      id: 'shared-' + id.slice(0, 8),
      source: '共享禁航區 ' + id,
      note: `自動補進（GitHub 每日排程）：${z.title || ''}，形狀、座標、時間和共享表一致`,
      now: nowIso,
      text,
      expect
    });
    haveIds.add(id); haveTexts.add(text);
    added.push(`${id.slice(0, 8)} ${z.title || ''}`);
  }

  if (added.length) fs.writeFileSync(CORPUS, JSON.stringify(corpus, null, 1) + '\n');
  const lines = [`補進 ${added.length} 則`, ...added.map(s => '- ' + s), `對不上、沒補 ${skipped.length} 則`, ...skipped.map(s => '- ' + s)];
  console.log(lines.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '## 語料庫自動補進\n\n' + lines.join('\n') + '\n');
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `added=${added.length}\n`);
  process.exit(0);
})().catch(e => { console.error(e.message || e); process.exit(1); });
