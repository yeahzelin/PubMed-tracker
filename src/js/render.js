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
 * 界面渲染
 * 全部节点用 el()/svgEl() 构建，文本走 textContent，标题走白名单 renderInline。
 * 不存在任何 innerHTML 字符串拼接 —— 旧版转义乱码问题从根上消除。
 * ========================================================================== */

var UI = {
  arts: {},      // taskId -> 当前时间窗内的文章数组
  stats: {},     // taskId -> 计量统计
  filters: {},   // taskId -> 过滤器
  expanded: {},  // key -> 展开状态
  scoreOpen: {}, // key -> 评分详情展开
  busy: false,

  filter: function (tid) {
    if (!UI.filters[tid]) {
      var t = Settings.task(tid);
      // 关闭相关性判定时，默认按时间从近到远罗列
      var def = (t && t.scoring === false) ? 'date' : (Settings.get().ui.sortBy || 'score');
      UI.filters[tid] = { level: 'all', q: 'all', unread: false, starred: false, kw: '', sort: def, limit: 50 };
    }
    return UI.filters[tid];
  }
};

/* ------------------------------ 标签页 ------------------------------ */

function renderTabs() {
  var nav = document.getElementById('tabs');
  var tasks = Settings.enabledTasks();
  var active = Settings.get().activeTaskId;
  var kids = [];

  if (!tasks.length) {
    kids.push(el('div', { class: 'tab', style: { cursor: 'default', background: 'transparent', borderColor: 'transparent' } },
      [el('span', { text: i18n('还没有启用任何检索') })]));
  }

  tasks.forEach(function (t) {
    var arr = UI.arts[t.id] || [];
    var hi = arr.filter(function (a) { return a.score && a.score.level === 'high'; }).length;
    var tab = el('button.tab', {
      type: 'button', role: 'tab', 'aria-selected': t.id === active ? 'true' : 'false',
      dataset: { tid: t.id },
      onclick: function () { switchTab(t.id); }
    }, [
      el('i.swatch', { style: { background: t.color || '#2563eb' } }),
      el('span', { text: t.name }),
      el('span.cnt', { text: arr.length ? (arr.length + (hi ? ' · ' + hi + '★' : '')) : '—' })
    ]);
    kids.push(tab);
  });

  kids.push(el('button.tab.tab-add', {
    type: 'button', title: i18n('管理检索任务'), 'aria-label': i18n('管理检索任务'),
    onclick: function () { openSettings('tasks'); }
  }, [icon('plus', 16)]));

  mount(nav, kids);
}

function switchTab(tid) {
  Settings.get().activeTaskId = tid;
  Settings.save();
  renderTabs();
  renderPanel(false);
  try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { }
}

/* ------------------------------ 面板 ------------------------------ */

function renderPanel(preserveScroll) {
  if (preserveScroll === undefined) preserveScroll = true;
  var panel = document.getElementById('panel');
  var tid = Settings.get().activeTaskId;
  var task = Settings.task(tid);
  var prevY = (typeof window !== 'undefined') ? window.scrollY : 0;

  // 重建面板会清空 #panel，浏览器在内容变矮时把 window.scrollY 夹到 0。
  // 这里在重建后恢复滚动位置，避免点击筛选/标记类按钮时页面跳回最顶。
  function paint(kids) {
    mount(panel, kids);
    if (preserveScroll && typeof window !== 'undefined') {
      try { window.scrollTo(0, prevY); } catch (e) {}
    }
  }

  if (!task) {
    paint(emptyState(
      i18n('还没有可用的检索领域'),
      i18n('每个「检索任务」= 一个领域标签页。设置里新建一个，填上领域主题和 PubMed 检索式即可。'),
      i18n('新建检索任务'), function () { openSettings('tasks'); }
    ));
    return;
  }

  var arts = UI.arts[tid] || [];
  var f = UI.filter(tid);

  if (!arts.length) {
    paint([
      dashHead(task, null),
      emptyState(
        i18n('这个时间窗内还没有数据'),
        i18n('点右上角「更新本页」抓取 ') + fmtDateShort(Settings.get().dateFrom) + ' – ' + fmtDateShort(Settings.get().dateTo) + i18n(' 的新文献。'),
        i18n('立即更新'), function () { updateCurrent(); }
      )
    ]);
    return;
  }

  var st = UI.stats[tid] || computeBiblio(arts, Settings.get().dateFrom, Settings.get().dateTo);
  UI.stats[tid] = st;

  var shown = applyFilter(arts, f);

  paint([
    dashHead(task, st),
    statCards(st, task),
    chartGrid(st, tid),
    filterBar(task, st, shown.length),
    articleList(shown, task, f)
  ]);
}

