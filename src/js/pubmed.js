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
 * PubMed E-utilities 客户端（纯前端，无后端）
 *  NCBI 对 eutils.ncbi.nlm.nih.gov 返回 Access-Control-Allow-Origin: *
 *  因此 file:// 下也能直接 fetch。
 *  速率：无 API key 3 req/s，有 key 10 req/s —— 用令牌桶严格限流。
 * ========================================================================== */

var EUTILS = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';

/* ------------------------------ 令牌桶限流 ------------------------------ */

var Rate = {
  cap: 3,
  tokens: 3,
  refillMs: 1000,
  _last: Date.now(),
  _q: [],
  _timer: null,

  configure: function (hasKey) {
    Rate.cap = hasKey ? 8 : 3;   // 官方上限 10/3，留出余量
    Rate.tokens = Math.min(Rate.tokens, Rate.cap);
  },

  acquire: function () {
    return new Promise(function (resolve) {
      Rate._q.push(resolve);
      Rate._pump();
    });
  },

  _pump: function () {
    var now = Date.now();
    var elapsed = now - Rate._last;
    if (elapsed >= Rate.refillMs) {
      Rate.tokens = Rate.cap;
      Rate._last = now;
    }
    while (Rate._q.length && Rate.tokens > 0) {
      Rate.tokens--;
      var fn = Rate._q.shift();
      fn();
    }
    if (Rate._q.length && !Rate._timer) {
      var wait = Math.max(30, Rate.refillMs - (Date.now() - Rate._last) + 10);
      Rate._timer = setTimeout(function () {
        Rate._timer = null;
        Rate._pump();
      }, wait);
    }
  }
};

/* ------------------------------ 底层请求 ------------------------------ */

function eutilsParams(extra) {
  var s = Settings.get();
  var p = new URLSearchParams();
  p.set('db', 'pubmed');
  p.set('tool', (s.ncbi && s.ncbi.tool) || 'pubmed-workbench');
  if (s.ncbi && s.ncbi.email) p.set('email', s.ncbi.email);
  if (s.ncbi && s.ncbi.apiKey) p.set('api_key', s.ncbi.apiKey);
  for (var k in extra) {
    if (Object.prototype.hasOwnProperty.call(extra, k) && extra[k] !== null && extra[k] !== undefined && extra[k] !== '') {
      p.set(k, String(extra[k]));
    }
  }
  return p;
}

/** POST 表单请求（简单请求，不触发预检），带退避重试 */
function eutilsPost(endpoint, params, asText, tries) {
  tries = tries || 0;
  return Rate.acquire().then(function () {
    return fetch(EUTILS + endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString()
    });
  }).then(function (r) {
    if (r.status === 429 || r.status === 503 || r.status >= 500) {
      if (tries < 4) {
        var wait = Math.pow(2, tries) * 700 + Math.random() * 400;
        return sleep(wait).then(function () {
          return eutilsPost(endpoint, params, asText, tries + 1);
        });
      }
      throw new Error(i18n('NCBI 服务繁忙（HTTP ') + r.status + i18n('），请稍后重试'));
    }
    if (!r.ok) throw new Error(i18n('请求失败 HTTP ') + r.status);
    return asText ? r.text() : r.json();
  }).catch(function (e) {
    if (e && (e.name === 'TypeError' || /Failed to fetch|NetworkError|Load failed|blocked by CORS|Cross origin/i.test(e.message || ''))) {
      // file:// 直接打开时，Chrome/Edge 会以 null 源发起请求并直接掐掉 —— 与 NCBI 的
      // Access-Control-Allow-Origin: * 无关，必须用本地服务器以 http://localhost 打开。
      var isFile = (typeof location !== 'undefined' && location.protocol === 'file:');
      if (isFile) {
        throw new Error(i18n('无法连接 NCBI：你正在用 file:// 直接打开本页面，浏览器（尤其 Chrome/Edge）会拦截跨域请求。')
          + i18n('请改用本地服务器打开：运行 start.cmd（或执行 python -m http.server 8766），再访问 http://localhost:8766/ 。')
          + i18n('Firefox 一般可直接打开 file://，但本地服务器最稳。'));
      }
      throw new Error(i18n('无法连接 NCBI。请检查网络/代理是否放行 eutils.ncbi.nlm.nih.gov；公司网络可能需加白名单或代理。'));
    }
    throw e;
  });
}

