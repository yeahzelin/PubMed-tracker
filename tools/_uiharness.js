'use strict';
/*
 * 设置面板「在线分区表」那块 UI 的无浏览器测试。
 *
 * 只实现 el()/icon() 真正用到的那点 DOM，然后把 paneJournalOnline 整个构建
 * 出来，模拟点击验证勾选状态机：整选大类要清掉冗余小类、半选态、反选、
 * 口腔预设、搜索过滤、换库清空勾选、拉取写回配置。
 *
 * 用法：node tools/_uiharness.js
 */

const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'journal-data-out');
const PORT = 8898;
const BASE = 'http://127.0.0.1:' + PORT + '/';

/* ---------- 极简 DOM ---------- */
class FakeNode {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parent = null;
    this.style = {};
    this.dataset = {};
    this.attrs = {};
    this.listeners = {};
    this._text = '';
    this.classList = {
      _s: new Set(),
      add: (c) => this.classList._s.add(c),
      contains: (c) => this.classList._s.has(c),
      toString: () => Array.from(this.classList._s).join(' ')
    };
  }
  appendChild(n) { n.parent = this; this.children.push(n); return n; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  setAttribute(k, v) { this.attrs[k] = v; if (k === 'value') this.value = v; if (k === 'type') this.type = v; }
  getAttribute(k) { return this.attrs[k]; }
  get textContent() {
    if (this.children.length) return this.children.map(c => c.textContent).join('');
    return this._text;
  }
  set textContent(v) { this.children = []; this._text = String(v); }
  fire(type) { (this.listeners[type] || []).forEach(fn => fn.call(this, { target: this })); }
  // 深度优先收集
  walk(out) { out = out || []; out.push(this); this.children.forEach(c => c.walk(out)); return out; }
  find(pred) { return this.walk().filter(pred); }
}
class FakeText extends FakeNode {
  constructor(t) { super('#text'); this._text = t; }
}
global.Node = FakeNode;
global.document = {
  createElement: (t) => new FakeNode(t),
  createElementNS: (ns, t) => new FakeNode(t),
  createTextNode: (t) => new FakeText(t)
};

/* ---------- 其它桩 ---------- */
global.i18n = (k) => k;
let toasts = [];
global.toast = (msg, kind) => { toasts.push({ msg, kind }); };
let rescored = 0;
global.rescoreAll = () => { rescored++; return Promise.resolve(); };

const savedCfg = { journalOnline: { src: '', base: '', edition: '', groups: [], subs: [], updated: '', count: 0 } };
let saveCount = 0;
global.Settings = {
  data: { activeDomains: null, journalOverrides: [] },
  get: () => savedCfg,
  save: () => { saveCount++; }
};
global.Store = { mode: () => 'idb' };

const fakeDb = new Map();
global.JRStore = {
  durable: () => true,
  capacity: () => Infinity,
  getMeta: () => Promise.resolve(fakeDb.get('meta') || null),
  setMeta: (m) => { m ? fakeDb.set('meta', m) : fakeDb.delete('meta'); return Promise.resolve(true); },
  replaceChunks: (chunks) => {
    for (const k of Array.from(fakeDb.keys())) if (k.startsWith('rows:')) fakeDb.delete(k);
    chunks.forEach(c => fakeDb.set('rows:' + c.id, c.rows));
    return Promise.resolve(true);
  },
  allRows: () => {
    let out = [];
    for (const [k, v] of fakeDb) if (k.startsWith('rows:')) out = out.concat(v);
    return Promise.resolve(out);
  },
  clear: () => { fakeDb.clear(); return Promise.resolve(true); }
};

