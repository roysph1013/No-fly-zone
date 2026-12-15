/** @OnlyCurrentDoc */
// ↑ 這行讓程式只要求「這一份試算表」的權限（不是你所有的檔案），Google 比較不會擋。
// Zone X 共享禁航區：伺服器端（Google Apps Script，綁在一份 Google 試算表上）
// - GET  ：回傳所有「結束後還沒超過 30 天」的禁航區（JSON）。
// - POST ：新增一個禁航區。形狀＋時間相同的只存一筆；欄位會先檢查，不合理的直接拒收。
// - POST action=revoke：把某一筆標成「已撤銷」（第 14 欄「撤銷時間」填上時間、第 15 欄「撤銷原因」填原因），
//   undo=true 則把這兩格清掉、恢復。
//   撤銷不刪列：同一個禁航區之後又被別人畫出來上傳，也會維持撤銷，不會又冒出來。
// - 每次新增時，順便刪掉結束超過 30 天的資料。
// 安裝方式見同資料夾的 README.md。最後一行是 json_ 函式的「}」。
const SHEET_NAME = '共享禁航區';
const KEEP_DAYS = 30;
const MAX_ROWS = 5000;          // 試算表最多保留幾筆，避免被灌爆
const MAX_POINTS = 300;
const MAX_TEXT = 4000;
const DAY_MS = 864e5;
const TYPES = ['polygon', 'circle', 'sector', 'line'];
const HEADERS = ['id', '上傳時間', '開始', '結束', '形狀', '標題', '海域', '用途', '管制類別', '時間文字', '每日時段', '座標', '原文', '撤銷時間', '撤銷原因'];
const REVOKED_COL = 14;         // 「撤銷時間」在第 14 欄（N 欄）；空白＝沒撤銷；「撤銷原因」在第 15 欄（O 欄）
const MAX_REASON = 200;

function doGet() {
  const sheet = getSheet_();
  const cutoff = Date.now() - KEEP_DAYS * DAY_MS;
  const zones = [];
  const last = sheet.getLastRow();
  if (last > 1) {
    const rows = sheet.getRange(2, 1, last - 1, HEADERS.length).getValues();
    rows.forEach(r => {
      const end = toMs_(r[3]);
      if (!r[0] || !(end >= cutoff)) return;
      let geom;
      try { geom = JSON.parse(r[11]); } catch (e) { return; }
      zones.push({
        id: String(r[0]), created: toMs_(r[1]), start: toMs_(r[2]), end: end, type: String(r[4]),
        title: String(r[5]), location: String(r[6]), purpose: String(r[7]), controlType: String(r[8]),
        timeText: String(r[9]), daily: String(r[10]), geom: geom, text: String(r[12]),
        revoked: r[13] === '' || r[13] == null ? 0 : (toMs_(r[13]) || 1),
        revokeReason: r[13] === '' || r[13] == null ? '' : String(r[14] == null ? '' : r[14])
      });
    });
  }
  // features 讓網頁知道伺服器已經支援撤銷（舊版伺服器沒有這一項，網頁就不顯示撤銷鈕）
  return json_({ ok: true, now: Date.now(), features: ['revoke'], zones: zones });
}

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad json' }); }
  if (body && body.action === 'revoke') return revoke_(String(body.id || ''), !!body.undo, body.reason);
  const z = clean_(body && body.zone);
  if (!z) return json_({ ok: false, error: 'invalid zone' });

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return json_({ ok: false, error: 'busy' });
  try {
    const sheet = getSheet_();
    removeOld_(sheet);
    const last = sheet.getLastRow();
    const ids = last > 1 ? sheet.getRange(2, 1, last - 1, 1).getValues().map(r => String(r[0])) : [];
    if (ids.indexOf(z.id) >= 0) return json_({ ok: true, id: z.id, duplicate: true });
    if (ids.length >= MAX_ROWS) return json_({ ok: false, error: 'full' });
    sheet.appendRow([
      z.id, new Date(), new Date(z.start), new Date(z.end), z.type,
      txt_(z.title), txt_(z.location), txt_(z.purpose), txt_(z.controlType),
      txt_(z.timeText), txt_(z.daily), txt_(JSON.stringify(z.geom)), txt_(z.text)
    ]);
    return json_({ ok: true, id: z.id });
  } finally {
    lock.releaseLock();
  }
}

