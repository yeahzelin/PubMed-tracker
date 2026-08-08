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
 * 相关性评分引擎（真·配置驱动）
 *
 * 旧版 skill 的 config_driven_scoring() 是死代码，真正跑的是写死牙科关键词的
 * calc_relevance()。这里只有一条路径：任务配置进来 -> 分数出去。
 * 关键词一律走词边界匹配（util.js 的 kwRegex），不再用子串。
 * ========================================================================== */

/* 命中数 -> 0..1 的饱和曲线 */
var SAT = [0, 0.35, 0.55, 0.70, 0.80, 0.88, 0.93, 0.97, 1.00];
function satur(w) {
  if (w <= 0) return 0;
  if (w >= SAT.length - 1) return 1;
  var i = Math.floor(w);
  var frac = w - i;
  return SAT[i] + (SAT[i + 1] - SAT[i]) * frac;
}

/* 方法学关键类型 */
var PT_STRONG = {
  'Randomized Controlled Trial': 1.0,
  'Meta-Analysis': 1.0,
  'Systematic Review': 0.95,
  'Multicenter Study': 0.9,
  'Clinical Trial, Phase III': 0.95,
  'Clinical Trial, Phase II': 0.8,
  'Controlled Clinical Trial': 0.85,
  'Validation Study': 0.8,
  'Clinical Trial': 0.75,
  'Observational Study': 0.65,
  'Comparative Study': 0.6,
  'Evaluation Study': 0.6,
  'Review': 0.5
};
var PT_WEAK = {
  'Case Reports': 0.18, 'Letter': 0.1, 'Editorial': 0.08, 'Comment': 0.08,
  'News': 0.05, 'Published Erratum': 0.05, 'Retraction of Publication': 0.05,
  'Historical Article': 0.15, 'Biography': 0.05, 'Congress': 0.2
};
var LOW_VALUE_PT = { 'Editorial': 1, 'Comment': 1, 'Letter': 1, 'News': 1, 'Published Erratum': 1, 'Biography': 1 };

var METHOD_CUES = [
  ['randomized', 0.9], ['randomised', 0.9], ['meta-analysis', 0.95], ['systematic review', 0.9],
  ['multicenter', 0.85], ['multicentre', 0.85], ['prospective', 0.7], ['external validation', 0.9],
  ['cross-validation', 0.6], ['double-blind', 0.85], ['cohort', 0.6], ['longitudinal', 0.6],
  ['retrospective', 0.42], ['in vitro', 0.3], ['pilot study', 0.3], ['case series', 0.28],
  ['proof of concept', 0.3], ['narrative review', 0.35], ['scoping review', 0.55]
];

/* 期刊分区 -> 0..1 */
function quartileScore(q) {
  if (q === 'Q1') return 1.0;
  if (q === 'Q2') return 0.72;
  if (q === 'Q3') return 0.45;
  if (q === 'Q4') return 0.25;
  return 0.40; // 未知期刊：中性偏低，不一棒打死
}
function ifScore(v) {
  if (!v && v !== 0) return null;
  if (v >= 20) return 1.0;
  if (v >= 10) return 0.95;
  if (v >= 6) return 0.85;
  if (v >= 4) return 0.72;
  if (v >= 2.5) return 0.58;
  if (v >= 1.5) return 0.45;
  return 0.30;
}

/** 构造检索文本：标题 / 全文袋 */
function buildHay(art) {
  var t = (art.titleText || stripTags(art.title) || '').toLowerCase();
  var bag = [
    t,
    (art.abstract || '').toLowerCase(),
    (art.keywords || []).join(' ').toLowerCase(),
    (art.mesh || []).join(' ').toLowerCase()
  ].join(' \n ');
  return { title: t, bag: bag };
}

/** 一个维度：标题命中记 2 分权重，正文命中记 1 分 */
function dimHits(hay, lists) {
  var all = [];
  for (var i = 0; i < lists.length; i++) {
    if (lists[i] && lists[i].length) all = all.concat(lists[i]);
  }
  all = uniq(all.map(function (x) { return String(x).trim(); }).filter(Boolean));
  var inTitle = [], inBody = [];
  for (var j = 0; j < all.length; j++) {
    var kw = all[j];
    if (hasKw(hay.title, kw)) inTitle.push(kw);
    else if (hasKw(hay.bag, kw)) inBody.push(kw);
  }
  return {
    title: inTitle,
    body: inBody,
    all: inTitle.concat(inBody),
    weight: inTitle.length * 2 + inBody.length
  };
}

/**
 * 主评分函数
 * @param {object} art  文章
 * @param {object} task 任务配置
 * @returns {object} score
 */
