/**
 * 恋愛アクションリスト：受講生の進捗を集める Google Apps Script（バージョン 3）
 *
 * 初めて使うとき（くわしくは action-list/gas/README.md）
 *  1. スプレッドシートの「拡張機能」→「Apps Script」に、このファイルの中身を全部貼り付けて保存
 *  2. 関数「setup」を選んで実行（初回は許可を求められる）
 *  3. 「デプロイ」→「新しいデプロイ」→ ウェブアプリ（実行：自分 ／ アクセス：全員）
 *
 * コードを貼り替えたとき
 *  「デプロイ」→「デプロイを管理」→ アプリが使っているデプロイ（URL の末尾で確認）→ 鉛筆 →「新バージョン」→「デプロイ」
 *  シートの見出しやリンクの更新は、次の通信で自動的に行われます。
 */

const VERSION = 3;   // アプリ側はこの番号で「Apps Script が新しいか」を確かめる

const ROSTER = '受講生';     // 受講生の名簿（アプリから自動で増える／講師が直接書いてもよい）
const PROGRESS = '進捗';     // アプリが自動で書く
const TEACHERS = '講師';     // 講師ごとのパスワードと、見られる範囲
const ROSTER_HEAD = ['名前', '受講生コード', '進捗リンク', '担当講師', '状態', 'メモ', '登録日'];
const PROGRESS_HEAD = ['受講生コード', '名前', '進捗リンク', '最終更新', 'ビジュアル', 'アプリ', 'デート', '全体', '完了数', '完了した項目ID', '担当講師', '経過日数'];
const TEACHER_HEAD = ['講師名', 'パスワード', '見られる範囲', 'メモ'];
const SCOPE_ALL = '全員', SCOPE_MINE = '担当のみ';
const STALE_DAYS = 7;

// 「進捗を見る」リンクの開き先：講師用ページ（講師のパスワードで入った人だけが見られる）
const APP_URL = 'https://junyeg719-debug.github.io/-AI/action-list/';
function viewLink_(code) { return '=HYPERLINK("' + APP_URL + 'teacher.html?c=' + encodeURIComponent(code) + '","進捗を見る")'; }

// ---------- メニュー ----------
function onOpen() {
  SpreadsheetApp.getUi().createMenu('アクションリスト')
    .addItem('講師を追加（パスワード発行）', 'issueTeacherPasswords')
    .addItem('受講生コードを発行', 'issueCodes')
    .addItem('進捗リンクを入れ直す', 'fillLinks')
    .addSeparator()
    .addItem('管理者パスワードを表示', 'showKey')
    .addItem('管理者パスワードを作り直す', 'resetKey')
    .addItem('動作確認', 'selfCheck')
    .addSeparator()
    .addItem('初期設定（最初に1回）', 'setup')
    .addToUi();
}

function setup() {
  upgrade_();
  const props = PropertiesService.getScriptProperties();
  SpreadsheetApp.getActive().setActiveSheet(table_(TEACHERS, TEACHER_HEAD).sh);
  SpreadsheetApp.getUi().alert(
    '初期設定が終わりました。\n\n' +
    '1.「講師」シートの A列に講師の名前を書き、メニュー「アクションリスト」→「講師を追加（パスワード発行）」\n' +
    '   C列「見られる範囲」：担当のみ（担当の受講生だけ）／全員\n' +
    '2. 管理者パスワード（全員を見られる）：' + props.getProperty('TEACHER_KEY') + '\n\n' +
    'このあと「デプロイ」→「新しいデプロイ」でウェブアプリとして公開してください。');
}

function issueTeacherPasswords() {
  upgrade_();
  const t = table_(TEACHERS, TEACHER_HEAD);
  const used = new Set(rows_(t).map(r => str_(r.get('パスワード'))).filter(Boolean));
  let n = 0;
  rows_(t).forEach(r => {
    if (str_(r.get('講師名')) && !str_(r.get('パスワード'))) {
      let p; do { p = randomCode_(10); } while (used.has(p));
      used.add(p);
      const o = { 'パスワード': p };
      if (!str_(r.get('見られる範囲'))) o['見られる範囲'] = SCOPE_MINE;
      setCells_(t, r.row, o); n++;
    }
  });
  SpreadsheetApp.getUi().alert(n
    ? n + '人分のパスワードを発行しました。B列のパスワードを各講師に伝えてください。\n講師用ページ：' + APP_URL + 'teacher.html\n\n使えなくしたいときは、その行のパスワードを消すか書き換えてください。'
    : '新しく発行する講師はいませんでした（名前があってパスワードが空の行に発行します）。');
}

