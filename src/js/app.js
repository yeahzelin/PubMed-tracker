/*
 * PubMed-tracker - PubMed multi-domain literature tracker
 * Copyright (C) 2026 yeahzelin <yeahzelin@gmail.com>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 * This file is part of PubMed-tracker, distributed WITHOUT ANY WARRANTY.
 * See the LICENSE file (GNU GPL v3) for the full terms.
 */
'use strict';

/* ==========================================================================
 * 应用入口 / 编排层
 *
 * 这一层把其它模块串起来：
 *   - 启动：加载设置 → 重建期刊索引 → 绑定控件 → 初始化存储 → 渲染
 *   - 更新：「更新本页」「更新全部」抓取 → 落库（先显原始）→ 后台评分/AI → 重渲染
 *   - 桥接：render.js / settings.js 期待但其它模块没提供的函数
 *       updateCurrent / updateAll / refreshTodo / rescoreTask / rescoreAll
 *       bootReload / runAiOne
 *
 * 全站数据：设置/任务在 localStorage；文献记录在 IndexedDB（不可用时降级
 * localStorage），永不离开本机。
 * ========================================================================== */

/* ------------------------------ 工具 ------------------------------ */

/* AI 研判任务状态（显式触发、可断点续判、可停止）
 * 更新文献时只跑本地规则打分，不再自动烧 AI；AI 研判由用户点「AI 研判」按钮触发。 */
var AIJob = {
  running: false, stopped: false, waiting: false,
  total: 0, done: 0, failed: 0, task: null
};

/** 当前任务里尚未做 AI 研判的篇数 */
function aiPendingCount(tid) {
  if (!tid) return 0;
  var arts = UI.arts[tid] || [];
  var n = 0;
  for (var i = 0; i < arts.length; i++) if (!arts[i].ai) n++;
  return n;
}

/** 按当前日期窗口过滤（闭区间，含 edat 或 pdat） */
function filterWindow(arts, from, to) {
  return (arts || []).filter(function (a) {
    var d = a.edat || a.pdat || '';
    if (from && d && d < from) return false;
    if (to && d && d > to) return false;
    if (!d && (from || to)) return false;
    return true;
  });
}

/** 对一批文章做「查期刊 → 打分 → TLDR」，落库；可选跑 AI */
function processAndStore(task, arts, runAi) {
  var scoring = (task && task.scoring !== false);
  var pending = (arts || []).filter(function (a) {
    if (!a.processed) return true;
    if (scoring && !a.score) return true;
    if (!scoring && a.score) return true; // 关了评分但还带着旧分，清掉
    if (a.caCountry === undefined || a.caCountry === null) return true; // 回填通讯作者国家
    return false;
  });
  if (!pending.length) return Promise.resolve(arts);
  return processArticles(pending, task).then(function () {
    return Store.putMany(pending).then(function () {
      var chain = Promise.resolve();
      if (runAi && AI.available()) {
        chain = chain.then(function () {
          return AI.run(pending, task, {
            onOne: function (a) {
              Store.patch(a.key, { ai: a.ai, tldr: a.tldr, score: a.score, processed: true });
            }
          });
        });
      }
      if (Settings.get().ai.translateTldr && AI.available() && I18N_current !== 'en') {
        chain = chain.then(function () { return translateBatch(task, pending); });
      }
      return chain.then(function () { return arts; }).catch(function () { return arts; });
    });
  });
}