/* ---------- 载入被测代码 ---------- */
function load(rel, exportNames) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const exp = exportNames.map(n => 'global.' + n + ' = ' + n + ';').join('\n');
  eval(code + '\n' + exp);
}
load('src/js/util.js', ['el', 'icon', 'svgEl', 'appendKids']);
load('src/js/journals.js', [
  'jrParseSource', 'jrFetchManifest', 'jrEdition', 'jrEstimate', 'jrPlanFetch',
  'jrPullSelection', 'jrOnlineApply', 'jrOnlineClear', 'jrOnlineInfo',
  'jrBuildIndex', 'lookupJournal', 'parseCsvLine', 'JR_DEFAULT_REPO'
]);
// settings.js 很大，只把要测的两个函数摘出来跑；其余依赖用桩顶上
const settingsSrc = fs.readFileSync(path.join(ROOT, 'src/js/settings.js'), 'utf8');
const fnStart = settingsSrc.indexOf('function paneJournalOnline');
const fnEnd = settingsSrc.indexOf('/* ------------------------------ 数据备份', fnStart);
if (fnStart < 0 || fnEnd < 0) throw new Error('paneJournalOnline 边界标记找不到了，请同步更新本测试');
const paneSrc = settingsSrc.slice(fnStart, fnEnd);
eval(paneSrc + '\nglobal.paneJournalOnline = paneJournalOnline;');

/* ---------- 断言 ---------- */
let pass = 0, fail = 0;
function ok(c, label, extra) {
  if (c) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
function section(t) { console.log('\n=== ' + t + ' ==='); }
const wait = (ms) => new Promise(r => setTimeout(r, ms));

/* ---------- 静态服务 ---------- */
const server = http.createServer((req, res) => {
  const p = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = path.normalize(path.join(DATA, p));
  if (!file.startsWith(DATA)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Access-Control-Allow-Origin': '*' });
    res.end(data);
  });
});