function scoreArticle(art, task) {
  var W = (task && task.weights) || defaultWeights();
  var kw = (task && task.kw) || {};
  var hay = buildHay(art);
  var reasons = [];
  var flags = [];

  /* --- 维度 1：领域契合（解剖 + 模态） --- */
  var dHits = dimHits(hay, [kw.anatomy, kw.modality]);
  var domain = satur(dHits.weight);
  if (dHits.title.length) reasons.push(i18n('标题命中领域词：') + dHits.title.slice(0, 5).join('、'));
  else if (dHits.body.length) reasons.push(i18n('正文命中领域词：') + dHits.body.slice(0, 5).join('、'));
  else reasons.push(i18n('未命中任何领域词'));

  /* --- 维度 2：主题/临床价值（疾病 + 技术） --- */
  var tHits = dimHits(hay, [kw.disease, kw.tech]);
  var topic = satur(tHits.weight);
  if (tHits.all.length) reasons.push(i18n('主题词命中 ') + tHits.all.length + i18n(' 个：') + tHits.all.slice(0, 5).join('、'));

  /* --- 维度 3：期刊质量 --- */
  var jr = art.jr || lookupJournal(art);
  var jq = quartileScore(jr && jr.q);
  var ji = ifScore(jr && jr.if);
  var journal = ji === null ? jq : Math.max(jq, ji);
  if (jr && jr.q) {
    reasons.push(i18n('期刊 ') + jr.name + '（' + jr.q + (jr.if ? '，IF ' + jr.if : '') + '）');
  } else {
    reasons.push(i18n('期刊未收录于内置分区表，按中性计分'));
  }

  /* --- 维度 4：方法学 --- */
  var mBest = 0, mWhy = '';
  var pts = art.pubTypes || [];
  for (var p = 0; p < pts.length; p++) {
    if (PT_STRONG[pts[p]] && PT_STRONG[pts[p]] > mBest) { mBest = PT_STRONG[pts[p]]; mWhy = pts[p]; }
  }
  for (var c = 0; c < METHOD_CUES.length; c++) {
    if (METHOD_CUES[c][1] > mBest && hasKw(hay.bag, METHOD_CUES[c][0])) {
      mBest = METHOD_CUES[c][1]; mWhy = METHOD_CUES[c][0];
    }
  }
  var weakest = null;
  for (var w2 = 0; w2 < pts.length; w2++) {
    if (PT_WEAK[pts[w2]] !== undefined) {
      if (weakest === null || PT_WEAK[pts[w2]] < weakest) { weakest = PT_WEAK[pts[w2]]; }
    }
  }
  if (weakest !== null && (mBest === 0 || weakest < 0.2)) { mBest = weakest; mWhy = i18n('短篇/非研究型'); }
  if (mBest === 0) { mBest = 0.4; mWhy = i18n('常规原著'); }

  /* 样本量加成 */
  var nMatch = (art.abstract || '').match(/\b(\d{2,6})\s*(patients|subjects|participants|images|scans|radiographs|cases|teeth|models)\b/i);
  var nSize = nMatch ? parseInt(nMatch[1], 10) : 0;
  if (nSize >= 1000) { mBest = Math.min(1, mBest + 0.15); }
  else if (nSize >= 300) { mBest = Math.min(1, mBest + 0.08); }
  var method = mBest;
  reasons.push(i18n('方法学：') + mWhy + (nSize ? i18n('，样本量约 ') + nSize : ''));

  /* --- 加权合计 --- */
  var wsum = (W.domain + W.topic + W.journal + W.method) || 100;
  var total = (domain * W.domain + topic * W.topic + journal * W.journal + method * W.method) / wsum * 100;

  /* --- 惩罚项 --- */
  var exHitsT = matchKws(hay.title, task.exclude || []);
  var exHitsB = matchKws(hay.bag, task.exclude || []).filter(function (x) { return exHitsT.indexOf(x) === -1; });
  var penalty = Math.min(30, exHitsT.length * 18) + Math.min(15, exHitsB.length * 6);
  if (penalty > 0) {
    flags.push('exclude');
    reasons.push(i18n('命中排除词 −') + Math.round(penalty) + '：' + exHitsT.concat(exHitsB).slice(0, 4).join('、'));
  }
  total -= penalty;

  /* 期刊否决（如兽医刊） */
  var jname = ((art.journal || '') + ' ' + (art.journalISO || '')).toLowerCase();
  var veto = matchKws(jname, task.vetoJournal || []);
  if (veto.length) {
    total *= 0.35;
    flags.push('veto');
    reasons.push(i18n('期刊名命中否决词「') + veto.join('、') + i18n('」，整体降权'));
  }

  /* 低价值文献类型封顶 */
  for (var L = 0; L < pts.length; L++) {
    if (LOW_VALUE_PT[pts[L]]) {
      if (total > 45) total = 45;
      flags.push('lowtype');
      reasons.push(i18n('文献类型为 ') + pts[L] + i18n('，分数封顶 45'));
      break;
    }
  }
  /* 撤稿 */
  if (pts.indexOf('Retracted Publication') >= 0) {
    flags.push('retracted');
    total = Math.min(total, 20);
    reasons.push(i18n('该文已被撤稿'));
  }
  /* 无摘要 */
  if (!art.abstract || art.abstract.length < 60) {
    total -= 6;
    flags.push('noabs');
    reasons.push(i18n('无摘要或摘要过短 −6'));
  }

  total = clamp(Math.round(total), 0, 100);

  /* --- 等级 --- */
  var level;
  var domainOK = dHits.all.length >= (W.minDomainHits || 2);
  if (total >= (W.highThreshold || 75) && domainOK && flags.indexOf('veto') === -1) level = 'high';
  else if (total >= 55) level = 'mid';
  else level = 'low';

  return {
    total: total,
    level: level,
    dims: {
      domain: { v: Math.round(domain * 100), w: W.domain, hits: dHits.all },
      topic: { v: Math.round(topic * 100), w: W.topic, hits: tHits.all },
      journal: { v: Math.round(journal * 100), w: W.journal, q: jr && jr.q, if: jr && jr.if },
      method: { v: Math.round(method * 100), w: W.method, why: mWhy }
    },
    penalty: Math.round(penalty),
    flags: flags,
    reasons: reasons,
    at: Date.now()
  };
}