/* ------------------------------ 检索式处理 ------------------------------ */

/**
 * 从多种粘贴内容里提取 PubMed 检索式：
 *  - PubMed 网页 URL（?term=...）
 *  - PubMed RSS / 邮件订阅里的 "Search:" 行
 *  - 直接就是检索式
 */
function extractQuery(input) {
  var s = String(input || '').trim();
  if (!s) return '';

  // 1) URL 带 term 参数
  if (/^https?:\/\//i.test(s)) {
    try {
      var u = new URL(s);
      var t = u.searchParams.get('term') || u.searchParams.get('query');
      if (t) return t.trim();
      // RSS: https://pubmed.ncbi.nlm.nih.gov/rss/search/<id>/?limit=...
      if (/\/rss\/search\//i.test(u.pathname)) {
        return { needsRss: true, url: s };
      }
    } catch (e) { }
  }

  // 2) 邮件/网页里常见的 "Search:" / "检索式:" 行
  var m = s.match(/(?:^|\n)\s*(?:Search|Query|检索式|检索策略)\s*[:：]\s*(.+)/i);
  if (m) return m[1].trim();

  // 3) 去掉可能夹带的日期限定（我们用 mindate/maxdate 参数控制时间窗）
  return stripDateClauses(s);
}

/** 剥离检索式里的日期限定，避免和 mindate/maxdate 冲突 */
function stripDateClauses(q) {
  var s = String(q || '');
  s = s.replace(/\(?\s*"?\d{4}\/\d{1,2}\/\d{1,2}"?\s*(?:\[[^\]]*\])?\s*(?::\s*"?(?:\d{4}\/\d{1,2}\/\d{1,2}|3000)"?\s*(?:\[[^\]]*\])?)?\s*\)?/g, function (mm) {
    return /\[(dp|edat|pdat|date[^\]]*)\]/i.test(mm) ? ' ' : mm;
  });
  s = s.replace(/\b(?:AND|OR)\s*\(\s*\)/gi, ' ');
  s = s.replace(/\s{2,}/g, ' ').trim();
  s = s.replace(/\s+(AND|OR|NOT)\s*$/i, '').trim();
  return s;
}

/** 粗校验括号与引号是否配对 */
function validateQuery(q) {
  var s = String(q || '');
  if (!s.trim()) return i18n('检索式不能为空');
  var depth = 0;
  for (var i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')') { depth--; if (depth < 0) return i18n('括号不匹配：多了一个 ")"'); }
  }
  if (depth !== 0) return i18n('括号不匹配：缺少 ') + depth + i18n(' 个 ")"');
  var quotes = (s.match(/"/g) || []).length;
  if (quotes % 2 !== 0) return i18n('双引号数量为奇数，可能有未闭合的短语');
  var brk = 0;
  for (var j = 0; j < s.length; j++) {
    if (s[j] === '[') brk++;
    else if (s[j] === ']') { brk--; if (brk < 0) return i18n('方括号不匹配'); }
  }
  if (brk !== 0) return i18n('方括号不匹配（字段标签未闭合）');
  return null;
}

/* ------------------------------ esearch ------------------------------ */

/**
 * @returns {Promise<{count:number, ids:string[], translation:string, warnings:string[]}>}
 */
function esearch(query, from, to, opts) {
  opts = opts || {};
  var s = Settings.get();
  var p = eutilsParams({
    term: query,
    retmode: 'json',
    retmax: opts.retmax || 2000,
    retstart: opts.retstart || 0,
    sort: opts.sort || 'pub_date',
    datetype: opts.datetype || s.dateType || 'edat'
  });
  if (from) p.set('mindate', toPubmedDate(from));
  if (to) p.set('maxdate', toPubmedDate(to));

  return eutilsPost('esearch.fcgi', p, false).then(function (j) {
    var r = (j && j.esearchresult) || {};
    if (r.ERROR) throw new Error(i18n('PubMed 报错：') + r.ERROR);
    var warns = [];
    if (r.errorlist) {
      if (r.errorlist.phrasesnotfound && r.errorlist.phrasesnotfound.length) {
        warns.push(i18n('未找到短语：') + r.errorlist.phrasesnotfound.join(', '));
      }
      if (r.errorlist.fieldsnotfound && r.errorlist.fieldsnotfound.length) {
        warns.push(i18n('未知字段：') + r.errorlist.fieldsnotfound.join(', '));
      }
    }
    if (r.warninglist && r.warninglist.outputmessages) {
      warns = warns.concat(r.warninglist.outputmessages);
    }
    return {
      count: parseInt(r.count || '0', 10),
      ids: r.idlist || [],
      translation: r.querytranslation || '',
      warnings: warns
    };
  });
}

/* ------------------------------ efetch + 解析 ------------------------------ */

function efetchXml(pmids) {
  var p = eutilsParams({ id: pmids.join(','), retmode: 'xml', rettype: 'abstract' });
  return eutilsPost('efetch.fcgi', p, true);
}

var _MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12
};