function dashHead(task, st) {
  var scoring = (task.scoring !== false);
  var right = [];
  if (st) {
    if (scoring) right.push(el('span.pill', { text: i18n('均分 ') + st.avgScore }));
    if (st.ifMean) right.push(el('span.pill', { text: i18n('平均 IF ') + st.ifMean }));
    if (task.lastRun) right.push(el('span.pill', { text: i18n('更新于 ') + fmtRelative(task.lastRun) }));
  }
  var topicTxt = task.topic || (scoring ? i18n('（未填写领域主题，AI 研判与相关性判定会不准）') : i18n('（未填写领域主题）'));
  return el('div.dash-head', null, [
    el('h2', { text: task.name }),
    el('div.topic', { text: topicTxt }),
    el('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, right)
  ]);
}

function statCards(st, task) {
  function card(cls, n, l) {
    return el('div.stat' + (cls ? '.' + cls : ''), null, [
      el('div.n', { text: String(n) }),
      el('div.l', { text: l })
    ]);
  }
  var cards = [
    card('', st.total, i18n('文献总数')),
    card('q1', st.q.Q1, i18n('Q1 分区')),
    card('', st.ifMedian || '—', i18n('IF 中位数')),
    card('new', st.unread, i18n('未读')),
    card('', st.starred, i18n('已收藏'))
  ];
  // 关闭相关性判定时不显示「高相关」卡
  if (task && task.scoring !== false) cards.splice(1, 0, card('hi', st.high, i18n('高相关')));
  return el('div.stats', null, cards);
}

function chartGrid(st, tid) {
  var task = Settings.task(tid);
  var scoring = (task && task.scoring !== false);
  var qData = ['Q1', 'Q2', 'Q3', 'Q4', 'NA'].map(function (k) {
    return { label: k === 'NA' ? i18n('未收录') : k, value: st.q[k], color: Q_COLOR[k] };
  });
  var lvData = [
    { label: i18n('高相关'), value: st.high, color: LV_COLOR.high },
    { label: i18n('中相关'), value: st.mid, color: LV_COLOR.mid },
    { label: i18n('低相关'), value: st.low, color: LV_COLOR.low }
  ];

  var charts = [];

  charts.push(el('div.chart', null, [
    el('h3', { text: i18n('期刊分区构成') }),
    el('div.donut-wrap', null, [chartDonut(qData, {
      centerTop: st.coverQ1Pct + '%', centerBottom: i18n('Q1 占比')
    })]),
    chartLegend(qData)
  ]));

  if (scoring) {
    charts.push(el('div.chart', null, [
      el('h3', { text: i18n('相关性分级') }),
      el('div.donut-wrap', null, [chartDonut(lvData, {
        centerTop: st.high, centerBottom: i18n('篇高相关')
      })]),
      chartLegend(lvData)
    ]));
  }

  charts.push(el('div.chart', null, [
    el('h3', { text: i18n('每日新增趋势') }),
    chartColumns(st.trend, {})
  ]));

  if (st.topJournals && st.topJournals.length) {
    charts.push(el('div.chart', null, [
      el('h3', { text: i18n('高频期刊 Top ') + Math.min(8, st.topJournals.length) }),
      chartBarsH(st.topJournals, { color: '#3b82f6' })
    ]));
  }
  if (st.topCountries && st.topCountries.length) {
    charts.push(el('div.chart', null, [
      el('h3', { text: i18n('国家 / 地区分布') }),
      chartBarsH(st.topCountries, { color: '#60a5fa', labelW: 110 })
    ]));
  }
  if (st.topKws && st.topKws.length) {
    charts.push(el('div.chart', null, [
      el('h3', { text: i18n('关键词热度（点击可筛选）') }),
      kwCloud(st.topKws, function (k) {
        var f = UI.filter(tid);
        f.kw = k;
        f.limit = 50;
        renderPanel();
      })
    ]));
  }

  return el('div.charts', null, charts);
}

/* ------------------------------ 过滤栏 ------------------------------ */

function filterBar(task, st, shownN) {
  var tid = task.id;
  var f = UI.filter(tid);
  var aiPend = aiPendingCount(tid);
  var scoring = (task.scoring !== false);
  if (!scoring && f.sort === 'score') f.sort = 'date'; // 关评分时改用时间序

  function chip(label, pressed, onClick) {
    return el('button.chip', {
      type: 'button', 'aria-pressed': pressed ? 'true' : 'false',
      onclick: function () { onClick(); renderPanel(); }
    }, [el('span', { text: label })]);
  }

  var search = el('input', {
    type: 'text', placeholder: i18n('在标题 / 摘要 / 作者中筛选…'), value: f.kw,
    'aria-label': i18n('关键词筛选'),
    oninput: debounce(function (e) {
      f.kw = e.target.value;
      f.limit = 50;
      var listWrap = document.getElementById('artsWrap');
      if (listWrap) {
        var shown = applyFilter(UI.arts[tid] || [], f);
        mount(listWrap, articleList(shown, task, f).childNodes ? Array.prototype.slice.call(articleList(shown, task, f).childNodes) : []);
        var cntEl = document.getElementById('shownCnt');
        if (cntEl) cntEl.textContent = String(shown.length);
      }
    }, 220)
  });

  return el('div', null, [
    renderAiJobBar(),
    el('div.filters', null, [
      el('div.grow.grow-m', null, [search]),
      chip(i18n('全部'), f.level === 'all', function () { f.level = 'all'; f.limit = 50; }),
      scoring ? chip(i18n('高相关 ') + st.high, f.level === 'high', function () { f.level = 'high'; f.limit = 50; }) : null,
      scoring ? chip(i18n('中+高 ') + (st.high + st.mid), f.level === 'midup', function () { f.level = 'midup'; f.limit = 50; }) : null,
      chip(i18n('仅 Q1'), f.q === 'Q1', function () { f.q = f.q === 'Q1' ? 'all' : 'Q1'; f.limit = 50; }),
      chip(i18n('仅未读'), f.unread, function () { f.unread = !f.unread; f.limit = 50; }),
      chip(i18n('已收藏'), f.starred, function () { f.starred = !f.starred; f.limit = 50; }),
      el('select', {
        'aria-label': i18n('排序方式'), style: { width: 'auto', minWidth: '116px' },
        onchange: function (e) {
          f.sort = e.target.value;
          Settings.get().ui.sortBy = f.sort;
          Settings.save();
          renderPanel();
        }
      }, [
        scoring ? optEl('score', i18n('按相关性'), f.sort) : null,
        optEl('date', i18n('按日期'), f.sort),
        optEl('journal', i18n('按影响因子'), f.sort)
      ]),
      el('div.readmenu-wrap', null, [
        el('button.btn.btn-sm.readmenu-btn', {
          type: 'button', title: i18n('批量标记已读'),
          onclick: function (e) {
            e.stopPropagation();
            if (document.getElementById('readMenu')) closeReadMenu();
            else openReadMenu(this, tid);
          }
        }, [
          icon('check', 13),
          el('span', { text: i18n('全部已读') }),
          icon('caret', 12)
        ])
      ]),
      el('button.btn.btn-sm', {
        type: 'button', title: i18n('导出当前筛选结果为 CSV'),
        onclick: function () {
          var shown = applyFilter(UI.arts[tid] || [], f);
          downloadBlob(task.name + '_' + Settings.get().dateFrom + '_' + Settings.get().dateTo + '.csv',
            articlesToCSV(shown), 'text/csv');
          toast('已导出 ' + shown.length + i18n(' 条'), 'ok');
        }
      }, [icon('down', 14), el('span', { text: 'CSV' })]),
      (AI.available() && !AIJob.running) ? el('button.btn.btn-sm.btn-pri', {
        type: 'button', title: i18n('AI 研判：仅研判未研判的文献，可随时停止、断点续判'),
        onclick: function () { startAiJob(task); }
      }, [icon('spark', 13), el('span', { text: i18n('AI 研判') + (aiPend ? ' (' + aiPend + ')' : '') })]) : null
    ]),
    (f.kw || f.level !== 'all' || f.q !== 'all' || f.unread) ? el('div.batchbar', null, [
      el('span', null, [
        el('span', { text: i18n('筛选后 ') }),
        el('b', { id: 'shownCnt', text: String(shownN) }),
        el('span', { text: ' / ' + st.total + i18n(' 篇') })
      ]),
      f.kw ? el('span.pill', { text: i18n('关键词：') + f.kw }) : null,
      el('span.spacer'),
      el('button.btn.btn-sm.btn-ghost', {
        type: 'button',
        onclick: function () {
          UI.filters[tid] = { level: 'all', q: 'all', unread: false, starred: false, kw: '', sort: f.sort, limit: 50 };
          renderPanel();
        }
      }, [icon('x', 13), el('span', { text: i18n('清除筛选') })]),
      el('button.btn.btn-sm', {
        type: 'button',
        onclick: function () { markAllRead(tid); }
      }, [icon('check', 13), el('span', { text: i18n('全部标为已读') })])
    ]) : null
  ]);
}

/* ------------------------------ AI 研判进度条（筛选框上方） ------------------------------ */

function renderAiJobBar() {
  return el('div.aijob', { id: 'aiJobBar' }, aiJobBarContent());
}

function aiJobBarContent() {
  if (!AI.available()) return [];
  var running = (typeof AIJob !== 'undefined' && AIJob.running);
  if (running) {
    var pct = AIJob.total ? Math.round(AIJob.done / AIJob.total * 100) : 0;
    var status = i18n('已研判 ') + AIJob.done + ' / ' + AIJob.total + i18n(' 篇');
    if (AIJob.waiting) {
      var left = AI._rateUntil ? Math.max(0, Math.ceil((AI._rateUntil - Date.now()) / 1000)) : 0;
      status += i18n(' · 等待 HKU 限额恢复（约 ') + left + 's）';
    }
    return [
      el('div.prog', null, [ el('i', { style: { width: pct + '%' } }) ]),
      el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', marginTop: '6px', flexWrap: 'wrap' } }, [
        el('span', { style: { fontSize: '13px', color: 'var(--ink2)' }, text: status }),
        el('span', { style: { flex: '1' } }),
        el('button.btn.btn-sm.btn-danger', {
          type: 'button', onclick: stopAiJob, title: i18n('停止后已研判的保留，下次从断点继续')
        }, [icon('x', 13), el('span', { text: i18n('停止研判') })])
      ])
    ];
  }
  // 空闲：有待研判时给个轻提示
  var pend = aiPendingCount(Settings.get().activeTaskId);
  if (!pend) return [];
  return [
    el('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--ink2)' } }, [
      el('span', { text: i18n('还有 ') + pend + i18n(' 篇未做 AI 研判') }),
      el('span', { style: { color: 'var(--ink3)' }, text: i18n('（点右侧「AI 研判」开始，可断点续判）') })
    ])
  ];
}