/* --------------------------------------------------------------------------
 * TLDR：一句话摘要（本地规则版，不依赖 AI）
 * 优先取结构化摘要的 CONCLUSION / RESULTS，其次首句。
 * ----------------------------------------------------------------------- */
var TLDR_PRIORITY = ['CONCLUSION', 'CONCLUSIONS', 'CONCLUSION AND', 'SIGNIFICANCE', 'RESULT', 'RESULTS'];

function localTldr(art) {
  var parts = art.absParts || [];
  var pick = '';
  for (var pri = 0; pri < TLDR_PRIORITY.length && !pick; pri++) {
    for (var i = 0; i < parts.length; i++) {
      var lb = String(parts[i].label || '').toUpperCase();
      if (lb.indexOf(TLDR_PRIORITY[pri]) === 0) { pick = stripTags(parts[i].text); break; }
    }
  }
  if (!pick) {
    var full = art.abstract || '';
    if (!full) return '';
    // 取最后一句（结论多在末尾），太短则取首句
    var sents = full.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+/g) || [full];
    var last = sents[sents.length - 1] || '';
    pick = last.length > 40 ? last : (sents[0] || full);
  }
  pick = String(pick).replace(/\s+/g, ' ').trim();
  // 截到第一句，最长 190 字符
  var m = pick.match(/^.{40,190}?[.!?](\s|$)/);
  if (m) pick = m[0].trim();
  else if (pick.length > 190) pick = pick.slice(0, 187).replace(/\s\S*$/, '') + '…';
  return pick;
}

/* --------------------------------------------------------------------------
 * 批量处理：查期刊 -> 打分 -> TLDR
 * 分片执行，避免长任务卡住 UI。
 * ----------------------------------------------------------------------- */
function processArticles(arts, task, onTick) {
  var doScore = (task && task.scoring !== false);
  var i = 0;
  var CHUNK = 60;
  return new Promise(function (resolve) {
    function step() {
      var end = Math.min(arts.length, i + CHUNK);
      for (; i < end; i++) {
        var a = arts[i];
        a.jr = lookupJournal(a);          // 期刊元数据始终查（用于卡片展示 IF / 分区）
        a.caCountry = detectCountry(correspondingAffil(a)); // 通讯作者国家（分布用）
        if (doScore) {
          a.score = scoreArticle(a, task); // 开相关性判定：算四维分 + 等级
        } else {
          a.score = null;                  // 关相关性判定：不评分，仅按时间罗列
        }
        if (!a.tldr) a.tldr = localTldr(a);
        a.processed = true;
      }
      if (onTick) onTick(i, arts.length);
      if (i < arts.length) setTimeout(step, 0);
      else resolve(arts);
    }
    step();
  });
}

/** 排序 */
function sortArticles(arts, by) {
  var c = arts.slice();
  if (by === 'date') {
    c.sort(function (a, b) {
      return String(b.edat || b.pdat || '').localeCompare(String(a.edat || a.pdat || '')) ||
        ((b.score && b.score.total) || 0) - ((a.score && a.score.total) || 0);
    });
  } else if (by === 'journal') {
    c.sort(function (a, b) {
      var ai = (a.jr && a.jr.if) || 0, bi = (b.jr && b.jr.if) || 0;
      return bi - ai || ((b.score && b.score.total) || 0) - ((a.score && a.score.total) || 0);
    });
  } else {
    c.sort(function (a, b) {
      var d = ((b.score && b.score.total) || 0) - ((a.score && a.score.total) || 0);
      if (d) return d;
      return String(b.edat || '').localeCompare(String(a.edat || ''));
    });
  }
  return c;
}
