'use strict';
/*
 * 在线分区表链路的无浏览器冒烟测试。
 *
 * 起一个本地静态服务把 journal-data-out/ 当成"仓库"暴露出去，然后按真实
 * 顺序跑一遍：解析地址 → 读 manifest → 估算 → 拉取 → 去重 → 写缓存 →
 * 重建索引 → 查刊 → 重启恢复 → 清除。
 *
 * 用法：node tools/_jrharness.js
 */

const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'journal-data-out');
const PORT = 8899;

/* ---------- 1. 本地静态服务（模拟 CDN） ---------- */
const server = http.createServer((req, res) => {
  const p = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = path.normalize(path.join(DATA, p));
  if (!file.startsWith(DATA)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, {
      'Content-Type': file.endsWith('.json') ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(data);
  });
});

/* ---------- 2. 桩：i18n / Settings / JRStore ---------- */
global.i18n = (k) => k;
global.Settings = { data: { activeDomains: null, journalOverrides: [] } };

// 内存版 JRStore，行为对齐 store.js 的 IndexedDB 实现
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

/* ---------- 3. 载入被测代码 ---------- */
const code = fs.readFileSync(path.join(ROOT, 'src/js/journals.js'), 'utf8');
eval(code + `
global.X = {
  get JR_ONLINE() { return JR_ONLINE; },
  get JIDX() { return JIDX; },
  jrParseSource, jrFetchManifest, jrEdition, jrSubIndex, jrPlanFetch, jrEstimate,
  parseCsvRows, parseCsvLine, jrPullSelection, jrOnlineApply, jrOnlineBoot, jrOnlineClear,
  jrOnlineInfo, jrBuildIndex, lookupJournal, normIssn, normJName,
  // 模拟"刷新页面"：清内存但保留缓存
  __dropMemory: function () { JR_ONLINE = { meta: null, rows: [] }; jrBuildIndex(); }
};`);

/* ---------- 4. 断言小工具 ---------- */
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
function section(t) { console.log('\n=== ' + t + ' ==='); }

/* ---------- 5. 跑测试 ---------- */
const BASE = 'http://127.0.0.1:' + PORT + '/';