/** 只重渲染进度条本身（不重渲染整页，避免滚动位置丢失） */
function updateAiJobBar() {
  var bar = document.getElementById('aiJobBar');
  if (!bar) return;
  mount(bar, aiJobBarContent());
}

function optEl(v, label, cur) {
  var o = el('option', { value: v, text: label });
  if (v === cur) o.selected = true;
  return o;
}

function applyFilter(arts, f) {
  var out = arts;
  if (f.level === 'high') out = out.filter(function (a) { return a.score && a.score.level === 'high'; });
  else if (f.level === 'midup') out = out.filter(function (a) { return a.score && (a.score.level === 'high' || a.score.level === 'mid'); });
  if (f.q !== 'all') out = out.filter(function (a) { return a.jr && a.jr.q === f.q; });
  if (f.unread) out = out.filter(function (a) { return !a.read; });
  if (f.starred) out = out.filter(function (a) { return !!a.starred; });
  if (f.kw) {
    var k = f.kw.toLowerCase().trim();
    out = out.filter(function (a) {
      return (a.titleText || '').toLowerCase().indexOf(k) >= 0 ||
        (a.abstract || '').toLowerCase().indexOf(k) >= 0 ||
        (a.authors || []).join(' ').toLowerCase().indexOf(k) >= 0 ||
        (a.keywords || []).join(' ').toLowerCase().indexOf(k) >= 0 ||
        (a.mesh || []).join(' ').toLowerCase().indexOf(k) >= 0;
    });
  }
  return sortArticles(out, f.sort);
}