/** 遍历所有启用任务，处理各自未处理的文章 */
function processAll(byTask, tasks, runAi) {
  var chain = Promise.resolve();
  tasks.forEach(function (t) {
    var arts = byTask[t.id] || [];
    var scoring = (t.scoring !== false);
    var pending = arts.filter(function (a) {
      if (!a.processed) return true;
      if (scoring && !a.score) return true;
      if (!scoring && a.score) return true;
      if (a.caCountry === undefined || a.caCountry === null) return true; // 回填通讯作者国家
      return false;
    });
    if (!pending.length) return;
    chain = chain.then(function () { return processArticles(pending, t); })
      .then(function () { return Store.putMany(pending); })
      .then(function () {
        if (runAi && AI.available()) {
          return AI.run(pending, t, {
            onOne: function (a) {
              Store.patch(a.key, { ai: a.ai, tldr: a.tldr, score: a.score, processed: true });
            }
          }).catch(function () { /* 单篇失败不影响整体 */ });
        }
      })
      .then(function () {
        if (Settings.get().ai.translateTldr && AI.available() && I18N_current !== 'en') {
          return translateBatch(t, pending);
        }
      });
  });
  return chain;
}

/* ------------------------------ 加载与渲染 ------------------------------ */

/** 从存储拉取所有启用任务的全量文章，处理未处理项，渲染标签页/面板/待办 */
function reloadAll(opts) {
  opts = opts || {};
  var tasks = Settings.enabledTasks();
  var p = Promise.all(tasks.map(function (t) { return Store.all(t.id); }));
  return p.then(function (lists) {
    var byTask = {};
    tasks.forEach(function (t, i) { byTask[t.id] = lists[i]; });
    return processAll(byTask, tasks, !!opts.ai).then(function () {
      tasks.forEach(function (t) {
        UI.arts[t.id] = filterWindow(byTask[t.id], Settings.get().dateFrom, Settings.get().dateTo);
        UI.stats[t.id] = null;
      });
      renderTabs();
      renderPanel();
      refreshTodo(byTask);
      return byTask;
    });
  });
}

/** 只重渲染当前任务面板（用于抓取中实时显示原始卡片） */
function quickRenderActive() {
  var tid = Settings.get().activeTaskId;
  var task = Settings.task(tid);
  if (!task) { renderPanel(); return Promise.resolve(); }
  return Store.all(tid).then(function (arts) {
    UI.arts[tid] = filterWindow(arts, Settings.get().dateFrom, Settings.get().dateTo);
    UI.stats[tid] = null;
    renderPanel();
  });
}

/* ------------------------------ 今天要处理 ------------------------------ */

function refreshTodo(byTask) {
  if (byTask) { doRefreshTodo(byTask); return Promise.resolve(); }
  var tasks = Settings.enabledTasks();
  return Promise.all(tasks.map(function (t) { return Store.all(t.id); })).then(function (lists) {
    var bt = {};
    tasks.forEach(function (t, i) { bt[t.id] = lists[i]; });
    doRefreshTodo(bt);
  });
}

function doRefreshTodo(byTask) {
  var items = computeTodo(byTask || {});
  var meta = items.length ? (items.length + i18n(' 条待处理')) : i18n('一切就绪');
  renderToday(items, meta);
}

/* ------------------------------ 更新：本页 ------------------------------ */

function updateCurrent() {
  if (UI.busy) return;
  var tid = Settings.get().activeTaskId;
  var task = Settings.task(tid);
  if (!task) { toast('没有可用的检索任务', 'err'); return; }

  var from = Settings.get().dateFrom, to = Settings.get().dateTo;
  setBusy(true, i18n('更新本页…'));
  setProgress(8, true);

  Store.all(tid).then(function (existing) {
    var known = {};
    existing.forEach(function (a) { known[a.pmid] = 1; });
    var knownSet = Object.keys(known).length ? new Set(Object.keys(known)) : null;

    return fetchTask(task, from, to, {
      onProgress: function (done, total) {
        setProgress(10 + Math.round(done / total * 80), true);
      },
      onBatch: function (batch) {
        return Store.putMany(batch).then(quickRenderActive);
      }
    }, { knownPmids: knownSet, force: false });

  }).then(function (report) {
    if (report) {
      task.lastRun = Date.now();
      task.lastFrom = from;
      task.lastTo = to;
      Settings.save();
      if (report.count === 0) toast('该时间窗内没有新文献', 'ok');
    }
    setProgress(92, true);
    // 更新后只做本地规则打分；AI 研判改为由用户点「AI 研判」按钮显式触发，避免浪费调用次数
    return reloadAll({ ai: false });
  }).then(function () {
    setBusy(false);
    toast('更新完成', 'ok');
  }).catch(function (err) {
    setBusy(false);
    showBanner('err', i18n('更新失败：') + (err && err.message || err), i18n('重试'), updateCurrent);
  });
}

