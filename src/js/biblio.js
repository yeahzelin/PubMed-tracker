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
 * 文献计量统计（喂给看板）
 * ========================================================================== */

var KW_STOP = {
  'humans': 1, 'human': 1, 'animals': 1, 'female': 1, 'male': 1, 'adult': 1,
  'aged': 1, 'middle aged': 1, 'young adult': 1, 'adolescent': 1, 'child': 1,
  'retrospective studies': 1, 'prospective studies': 1, 'reproducibility of results': 1,
  'sensitivity and specificity': 1, 'treatment outcome': 1, 'cross-sectional studies': 1,
  'aged, 80 and over': 1, 'infant': 1, 'follow-up studies': 1, 'time factors': 1,
  'risk factors': 1, 'predictive value of tests': 1, 'observer variation': 1
};

var INST_CUE = /\b(univ|universit|hospital|institute|college|school|centre|center|clinic|academy|foundation|laborator)/i;

function extractInstitution(affil) {
  if (!affil) return '';
  var segs = String(affil).split(/[,;]/);
  for (var i = 0; i < segs.length; i++) {
    var s = segs[i].trim();
    if (s.length > 4 && s.length < 80 && INST_CUE.test(s)) {
      return s.replace(/^(the|de|del|di)\s+/i, '');
    }
  }
  return '';
}

var COUNTRY_FIX = {
  'United States': i18n('美国'), 'England': i18n('英国'), 'Germany': i18n('德国'), 'China': i18n('中国'),
  'Japan': i18n('日本'), 'Netherlands': i18n('荷兰'), 'Switzerland': i18n('瑞士'), 'Italy': i18n('意大利'),
  'Denmark': i18n('丹麦'), 'Ireland': i18n('爱尔兰'), 'India': i18n('印度'), 'Brazil': i18n('巴西'),
  'Australia': i18n('澳大利亚'), 'Canada': i18n('加拿大'), 'France': i18n('法国'), 'Korea (South)': i18n('韩国'),
  'Sweden': i18n('瑞典'), 'Turkey': i18n('土耳其'), 'Spain': i18n('西班牙'), 'Singapore': i18n('新加坡')
};

/* 通讯作者国家识别：从通讯作者单位文本提取国家（英文原名 → 中文）。
 * 顺序很重要：先匹配港澳台等子区域（避免被 China 吞掉），再匹配国家。
 * 识别通讯作者：优先含 “correspond / 通讯” 字样的单位；其次含邮箱的单位
 * （通讯作者通常附邮箱）；都没有则退回第一作者单位。多个通讯作者取第一个。 */
var COUNTRY_DETECT = [
  [/\bHong Kong\b/, i18n('中国香港')],
  [/\bMacau\b|\bMacao\b/, i18n('中国澳门')],
  [/\bTaiwan\b/, i18n('中国台湾')],
  [/\bPeoples?\s*R(?:epublic)?\s*of\s*China\b|\bPR China\b|\bChina\b/, i18n('中国')],
  [/\bUSA\b|\bU\.S\.A\.|\bU\.S\.\b|\bUnited States\b|\bUnited States of America\b/, i18n('美国')],
  [/\bUK\b|\bU\.K\.|\bUnited Kingdom\b|\bEngland\b|\bScotland\b|\bWales\b|\bNorthern Ireland\b/, i18n('英国')],
  [/\bSouth Korea\b|\bRepublic of Korea\b|\bKorea\b/, i18n('韩国')],
  [/\bNorth Korea\b|\bDemocratic People.+Korea\b/, i18n('朝鲜')],
  [/\bGermany\b|\bDeutschland\b/, i18n('德国')],
  [/\bJapan\b/, i18n('日本')],
  [/\bNetherlands\b|\bThe Netherlands\b/, i18n('荷兰')],
  [/\bSwitzerland\b|\bSchweiz\b/, i18n('瑞士')],
  [/\bItaly\b/, i18n('意大利')],
  [/\bDenmark\b/, i18n('丹麦')],
  [/\bIreland\b/, i18n('爱尔兰')],
  [/\bIndia\b/, i18n('印度')],
  [/\bBrazil\b/, i18n('巴西')],
  [/\bAustralia\b/, i18n('澳大利亚')],
  [/\bCanada\b/, i18n('加拿大')],
  [/\bFrance\b/, i18n('法国')],
  [/\bSweden\b/, i18n('瑞典')],
  [/\bTurkey\b|\bTürkiye\b/, i18n('土耳其')],
  [/\bSpain\b/, i18n('西班牙')],
  [/\bSingapore\b/, i18n('新加坡')],
  [/\bNew Zealand\b/, i18n('新西兰')],
  [/\bBelgium\b/, i18n('比利时')],
  [/\bAustria\b/, i18n('奥地利')],
  [/\bNorway\b/, i18n('挪威')],
  [/\bFinland\b/, i18n('芬兰')],
  [/\bPoland\b/, i18n('波兰')],
  [/\bPortugal\b/, i18n('葡萄牙')],
  [/\bGreece\b/, i18n('希腊')],
  [/\bRussia\b|\bRussian Federation\b/, i18n('俄罗斯')],
  [/\bIran\b/, i18n('伊朗')],
  [/\bIsrael\b/, i18n('以色列')],
  [/\bEgypt\b/, i18n('埃及')],
  [/\bSouth Africa\b/, i18n('南非')],
  [/\bMexico\b/, i18n('墨西哥')],
  [/\bArgentina\b/, i18n('阿根廷')],
  [/\bThailand\b/, i18n('泰国')],
  [/\bMalaysia\b/, i18n('马来西亚')]
];