function issueCodes() {
  upgrade_();
  const t = table_(ROSTER, ROSTER_HEAD);
  const used = new Set(rows_(t).map(r => str_(r.get('受講生コード')).toUpperCase()).filter(Boolean));
  let n = 0;
  rows_(t).forEach(r => {
    if (str_(r.get('名前')) && !str_(r.get('受講生コード'))) {
      let c; do { c = randomCode_(8); } while (used.has(c));
      used.add(c);
      const o = { '受講生コード': c, '進捗リンク': viewLink_(c), '登録日': new Date() };
      if (!str_(r.get('状態'))) o['状態'] = '受講中';
      setCells_(t, r.row, o); n++;
    }
  });
  SpreadsheetApp.getUi().alert(n ? n + '人分のコードを発行しました。' : '新しく発行する人はいませんでした（名前があってコードが空の行に発行します）。');
}

function fillLinks() { const n = fillLinks_(); SpreadsheetApp.getUi().alert(n + '件の「進捗を見る」リンクを入れました。'); }

function showKey() {
  const k = PropertiesService.getScriptProperties().getProperty('TEACHER_KEY');
  SpreadsheetApp.getUi().alert(k ? '管理者パスワード（全員を見られる）：' + k + '\n\n講師ごとのパスワードは「講師」シートで発行します。' : '先に「初期設定」を実行してください。');
}

function resetKey() {
  const k = randomCode_(10);
  PropertiesService.getScriptProperties().setProperty('TEACHER_KEY', k);
  SpreadsheetApp.getUi().alert('新しい管理者パスワード：' + k + '\n\n前のパスワードは使えなくなりました。');
}

function selfCheck() {
  upgrade_();
  const r = rows_(table_(ROSTER, ROSTER_HEAD)).length;
  const t = teachers_().length;
  SpreadsheetApp.getUi().alert('Apps Script バージョン ' + VERSION + '（このコードは保存されています）\n受講生：' + r + '人 ／ パスワードのある講師：' + t + '人\n\n' +
    'アプリから使われるのは「デプロイ」した版です。コードを貼り替えたら「デプロイを管理」→ 鉛筆 →「新バージョン」を忘れずに。');
}