/* ------------------------------ 更新：全部 ------------------------------ */

function updateAll() {
  if (UI.busy) return;
  var tasks = Settings.enabledTasks();
  if (!tasks.length) { toast('没有启用的检索任务', 'err'); return; }

  var from = Settings.get().dateFrom, to = Settings.get().dateTo;
  setBusy(true, i18n('更新全部…'));
  setProgress(5, true);

  var i = 0;
  function step() {
    if (i >= tasks.length) {
      setProgress(92, true);
      return reloadAll({ ai: false }).then(function () {
        setBusy(false);
        toast('全部更新完成', 'ok');
      });
    }
    var t = tasks[i++];
    var span = Math.max(1, Math.floor(85 / tasks.length));
    var base = 5 + (i - 1) * span;
    setProgress(base, true);

    Store.all(t.id).then(function (existing) {
      var known = {};
      existing.forEach(function (a) { known[a.pmid] = 1; });
      var knownSet = Object.keys(known).length ? new Set(Object.keys(known)) : null;

      return fetchTask(t, from, to, {
        onProgress: function (done, total) {
          setProgress(base + Math.round(done / total * span), true);
        },
        onBatch: function (batch) {
          return Store.putMany(batch).then(function () {
            if (t.id === Settings.get().activeTaskId) return quickRenderActive();
          });
        }
      }, { knownPmids: knownSet, force: false });

    }).then(function (report) {
      if (report) {
        t.lastRun = Date.now();
        t.lastFrom = from;
        t.lastTo = to;
        Settings.save();
      }
      return step();
    }).catch(function (err) {
      toast('「' + t.name + i18n('」更新失败：') + (err && err.message || err), 'err', 5000);
      return step();
    });
  }
  step();
}

/* ------------------------------ 重算分数 ------------------------------ */

function rescoreTask(tid) {
  var task = Settings.task(tid);
  if (!task) return Promise.resolve();
  return Store.all(tid).then(function (arts) {
    if (!arts.length) return;
    if (task.scoring === false) {
      // 关闭相关性判定：清掉所有旧分，改为纯时间罗列
      arts.forEach(function (a) { a.score = null; });
      return Store.putMany(arts);
    }
    return processArticles(arts, task).then(function () {
      arts.forEach(function (a) { if (a.ai) applyAiToScore(a); });
      return Store.putMany(arts);
    });
  });
}

function rescoreAll() {
  var tasks = Settings.enabledTasks();
  var chain = Promise.resolve();
  tasks.forEach(function (t) {
    chain = chain.then(function () { return rescoreTask(t.id); });
  });
  return chain.then(function () { return reloadAll({ ai: false }); });
}

/* ------------------------------ 导入 / 清空后重载 ------------------------------ */

function bootReload() {
  Settings.load();
  jrBuildIndex();
  UI.arts = {}; UI.stats = {}; UI.filters = {};
  UI.expanded = {}; UI.scoreOpen = {}; UI.busy = false;
  renderTabs();
  renderPanel();
  var tasks = Settings.enabledTasks();
  Promise.all(tasks.map(function (t) { return Store.all(t.id); })).then(function (lists) {
    var bt = {};
    tasks.forEach(function (t, i) { bt[t.id] = lists[i]; });
    return processAll(bt, tasks, false).then(function () {
      tasks.forEach(function (t) {
        UI.arts[t.id] = filterWindow(bt[t.id], Settings.get().dateFrom, Settings.get().dateTo);
        UI.stats[t.id] = null;
      });
      renderTabs();
      renderPanel();
      refreshTodo(bt);
    });
  });
}