// 撤銷（或 undo=true 恢復）一筆共享禁航區：只改那一列的「撤銷時間」「撤銷原因」，其他欄位不動
function revoke_(id, undo, reason) {
  if (!/^[0-9a-f]{24}$/.test(id)) return json_({ ok: false, error: 'bad id' });
  reason = String(reason == null ? '' : reason).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, MAX_REASON);
  if (!undo && !reason) return json_({ ok: false, error: 'no reason' });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return json_({ ok: false, error: 'busy' });
  try {
    const sheet = getSheet_();
    const last = sheet.getLastRow();
    const ids = last > 1 ? sheet.getRange(2, 1, last - 1, 1).getValues().map(r => String(r[0])) : [];
    const i = ids.indexOf(id);
    if (i < 0) return json_({ ok: false, error: 'not found' });
    const cells = sheet.getRange(i + 2, REVOKED_COL, 1, 2);
    const when = new Date();
    if (undo) cells.clearContent(); else cells.setValues([[when, txt_(reason)]]);
    return json_({ ok: true, id: id, revoked: undo ? 0 : when.getTime(), revokeReason: undo ? '' : reason });
  } finally {
    lock.releaseLock();
  }
}

// 檢查並整理上傳的資料；不合理就回傳 null
function clean_(z) {
  if (!z || typeof z !== 'object') return null;
  const now = Date.now();
  const type = String(z.type);
  if (TYPES.indexOf(type) < 0) return null;
  const start = Number(z.start), end = Number(z.end);
  if (!isFinite(start) || !isFinite(end) || end <= start) return null;
  if (end - start > 400 * DAY_MS) return null;
  if (end < now - KEEP_DAYS * DAY_MS || start > now + 400 * DAY_MS) return null;

  const g = z.geom || {};
  const r5 = v => Math.round(v * 1e5) / 1e5;
  const okLatLon = p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
  let geom;
  if (type === 'circle') {
    const r = Number(g.r);
    if (!okLatLon(g.c) || !(r > 0 && r <= 1000)) return null;
    geom = { c: [r5(+g.c[0]), r5(+g.c[1])], r: r };
  } else {
    if (!Array.isArray(g.p)) return null;
    const minPts = type === 'line' ? 2 : 3;
    if (g.p.length < minPts || g.p.length > MAX_POINTS || !g.p.every(okLatLon)) return null;
    geom = { p: g.p.map(p => [r5(+p[0]), r5(+p[1])]) };
  }

  const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n);
  return {
    id: zoneId_(type, start, end, geom), type: type, start: start, end: end, geom: geom,
    title: s(z.title, 120), location: s(z.location, 120), purpose: s(z.purpose, 120), controlType: s(z.controlType, 20),
    timeText: s(z.timeText, 200), daily: s(z.daily, 20), text: s(z.text, MAX_TEXT)
  };
}

// 形狀＋時間相同就是同一個禁航區（座標取到小數第 3 位，跟網頁端算法一致）
function zoneId_(type, start, end, geom) {
  const r3 = v => (Math.round(v * 1e3) / 1e3).toFixed(3);
  const pts = geom.c ? r3(geom.c[0]) + ',' + r3(geom.c[1]) + ',r' + Number(geom.r).toFixed(2)
                     : geom.p.map(p => r3(p[0]) + ',' + r3(p[1])).join(';');
  const key = [type, start, end, pts].join('|');
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, key, Utilities.Charset.UTF_8);
  return digest.slice(0, 12).map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
}

// 刪掉結束超過 30 天的資料（由下往上刪，列號才不會亂掉）
function removeOld_(sheet) {
  const last = sheet.getLastRow();
  if (last < 2) return;
  const cutoff = Date.now() - KEEP_DAYS * DAY_MS;
  const ends = sheet.getRange(2, 4, last - 1, 1).getValues();
  for (let i = ends.length - 1; i >= 0; i--) {
    if (toMs_(ends[i][0]) < cutoff) sheet.deleteRow(i + 2);
  }
}

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  // 舊的試算表沒有「撤銷時間」「撤銷原因」標題，補在第一列的空白格（不動其他資料）
  const head = sheet.getRange(1, REVOKED_COL, 1, 2);
  const hv = head.getValues()[0];
  if (hv[0] === '' || hv[1] === '') head.setValues([[hv[0] === '' ? HEADERS[REVOKED_COL - 1] : hv[0], hv[1] === '' ? HEADERS[REVOKED_COL] : hv[1]]]);
  return sheet;
}

// 文字前面加 ' ，試算表就不會把它當成公式或日期
function txt_(v) { return "'" + String(v == null ? '' : v); }

function toMs_(v) {
  if (v instanceof Date) return v.getTime();
  const n = Number(v);
  return isFinite(n) ? n : NaN;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
