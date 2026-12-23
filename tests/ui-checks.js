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
  // 2b. Cloudflare 的正式網址（Worker 叫 zone-x）也是正式版
  {
    const P = loadPage(HTML, { url: 'https://zone-x.roysph1013.workers.dev/', realReport: true });
    await wait(400);
    check('zone-x.roysph1013.workers.dev 是正式版、沒有預覽版標示', P.run('IS_PREVIEW_SITE') === false && P.w.document.getElementById('previewSiteNote').hidden);
    P.draw([ZONE], { now: Date.UTC(2026, 11, 20) });
    await wait(1800);
    check('zone-x 網址畫成功會上傳共享地圖', posts(P, SHARED) >= 1, P.state.fetches);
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
    check('卡片標示這些點有手動修改', /手動修改/.test(d.getElementById('status-' + id).textContent));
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
  // 4. 座標沒讀完整時也能手動補點：讀不懂的那段照原文順序放進列表
  {
    const P = loadPage(HTML);
    await wait(400);
    const d = P.w.document;
    const rows = () => [...d.querySelectorAll('#manualPtsRows .manual-row')];
    const vals = () => rows().map(r => r.querySelector('input').value);
    const LAST = `測試航警5/26，12月24日0800時至1700時在下列各點連線範圍內：\n25-30N 121-30E\n25-00N 122-00E\n24-30N 121-45E\n24-15N 121-00`;
    P.draw([LAST], { now: Date.UTC(2026, 11, 23, 4) });
    let id = d.querySelector('.area-card').id;
    const st = () => d.getElementById('status-' + id).textContent;
    check('座標沒讀完整的提醒有手動補點按鈕', /座標可能沒讀完整/.test(st()) && /手動補點/.test(st()));
    P.run(`openManualPoints('${id}')`);
    const EMO = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    check('新加的提醒和視窗用線條圖示、沒有 emoji', [...d.querySelectorAll('#status-' + id + ' .coord-missing-warn, #status-' + id + ' .manual-note, #manualPtsBody')].every(el => !EMO.test(el.innerHTML)) && /#zxi-alert/.test(d.getElementById('status-' + id).innerHTML) && /#zxi-edit/.test(d.getElementById('manualPtsTitle').innerHTML), d.getElementById('status-' + id).innerHTML.slice(0, 200));
    check('讀到的 3 點加讀不懂的那段照順序放好', JSON.stringify(vals()) === JSON.stringify(['25-30.00N 121-30.00E', '25-00.00N 122-00.00E', '24-30.00N 121-45.00E', '24-15N 121-00']), vals());
    check('讀不懂的那行標黃、顯示讀不懂', rows()[3].classList.contains('manual-row-frag') && /讀不懂/.test(rows()[3].textContent));
    const inp = rows()[3].querySelector('input'); inp.value = '24-15N 121-00E'; inp.dispatchEvent(new P.w.Event('input'));
    P.run('manualPtsApply()');
    let areas = P.run('allParsedAreas').map(a => [a.type, a.points.length, (a.coordMissing || []).length]);
    check('補好後畫成 4 點、不再提醒沒讀完整', JSON.stringify(areas) === '[["polygon",4,0]]' && !/座標可能沒讀完整/.test(st()), [areas, st().slice(0, 120)]);
    const MID = `測試航警6/26，12月24日0800時至1700時在下列各點連線範圍內：\n25-30N 121-30E\n25-00N 122-00\n24-30N 121-00E\n24-15N 121-45E`;
    P.draw([MID]);
    id = d.querySelector('.area-card').id;
    P.run(`openManualPoints('${id}')`);
    check('讀不懂的在中間也放回原本的位置', vals()[1] === '25-00N 122-00' && rows()[1].classList.contains('manual-row-frag') && vals().length === 4, vals());
    const inp2 = rows()[1].querySelector('input'); inp2.value = '25-00N 132-00E';
    P.run('manualPtsApply()');
    check('補成打錯的座標會被離群點檢查擋下', P.run('allParsedAreas').length === 0 && /特別遠/.test(st()), st().slice(0, 160));
    const LINE = `Q)ZLHW/QRDCA/IV/BO/W/000/999/3943N10146E014 A)ZLHW E) N394700E1012900-N405700E1014500 SEGMENT CLSD`;
    P.draw([LINE]);
    id = d.querySelector('.area-card').id;
    check('超出 Q) 範圍的提醒也有手動補點按鈕', /超出 NOTAM Q\) 的範圍/.test(st()) && /手動補點/.test(st()));
    check('沒有程式錯誤（座標補點）', P.state.errors.length === 0, P.state.errors);
  }
  // 5. 讀成功的卡片也能改點（以防讀錯、讀漏）；正式版已分享過的會提醒原本那筆要撤銷
  {
    const P = loadPage(HTML, { url: 'https://roysph1013.github.io/No-fly-zone/' });
    await wait(400);
    const d = P.w.document;
    const rows = () => [...d.querySelectorAll('#manualPtsRows .manual-row')];
    P.draw([ZONE], { now: Date.UTC(2026, 11, 20) });
    let id = d.querySelector('.area-card').id;
    const st = () => d.getElementById('status-' + id).textContent;
    check('讀成功的卡片有改點按鈕', /✅/.test(st()) && /改點/.test(st()));
    await wait(1800);
    P.run(`openManualPoints('${id}')`);
    check('改點視窗帶入讀到的 3 點、標題是改點', rows().length === 3 && /改點/.test(d.getElementById('manualPtsTitle').textContent), rows().length);
    check('已分享過的會提醒改點後原本那筆要撤銷', !d.getElementById('manualPtsShared').hidden && /撤銷/.test(d.getElementById('manualPtsShared').textContent));
    P.run(`manualAddRow('25-00N 121-00E')`);
    P.run('manualPtsApply()');
    let areas = P.run('allParsedAreas').map(a => [a.type, a.points.length]);
    check('加一點後畫成 4 點、標示有手動修改', JSON.stringify(areas) === '[["polygon",4]]' && /手動修改/.test(st()), areas);
    // 圓：改半徑、改圓心
    P.draw([`測試航警10/26，12月24日0800時至1700時，以25-30.00N 121-30.00E為中心，半徑10海里圓形區域內，禁止駛入。`]);
    id = d.querySelector('.area-card').id;
    areas = P.run('allParsedAreas').map(a => [a.type, a.radiusNM]);
    P.run(`openManualPoints('${id}')`);
    check('圓的改點帶入圓心和半徑', areas[0] && areas[0][0] === 'circle' && rows().length === 1 && d.getElementById('manualRadius').value === String(areas[0][1]) && !d.getElementById('manualRadiusRow').hidden, [areas, rows().length, d.getElementById('manualRadius').value]);
    d.getElementById('manualRadius').value = '20'; d.getElementById('manualRadiusUnit').value = 'km';
    P.run('manualPtsApply()');
    areas = P.run('allParsedAreas').map(a => [a.type, a.radiusNM]);
    check('圓半徑改成 20 公里（約 10.8 浬）', JSON.stringify(areas) === '[["circle",10.8]]', areas);
    P.run(`openManualPoints('${id}')`); d.getElementById('manualRadius').value = '';
    P.run('manualPtsApply()');
    check('圓沒填半徑會擋下', !d.getElementById('manualPtsModal').hidden && /半徑/.test(d.getElementById('manualPtsErr').textContent));
    P.run(`closeModal('manualPtsModal')`);
    // 單點
    P.draw([`40 57 28 100 17 30`]);
    id = d.querySelector('.area-card').id;
    P.run(`openManualPoints('${id}')`);
    rows()[0].querySelector('input').value = '40-57N 100-18E';
    P.run('manualPtsApply()');
    areas = P.run('allParsedAreas').map(a => [a.type, a.points.length]);
    check('單點也能改', JSON.stringify(areas) === '[["point",1]]' && /手動修改/.test(st()), areas);
    check('沒有程式錯誤（改點）', P.state.errors.length === 0, P.state.errors);
  }
  // 6. 禁航區小視窗：一打開就列座標（預設度分秒），選格式只換預覽，按「複製」才複製
  {
    const P = loadPage(HTML);
    await wait(400);
    const d = P.w.document;
    P.run(`copyTextToClipboard = function (t) { window.__copied = t; }`);
    P.draw([ZONE], { now: Date.UTC(2026, 11, 20) });
    const id = d.querySelector('.area-card').id;
    P.run(`openZoneActionPopup('${id}', L.latLng(25, 121.5))`);
    const box = () => d.querySelector('.leaflet-popup .zone-pop');
    const list = () => [...box().querySelectorAll('.zp-list li')].map(li => li.textContent);
    check('小視窗一打開就列出 3 組座標', !!box() && list().length === 3, box() && box().textContent.slice(0, 200));
    check('預設是度分秒', /度分秒/.test(box().querySelector('.zp-coords-head').textContent) && /^25°30'00"N/.test(list()[0] || ''), list());
    P.run(`toggleZoneCopyPick(document.querySelector('.leaflet-popup .zp-copy'))`);
    P.run(`zonePickFmt(document.querySelector('.leaflet-popup .zp-fmt[data-fmt="dec"]'), 'dec')`);
    check('選十進位只換預覽、還沒複製', list()[0] === '25.5000, 121.5000' && P.run('window.__copied') === undefined, list());
    P.run(`closeZoneCopyPick(document.querySelector('.leaflet-popup .zp-pick-cancel'), true)`);
    check('按取消改回原本的格式', /^25°30'00"N/.test(list()[0] || ''), list());
    P.run(`toggleZoneCopyPick(document.querySelector('.leaflet-popup .zp-copy'))`);
    P.run(`zonePickFmt(document.querySelector('.leaflet-popup .zp-fmt[data-fmt="notam"]'), 'notam')`);
    const notamFirst = list()[0];
    P.run(`document.querySelector('.leaflet-popup .zp-pick-copy').click()`);
    check('按複製就複製預覽的格式', P.run('window.__copied') === list().join('\n') && list()[0] === notamFirst && P.run('zoneCoordFmt') === 'notam', [P.run('window.__copied'), list()]);
    check('沒有程式錯誤（座標預覽）', P.state.errors.length === 0, P.state.errors);
  }
  // 7. 飛行路徑：按下去先跳出選首區的視窗（發射場或發射陣地、禁航區、自訂經緯度）
  {
    const P = loadPage(HTML);
    await wait(400);
    const d = P.w.document;
    const ZONE2 = `浙航警9997/26，東海，12月23日1130時至1600時在24-00N 125-00E、23-30N 125-30E、23-00N 125-00E諸點連線範圍內水域，禁止駛入。`;
    P.draw([ZONE, ZONE2], { now: Date.UTC(2026, 11, 20) });
    const modal = () => d.getElementById('flightModal');
    const mode = () => (d.querySelector('#flightModal input[name="flightMode"]:checked') || {}).value;
    const pick = m => { const r = d.querySelector(`#flightModal input[name="flightMode"][value="${m}"]`); r.checked = true; P.run('flightModeSync(true)'); };
    const drawn = () => P.run('!!(flightPathLayer && map.hasLayer(flightPathLayer))');
    const popup = () => P.run('flightPathLayer.getPopup().getContent()');
    P.run('generateFlightPath()');
    check('按飛行路徑先跳出選首區的視窗、還沒畫', !modal().hidden && !drawn());
    check('兩個以上禁航區時預選推測的禁航區', mode() === 'zone' && /推測/.test(d.getElementById('flightZoneSelect').selectedOptions[0].textContent), d.getElementById('flightZoneSelect').innerHTML);
    const groups = [...d.querySelectorAll('#flightSiteSelect optgroup')].map(g => g.label + ':' + g.querySelectorAll('option').length);
    check('發射場下拉選單分航天發射場和火箭軍發射陣地、不含靶標區', JSON.stringify(groups) === '["航天發射場:6","火箭軍發射陣地:6"]' && !/靶標/.test(d.getElementById('flightSiteSelect').textContent), groups);
    check('只打開選中那一種的選單', d.querySelector('.flight-mode[data-mode="zone"] .flight-mode-body').hidden === false && d.querySelector('.flight-mode[data-mode="site"] .flight-mode-body').hidden === true);
    pick('site');
    const sel = d.getElementById('flightSiteSelect');
    sel.value = [...sel.options].find(o => o.textContent === '海南文昌航天發射場').value;
    P.run('closeFlightLaunchPicker(true)');
    check('選發射場畫出路徑、視窗關掉', modal().hidden && drawn() && P.run('flightLaunchPoint && flightLaunchPoint.kind') === 'site' && /海南文昌航天發射場 發射/.test(popup()), popup().slice(0, 200));
    const shownSites = () => P.run(`launchSites.filter(s => siteLayerGroups[s.kind].hasLayer(s.marker)).map(s => s.name).join(',')`);
    check('首區選發射場時其他發射場、發射陣地和靶標區都先隱藏', shownSites() === '海南文昌航天發射場' && /其他發射場、發射陣地和靶標區先隱藏/.test(popup()), shownSites());
    check('選發射場時兩個禁航區都會檢查', (popup().match(/穿過/g) || []).length >= 2, popup().slice(0, 400));
    const adizModal = () => d.getElementById('adizWarnModal');
    check('路徑經過臺灣 ADIZ 會跳出告警', !adizModal().hidden && /海南文昌航天發射場 發射的路徑，約在發射後 [\d,]+ 公里進入臺灣防空識別區/.test(d.getElementById('adizWarnMsg').textContent), d.getElementById('adizWarnMsg').textContent);
    check('小視窗也標出經過 ADIZ', /經過臺灣 ADIZ：發射後約/.test(popup()) && /#zxi-alert/.test(popup()));
    check('ADIZ 圖層沒開時有「在地圖上顯示 ADIZ」', !d.getElementById('adizWarnShowBtn').hidden && !d.getElementById('toggleADIZ').checked);
    P.run('closeAdizWarn(true)');
    check('按「在地圖上顯示 ADIZ」會打開 ADIZ 圖層', adizModal().hidden && d.getElementById('toggleADIZ').checked && P.run('map.hasLayer(adizLayer)'));
    check('ADIZ 告警用線條圖示、沒有 emoji', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(adizModal().querySelector('.modal-body').innerHTML + d.getElementById('adizWarnTitle').innerHTML) && /#zxi-alert/.test(d.getElementById('adizWarnTitle').innerHTML));
    P.run('changeFlightLaunch()');
    check('再打開會記得上次選的發射場', mode() === 'site' && sel.selectedOptions[0].textContent === '海南文昌航天發射場');
    pick('custom');
    d.getElementById('flightCustomInput').value = '甲點';
    P.run('closeFlightLaunchPicker(true)');
    check('自訂經緯度打錯會在視窗裡提示、不關視窗', !modal().hidden && !d.getElementById('flightErr').hidden && d.getElementById('flightCustomInput').classList.contains('bad') && P.run('flightLaunchPoint.kind') === 'site');
    d.getElementById('flightCustomInput').value = '22 30 00 118 00 00';
    P.run('closeFlightLaunchPicker(true)');
    const lp = P.run('JSON.stringify(flightLaunchPoint)');
    check('首區是自訂經緯度、勾著只留首區時，發射場全部隱藏', shownSites() === '', shownSites());
    check('自訂經緯度（度分秒）畫出路徑', modal().hidden && drawn() && /"kind":"custom"/.test(lp) && /"lat":22\.5,/.test(lp) && /自訂首區 22\.5000°N 118\.0000°E 發射/.test(popup()), lp);
    P.run('closeAdizWarn(false)');
    const ws = P.run('JSON.stringify(collectWorkspace())');
    P.run(`loadWorkspace(${ws})`);
    check('存專案再打開，自訂首區的路徑會畫回來、不重跳告警', drawn() && /自訂首區 22\.5000°N/.test(popup()) && adizModal().hidden, P.run('JSON.stringify(flightLaunchPoint)'));
    P.run('changeFlightLaunch()');
    check('再打開會帶回上次輸入的經緯度', mode() === 'custom' && d.getElementById('flightCustomInput').value === '22 30 00 118 00 00');
    pick('zone');
    d.getElementById('flightZoneSelect').value = '1';
    P.run('closeFlightLaunchPicker(true)');
    check('選禁航區當首區', modal().hidden && P.run('flightLaunchPoint') === null && P.run('flightLaunchNum') === '2' && /從 #2/.test(popup()), popup().slice(0, 120));
    P.run('generateFlightPath()');
    P.run('closeFlightLaunchPicker(false)');
    check('按取消不改原本的路徑', modal().hidden && drawn() && P.run('flightLaunchNum') === '2');
    const EMO = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    check('選首區視窗用線條圖示、沒有 emoji', !EMO.test(d.querySelector('#flightModal .modal-body').innerHTML) && /#zxi-rocket/.test(d.getElementById('flightTitle').innerHTML));
    // 只有一個禁航區：預選最近的發射場；選它自己沿長邊畫
    P.draw([ZONE], { now: Date.UTC(2026, 11, 20) });
    P.run('deleteFlightPath(); flightLaunchNum = null; flightLaunchPoint = null;');
    P.run('generateFlightPath()');
    check('只有一個禁航區時預選最近的發射場', !modal().hidden && mode() === 'site', mode());
    P.run('closeFlightLaunchPicker(true)');
    check('從發射場往唯一的禁航區畫', drawn() && /穿過/.test(popup()), popup().slice(0, 300));
    P.run('changeFlightLaunch()');
    pick('zone');
    P.run('closeFlightLaunchPicker(true)');
    check('選唯一的禁航區沿長邊往兩邊畫', modal().hidden && drawn() && /長邊方向/.test(popup()));
    // 遠離臺灣的路徑不告警：黃海的禁航區、從最近的發射場（煙臺）出發
    P.run('closeAdizWarn(false)');
    P.draw([`魯航警9996/26，黃海，12月23日1130時至1600時在35-30N 123-30E、35-00N 124-00E、34-30N 123-30E諸點連線範圍內水域，禁止駛入。`], { now: Date.UTC(2026, 11, 20) });
    P.run('deleteFlightPath(); flightLaunchNum = null; flightLaunchPoint = null;');
    P.run('generateFlightPath()');
    P.run('closeFlightLaunchPicker(true)');
    check('沒經過 ADIZ 的路徑不告警', drawn() && adizModal().hidden && !/ADIZ/.test(popup()), popup().slice(0, 200));
    P.run('changeFlightLaunch()'); pick('custom');
    d.getElementById('flightCustomInput').value = '25 119.5';
    P.run('closeFlightLaunchPicker(true)');
    check('首區就在 ADIZ 內也會告警', !adizModal().hidden && /首區就在臺灣防空識別區（ADIZ）內/.test(d.getElementById('adizWarnMsg').textContent), d.getElementById('adizWarnMsg').textContent);
    P.run('closeAdizWarn(false)');
    // 刪除路徑、存專案再打開時的發射場顯示
    P.run('changeFlightLaunch()'); pick('site');
    { const ss = d.getElementById('flightSiteSelect'); ss.value = [...ss.options].find(o => o.textContent === '陝西神木發射陣地').value; }
    P.run('closeFlightLaunchPicker(true)'); P.run('closeAdizWarn(false)');
    check('選發射陣地也只留它', shownSites() === '陝西神木發射陣地', shownSites());
    { const ws2 = P.run('JSON.stringify(collectWorkspace())'); P.run(`loadWorkspace(${ws2})`); }
    check('存專案再打開，路徑畫回來也只留選的發射陣地', drawn() && shownSites() === '陝西神木發射陣地', shownSites());
    P.run('deleteFlightPath()');
    check('刪除路徑後發射場全部回來', !drawn() && shownSites().split(',').length === 14, shownSites());
    // 只留首區的勾選框：取消勾選就全部顯示
    P.run('changeFlightLaunch()');
    check('只留首區預設勾選', d.getElementById('flightHideSites').checked === true);
    d.getElementById('flightHideSites').checked = false;
    P.run('closeFlightLaunchPicker(true)'); P.run('closeAdizWarn(false)');
    check('取消勾選只留首區，發射場全部顯示', drawn() && shownSites().split(',').length === 14 && !/先隱藏/.test(popup()), shownSites());
    { const ws3 = P.run('JSON.stringify(collectWorkspace())'); P.run(`loadWorkspace(${ws3})`); }
    check('存專案再打開，取消勾選的設定還在', P.run('flightHideSites') === false && shownSites().split(',').length === 14);
    // 我標記的點位當首區
    P.run('changeFlightLaunch()');
    check('沒有標記點位時不能選我標記的點位', d.querySelector('#flightModal input[value="mark"]').disabled && !d.getElementById('flightMarkEmpty').hidden);
    P.run('closeFlightLaunchPicker(false)');
    P.run(`promptAndRegisterPoint(L.latLng(30.5, 104.0), '成都測試點')`);
    P.run('changeFlightLaunch()');
    check('有標記點位就能選、列出名字', !d.querySelector('#flightModal input[value="mark"]').disabled && /成都測試點/.test(d.getElementById('flightMarkSelect').textContent), d.getElementById('flightMarkSelect').textContent);
    pick('mark'); d.getElementById('flightHideSites').checked = true;
    P.run('closeFlightLaunchPicker(true)'); P.run('closeAdizWarn(false)');
    check('選標記的點位當首區畫出路徑、發射場全部先隱藏', drawn() && /點位「成都測試點」 發射/.test(popup()) && P.run('flightLaunchPoint.kind') === 'mark' && shownSites() === '', popup().slice(0, 160));
    P.run('changeFlightLaunch()');
    check('再打開會記得選的點位', mode() === 'mark' && /成都測試點/.test(d.getElementById('flightMarkSelect').selectedOptions[0].textContent));
    P.run('closeFlightLaunchPicker(false)');
    check('沒有程式錯誤（飛行路徑）', P.state.errors.length === 0 && P.state.alerts.length === 0, [P.state.errors, P.state.alerts]);
  }
  // 禁航區卡片標題列：外面只有顯示、刪除、更多；字級和顏色在更多選單
  {
    const P = loadPage(HTML);
    await wait(400);
    const d = P.w.document;
    P.draw([ZONE], { now: Date.UTC(2026, 11, 20) });
    const card = d.querySelector('.area-card'), id = card.id;
    const outside = [...card.querySelectorAll('.header-actions > button')].map(b => b.className);
    check('卡片標題列外面只有顯示、刪除、更多', JSON.stringify(outside) === JSON.stringify(['btn-vis card-btn', 'btn-del card-btn', 'card-btn card-more-btn']), outside);
    const menu = d.getElementById('menu-' + id), more = d.getElementById('more-' + id);
    check('字級和顏色在更多選單裡', menu.hidden && menu.contains(d.getElementById('label-size-' + id)) && menu.contains(d.getElementById('colorbtn-' + id)) && menu.contains(d.getElementById('color-' + id)));
    const EMO = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    check('卡片標題列用線條圖示、沒有 emoji', !EMO.test(card.querySelector('.area-header').innerHTML) && /#zxi-eye"/.test(card.innerHTML) && /#zxi-trash"/.test(card.innerHTML) && /#zxi-more"/.test(card.innerHTML) && d.getElementById('zxi-palette'));
    more.click();
    check('按更多打開選單', !menu.hidden && more.getAttribute('aria-expanded') === 'true');
    menu.querySelectorAll('.lbl-size-btn')[1].click();
    check('選單裡按 A+ 會放大標籤字級、選單不關', +d.getElementById('label-size-' + id).textContent > 12 && !menu.hidden, d.getElementById('label-size-' + id).textContent);
    d.getElementById('colorbtn-' + id).click();
    check('選單裡按色塊打開顏色面板', !d.getElementById('colorPopover').hidden && !menu.hidden);
    P.run(`pickAreaColor('#2962ff')`);
    check('選了顏色會套用、選單還開著', d.getElementById('color-' + id).value === '#2962ff' && /#2962ff/.test(d.getElementById('colorbtn-' + id).style.cssText) && !menu.hidden);
    d.body.click();
    check('點選單外面會關起來', menu.hidden && more.getAttribute('aria-expanded') === 'false');
    more.click();
    d.dispatchEvent(new P.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    check('按 Esc 關選單', menu.hidden);
    const vis = d.getElementById('btn-vis-' + id);
    vis.click();
    check('按顯示會變成隱藏（虛線框、劃掉的眼睛）', /隱藏/.test(vis.textContent) && vis.classList.contains('hidden-state') && /#zxi-eye-off"/.test(vis.innerHTML));
    vis.click();
    check('再按一次顯示回來', /顯示/.test(vis.textContent) && !vis.classList.contains('hidden-state') && /#zxi-eye"/.test(vis.innerHTML));
    P.run('addAreaCard()');
    const ids = [...d.querySelectorAll('.area-card')].map(c => c.id);
    d.getElementById('more-' + ids[0]).click(); d.getElementById('more-' + ids[1]).click();
    check('一次只開一張卡片的選單', d.getElementById('menu-' + ids[0]).hidden && !d.getElementById('menu-' + ids[1]).hidden);
    check('沒有程式錯誤（卡片標題列）', P.state.errors.length === 0 && P.state.alerts.length === 0, [P.state.errors, P.state.alerts]);
  }
  let bad = 0;
  for (const r of results) { console.log((r.ok ? '✓ ' : '✗ ') + r.name); if (!r.ok) { bad++; if (r.detail !== undefined) console.log('   ', JSON.stringify(r.detail).slice(0, 400)); } }
  console.log(bad ? `\n${bad} 項不對` : `\n介面流程 ${results.length} 項都對 ✓`);
  process.exit(bad ? 1 : 0);
})();