async function run() {
  /* --- 地址解析 --- */
  section('jrParseSource 地址解析');
  const cases = [
    ['yeahzelin/journal-rank-data', 'repo', 'yeahzelin/journal-rank-data'],
    ['yeahzelin/journal-rank-data@dev', 'repo', 'yeahzelin/journal-rank-data@dev'],
    ['https://github.com/yeahzelin/journal-rank-data', 'repo', 'yeahzelin/journal-rank-data'],
    ['https://github.com/yeahzelin/journal-rank-data/tree/dev', 'repo', 'yeahzelin/journal-rank-data@dev'],
    ['https://github.com/yeahzelin/journal-rank-data.git', 'repo', 'yeahzelin/journal-rank-data'],
    ['https://cdn.jsdelivr.net/gh/yeahzelin/journal-rank-data@main/', 'repo', 'yeahzelin/journal-rank-data@main'],
    ['https://raw.githubusercontent.com/yeahzelin/journal-rank-data/main/', 'repo', 'yeahzelin/journal-rank-data@main'],
    ['http://127.0.0.1:8899/manifest.json', 'url', 'http://127.0.0.1:8899/'],
    ['http://127.0.0.1:8899', 'url', 'http://127.0.0.1:8899/'],
    ['http://x.dev/d/?v=2', 'url', 'http://x.dev/d/'],
    ['http://x.dev/d/manifest.json#a', 'url', 'http://x.dev/d/']
  ];
  cases.forEach(([inp, kind, label]) => {
    const r = X.jrParseSource(inp);
    ok(r.kind === kind && r.label === label, inp + ' → ' + kind + ' / ' + label, { got: r.kind + ' / ' + r.label });
  });
  ok(X.jrParseSource('').label === 'yeahzelin/journal-rank-data', '留空回落默认仓库');
  const dj = X.jrParseSource('a/b');
  ok(dj.bases[0].indexOf('cdn.jsdelivr.net') > 0 && dj.bases[1].indexOf('raw.githubusercontent') > 0,
    'jsDelivr 优先、raw 兜底', dj.bases.slice(0, 2));
  ok(dj.bases.length === 4, '未指定分支时 main/master 都试', dj.bases.length);

  /* --- CSV 切分：严格模式必须只认逗号 --- */
  section('parseCsvLine 分隔符');
  const line = 'JOURNAL OF DENTAL RESEARCH,,0022-0345;1544-0591,6.6,Q1,1,1,103,';
  const strictCols = X.parseCsvLine(line, true);
  ok(strictCols.length === 9, '严格模式切出 9 列', strictCols.length);
  ok(strictCols[2] === '0022-0345;1544-0591', 'issn 内的分号不被切开', strictCols[2]);
  ok(strictCols[3] === '6.6', 'if 列没错位', strictCols[3]);
  ok(X.parseCsvLine(line).length === 10, '宽松模式（用户 CSV）仍切分号', X.parseCsvLine(line).length);
  ok(X.parseCsvLine('a,"b,c",d', true)[1] === 'b,c', '引号内的逗号受保护');

  /* --- 读 manifest --- */
  section('jrFetchManifest 读目录');
  const { base, manifest } = await X.jrFetchManifest(BASE);
  ok(base === BASE, 'base 命中本地服务', base);
  ok(manifest.editions.length === 2, 'editions = 2', manifest.editions.length);
  const ed = X.jrEdition(manifest, 'cas2025');
  ok(ed && ed.id === 'cas2025', 'jrEdition 按 id 命中');
  ok(ed.groups.length === 21, '大类 21 个', ed.groups.length);
  const subIdx = X.jrSubIndex(ed);
  ok(Object.keys(subIdx).length >= 280, '小类反查表 ≥280', Object.keys(subIdx).length);
  ok(X.jrEdition(manifest, '不存在').id === 'cas2025', '找不到 id 时回落首个版本');

  /* --- 单大类：整份收下 --- */
  section('整选大类 medicine');
  const gMed = ed.groups.filter(g => g.id === 'medicine')[0];
  let sel = { edition: 'cas2025', groups: ['medicine'], subs: [] };
  let plan = X.jrPlanFetch(ed, sel);
  ok(plan.length === 1 && plan[0].whole === true, '只下 1 个文件且整份收下', plan);
  let est = X.jrEstimate(ed, sel);
  ok(est.rows === gMed.n, '预估条数 = manifest.n = ' + gMed.n, est.rows);

  let progress = [];
  let res = await X.jrPullSelection(BASE, manifest, sel, (d, t, l) => progress.push(d + '/' + t + ' ' + l));
  ok(res.files === 1, '实拉 1 个文件', res.files);
  ok(res.count === gMed.n, '实拉条数 = ' + gMed.n, res.count);
  ok(progress.length === 1 && progress[0] === '1/1 medicine', '进度回调正常', progress);

  const anyRow = res.chunks[0].rows[0];
  ok(['n', 'c', 'i', 'f', 'q', 'k', 't', 's', 'w', 'g'].every(k => k in anyRow), '行短键齐全', Object.keys(anyRow));
  ok(res.chunks[0].rows.every(r => typeof r.c === 'string'), 'cnname 字段类型正确');
  ok(res.chunks[0].rows.some(r => r.f > 0), '有影响因子', res.chunks[0].rows.filter(r => r.f > 0).length);
  ok(res.chunks[0].rows.some(r => r.t === 1), '有 Top 期刊', res.chunks[0].rows.filter(r => r.t).length);
  ok(res.chunks[0].rows.some(r => r.w), '有预警刊', res.chunks[0].rows.filter(r => r.w).length);
  ok(res.chunks[0].rows.every(r => r.g === 'medicine'), '大类 slug 全部写对');

  /* --- 跨大类小类：牙科与口腔外科(103) --- */
  section('勾小类 103 牙科与口腔外科（跨 medicine + education）');
  const sub103 = subIdx[103].sub;
  sel = { edition: 'cas2025', groups: [], subs: [103] };
  plan = X.jrPlanFetch(ed, sel);
  ok(plan.length === Object.keys(sub103.f).length, '按 f 分布取回 ' + Object.keys(sub103.f).length + ' 个文件',
    plan.map(p => p.slug));
  ok(plan.every(p => p.whole === false), '这些文件需本地过滤');
  est = X.jrEstimate(ed, sel);
  ok(est.rows === sub103.n, '预估 = ' + sub103.n, est.rows);

  res = await X.jrPullSelection(BASE, manifest, sel, null);
  ok(res.count === sub103.n, '实拉去重后 = ' + sub103.n + '（跨文件覆盖率 100%）', res.count);
  const all103 = [].concat(...res.chunks.map(c => c.rows));
  ok(all103.every(r => r.s.indexOf(103) >= 0), '每条都真的含小类 103');

  ok(res.count > sub103.f.medicine,
    '跨文件比只下 medicine 多捞到 ' + (res.count - sub103.f.medicine) + ' 条',
    { 跨文件: res.count, 仅medicine: sub103.f.medicine });

  /* --- 最广小类 22：16 个文件并发 --- */
  section('勾最广小类 22（跨 16 个大类文件，验证并发与去重）');
  const sub22 = subIdx[22].sub;
  sel = { edition: 'cas2025', groups: [], subs: [22] };
  plan = X.jrPlanFetch(ed, sel);
  ok(plan.length === 16, '计划 16 个文件', plan.length);
  const t0 = Date.now();
  res = await X.jrPullSelection(BASE, manifest, sel, null);
  ok(res.count === sub22.n, '去重后 = ' + sub22.n, res.count);
  console.log('        （16 文件并发耗时 ' + (Date.now() - t0) + ' ms）');

  /* --- 大类 + 小类混合，验证不重复计数 --- */
  section('混合勾选 medicine 大类 + 小类 103（103 主要落在 medicine）');
  sel = { edition: 'cas2025', groups: ['medicine'], subs: [103] };
  plan = X.jrPlanFetch(ed, sel);
  ok(plan.filter(p => p.slug === 'medicine')[0].whole === true, 'medicine 仍是整份收下');
  ok(plan.length === 2, '另加 education 一个过滤文件', plan.map(p => p.slug));
  est = X.jrEstimate(ed, sel);
  ok(est.rows === gMed.n + 1, '预估不重复计数 = ' + (gMed.n + 1), est.rows);
  res = await X.jrPullSelection(BASE, manifest, sel, null);
  ok(res.count === gMed.n + 1, '实拉 = ' + (gMed.n + 1), res.count);

  /* --- 写缓存 + 重建索引 + 查刊 --- */
  section('落盘 / 重建索引 / 查刊');
  const meta = {
    src: BASE, base: BASE, edition: 'cas2025',
    groups: ['medicine'], subs: [103],
    updated: new Date().toISOString(), count: res.count
  };
  const n = await X.jrOnlineApply(res.chunks, meta);
  ok(n === res.count, 'jrOnlineApply 返回 ' + res.count, n);
  ok(X.jrOnlineInfo() && X.jrOnlineInfo().count === res.count, 'jrOnlineInfo 可读', X.jrOnlineInfo());

  const jdr = X.lookupJournal({ issns: ['0022-0345'] });
  ok(jdr.src === 'online', 'J Dent Res 命中在线表（压过内置种子）', jdr.src);
  ok(jdr.cas === 1, '中科院大类分区 = 1', jdr.cas);
  ok(jdr.if > 0, '影响因子 ' + jdr.if);
  ok(jdr.if > 3 && jdr.if < 12, '影响因子量级合理（不是被 ISSN 串错位污染的四位数）', jdr.if);
  ok(jdr.top === 1, 'Top 期刊标记', jdr.top);
  ok(Array.isArray(jdr.subs) && jdr.subs.indexOf(103) >= 0, '小类 103 写入记录', jdr.subs);

  const byName = X.lookupJournal({ journal: 'Journal of Dental Research' });
  ok(byName.src === 'online', '刊名全等也命中', byName.src);

  const warned = X.JR_ONLINE.rows.filter(r => r.w);
  ok(warned.length > 0, '预警刊入索引 ' + warned.length + ' 条');
  const w0 = X.lookupJournal({ issns: [warned[0].i.split(';')[0]] });
  ok(!!w0.warn, '预警信息可查：' + warned[0].n + ' → ' + w0.warn);

  // 未在选区内的期刊不应命中在线表
  const phys = X.lookupJournal({ issns: ['0031-9007'] }); // Phys Rev Lett
  ok(phys.src !== 'online', '未勾选学科的刊不会混进来', phys.src);

  /* --- 重启恢复 --- */
  section('重启恢复 jrOnlineBoot');
  X.__dropMemory(); // 模拟刷新：清空内存但保留"磁盘"
  ok(X.lookupJournal({ issns: ['0022-0345'] }).src === 'builtin', '清内存后回落内置表');
  const restored = await X.jrOnlineBoot();
  ok(restored === res.count, 'jrOnlineBoot 恢复 ' + res.count + ' 条', restored);
  ok(X.lookupJournal({ issns: ['0022-0345'] }).src === 'online', '恢复后重新命中在线表');
  ok(X.jrOnlineInfo().meta.edition === 'cas2025', 'meta 一并恢复');

  /* --- 清除 --- */
  section('jrOnlineClear 清除');
  await X.jrOnlineClear();
  ok(X.jrOnlineInfo() === null, 'info 归零');
  ok(X.lookupJournal({ issns: ['0022-0345'] }).src === 'builtin', '回落内置种子表');
  ok((await global.JRStore.allRows()).length === 0, '缓存已清空');

  /* --- 中文刊名（只有中国出版的刊上游才有） --- */
  section('中文刊名跨版本回填');
  const rc = await X.jrPullSelection(BASE, manifest,
    { edition: 'cas2025', groups: ['chemistry'], subs: [] }, null);
  const withCn = rc.chunks[0].rows.filter(r => r.c);
  ok(withCn.length > 0, 'cas2025/chemistry 有 ' + withCn.length + ' 条中文刊名');
  const pcs = rc.chunks[0].rows.filter(r => /PHYSICO-CHIMICA SINICA/i.test(r.n))[0];
  ok(pcs && /物理化学学报/.test(pcs.c), '物理化学学报中文名回填成功', pcs && pcs.c);

  /* --- 另一个版本 xr2026 --- */
  section('切换版本 xr2026');
  const ed2 = X.jrEdition(manifest, 'xr2026');
  const g2 = ed2.groups.filter(g => g.id === 'medicine')[0];
  const r2 = await X.jrPullSelection(BASE, manifest,
    { edition: 'xr2026', groups: ['medicine'], subs: [] }, null);
  ok(r2.count === g2.n, 'xr2026/medicine = ' + g2.n, r2.count);
  ok(r2.chunks[0].id === 'xr2026:medicine', '分片 key 带版本号', r2.chunks[0].id);
  ok(r2.chunks[0].rows.filter(r => r.t).length > 0,
    'xr2026 Top 标记识别（上游写 "Top" 不是 "是"）', r2.chunks[0].rows.filter(r => r.t).length);
  ok(r2.chunks[0].rows.some(r => /Under Review/.test(r.w)), 'XR 的在评标记已汉化并保留');

  /* --- 异常路径 --- */
  section('异常路径');
  let err = null;
  try { await X.jrFetchManifest('http://127.0.0.1:9/'); } catch (e) { err = e; }
  ok(!!err, '取不到 manifest 时抛错', err && err.message);
  err = null;
  try { await X.jrPullSelection(BASE, manifest, { edition: 'cas2025', groups: [], subs: [] }, null); }
  catch (e) { err = e; }
  ok(!!err && /勾选/.test(err.message), '空勾选时给出提示', err && err.message);
  err = null;
  try { await X.jrFetchManifest('这不是地址'); } catch (e) { err = e; }
  ok(!!err, '非法地址被拒');

  console.log('\n──────────────────────────────');
  console.log('  ' + pass + ' passed, ' + fail + ' failed');
  console.log('──────────────────────────────');
  return fail === 0;
}

server.listen(PORT, '127.0.0.1', () => {
  run().then(good => { server.close(); process.exit(good ? 0 : 1); })
    .catch(e => { console.error('\nERROR', e); server.close(); process.exit(2); });
});