/* ------------------------------ 批量 AI 研判（显式触发） ------------------------------ */

/** 点「AI 研判」按钮：判断待判数量、超阈值二次确认、启动任务 */
function startAiJob(task) {
  if (!AI.available()) { toast('尚未配置 AI（设置 → AI）', 'err'); return; }
  if (AIJob.running) { toast('AI 研判进行中…', 'alert'); return; }
  var tid = task.id;
  var pending = (UI.arts[tid] || []).filter(function (a) { return !a.ai; });
  if (!pending.length) { toast('没有待研判的文献', 'ok'); return; }

  var c = Settings.get().ai;
  var thr = clamp(parseInt(c.judgeThreshold, 10) || 30, 1, 99999);
  if (pending.length > thr) {
    confirmAiJob(task, pending.length, thr);
    return;
  }
  runAiJob(task, pending);
}

/** 超阈值二次确认弹窗 */
function confirmAiJob(task, n, thr) {
  var wait = parseInt(Settings.get().ai.rateLimitWait, 10) || 60;
  var body = el('div', null, [
    el('p', { text: i18n('本次将对 ') + n + i18n(' 篇文献做 AI 研判（已超过单次阈值 ') + thr + i18n(' 篇）。') }),
    el('p', { text: i18n('数量较大，可能耗时较长；若 HKU 网关返回 429，将自动等待约 ') + wait + i18n(' 秒限额恢复后继续，已研判的会自动跳过。') }),
    el('p', { text: i18n('过程中可随时点「停止」，下次点击从断点继续。') })
  ]);
  modal(i18n('确认开始 AI 研判？'), body, [
    el('button.btn.btn-ghost', { type: 'button', onclick: closeModal }, [el('span', { text: i18n('取消') })]),
    el('button.btn.btn-pri', { type: 'button', onclick: function () {
      closeModal();
      var pend = (UI.arts[task.id] || []).filter(function (a) { return !a.ai; });
      runAiJob(task, pend);
    } }, [el('span', { text: i18n('开始研判') })])
  ]);
}

/** 跑批量 AI 研判：只判未研判的、可断点续判、可随时停止 */
function runAiJob(task, pending) {
  AIJob.running = true; AIJob.stopped = false; AIJob.waiting = false;
  AIJob.total = pending.length; AIJob.done = 0; AIJob.failed = 0; AIJob.task = task;
  if (typeof updateAiJobBar === 'function') updateAiJobBar();

  var c = Settings.get().ai;
  var conc = clamp(parseInt(c.concurrency, 10) || 3, 1, 30);
  var idx = 0;

  function worker() {
    if (AIJob.stopped) return Promise.resolve();
    if (idx >= pending.length) return Promise.resolve();
    if (AIJob.running) AIJob.waiting = false; // 即将发请求，不算等待中
    var a = pending[idx++];
    if (a.ai) return worker(); // 已研判（如中途补判）直接跳过
    return AI.callOne(a, task).then(function (res) {
      a.ai = res;
      applyAiToScore(a);
      return Store.patch(a.key, { ai: a.ai, tldr: a.tldr, score: a.score, processed: true });
    }).catch(function () {
      AIJob.failed++; // 单篇失败不影响整批
    }).then(function () {
      AIJob.done++;
      if (typeof updateAiJobBar === 'function') updateAiJobBar();
      return worker();
    });
  }

  var pool = [];
  for (var w = 0; w < conc; w++) pool.push(worker());
  Promise.all(pool).then(function () {
    var wasStopped = AIJob.stopped;
    AIJob.running = false; AIJob.waiting = false;
    if (typeof updateAiJobBar === 'function') updateAiJobBar();
    renderPanel();
    if (wasStopped) {
      toast('已停止，完成 ' + AIJob.done + i18n(' 篇（剩余可再次点击续判）'), 'ok');
    } else {
      var msg = i18n('AI 研判完成：') + AIJob.done + i18n(' 篇');
      if (AIJob.failed) msg += '，' + AIJob.failed + i18n(' 篇失败');
      toast(msg, AIJob.failed ? 'alert' : 'ok');
    }
  });
}