// ---------- ウェブアプリ ----------
function doGet() { return json_({ ok: true, app: 'love-action-list', version: VERSION }); }

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: '送られた内容を読み取れませんでした' }); }
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    autoUpgrade_();
    const fn = { ping: ping_, teachers: teacherNames_, create: create_, register: register_, sync: sync_, list: list_, view: view_ }[req.action];
    if (!fn) return json_({ ok: false, error: '不明な操作です（Apps Script を新しいバージョンでデプロイしてください）', version: VERSION });
    const out = fn(req) || {};
    out.version = VERSION;
    return json_(out);
  } catch (err) {
    return json_({ ok: false, error: 'サーバーで問題が起きました：' + err.message, version: VERSION });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

function ping_() { return { ok: true }; }

// 受講生が最初の登録で担当講師を選べるように、名前だけ返す（パスワードは返さない）
function teacherNames_() { return { ok: true, teachers: teachers_().map(t => t.name) }; }

// 受講生がアプリで名前を登録したとき：名簿に1行足して、受講生コードを返す
function create_(req) {
  const name = str_(req.name).slice(0, 40);
  if (!name) return { ok: false, error: '名前を入れてください' };
  const names = teachers_().map(t => t.name);
  const teacher = names.indexOf(str_(req.teacher)) >= 0 ? str_(req.teacher) : '';
  const t = table_(ROSTER, ROSTER_HEAD);
  const used = new Set(rows_(t).map(r => str_(r.get('受講生コード')).toUpperCase()));
  let c; do { c = randomCode_(8); } while (used.has(c));
  appendObj_(t, { '名前': name, '受講生コード': c, '進捗リンク': viewLink_(c), '担当講師': teacher, '状態': '受講中', 'メモ': 'アプリから登録', '登録日': new Date() });
  return { ok: true, code: c, name: name, teacher: teacher };
}

// 受講生のコードで、その人のチェックを返す（コードは本人だけが知っている）
function register_(req) {
  const st = student_(req.code);
  if (!st) return { ok: false, error: '受講生コードが見つかりません。講師に確認してください' };
  if (st.status === '停止') return { ok: false, error: 'この受講生コードは現在使えません。講師に確認してください' };
  const p = progressOf_(st.code);
  return { ok: true, name: st.name, teacher: st.teacher, checked: p ? p.checked : [] };
}

function sync_(req) {
  const st = student_(req.code);
  if (!st) return { ok: false, error: '受講生コードが見つかりません。講師に確認してください' };
  if (st.status === '停止') return { ok: false, error: 'この受講生コードは現在使えません' };
  const ids = (Array.isArray(req.checked) ? req.checked : []).map(String).filter(s => /^[a-z]{1,8}[0-9a-f_]{2,14}$/i.test(s)).slice(0, 2000);
  const s = req.stats || {};
  const pct = o => (o && o.n) ? Math.round(o.d / o.n * 1000) / 1000 : 0;
  const t = table_(PROGRESS, PROGRESS_HEAD);
  const hit = rows_(t).find(r => str_(r.get('受講生コード')).toUpperCase() === st.code);
  const row = hit ? hit.row : t.sh.getLastRow() + 1;
  const o = {
    '受講生コード': st.code, '名前': st.name, '進捗リンク': viewLink_(st.code), '最終更新': new Date(),
    'ビジュアル': pct(s.visual), 'アプリ': pct(s.app), 'デート': pct(s.date), '全体': pct(s.total),
    '完了数': ids.length, '完了した項目ID': ids.join(','), '担当講師': st.teacher,
    '経過日数': '=IF(' + a1_(t, '最終更新', row) + '="","",INT(NOW()-' + a1_(t, '最終更新', row) + '))'
  };
  if (hit) writeRow_(t, hit, o); else appendObj_(t, o);
  return { ok: true, savedAt: new Date().toISOString() };
}

// 講師用：パスワードで入った講師に、見てよい受講生の一覧を返す
function list_(req) {
  const me = auth_(req.key);
  if (!me) return { ok: false, error: 'パスワードが違います', auth: false };
  const prog = {};
  rows_(table_(PROGRESS, PROGRESS_HEAD)).forEach(r => { prog[str_(r.get('受講生コード')).toUpperCase()] = r; });
  const students = roster_().filter(s => canSee_(me, s)).map(s => studentOut_(s, prog[s.code]));
  return { ok: true, me: me, students: students };
}

function view_(req) {
  const me = auth_(req.key);
  if (!me) return { ok: false, error: 'パスワードが違います', auth: false };
  const st = student_(req.code);
  if (!st || !canSee_(me, st)) return { ok: false, error: 'この受講生は見られません（担当外か、コードが違います）' };
  const hit = rows_(table_(PROGRESS, PROGRESS_HEAD)).find(r => str_(r.get('受講生コード')).toUpperCase() === st.code);
  return { ok: true, me: me, student: studentOut_(st, hit) };
}

// ---------- 権限 ----------
function teachers_() {
  return rows_(table_(TEACHERS, TEACHER_HEAD))
    .map(r => ({ name: str_(r.get('講師名')), pass: str_(r.get('パスワード')), scope: str_(r.get('見られる範囲')) === SCOPE_ALL ? SCOPE_ALL : SCOPE_MINE }))
    .filter(t => t.name && t.pass);
}
function auth_(key) {
  key = str_(key);
  if (!key) return null;
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get('authFails') || 0);
  if (fails >= 30) return null;   // 1分間にまちがいが続いたら、しばらく受け付けない（総当たり対策）
  const admin = PropertiesService.getScriptProperties().getProperty('TEACHER_KEY');
  let me = null;
  if (admin && key === admin) me = { name: '管理者', scope: SCOPE_ALL };
  else { const t = teachers_().find(x => x.pass === key); if (t) me = { name: t.name, scope: t.scope }; }
  if (!me) cache.put('authFails', String(fails + 1), 60);
  return me;
}
function canSee_(me, st) { return me.scope === SCOPE_ALL || (st.teacher && st.teacher === me.name); }

// ---------- データ ----------
function roster_() {
  return rows_(table_(ROSTER, ROSTER_HEAD))
    .map(r => ({ name: str_(r.get('名前')), code: str_(r.get('受講生コード')).toUpperCase(), teacher: str_(r.get('担当講師')), status: str_(r.get('状態')), registered: r.get('登録日') }))
    .filter(s => s.code);
}
function student_(code) {
  const c = str_(code).toUpperCase();
  return c ? (roster_().find(s => s.code === c) || null) : null;
}
function progressOf_(code) {
  const hit = rows_(table_(PROGRESS, PROGRESS_HEAD)).find(r => str_(r.get('受講生コード')).toUpperCase() === code);
  return hit ? { checked: parseIds_(hit.get('完了した項目ID')), updatedAt: hit.get('最終更新') } : null;
}
function studentOut_(s, p) {
  const u = p && p.get('最終更新');
  return { code: s.code, name: s.name, teacher: s.teacher, status: s.status,
           updatedAt: u ? new Date(u).toISOString() : null, checked: p ? parseIds_(p.get('完了した項目ID')) : [] };
}