/* ------------------------------ 文献列表 ------------------------------ */

function articleList(arts, task, f) {
  var wrap = el('div.arts#artsWrap');
  if (!arts.length) {
    wrap.appendChild(el('div.empty', null, [
      el('h3', { text: i18n('没有符合条件的文献') }),
      el('p', { text: i18n('试着放宽筛选条件，或扩大日期范围后重新更新。') })
    ]));
    return wrap;
  }
  var lim = Math.min(arts.length, f.limit || 50);
  for (var i = 0; i < lim; i++) wrap.appendChild(artCard(arts[i], task));
  if (arts.length > lim) {
    wrap.appendChild(el('div.loadmore', null, [
      el('button.btn', {
        type: 'button',
        onclick: function () { f.limit = lim + 50; renderPanel(); }
      }, [el('span', { text: i18n('再加载 ') + Math.min(50, arts.length - lim) + i18n(' 篇（共 ') + arts.length + '）' })])
    ]));
  }
  return wrap;
}

function artCard(a, task) {
  var sc = a.score;
  var jr = a.jr || {};
  var card = el('div.art' + (a.read ? '' : '.unread'), { dataset: { key: a.key } });

  /* 分数块 */
  var scoreBox;
  if (task.scoring === false) {
    // 关闭相关性判定：左块改显收录日期，不再评分
    scoreBox = el('div.score.s-noscore', null, [
      el('div.v', { text: ((a.edat || a.pdat || '').slice(5)) || '—' }),
      el('div.k', { text: i18n('收录日') })
    ]);
  } else if (!a.processed || !sc) {
    scoreBox = el('div.score.s-raw', null, [
      el('i.spin'),
      el('div.k', { text: i18n('处理中') })
    ]);
  } else {
    var cls = sc.level === 'high' ? 's-hi' : (sc.level === 'mid' ? 's-mid' : 's-lo');
    scoreBox = el('div.score.' + cls, {
      role: 'button', tabindex: '0', title: i18n('点击查看评分依据'),
      onclick: function () { toggleScore(a, card, task); }
    }, [
      el('div.v', { text: String(sc.total) }),
      el('div.k', { text: sc.level === 'high' ? i18n('高相关') : (sc.level === 'mid' ? i18n('中相关') : i18n('低相关')) })
    ]);
  }

  /* 标题 + 作者 */
  var titleH = el('h3.art-title');
  var link = el('a', { href: a.url, target: '_blank', rel: 'noopener' });
  link.appendChild(renderInline(a.title));
  titleH.appendChild(link);

  var au = (a.authors || []);
  var auTxt = au.slice(0, 4).join(', ');
  var authorsEl = el('div.art-authors', null, [
    el('span', { text: auTxt || i18n('（无作者信息）') }),
    au.length > 4 ? el('span.etal', { text: i18n(' 等 ') + au.length + i18n(' 人') }) : null
  ]);

  var head = el('div.art-headline', null, [
    titleH,
    authorsEl,
    a.affil ? el('div.art-aff', { text: truncate(a.affil, 110) }) : null
  ]);

  card.appendChild(el('div.art-top', null, [scoreBox, head]));

  /* 标签行 */
  var tags = [];
  tags.push(el('span.tag.q.' + (jr.q || 'NA'), { text: jr.q || i18n('未收录') }));
  tags.push(el('span.tag.jr', { title: jr.name || a.journal, text: (jr.name || a.journalISO || a.journal || i18n('未知期刊')) }));
  if (jr.if) {
    var ifTitle = jr.src === 'online' ? i18n('IF 数据源：在线分区表同步（最新）')
      : jr.src === 'import' ? i18n('IF 数据源：自定义 CSV 导入')
      : jr.src === 'builtin' ? i18n('IF 数据源：内置库（2023-2024 参考值）')
      : i18n('IF 数据源：未知');
    tags.push(el('span.tag.if', { title: ifTitle, text: i18n('IF ') + jr.if }));
  }
  if (a.edat) tags.push(el('span.tag', { text: i18n('收录 ') + fmtDateShort(a.edat) }));
  var cty = a.caCountry || a.country;
  if (cty) tags.push(el('span.tag.ctry', { text: COUNTRY_FIX[cty] || cty }));
  var mainPt = (a.pubTypes || []).filter(function (p) { return p !== 'Journal Article' && p !== 'English Abstract'; })[0];
  if (mainPt) tags.push(el('span.tag.pt', { text: mainPt }));
  if (a.ai && a.ai.at) tags.push(el('span.tag.ai', { text: 'AI ' + a.ai.score + (a.ai.verdict ? ' · ' + a.ai.verdict : '') }));
  if (sc && sc.flags && sc.flags.indexOf('retracted') >= 0) tags.push(el('span.tag', { style: { background: '#fdecea', color: '#a3231b', fontWeight: '700' }, text: i18n('已撤稿') }));
  if (isNew(a)) tags.push(el('span.tag.new', { text: 'NEW' }));
  tags.push(el('span.tag', { text: 'PMID ' + a.pmid }));
  card.appendChild(el('div.art-tags', null, tags));

  /* TLDR（含中英对照） */
  if (a.tldr) {
    var hasCn = a.tldrCn && a.tldrCn !== a.tldr;
    var tldrCls = (a.ai && a.ai.tldr === a.tldr) ? '.byai' : '';
    var tldrKids = [
      el('span.lbl', { text: hasCn ? i18n('一句话（中 / 英）') : (a.ai && a.ai.tldr === a.tldr ? i18n('AI 一句话') : i18n('一句话')) })
    ];
    if (hasCn) {
      tldrKids.push(el('span.tldr-cn', { text: a.tldrCn }));
      tldrKids.push(el('span.tldr-en', { text: a.tldr }));
    } else {
      tldrKids.push(el('span', { text: a.tldr }));
    }
    card.appendChild(el('div.art-tldr' + tldrCls, null, tldrKids));
  } else if (!a.processed) {
    card.appendChild(el('div.art-tldr', null, [
      el('span.processing', null, [el('i.spin'), el('span', { text: i18n('正在生成摘要与评分…') })])
    ]));
  }

  /* AI 理由 */
  if (a.ai && a.ai.why) {
    card.appendChild(el('div.art-why', null, [
      el('b', { text: i18n('AI 研判：') }), el('span', { text: a.ai.why })
    ]));
  }

  /* 操作 */
  var moreSlot = el('div');
  var acts = el('div.art-acts', null, [
    el('button.btn.btn-sm', {
      type: 'button',
      onclick: function (e) { toggleAbstract(a, moreSlot, e.currentTarget); }
    }, [icon('eye', 13), el('span', { text: UI.expanded[a.key] ? i18n('收起摘要') : i18n('摘要全文') })]),
    el('a.btn.btn-sm', { href: a.url, target: '_blank', rel: 'noopener' },
      [icon('ext', 13), el('span', { text: 'PubMed' })]),
    a.doi ? el('a.btn.btn-sm', { href: 'https://doi.org/' + a.doi, target: '_blank', rel: 'noopener' },
      [el('span', { text: 'DOI' })]) : null,
    (AI.available() && I18N_current !== 'en' && (
      (a.tldr && !a.tldrCn && /[a-zA-Z]{4}/.test(a.tldr)) ||
      (a.abstract && !a.abstractCn && /[a-zA-Z]{4}/.test(a.abstract))
    )) ? el('button.btn.btn-sm', {
      type: 'button', title: i18n('翻译一句话与摘要'),
      onclick: function (e) { translateOne(a, task, e.currentTarget); }
    }, [icon('globe', 13), el('span', { text: i18n('译') })]) : null,
    el('button.btn.btn-sm', {
      type: 'button', title: i18n('复制题录'),
      onclick: function () { copyCitation(a); }
    }, [el('span', { text: i18n('引用') })]),
    el('div.spacer'),
    el('button.btn.btn-sm' + (a.starred ? '.btn-pri' : ''), {
      type: 'button', title: a.starred ? i18n('取消收藏') : i18n('收藏'),
      onclick: function (e) { toggleStar(a, e.currentTarget); }
    }, [icon('star', 13)]),
    el('button.btn.btn-sm' + (a.read ? '.btn-ghost' : ''), {
      type: 'button',
      onclick: function (e) { toggleRead(a, card, e.currentTarget); }
    }, [icon('check', 13), el('span', { text: a.read ? i18n('已读') : i18n('标为已读') })])
  ]);
  card.appendChild(acts);
  card.appendChild(moreSlot);

  if (UI.expanded[a.key]) mount(moreSlot, abstractBlock(a));
  if (UI.scoreOpen[a.key] && sc) mount(moreSlot, scoreBlock(a, task));

  return card;
}