function detectCountry(affil) {
  var s = String(affil || '');
  for (var i = 0; i < COUNTRY_DETECT.length; i++) {
    if (COUNTRY_DETECT[i][0].test(s)) return COUNTRY_DETECT[i][1];
  }
  return '';
}

function correspondingAffil(a) {
  var affils = (a.affils && a.affils.length) ? a.affils : (a.affil ? [a.affil] : []);
  if (!affils.length) return '';
  var EMAIL = /[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}/i;
  var CORR = /correspond|corresponding|to whom|通讯|通信作者|correspondence/i;
  for (var i = 0; i < affils.length; i++) if (CORR.test(affils[i])) return affils[i];
  for (var j = 0; j < affils.length; j++) if (EMAIL.test(affils[j])) return affils[j];
  return affils[0];
}

/**
 * @param {array} arts 已处理（有 score / jr）的文章
 * @param {string} from ISO
 * @param {string} to   ISO
 */
function computeBiblio(arts, from, to) {
  var st = {
    total: arts.length,
    high: 0, mid: 0, low: 0,
    q: { Q1: 0, Q2: 0, Q3: 0, Q4: 0, NA: 0 },
    ifs: [],
    ifSum: 0, ifMean: 0, ifMedian: 0, ifMax: 0,
    topIfArticle: null,
    journals: {}, countries: {}, insts: {}, kws: {}, ptypes: {},
    trend: [], byDay: {},
    unread: 0, starred: 0, retracted: 0, noAbs: 0,
    withAi: 0, avgScore: 0,
    coverQ1Pct: 0, coverHighPct: 0
  };

  var scoreSum = 0;

  for (var i = 0; i < arts.length; i++) {
    var a = arts[i];
    var sc = a.score || {};
    if (sc.level === 'high') st.high++;
    else if (sc.level === 'mid') st.mid++;
    else st.low++;
    scoreSum += sc.total || 0;

    var jr = a.jr || {};
    var qq = jr.q && st.q[jr.q] !== undefined ? jr.q : 'NA';
    st.q[qq]++;

    if (jr.if) {
      st.ifs.push(jr.if);
      st.ifSum += jr.if;
      if (jr.if > st.ifMax) { st.ifMax = jr.if; st.topIfArticle = a; }
    }

    var jn = jr.name || a.journalISO || a.journal || i18n('未知期刊');
    st.journals[jn] = (st.journals[jn] || 0) + 1;

    // 国家/地区分布：按通讯作者单位（多个取第一个）；取不到再退回期刊国家
    var cn = i18n('未标注');
    if (a.caCountry) cn = a.caCountry;
    else if (a.country) cn = COUNTRY_FIX[a.country] || a.country;
    st.countries[cn] = (st.countries[cn] || 0) + 1;

    var inst = extractInstitution(a.affil);
    if (inst) st.insts[inst] = (st.insts[inst] || 0) + 1;

    var kwl = (a.keywords || []).concat(a.mesh || []);
    var seen = {};
    for (var k = 0; k < kwl.length; k++) {
      var kk = String(kwl[k]).trim().toLowerCase();
      if (!kk || kk.length < 3 || KW_STOP[kk] || seen[kk]) continue;
      seen[kk] = 1;
      st.kws[kk] = (st.kws[kk] || 0) + 1;
    }

    var pts = a.pubTypes || [];
    for (var p = 0; p < pts.length; p++) {
      if (pts[p] === 'Journal Article') continue;
      st.ptypes[pts[p]] = (st.ptypes[pts[p]] || 0) + 1;
    }

    var d = a.edat || a.pdat;
    if (d) st.byDay[d] = (st.byDay[d] || 0) + 1;

    if (!a.read) st.unread++;
    if (a.starred) st.starred++;
    if (sc.flags && sc.flags.indexOf('retracted') >= 0) st.retracted++;
    if (sc.flags && sc.flags.indexOf('noabs') >= 0) st.noAbs++;
    if (a.ai && a.ai.at) st.withAi++;
  }

  st.avgScore = arts.length ? Math.round(scoreSum / arts.length) : 0;
  if (st.ifs.length) {
    var sorted = st.ifs.slice().sort(function (a, b) { return a - b; });
    st.ifMean = Math.round((st.ifSum / sorted.length) * 100) / 100;
    var mid = Math.floor(sorted.length / 2);
    st.ifMedian = sorted.length % 2 ? sorted[mid] : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 100) / 100;
  }
  st.coverQ1Pct = arts.length ? Math.round(st.q.Q1 / arts.length * 100) : 0;
  st.coverHighPct = arts.length ? Math.round(st.high / arts.length * 100) : 0;

  /* 日趋势：把区间内每一天补齐（最多 120 天，超出按周聚合） */
  st.trend = buildTrend(st.byDay, from, to);

  st.topJournals = topCounts(st.journals, 8);
  st.topCountries = topCounts(st.countries, 8);
  st.topInsts = topCounts(st.insts, 8);
  st.topKws = topCounts(st.kws, 20);
  st.topPtypes = topCounts(st.ptypes, 8);

  return st;
}