/** 停止当前 AI 研判（已完成的保留，下次从断点继续） */
function stopAiJob() { AIJob.stopped = true; }

/* ------------------------------ 单篇 AI 研判 ------------------------------ */

function runAiOne(a, task, btn) {
  if (!AI.available()) { toast('尚未配置 AI（设置 → AI）', 'err'); return; }
  if (btn) btn.disabled = true;
  AI.callOne(a, task).then(function (res) {
    a.ai = res;
    applyAiToScore(a);
    return Store.patch(a.key, { ai: a.ai, tldr: a.tldr, score: a.score, processed: true });
  }).then(function () {
    if (btn) btn.disabled = false;
    UI.scoreOpen[a.key] = false;
    UI.expanded[a.key] = false;
    renderPanel();
    toast('AI 研判完成', 'ok');
  }).catch(function (err) {
    if (btn) btn.disabled = false;
    toast('AI 研判失败：' + (err && err.message || err), 'err', 5000);
  });
}

/* ------------------------------ 批量 / 单篇中文翻译 ------------------------------ */

/** 批量为「有英文、尚无中文」的文献翻译（一句话 + 摘要，并发受 AI 并发数控制） */
function translateBatch(task, arts) {
  var c = Settings.get().ai;
  if (!c.translateTldr || !AI.available()) return Promise.resolve();
  var list = (arts || []).filter(function (a) {
    if (I18N_current === 'en') return false;
    if (a.tldrCn && a.abstractCn) return false;          // 两者都已译
    var hasEn = (a.tldr && /[a-zA-Z]{4}/.test(a.tldr)) ||
                (a.abstract && /[a-zA-Z]{4}/.test(a.abstract));
    return !!hasEn;
  });
  if (!list.length) return Promise.resolve();
  var conc = clamp(parseInt(c.concurrency, 10) || 3, 1, 30);
  var idx = 0, failed = 0;
  function worker() {
    if (idx >= list.length) return Promise.resolve();
    var a = list[idx++];
    return AI.translateArticle(a).then(function (r) {
      a.tldrCn = r.tldrCn;
      a.abstractCn = r.abstractCn;
      return Store.patch(a.key, { tldrCn: r.tldrCn, abstractCn: r.abstractCn });
    }).catch(function () { failed++; }).then(function () { return worker(); });
  }
  var pool = [];
  for (var w = 0; w < conc; w++) pool.push(worker());
  return Promise.all(pool).then(function () { return; });
}

/** 单篇翻译，供卡片「译」按钮调用：一次请求同时翻译一句话 + 摘要全文 */
function translateOne(a, task, btn) {
  if (I18N_current === 'en') return;   // 英文界面不启用「一句话」中文翻译
  if (!AI.available()) { toast('尚未配置 AI（设置 → AI）', 'err'); return; }
  if (btn) btn.disabled = true;
  AI.translateArticle(a).then(function (r) {
    a.tldrCn = r.tldrCn;
    a.abstractCn = r.abstractCn;
    return Store.patch(a.key, { tldrCn: r.tldrCn, abstractCn: r.abstractCn });
  }).then(function () {
    if (btn) btn.disabled = false;
    renderPanel();
    toast('已生成中文翻译（一句话 + 摘要）', 'ok');
  }).catch(function (err) {
    if (btn) btn.disabled = false;
    toast('翻译失败：' + (err && err.message || err), 'err', 5000);
  });}

/* ------------------------------ 控件绑定 ------------------------------ */