function isNew(a) {
  var fs = a.firstSeen || a.savedAt || 0;
  return fs && (Date.now() - fs) < 36 * 3600 * 1000;
}

function truncate(s, n) {
  s = String(s || '');
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function abstractBlock(a) {
  var box = el('div.art-more');
  var parts = a.absParts || [];
  if (!parts.length && !a.abstract) {
    box.appendChild(el('p', { style: { color: '#8b929b', fontSize: '13.5px', margin: '0' }, text: i18n('该文献在 PubMed 上没有摘要。') }));
  } else if (parts.length) {
    parts.forEach(function (p) {
      var sec = el('div.abs-sec');
      if (p.label) sec.appendChild(el('span.lbl', { text: p.label }));
      var para = el('p');
      para.appendChild(renderInline(p.text));
      sec.appendChild(para);
      box.appendChild(sec);
    });
  } else {
    box.appendChild(el('p', { text: a.abstract }));
  }

  /* 中文摘要：附在英文全文之后 */
  if (a.abstractCn) {
    box.appendChild(el('div.abs-cn', null, [
      el('span.lbl', { text: i18n('摘要中文翻译') }),
      el('p', { text: a.abstractCn })
    ]));
  }

  if (a.keywords && a.keywords.length) {
    box.appendChild(el('div.kv', null, [
      el('span.k', { text: i18n('关键词') }),
      el('span.v', null, [el('div.kw', null, a.keywords.slice(0, 18).map(function (k) {
        return el('span', { text: k });
      }))])
    ]));
  }
  if (a.mesh && a.mesh.length) {
    box.appendChild(el('div.kv', null, [
      el('span.k', { text: 'MeSH' }),
      el('span.v', { text: a.mesh.slice(0, 14).join(' · ') })
    ]));
  }
  if (a.affils && a.affils.length > 1) {
    box.appendChild(el('div.kv', null, [
      el('span.k', { text: i18n('单位') }),
      el('span.v', { text: a.affils.slice(0, 3).join(' | ') })
    ]));
  }
  box.appendChild(el('div.kv', null, [
    el('span.k', { text: i18n('出处') }),
    el('span.v', { text: [a.journal, a.year, a.volume ? i18n('第') + a.volume + '卷' : '', a.issue ? i18n('第') + a.issue + '期' : '', a.pages].filter(Boolean).join(' · ') })
  ]));
  return box;
}

function scoreBlock(a, task) {
  var sc = a.score;
  var d = sc.dims;
  var rows = [
    [i18n('领域契合（解剖 + 模态）'), d.domain.v, d.domain.w],
    [i18n('主题与临床价值'), d.topic.v, d.topic.w],
    [i18n('期刊质量') + (d.journal.q ? '（' + d.journal.q + '）' : ''), d.journal.v, d.journal.w],
    [i18n('方法学（') + d.method.why + '）', d.method.v, d.method.w]
  ];
  var tbl = el('table.sctab');
  rows.forEach(function (r) {
    tbl.appendChild(el('tr', null, [
      el('td', { text: r[0] }),
      el('td', { text: r[1] + ' / 100 × ' + r[2] + '%' })
    ]));
  });
  if (sc.penalty) {
    tbl.appendChild(el('tr', null, [el('td', { text: i18n('排除词惩罚') }), el('td', { text: '−' + sc.penalty })]));
  }
  if (sc.ruleTotal !== undefined && a.ai) {
    tbl.appendChild(el('tr', null, [el('td', { text: i18n('规则分 / AI 分') }), el('td', { text: sc.ruleTotal + ' / ' + a.ai.score })]));
  }
  tbl.appendChild(el('tr.tot', null, [el('td', { text: i18n('综合') }), el('td', { text: String(sc.total) })]));

  var box = el('div.art-more', null, [
    el('div', { style: { fontSize: '13px', fontWeight: '600', marginBottom: '4px' }, text: i18n('评分依据') }),
    el('ul', { style: { margin: '0', paddingLeft: '18px', fontSize: '13px', color: '#5a6068', lineHeight: '1.65' } },
      sc.reasons.map(function (r) { return el('li', { text: r }); })),
    tbl,
    el('div', { style: { marginTop: '10px', display: 'flex', gap: '6px', flexWrap: 'wrap' } }, [
      AI.available() ? el('button.btn.btn-sm', {
        type: 'button',
        onclick: function (e) { runAiOne(a, task, e.currentTarget); }
      }, [icon('spark', 13), el('span', { text: a.ai ? i18n('重新 AI 研判') : i18n('AI 研判这一篇') })]) : null,
      el('button.btn.btn-sm.btn-ghost', {
        type: 'button',
        onclick: function () { openSettings('tasks', task.id); }
      }, [icon('edit', 13), el('span', { text: i18n('调整该领域的关键词/权重') })])
    ])
  ]);
  return box;
}

/* ------------------------------ 卡片交互 ------------------------------ */

function toggleAbstract(a, slot, btn) {
  var open = !UI.expanded[a.key];
  UI.expanded[a.key] = open;
  UI.scoreOpen[a.key] = false;
  if (open) {
    mount(slot, abstractBlock(a));
    var lbl = btn.querySelector('span');
    if (lbl) lbl.textContent = i18n('收起摘要');
  } else {
    clear(slot);
    var l2 = btn.querySelector('span');
    if (l2) l2.textContent = i18n('摘要全文');
  }
}

function toggleScore(a, card, task) {
  var slot = card.lastChild;
  var open = !UI.scoreOpen[a.key];
  UI.scoreOpen[a.key] = open;
  UI.expanded[a.key] = false;
  if (open) mount(slot, scoreBlock(a, task));
  else clear(slot);
}

function toggleStar(a, btn) {
  a.starred = !a.starred;
  btn.classList.toggle('btn-pri', a.starred);
  Store.patch(a.key, { starred: a.starred });
  refreshTodo();
}

function toggleRead(a, card, btn) {
  a.read = !a.read;
  card.classList.toggle('unread', !a.read);
  btn.classList.toggle('btn-ghost', a.read);
  var lbl = btn.querySelector('span');
  if (lbl) lbl.textContent = a.read ? i18n('已读') : i18n('标为已读');
  Store.patch(a.key, { read: a.read });
  refreshTodo();
}

function markAllRead(tid, scope) {
  scope = scope || 'page';
  var targets;
  if (scope === 'all') {
    // 所有记录：跨全部任务（不只当前筛选/分页）
    targets = [];
    for (var k in UI.arts) {
      if (!Object.prototype.hasOwnProperty.call(UI.arts, k)) continue;
      targets = targets.concat(UI.arts[k]);
    }
  } else {
    // 本页：当前任务筛选后的结果（与批量栏「全部标为已读」一致）
    targets = applyFilter(UI.arts[tid] || [], UI.filter(tid));
  }
  var n = 0;
  var patched = [];
  targets.forEach(function (a) {
    if (a.read) return;
    a.read = true; n++;
    patched.push(a);
  });
  if (!patched.length) {
    toast(i18n('没有需要标记的未读文献'), 'ok');
    return;
  }
  Store.putMany(patched).then(function () {
    toast(i18n('已标记 ') + n + i18n(' 篇为已读'), 'ok');
    for (var k in UI.stats) { if (Object.prototype.hasOwnProperty.call(UI.stats, k)) UI.stats[k] = null; }
    renderPanel();
    refreshTodo();
  }, function (err) {
    toast(i18n('标记失败：') + (err && err.message ? err.message : err), 'err');
  });
}

/** 「全部已读」展开菜单：本页 / 所有记录 */
function openReadMenu(btn, tid) {
  closeReadMenu();
  var items = [
    { scope: 'page', icon: 'check', label: i18n('全部已读本页') },
    { scope: 'all', icon: 'check', label: i18n('全部已读所有记录') }
  ];
  var menu = el('div.popmenu#readMenu', { role: 'menu' }, items.map(function (it) {
    return el('button.popitem', {
      type: 'button', role: 'menuitem',
      onclick: function (e) {
        e.stopPropagation();
        closeReadMenu();
        markAllRead(tid, it.scope);
      }
    }, [icon(it.icon, 13), el('span', { text: it.label })]);
  }));
  document.body.appendChild(menu);
  var r = btn.getBoundingClientRect();
  var mw = menu.offsetWidth;
  var left = r.left;
  if (left + mw > window.innerWidth - 8) left = Math.max(8, window.innerWidth - mw - 8);
  menu.style.top = (r.bottom + 6) + 'px';
  menu.style.left = left + 'px';
  // 点击别处 / Esc 关闭
  setTimeout(function () {
    document.addEventListener('click', closeReadMenu, true);
    document.addEventListener('keydown', readMenuEsc, true);
  }, 0);
}

function readMenuEsc(e) { if (e.key === 'Escape') closeReadMenu(); }

function closeReadMenu() {
  var m = document.getElementById('readMenu');
  if (m) m.parentNode.removeChild(m);
  document.removeEventListener('click', closeReadMenu, true);
  document.removeEventListener('keydown', readMenuEsc, true);
}

function copyCitation(a) {
  var au = (a.authors || []).slice(0, 6).join(', ') + ((a.authors || []).length > 6 ? ', et al' : '');
  var txt = au + '. ' + (a.titleText || stripTags(a.title)) + ' ' +
    (a.journalISO || a.journal) + '. ' + (a.year || '') +
    (a.volume ? ';' + a.volume : '') + (a.issue ? '(' + a.issue + ')' : '') +
    (a.pages ? ':' + a.pages : '') + '. PMID: ' + a.pmid +
    (a.doi ? '. doi:' + a.doi : '') + '.';
  copyText(txt);
}

function copyText(txt) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(function () { toast('已复制到剪贴板', 'ok'); },
      function () { fallbackCopy(txt); });
  } else fallbackCopy(txt);
}