// ---------- シートの更新（見出しの追加・リンク・書式） ----------
function autoUpgrade_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('SCHEMA') !== String(VERSION)) upgrade_();
}
function upgrade_() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('TEACHER_KEY')) props.setProperty('TEACHER_KEY', randomCode_(10));
  const r = table_(ROSTER, ROSTER_HEAD), p = table_(PROGRESS, PROGRESS_HEAD), t = table_(TEACHERS, TEACHER_HEAD);
  const range = (tb, k) => tb.sh.getRange(2, tb.col[k], Math.max(tb.sh.getMaxRows() - 1, 1), 1);
  range(r, '状態').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['受講中', '終了', '停止'], true).setAllowInvalid(true).build());
  range(t, '見られる範囲').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList([SCOPE_MINE, SCOPE_ALL], true).setAllowInvalid(false).build());
  ['ビジュアル', 'アプリ', 'デート', '全体'].forEach(k => range(p, k).setNumberFormat('0%'));
  range(p, '最終更新').setNumberFormat('yyyy/mm/dd hh:mm');
  range(r, '登録日').setNumberFormat('yyyy/mm/dd');
  // 進捗：経過日数の式と、7日以上更新がない人を赤くする
  rows_(p).forEach(row => { if (!String(row.get('経過日数')).length || typeof row.get('経過日数') !== 'number') {
    p.sh.getRange(row.row, p.col['経過日数']).setFormula('=IF(' + a1_(p, '最終更新', row.row) + '="","",INT(NOW()-' + a1_(p, '最終更新', row.row) + '))'); } });
  const stale = range(p, '経過日数');
  const rules = p.sh.getConditionalFormatRules().filter(x => !x.getRanges().some(g => g.getColumn() === p.col['経過日数']));
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThanOrEqualTo(STALE_DAYS).setBackground('#fde2df').setFontColor('#c0392b').setRanges([stale]).build());
  p.sh.setConditionalFormatRules(rules);
  // 担当講師を名簿から進捗にも写す
  const roster = {}; roster_().forEach(s => { roster[s.code] = s; });
  rows_(p).forEach(row => { const s = roster[str_(row.get('受講生コード')).toUpperCase()]; if (s && str_(row.get('担当講師')) !== s.teacher) p.sh.getRange(row.row, p.col['担当講師']).setValue(s.teacher); });
  fillLinks_();
  props.setProperty('SCHEMA', String(VERSION));
}
function fillLinks_() {
  let n = 0;
  [[ROSTER, ROSTER_HEAD], [PROGRESS, PROGRESS_HEAD]].forEach(([name, head]) => {
    const t = table_(name, head);
    rows_(t).forEach(r => { const c = str_(r.get('受講生コード')).toUpperCase(); if (c) { t.sh.getRange(r.row, t.col['進捗リンク']).setFormula(viewLink_(c)); n++; } });
  });
  return n;
}

// ---------- 表の読み書き（見出しの名前で列を探すので、列を並べ替えてもずれない） ----------
function table_(name, head) {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#eef2f6');
    sh.setFrozenRows(1);
  }
  let row1 = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(str_);
  const missing = head.filter(h => row1.indexOf(h) < 0);
  if (missing.length) {
    const start = row1.filter(Boolean).length ? sh.getLastColumn() + 1 : 1;
    sh.getRange(1, start, 1, missing.length).setValues([missing]).setFontWeight('bold').setBackground('#eef2f6');
    row1 = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(str_);
  }
  const col = {}; row1.forEach((h, i) => { if (h && !col[h]) col[h] = i + 1; });
  return { sh: sh, col: col, width: row1.length };
}
function rows_(t) {
  const n = t.sh.getLastRow() - 1; if (n < 1) return [];
  const vals = t.sh.getRange(2, 1, n, t.width).getValues();
  const fx = t.sh.getRange(2, 1, n, t.width).getFormulas();
  return vals.map((v, i) => ({ row: i + 2, v: v, f: fx[i], get: k => t.col[k] ? v[t.col[k] - 1] : '' }));
}
function setCells_(t, row, o) {
  Object.keys(o).forEach(k => { if (!t.col[k]) return; const c = t.sh.getRange(row, t.col[k]); typeof o[k] === 'string' && o[k].charAt(0) === '=' ? c.setFormula(o[k]) : c.setValue(o[k]); });
}
function writeRow_(t, hit, o) {
  const arr = hit.v.map((x, i) => hit.f[i] || x);   // 既存の式は式のまま残す
  Object.keys(o).forEach(k => { if (t.col[k]) arr[t.col[k] - 1] = o[k]; });
  t.sh.getRange(hit.row, 1, 1, arr.length).setValues([arr]);
}
function appendObj_(t, o) {
  const arr = new Array(t.width).fill('');
  Object.keys(o).forEach(k => { if (t.col[k]) arr[t.col[k] - 1] = o[k]; });
  t.sh.appendRow(arr);
}
function a1_(t, k, row) { let n = t.col[k], s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s + row; }
function str_(x) { return String(x == null ? '' : x).trim(); }
function parseIds_(s) { return String(s || '').split(',').map(x => x.trim()).filter(Boolean); }
function randomCode_(len) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 見間違えやすい 0/O・1/I は使わない
  let s = ''; for (let i = 0; i < len; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
  return s;
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