function bindUI() {
  var dFrom = document.getElementById('dFrom');
  var dTo = document.getElementById('dTo');
  var quick = document.getElementById('quickRange');

  if (dFrom) dFrom.addEventListener('change', function () {
    Settings.get().dateFrom = dFrom.value || Settings.get().dateFrom;
    if (quick) quick.value = 'custom';
    Settings.get().quickRange = 'custom';
    Settings.save();
    reloadAll({ ai: false });
  });
  if (dTo) dTo.addEventListener('change', function () {
    Settings.get().dateTo = dTo.value || Settings.get().dateTo;
    if (quick) quick.value = 'custom';
    Settings.get().quickRange = 'custom';
    Settings.save();
    reloadAll({ ai: false });
  });
  if (quick) quick.addEventListener('change', function () {
    var v = quick.value;
    if (v === 'custom') { syncDateInputs(); reloadAll({ ai: false }); return; }
    var n = parseInt(v, 10);
    var to = todayISO();
    var from = toISO(daysAgo(n));
    Settings.get().dateFrom = from;
    Settings.get().dateTo = to;
    Settings.get().quickRange = v;
    Settings.save();
    syncDateInputs();
    reloadAll({ ai: false });
  });

  var bCur = document.getElementById('btnUpdCur');
  if (bCur) bCur.addEventListener('click', updateCurrent);
  var bAll = document.getElementById('btnUpdAll');
  if (bAll) bAll.addEventListener('click', updateAll);
  var bSet = document.getElementById('btnSettings');
  if (bSet) bSet.addEventListener('click', function () { openSettings('tasks'); });

  // 页脚「关于与许可」：GPLv3 要求的法律声明入口
  var bAbout = document.getElementById('btnAbout');
  if (bAbout) bAbout.addEventListener('click', function () { openSettings('about'); });

  var bLang = document.getElementById('btnLang');
  if (bLang) bLang.addEventListener('click', function () {
    applyLang(Settings.get().lang === 'en' ? 'zh' : 'en');
  });

  // 「今天要处理」折叠 / 展开（持久化）
  var bTodayToggle = document.getElementById('btnTodayToggle');
  if (bTodayToggle) bTodayToggle.addEventListener('click', function () {
    var ui = Settings.get().ui;
    ui.todayCollapsed = !ui.todayCollapsed;
    Settings.save();
    applyTodayCollapse();
  });

  // 一键忽略全部未处理文献（不打已读、不删除）
  var bIgnoreAll = document.getElementById('btnIgnoreAll');
  if (bIgnoreAll) bIgnoreAll.addEventListener('click', function () {
    ignoreAllTodo(UI.todoItems || []);
  });

  // 启动即应用「今天要处理」折叠状态
  applyTodayCollapse();

  var bExp = document.getElementById('btnExport');
  if (bExp) bExp.addEventListener('click', function () {
    exportBackup().then(function (n) { toast('已导出 ' + n + i18n(' 条记录'), 'ok'); });
  });
  var bImp = document.getElementById('btnImport');
  if (bImp) bImp.addEventListener('click', function () {
    pickFile('.json,application/json').then(function (f) {
      if (!f) return;
      toast('导入中…');
      importBackup(f.text).then(function (n) {
        toast('已恢复 ' + n + i18n(' 条记录'), 'ok', 4000);
        bootReload();
      }).catch(function (e) { toast('导入失败：' + e.message, 'err', 5000); });
    });
  });
}

function syncDateInputs() {
  var dFrom = document.getElementById('dFrom');
  var dTo = document.getElementById('dTo');
  var quick = document.getElementById('quickRange');
  var s = Settings.get();
  if (dFrom) dFrom.value = s.dateFrom;
  if (dTo) dTo.value = s.dateTo;
  if (quick) quick.value = s.quickRange || '1';
}

function updateDbStatus(mode) {
  var elStatus = document.getElementById('dbStatus');
  if (!elStatus) return;
  if (mode === 'idb') elStatus.textContent = i18n('数据保存在本机浏览器（IndexedDB）');
  else elStatus.textContent = i18n('数据保存在本机浏览器（localStorage 降级模式，每任务约 600 条上限）');
}