function fallbackCopy(txt) {
  var ta = document.createElement('textarea');
  ta.value = txt;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); toast('已复制到剪贴板', 'ok'); }
  catch (e) { toast('复制失败，请手动选择文本', 'err'); }
  document.body.removeChild(ta);
}

/* ------------------------------ 今天要处理 ------------------------------ */

// 应用「今天要处理」区块的折叠状态（持久化在 Settings.ui.todayCollapsed）
function applyTodayCollapse() {
  var box = document.getElementById('todayBox');
  var btn = document.getElementById('btnTodayToggle');
  if (!box) return;
  var collapsed = !!(Settings.get().ui && Settings.get().ui.todayCollapsed);
  box.classList.toggle('collapsed', collapsed);
  if (btn) btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
}

// 一键忽略全部未处理文献：给每篇打 ignored 标记（从待处理面板移除），但不标为已读、不删除
function ignoreAllTodo(items) {
  if (!items || !items.length) { toast(i18n('没有可忽略的条目'), 'ok'); return; }
  var patched = [];
  items.forEach(function (it) {
    var a = it.art;
    if (a.ignored) return;
    a.ignored = true;
    patched.push(a);
  });
  if (!patched.length) { toast(i18n('没有可忽略的条目'), 'ok'); return; }
  var n = patched.length;
  Store.putMany(patched).then(function () {
    toast(i18n('已忽略 ') + n + i18n(' 条未处理文献'), 'ok');
    for (var k in UI.stats) { if (Object.prototype.hasOwnProperty.call(UI.stats, k)) UI.stats[k] = null; }
    refreshTodo();
    renderPanel();
  }, function (err) {
    toast(i18n('忽略失败：') + (err && err.message ? err.message : err), 'err');
  });
}