function xText(parent, tag) {
  if (!parent) return '';
  var n = parent.getElementsByTagName(tag)[0];
  return n ? n.textContent.trim() : '';
}

function xFirst(parent, tag) {
  if (!parent) return null;
  return parent.getElementsByTagName(tag)[0] || null;
}

function xAll(parent, tag) {
  if (!parent) return [];
  return Array.prototype.slice.call(parent.getElementsByTagName(tag));
}

/** 只保留白名单内联标签，其余标签拆掉；文本做 XML 转义，供 renderInline 消费 */
function inlineXML(node) {
  if (!node) return '';
  var out = '';
  for (var c = node.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 3 || c.nodeType === 4) {
      out += escXmlText(c.nodeValue);
    } else if (c.nodeType === 1) {
      var t = c.tagName.toLowerCase();
      if (INLINE_OK[t]) out += '<' + t + '>' + inlineXML(c) + '</' + t + '>';
      else out += inlineXML(c);
    }
  }
  return out;
}

function escXmlText(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function pubDateFrom(node) {
  if (!node) return '';
  var y = xText(node, 'Year');
  var mo = xText(node, 'Month');
  var d = xText(node, 'Day');
  if (!y) {
    var md = xText(node, 'MedlineDate');
    var mm = md.match(/(\d{4})/);
    if (mm) { y = mm[1]; var m2 = md.match(/([A-Za-z]{3})/); mo = m2 ? m2[1] : ''; }
  }
  if (!y) return '';
  var mn = 1;
  if (mo) {
    if (/^\d+$/.test(mo)) mn = parseInt(mo, 10);
    else mn = _MONTHS[mo.slice(0, 3).toLowerCase()] || 1;
  }
  var dn = d && /^\d+$/.test(d) ? parseInt(d, 10) : 1;
  return y + '-' + pad2(clamp(mn, 1, 12)) + '-' + pad2(clamp(dn, 1, 31));
}

function historyDate(pubmedData, status) {
  if (!pubmedData) return '';
  var list = xAll(pubmedData, 'PubMedPubDate');
  for (var i = 0; i < list.length; i++) {
    if (list[i].getAttribute('PubStatus') === status) return pubDateFrom(list[i]);
  }
  return '';
}

/** 解析 efetch 返回的 XML → 文章数组 */
function parsePubmedXml(xmlText) {
  var doc;
  try {
    doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  } catch (e) {
    throw new Error(i18n('XML 解析失败'));
  }
  if (doc.getElementsByTagName('parsererror').length) {
    throw new Error(i18n('PubMed 返回的 XML 无法解析（可能是网络截断，请重试）'));
  }

  var nodes = xAll(doc, 'PubmedArticle');
  var out = [];

  for (var i = 0; i < nodes.length; i++) {
    var pa = nodes[i];
    var mc = xFirst(pa, 'MedlineCitation');
    var pd = xFirst(pa, 'PubmedData');
    if (!mc) continue;

    var pmidNode = null;
    var pmids = xAll(mc, 'PMID');
    if (pmids.length) pmidNode = pmids[0];
    var pmid = pmidNode ? pmidNode.textContent.trim() : '';
    if (!pmid) continue;

    var art = xFirst(mc, 'Article');
    var jr = xFirst(art, 'Journal');

    /* 标题：保留 <i><b><sub><sup> */
    var titleNode = xFirst(art, 'ArticleTitle');
    var title = titleNode ? inlineXML(titleNode) : i18n('(无标题)');

    /* 摘要：分段 + Label */
    var absParts = [];
    var absNodes = xAll(art, 'AbstractText');
    for (var a = 0; a < absNodes.length; a++) {
      var lbl = absNodes[a].getAttribute('Label') || absNodes[a].getAttribute('NlmCategory') || '';
      absParts.push({ label: lbl, text: inlineXML(absNodes[a]) });
    }
    var otherAbs = xFirst(pa, 'OtherAbstract');
    if (!absParts.length && otherAbs) {
      var oa = xAll(otherAbs, 'AbstractText');
      for (var o = 0; o < oa.length; o++) absParts.push({ label: '', text: inlineXML(oa[o]) });
    }

    /* 作者 */
    var authors = [];
    var affils = [];
    var alist = xFirst(art, 'AuthorList');
    if (alist) {
      var au = xAll(alist, 'Author');
      for (var k = 0; k < au.length; k++) {
        var coll = xText(au[k], 'CollectiveName');
        if (coll) { authors.push(coll); continue; }
        var ln = xText(au[k], 'LastName');
        var ini = xText(au[k], 'Initials') || xText(au[k], 'ForeName');
        if (ln) authors.push(ln + (ini ? ' ' + ini : ''));
        var af = xAll(au[k], 'Affiliation');
        for (var f = 0; f < af.length; f++) {
          var s2 = af[f].textContent.trim();
          if (s2) affils.push(s2);
        }
      }
    }

    /* 期刊 */
    var mji = xFirst(mc, 'MedlineJournalInfo');
    var issns = [];
    var jIssn = xAll(jr, 'ISSN');
    for (var q = 0; q < jIssn.length; q++) {
      if (jIssn[q].textContent.trim()) issns.push(jIssn[q].textContent.trim());
    }
    var linking = xText(mji, 'ISSNLinking');
    if (linking) issns.push(linking);

    /* 日期 */
    var pdat = pubDateFrom(xFirst(jr, 'PubDate'));
    var adate = pubDateFrom(xFirst(art, 'ArticleDate'));
    var edat = historyDate(pd, 'entrez') || historyDate(pd, 'pubmed') || adate || pdat;

    /* 标识 */
    var doi = '';
    var pmc = '';
    var ail = xFirst(pd, 'ArticleIdList');
    if (ail) {
      var ids = xAll(ail, 'ArticleId');
      for (var z = 0; z < ids.length; z++) {
        var it = ids[z].getAttribute('IdType');
        if (it === 'doi' && !doi) doi = ids[z].textContent.trim();
        if (it === 'pmc' && !pmc) pmc = ids[z].textContent.trim();
      }
    }

    /* 类型 / 关键词 / MeSH */
    var ptypes = xAll(art, 'PublicationType').map(function (n) { return n.textContent.trim(); });
    var kws = xAll(mc, 'Keyword').map(function (n) { return n.textContent.trim(); }).filter(Boolean);
    var mesh = xAll(mc, 'DescriptorName').map(function (n) { return n.textContent.trim(); }).filter(Boolean);

    var abstractText = absParts.map(function (p2) {
      return (p2.label ? p2.label + ': ' : '') + stripTags(p2.text);
    }).join('\n');

    out.push({
      pmid: pmid,
      title: title,
      titleText: stripTags(title),
      absParts: absParts,
      abstract: abstractText,
      authors: authors,
      affil: affils.length ? affils[0] : '',
      affils: uniq(affils).slice(0, 8),
      journal: xText(jr, 'Title') || xText(mji, 'MedlineTA') || '',
      journalISO: xText(jr, 'ISOAbbreviation') || xText(mji, 'MedlineTA') || '',
      issns: uniq(issns),
      nlmId: xText(mji, 'NlmUniqueID'),
      country: xText(mji, 'Country'),
      volume: xText(xFirst(jr, 'JournalIssue'), 'Volume'),
      issue: xText(xFirst(jr, 'JournalIssue'), 'Issue'),
      pages: xText(art, 'MedlinePgn'),
      lang: xText(art, 'Language'),
      pubTypes: ptypes,
      keywords: kws,
      mesh: mesh,
      doi: doi,
      pmc: pmc,
      pdat: pdat,
      adate: adate,
      edat: edat,
      year: pdat ? parseInt(pdat.slice(0, 4), 10) : null,
      url: 'https://pubmed.ncbi.nlm.nih.gov/' + pmid + '/'
    });
  }

  return out;
}

/* ------------------------------ 编排：抓取一个任务 ------------------------------ */

/**
 * @param {object} task
 * @param {string} from ISO
 * @param {string} to   ISO
 * @param {object} cb   {onPhase(msg), onProgress(done,total), onBatch(arts)}
 * @param {object} opt  {knownPmids:Set|null, force:boolean}
 */
function fetchTask(task, from, to, cb, opt) {
  cb = cb || {};
  opt = opt || {};
  var s = Settings.get();
  Rate.configure(!!(s.ncbi && s.ncbi.apiKey));

  var query = stripDateClauses(task.query || '');
  var err = validateQuery(query);
  if (err) return Promise.reject(new Error(i18n('检索式有问题：') + err));

  var report = { taskId: task.id, count: 0, fetched: 0, skipped: 0, warnings: [], translation: '' };

  if (cb.onPhase) cb.onPhase(i18n('检索中…'));

  return esearch(query, from, to, { datetype: s.dateType }).then(function (res) {
    report.count = res.count;
    report.warnings = res.warnings;
    report.translation = res.translation;

    var ids = res.ids || [];
    if (res.count > ids.length) {
      report.warnings.push(i18n('命中 ') + res.count + i18n(' 篇，本次仅取最新 ') + ids.length + i18n(' 篇。可缩短日期范围。'));
    }
    if (!ids.length) {
      if (cb.onPhase) cb.onPhase(i18n('没有新文献'));
      return report;
    }

    var todo = ids;
    if (opt.knownPmids && !opt.force) {
      todo = ids.filter(function (p) { return !opt.knownPmids.has(p); });
      report.skipped = ids.length - todo.length;
    }
    if (!todo.length) {
      if (cb.onPhase) cb.onPhase(i18n('全部已缓存'));
      return report;
    }

    var batches = chunk(todo, 200);
    var done = 0;
    var bi = 0;

    function next() {
      if (bi >= batches.length) return report;
      var b = batches[bi++];
      if (cb.onPhase) cb.onPhase(i18n('拉取详情 ') + (done + 1) + '–' + (done + b.length) + ' / ' + todo.length);
      return efetchXml(b).then(function (xml) {
        var arts = parsePubmedXml(xml);
        arts.forEach(function (x) {
          x.taskId = task.id;
          x.key = task.id + ':' + x.pmid;
          x.savedAt = Date.now();
          x.processed = false;
        });
        done += b.length;
        report.fetched += arts.length;
        if (cb.onProgress) cb.onProgress(done, todo.length);
        if (cb.onBatch) return Promise.resolve(cb.onBatch(arts)).then(next);
        return next();
      });
    }

    return Promise.resolve(next());
  });
}

/** 试跑：只做 esearch，返回命中数与解析后的检索式 */
function testQuery(query, from, to) {
  var s = Settings.get();
  Rate.configure(!!(s.ncbi && s.ncbi.apiKey));
  var q = stripDateClauses(extractQuery(query) || '');
  if (typeof q === 'object') return Promise.reject(new Error(i18n('RSS 链接无法直接解析检索式，请在 PubMed 页面复制检索式原文')));
  var err = validateQuery(q);
  if (err) return Promise.reject(new Error(err));
  return esearch(q, from, to, { retmax: 5, datetype: s.dateType });
}
