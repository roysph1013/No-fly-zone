// 在 jsdom 裡載入整個 index.html（含 vendor 的 Leaflet），讓測試走跟使用者一樣的「貼原文 → 繪製禁航區」流程。
// 沒有網路：fetch 一律失敗（航路點對照表改由測試直接載入 waypoints-cn.json）。
const fs = require('fs'), path = require('path');
const { JSDOM } = require('jsdom');

// opts.url：網頁網址（預設 example.test，算預覽版，不會分享）；opts.realReport：不把錯誤回報換掉，用來測試回報會不會送出
function loadPage(htmlPath, opts = {}) {
  const dir = path.dirname(htmlPath);
  let html = fs.readFileSync(htmlPath, 'utf8');
  html = html.replace(/<script src="(vendor\/[^"]+\.js)"><\/script>/g, (m, p) =>
    `<script>${fs.readFileSync(path.join(dir, p), 'utf8').replace(/<\/script/g, '<\\/script')}${/leaflet\.js$/.test(p) ? '\n;L.Browser.svg = true; L.Browser.canvas = false;' : ''}</script>`);
  const state = { confirmAnswer: true, confirms: [], alerts: [], errors: [], fetches: [], now: Date.UTC(2026, 11, 20, 0, 0) };
  const dom = new JSDOM(html, {
    url: opts.url || 'https://example.test/index.html', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) {
      // 固定「現在時間」：沒寫年份的中文航警要靠現在時間推年份，測試不能跟著真實日期變
      const RealDate = w.Date;
      class FakeDate extends RealDate {
        constructor(...a) { if (a.length) super(...a); else super(state.now); }
        static now() { return state.now; }
      }
      w.Date = FakeDate;
      // 沒有網路；只有航路點對照表從本機檔案讀
      w.fetch = (url, init) => (state.fetches.push({ url: String(url), method: (init && init.method) || 'GET' }), /waypoints-cn\.json$/.test(String(url)) && fs.existsSync(path.join(dir, 'waypoints-cn.json'))
        ? Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(fs.readFileSync(path.join(dir, 'waypoints-cn.json'), 'utf8'))) })
        : Promise.reject(new Error('offline')));
      w.alert = m => state.alerts.push(String(m));
      w.confirm = m => { state.confirms.push(String(m)); return state.confirmAnswer; };
      w.matchMedia = q => ({ matches: false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.HTMLCanvasElement.prototype.getContext = () => ({ font: '', measureText: t => ({ width: String(t).length * 8 }) });
      w.scrollTo = () => {};
      w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
      Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get() { return this.id === 'map' ? 1000 : 0; } });
      Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { get() { return this.id === 'map' ? 700 : 0; } });
      w.addEventListener('error', e => state.errors.push(e.message));
    }
  });
  const w = dom.window;
  const run = code => w.eval(code);
  // 測試時不送錯誤回報、不分享
  if (!opts.realReport) run('try { reportParseFailure = function () { return false; }; } catch (e) {}');

  function draw(texts, { now, confirm = true } = {}) {
    if (now) state.now = now;
    state.confirmAnswer = confirm;
    state.alerts.length = 0; state.confirms.length = 0;
    run(`document.querySelectorAll('.area-card').forEach(c => c.remove()); cardParsedResults = {};`);
    texts.forEach(t => {
      run('addAreaCard()');
      const cards = w.document.querySelectorAll('.area-card');
      cards[cards.length - 1].querySelector('.area-input').value = t;
    });
    run('processAllData()');
    run('closeModal("timeWarnModal")');
    const r5 = v => Math.round(v * 1e5) / 1e5;
    const areas = run('allParsedAreas').map(a => {
      const o = { type: a.type, points: a.type === 'circle' ? [[r5(a.points[0].lat), r5(a.points[0].lon)]] : a.points.map(p => [r5(p.lat), r5(p.lon)]) };
      if (a.type === 'circle' || a.type === 'sector') o.radiusNM = a.radiusNM;
      if (a.meta && a.meta.timeRange) o.time = a.meta.timeRange;
      if (a.timeMissing && a.timeMissing.length) o.timeMissing = a.timeMissing.slice();
      if (a.timeConflict && a.timeConflict.length) o.timeConflict = a.timeConflict.slice();
      if (a.coordMissing && a.coordMissing.length) o.coordMissing = a.coordMissing.slice();
      if (a.qRangeOut && a.qRangeOut.length) o.qRangeOut = a.qRangeOut.map(q => [r5(q.lat), r5(q.lon)]);
      return o;
    });
    // 沒畫出來、等使用者看預覽的（線段交叉、某點特別遠）
    const pending = [...w.document.querySelectorAll('.area-card')].map(c => c.id)
      .filter(id => !run(`allParsedAreas.some(a => a.cardId === ${JSON.stringify(id)})`))
      .map(id => {
        const r = run(`cardParsedResults[${JSON.stringify(id)}]`);
        const status = w.document.getElementById('status-' + id);
        return { type: r ? r.type : null, points: r ? (r.points || []).length : 0,
          status: status ? status.className.replace('parse-status', '').trim() || 'none' : 'none',
          outlier: !!(r && r.coordWarnings && r.coordWarnings.some(w => w.kind !== 'qrange')),
          ...(r && r.coordWarnings && r.coordWarnings.some(w => w.kind === 'qrange') ? { qrange: r.coordWarnings.filter(w => w.kind === 'qrange').length } : {}) };
      });
    return { areas, pending, alerts: state.alerts.slice(), confirms: state.confirms.length };
  }
  return { w, run, draw, state };
}
module.exports = { loadPage };