function renderToday(items, meta) {
  var box = document.getElementById('todayItems');
  var metaEl = document.getElementById('todayMeta');
  var dot = document.getElementById('todayDot');

  // 记录当前全部待处理条目（供「忽略全部」使用），并应用折叠状态
  UI.todoItems = items;
  applyTodayCollapse();

  if (metaEl) metaEl.textContent = meta || '';
  if (dot) dot.classList.toggle('stale', items.some(function (i) { return i.overdue; }));

  var bIgnore = document.getElementById('btnIgnoreAll');
  if (bIgnore) bIgnore.disabled = !items.length;

  if (!items.length) {
    mount(box, el('div.today-empty', { text: i18n('没有待处理条目。所有高相关文献都已读完，干得漂亮。') }));
    return;
  }

  var top = items.slice(0, 6);
  var kids = top.map(function (it) {
    var a = it.art;
    var row = el('div.tdi' + (it.overdue ? '.urgent' : ''), null, [
      el('span.tag.q.' + ((a.jr && a.jr.q) || 'NA'), { text: (a.jr && a.jr.q) || 'NA' }),
      el('div.tdi-txt', null, [
        el('b', { text: '[' + it.why + '] ' }),
        el('span', { text: truncate(a.titleText || stripTags(a.title), 96) }),
        el('span', { style: { color: '#8b929b' }, text: ' · ' + it.task.name })
      ]),
      el('button.btn.btn-sm', {
        type: 'button', title: i18n('跳到这一篇'),
        onclick: function () { jumpTo(it.task.id, a.key); }
      }, [el('span', { text: i18n('查看') })]),
      el('button.btn.btn-sm.btn-ghost', {
        type: 'button', title: i18n('标为已读'),
        onclick: function () {
          a.read = true;
          Store.patch(a.key, { read: true });
          refreshTodo();
          if (Settings.get().activeTaskId === it.task.id) { UI.stats[it.task.id] = null; renderPanel(); }
        }
      }, [icon('check', 13)])
    ]);
    return row;
  });

  if (items.length > top.length) {
    kids.push(el('div.today-empty', { text: i18n('另有 ') + (items.length - top.length) + i18n(' 条待处理，去对应标签页查看。') }));
  }
  mount(box, kids);
}