/* ---------- 测试 ---------- */
async function run() {
  section('构建面板');
  let changedCalls = 0;
  const pane = paneJournalOnline(() => { changedCalls++; });
  ok(pane instanceof FakeNode, 'paneJournalOnline 返回节点');

  const all = pane.walk();
  const inputs = all.filter(n => n.tagName === 'INPUT');
  const buttons = all.filter(n => n.tagName === 'BUTTON');
  const srcIn = inputs[0];
  const byText = (t) => buttons.filter(b => b.textContent.indexOf(t) >= 0)[0];

  ok(srcIn && srcIn.attrs.placeholder.indexOf('yeahzelin/journal-rank-data') === 0,
    '仓库输入框默认提示指向默认库', srcIn && srcIn.attrs.placeholder);
  ok(!!byText('读取目录'), '有「读取目录」按钮');
  ok(!!byText('拉取并缓存到本地'), '有「拉取并缓存」按钮');
  ok(!!byText('口腔医学预设'), '有「口腔医学预设」按钮');

  const bodyDiv = all.filter(n => n.style.display === 'none' && n.style.marginTop === '12px')[0];
  ok(!!bodyDiv, '主体区初始隐藏');

  /* --- 读取目录 --- */
  section('读取目录');
  srcIn.value = BASE;
  byText('读取目录').fire('click');
  await wait(400);

  ok(bodyDiv.style.display === 'block', '读取成功后主体展开', bodyDiv.style.display);
  const sel = pane.walk().filter(n => n.tagName === 'SELECT')[0];
  ok(sel && sel.children.length === 2, '版本下拉两个选项', sel && sel.children.length);
  ok(sel.children[0].textContent.indexOf('中科院分区表升级版 2025') === 0, '版本标签正确', sel.children[0].textContent);
  ok(savedCfg.journalOnline.src === BASE, '仓库地址已写回设置', savedCfg.journalOnline.src);

  const groupChecks = () => pane.walk().filter(n => n.tagName === 'INPUT' && n.type === 'checkbox');
  ok(groupChecks().length > 21, '树已渲染出复选框 ' + groupChecks().length + ' 个');

  const summaryOf = () => pane.walk()
    .filter(n => n.classList.contains('hint') && /尚未勾选|已选 /.test(n.textContent))
    .map(n => n.textContent)[0] || '';
  ok(/尚未勾选/.test(summaryOf()), '初始提示「尚未勾选」', summaryOf());

  /* --- 勾一个大类 --- */
  section('勾选大类');
  // 树里第一个 checkbox 就是第一个大类（medicine，条目最多）
  let cbs = groupChecks();
  cbs[0].checked = true;
  cbs[0].fire('change');
  let sm = summaryOf();
  ok(/已选 1 个大类/.test(sm), '摘要显示 1 个大类', sm);
  ok(/5603 条期刊/.test(sm), '预估条数正确', sm);
  ok(/需下载 1 个文件/.test(sm), '只下 1 个文件', sm);

  /* --- 整选大类应清掉本大类下的小类勾选 --- */
  section('整选大类时清理冗余小类');
  // 先取消，勾一个小类，再整选大类
  cbs = groupChecks(); cbs[0].checked = false; cbs[0].fire('change');
  // 展开第一个大类
  const caret = pane.walk().filter(n => n.tagName === 'BUTTON' && /个小类$/.test(n.textContent))[0];
  ok(/^▸/.test(caret.textContent), '折叠箭头初始为收起态', caret.textContent);
  caret.fire('click');
  ok(/^▾/.test(caret.textContent), '点击后变展开态', caret.textContent);

  let subBoxes = pane.walk().filter(n => n.tagName === 'INPUT' && n.type === 'checkbox');
  // 第 0 个是大类，后面紧跟它的小类
  subBoxes[1].checked = true; subBoxes[1].fire('change');
  sm = summaryOf();
  ok(/已选 0 个大类 · 1 个小类/.test(sm), '只勾小类时摘要正确', sm);

  cbs = groupChecks();
  ok(cbs[0].indeterminate === true, '大类显示半选态');
  cbs[0].checked = true; cbs[0].fire('change');
  sm = summaryOf();
  ok(/已选 1 个大类 · 0 个小类/.test(sm), '整选大类后小类勾选被清空', sm);

  /* --- 大类整选时小类应禁用 --- */
  const afterAll = pane.walk().filter(n => n.tagName === 'INPUT' && n.type === 'checkbox');
  ok(afterAll[1].disabled === true && afterAll[1].checked === true,
    '整选后小类变成禁用且勾上', { d: afterAll[1].disabled, c: afterAll[1].checked });

  /* --- 全选 / 全不选 / 反选 --- */
  section('工具条');
  const btn = (t) => pane.walk().filter(n => n.tagName === 'BUTTON' && n.textContent === t)[0];
  btn('全选').fire('click');
  sm = summaryOf();
  ok(/已选 21 个大类/.test(sm), '全选 21 个大类', sm);
  ok(/21772 条期刊/.test(sm), '全选条数 = cas2025 总量', sm);

  btn('反选').fire('click');
  ok(/已选 0 个大类/.test(sm = summaryOf()) || /尚未勾选/.test(sm), '全选后反选 = 全不选', sm);

  btn('全不选').fire('click');
  ok(/尚未勾选/.test(summaryOf()), '全不选生效');

  btn('全选').fire('click');
  // 取消一个再反选
  cbs = groupChecks(); cbs[0].checked = false; cbs[0].fire('change');
  btn('反选').fire('click');
  ok(/已选 1 个大类/.test(summaryOf()), '反选只留下刚取消的那个', summaryOf());

  /* --- 口腔预设 --- */
  section('口腔医学预设');
  toasts = [];
  btn('口腔医学预设').fire('click');
  sm = summaryOf();
  ok(/已选 0 个大类 · 3 个小类/.test(sm), '命中 3 个口腔相关小类', sm);
  ok(/约 278 条期刊/.test(sm), '预估 278 条（牙科 157 + 耳鼻喉 66 + 行为科学 55）', sm);
  ok(toasts.length === 1 && /已选中口腔相关小类/.test(toasts[0].msg), '给出 toast 提示', toasts[0]);

  /* --- 搜索过滤 --- */
  section('搜索过滤');
  const searchIn = pane.walk().filter(n => n.tagName === 'INPUT' && n.attrs.placeholder && /搜索学科/.test(n.attrs.placeholder))[0];
  searchIn.value = '牙科';
  searchIn.fire('input');
  let labels = pane.walk().filter(n => n.tagName === 'SPAN' && /牙科与口腔外科/.test(n.textContent));
  ok(labels.length >= 1, '中文搜索命中「牙科与口腔外科」', labels.length);
  const openCaret = pane.walk().filter(n => n.tagName === 'BUTTON' && /个小类$/.test(n.textContent))[0];
  ok(/^▾/.test(openCaret.textContent), '搜索命中时自动展开且箭头同步', openCaret.textContent);

  searchIn.value = 'dentistry';
  searchIn.fire('input');
  ok(pane.walk().filter(n => /DENTISTRY, ORAL SURGERY/.test(n.textContent)).length >= 1, '英文搜索也命中');

  searchIn.value = 'zzzz不存在zzzz';
  searchIn.fire('input');
  ok(pane.walk().filter(n => /没有匹配的学科或小类/.test(n.textContent)).length >= 1, '无结果时给出空态');

  searchIn.value = '';
  searchIn.fire('input');
  ok(/已选 0 个大类 · 3 个小类/.test(summaryOf()), '清空搜索后勾选未丢', summaryOf());

  /* --- 拉取 --- */
  section('拉取并缓存');
  rescored = 0; changedCalls = 0;
  btn('全不选').fire('click');
  cbs = groupChecks(); cbs[0].checked = true; cbs[0].fire('change'); // medicine
  byText('拉取并缓存到本地').fire('click');
  await wait(2000);

  const info = jrOnlineInfo();
  ok(info && info.count === 5603, '缓存 5603 条', info && info.count);
  ok(savedCfg.journalOnline.count === 5603, '条数写回设置', savedCfg.journalOnline.count);
  ok(savedCfg.journalOnline.edition === 'cas2025', '版本写回设置', savedCfg.journalOnline.edition);
  ok(savedCfg.journalOnline.groups.length === 1, '勾选写回设置', savedCfg.journalOnline.groups);
  ok(rescored === 1, '触发一次重新评分', rescored);
  ok(changedCalls === 1, '通知外层刷新状态', changedCalls);
  ok(lookupJournal({ issns: ['0022-0345'] }).src === 'online', '查刊命中在线表');
  ok(toasts.some(t => /在线分区表已就绪/.test(t.msg)), '成功 toast');

  const prog = pane.walk().filter(n => /已缓存 5603 条期刊/.test(n.textContent));
  ok(prog.length >= 1, '进度区显示完成信息');

  /* --- 换库应清空勾选 --- */
  section('换库清空勾选');
  srcIn.value = 'http://localhost:' + PORT + '/';   // 同一份数据，但地址串不同 = 换库
  byText('读取目录').fire('click');
  await wait(400);
  ok(/尚未勾选/.test(summaryOf()), '换库后勾选被清空', summaryOf());

  /* --- 清除缓存 --- */
  section('清除缓存');
  rescored = 0;
  btn('清除在线缓存').fire('click');
  await wait(300);
  ok(jrOnlineInfo() === null, '在线表已清空');
  ok(savedCfg.journalOnline.count === 0, '设置里的计数归零', savedCfg.journalOnline.count);
  ok(lookupJournal({ issns: ['0022-0345'] }).src === 'builtin', '回落内置表');
  ok(rescored === 1, '清除后也重新评分', rescored);

  /* --- 异常提示 --- */
  section('异常提示');
  toasts = [];
  srcIn.value = 'http://127.0.0.1:9/';
  byText('读取目录').fire('click');
  await wait(600);
  ok(toasts.some(t => t.kind === 'err' && /读取目录失败/.test(t.msg)), '读取失败给出错误提示', toasts);
  ok(byText('读取目录').disabled === false, '失败后按钮恢复可用');

  console.log('\n──────────────────────────────');
  console.log('  ' + pass + ' passed, ' + fail + ' failed');
  console.log('──────────────────────────────');
  return fail === 0;
}

server.listen(PORT, '127.0.0.1', () => {
  run().then(good => { server.close(); process.exit(good ? 0 : 1); })
    .catch(e => { console.error('\nERROR', e); server.close(); process.exit(2); });
});