function buildTrend(byDay, from, to) {
  var keys = Object.keys(byDay).sort();
  if (!from) from = keys[0];
  if (!to) to = keys[keys.length - 1];
  if (!from || !to) return [];
  var span = dayDiff(from, to);
  if (span < 0) { var t = from; from = to; to = t; span = -span; }
  var out = [];
  if (span <= 120) {
    var cur = new Date(from + 'T00:00:00');
    for (var i = 0; i <= span; i++) {
      var iso = toISO(cur);
      out.push({ label: iso, n: byDay[iso] || 0 });
      cur.setDate(cur.getDate() + 1);
    }
  } else {
    // 按周聚合
    var bucket = {};
    for (var k = 0; k < keys.length; k++) {
      var d = new Date(keys[k] + 'T00:00:00');
      var wk = new Date(d);
      wk.setDate(wk.getDate() - wk.getDay());
      var wi = toISO(wk);
      bucket[wi] = (bucket[wi] || 0) + byDay[keys[k]];
    }
    Object.keys(bucket).sort().forEach(function (w) { out.push({ label: w, n: bucket[w] }); });
  }
  return out;
}

/* --------------------------------------------------------------------------
 * 「今天要处理」聚合
 * 规则：跨全部启用任务，挑出
 *   1) 高相关且未读（优先级最高）
 *   2) 已收藏但未读
 *   3) 入库超过 7 天仍未读的高/中相关（=积压，标红）
 * ----------------------------------------------------------------------- */
function computeTodo(allByTask) {
  var items = [];
  var backlogCut = Date.now() - 7 * 86400000;

  Object.keys(allByTask).forEach(function (tid) {
    var task = Settings.task(tid);
    if (!task) return;
    var arts = allByTask[tid] || [];
    for (var i = 0; i < arts.length; i++) {
      var a = arts[i];
      if (a.read || a.ignored) continue;
      var sc = a.score || {};
      var seen = a.firstSeen || a.savedAt || 0;
      var overdue = seen && seen < backlogCut && (sc.level === 'high' || sc.level === 'mid');
      var pri = 0;
      var why = '';
      if (a.starred) { pri = 95; why = i18n('已收藏待读'); }
      if (sc.level === 'high') { pri = Math.max(pri, 80 + Math.min(19, (sc.total || 0) - 75)); why = why || i18n('高相关未读'); }
      if (overdue) { pri += 40; why = i18n('积压 ') + Math.floor((Date.now() - seen) / 86400000) + ' 天未读'; }
      if (!pri) continue;
      items.push({ art: a, task: task, pri: pri, why: why, overdue: !!overdue });
    }
  });

  items.sort(function (a, b) { return b.pri - a.pri; });
  return items;
}

/* --------------------------------------------------------------------------
 * 导出 CSV
 * ----------------------------------------------------------------------- */
function articlesToCSV(arts) {
  var rows = [[
    'PMID', i18n('标题'), i18n('一句话总结'), i18n('相关性分数'), i18n('等级'), i18n('期刊'), i18n('分区'), 'IF',
    i18n('作者'), i18n('第一单位'), i18n('通讯作者国家'), i18n('收录日期'), i18n('出版日期'), 'DOI', i18n('文献类型'), i18n('关键词'), i18n('链接')
  ]];
  for (var i = 0; i < arts.length; i++) {
    var a = arts[i];
    var sc = a.score || {};
    var jr = a.jr || {};
    rows.push([
      a.pmid,
      a.titleText || stripTags(a.title),
      a.tldr || '',
      sc.total || '',
      sc.level === 'high' ? i18n('高相关') : (sc.level === 'mid' ? i18n('中相关') : i18n('低相关')),
      jr.name || a.journal || '',
      jr.q || '',
      jr.if || '',
      (a.authors || []).slice(0, 6).join('; '),
      extractInstitution(a.affil),
      a.caCountry || a.country || '',
      a.edat || '',
      a.pdat || '',
      a.doi || '',
      (a.pubTypes || []).join('; '),
      (a.keywords || []).slice(0, 10).join('; '),
      a.url || ''
    ]);
  }
  return toCSV(rows);
}