function jumpTo(tid, key) {
  if (Settings.get().activeTaskId !== tid) {
    switchTab(tid);
  }
  var f = UI.filter(tid);
  f.level = 'all'; f.unread = false; f.q = 'all'; f.kw = '';
  f.limit = 500;
  renderPanel();
  setTimeout(function () {
    var node = document.querySelector('[data-key="' + cssEsc(key) + '"]');
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      node.style.transition = 'box-shadow .3s';
      node.style.boxShadow = '0 0 0 3px #bfdbfe';
      setTimeout(function () { node.style.boxShadow = ''; }, 1800);
    }
  }, 90);
}

function cssEsc(s) { return String(s).replace(/["\\]/g, '\\$&'); }

/* ------------------------------ 通用块 ------------------------------ */

function emptyState(title, desc, btnText, onClick) {
  return el('div.empty', null, [
    svgEl('svg', { width: 46, height: 46, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5 }, [
      svgEl('path', { d: 'M4 19.5V5.5A2.5 2.5 0 0 1 6.5 3H19a1 1 0 0 1 1 1v13' }),
      svgEl('path', { d: 'M6.5 17H20v3.5a.5.5 0 0 1-.5.5H6.5A2.5 2.5 0 0 1 4 18.5' })
    ]),
    el('h3', { text: title }),
    el('p', { text: desc }),
    btnText ? el('button.btn.btn-pri', { type: 'button', onclick: onClick }, [el('span', { text: btnText })]) : null
  ]);
}

function showBanner(kind, text, actionLabel, onAction) {
  var slot = document.getElementById('bannerSlot');
  var b = el('div.banner', null, [
    icon(kind === 'err' ? 'alert' : 'alert', 16),
    el('span', { text: text }),
    el('div.spacer'),
    actionLabel ? el('button.btn.btn-sm', { type: 'button', onclick: onAction }, [el('span', { text: actionLabel })]) : null,
    el('button.btn.btn-sm.btn-ghost', {
      type: 'button', 'aria-label': i18n('关闭'),
      onclick: function () { if (b.parentNode) b.parentNode.removeChild(b); }
    }, [icon('x', 13)])
  ]);
  slot.appendChild(b);
  return b;
}

function clearBanners() { clear(document.getElementById('bannerSlot')); }

/* ------------------------------ 进度条 ------------------------------ */

function setProgress(pct, show) {
  var p = document.getElementById('prog');
  var b = document.getElementById('progBar');
  if (!p || !b) return;
  p.classList.toggle('hide', !show);
  b.style.width = clamp(pct, 0, 100) + '%';
}

function setBusy(on, label) {
  UI.busy = on;
  var b1 = document.getElementById('btnUpdCur');
  var b2 = document.getElementById('btnUpdAll');
  var t = document.getElementById('btnUpdCurTxt');
  if (b1) b1.disabled = on;
  if (b2) b2.disabled = on;
  if (t) t.textContent = on ? (label || i18n('更新中…')) : i18n('更新本页');
  if (!on) setProgress(0, false);
}