/* ------------------------------ 中 / 英 切换 ------------------------------ */

/** 把静态 HTML 里带 data-i18n / data-i18n-title 的节点翻译成当前语言 */
function applyStaticI18n() {
  var nodes = document.querySelectorAll('[data-i18n]');
  for (var i = 0; i < nodes.length; i++) {
    nodes[i].textContent = i18n(nodes[i].getAttribute('data-i18n'));
  }
  var tn = document.querySelectorAll('[data-i18n-title]');
  for (var j = 0; j < tn.length; j++) {
    var key = tn[j].getAttribute('data-i18n-title');
    tn[j].title = i18n(key);
    tn[j].setAttribute('aria-label', i18n(key));
  }
  document.title = i18n('app_title');
  var am = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (am) am.setAttribute('content', i18n('app_am_title'));
  var fp = document.getElementById('foot2');
  if (fp) {
    var bs = document.getElementById('buildStamp');
    fp.textContent = i18n('footer2', { build: bs ? bs.textContent : '' });
  }
}

function updateLangBtn() {
  var b = document.getElementById('btnLang');
  if (!b) return;
  b.textContent = (I18N_current === 'en') ? '中' : 'EN';
  b.title = (I18N_current === 'en') ? '切换到中文' : 'Switch to English';
  b.setAttribute('aria-label', b.title);
}

/** 切换语言：持久化、改 <html lang>、重渲染所有动态部分；设置弹窗若打开则重开 */
function applyLang(lang) {
  setLang(lang);
  Settings.get().lang = (lang === 'en') ? 'en' : 'zh';
  Settings.save();
  document.documentElement.lang = (lang === 'en') ? 'en' : 'zh-CN';
  applyStaticI18n();
  updateLangBtn();
  if (typeof updateDbStatus === 'function') updateDbStatus(Store.mode());
  renderTabs();
  renderPanel();
  refreshTodo();
  var slot = document.getElementById('modalSlot');
  if (slot && slot.firstChild) {
    closeModal();
    openSettings(_settingsTab);
  }
}

/* ------------------------------ 启动 ------------------------------ */

function boot() {
  Settings.load();
  setLang(Settings.get().lang === 'en' ? 'en' : 'zh');
  document.documentElement.lang = (I18N_current === 'en') ? 'en' : 'zh-CN';
  jrBuildIndex();          // 重新构建，让 journalOverrides 生效
  bindUI();
  syncDateInputs();
  applyStaticI18n();
  updateLangBtn();

  // file:// 直接打开时，Chrome/Edge 会拦截对 NCBI 的跨域请求，提前告知正确打开方式
  if (typeof location !== 'undefined' && location.protocol === 'file:') {
    showBanner('alert', i18n('检测到以 file:// 直接打开：Chrome/Edge 会拦截对 NCBI 的跨域请求，导致「更新失败」。')
      + i18n('请用本地服务器打开 —— 双击 start.cmd（或执行 python -m http.server 8766），再访问 http://localhost:8766/ 。')
      + i18n('Firefox 一般可直接打开 file://。'));
  }

  setBusy(true, i18n('加载本地数据…'));
  Store.init().then(function (mode) {
    updateDbStatus(mode);
    if (mode === 'ls') {
      showBanner('alert', i18n('当前浏览器在 file:// 下禁用了 IndexedDB，已自动降级到 localStorage（每任务约 600 条上限，建议勤导出备份）。'));
    }
    // 在线分区表缓存也在 IndexedDB 里，必须等 Store.init 定下存储模式后再读
    return jrOnlineBoot();
  }).then(function () {
    return reloadAll({ ai: false });
  }).then(function () {
    setBusy(false);
  }).catch(function (e) {
    setBusy(false);
    console.error(e);
    showBanner('err', i18n('初始化失败：') + (e && e.message || e));
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
