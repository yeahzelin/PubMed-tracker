/*
 * PubMed-tracker - PubMed multi-domain literature tracker
 * Copyright (C) 2026 yeahzelin <yeahzelin@gmail.com>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 * This file is part of PubMed-tracker, distributed WITHOUT ANY WARRANTY.
 * See the LICENSE file (GNU GPL v3) for the full terms.
 */
'use strict';

/* --------------------------------------------------------------------------
 * 项目元信息 —— 版权 / 作者 / 许可声明的单一事实来源
 * 界面（页脚、关于面板）与文档中的署名均引用这里，避免多处不一致。
 * ----------------------------------------------------------------------- */

var APP_META = {
  name: 'PubMed-tracker',
  version: '1.1.0',
  author: 'yeahzelin',
  email: 'yeahzelin@gmail.com',
  year: '2026',
  license: 'GPL-3.0-or-later',
  licenseName: 'GNU General Public License v3.0 or later',
  licenseUrl: 'https://www.gnu.org/licenses/gpl-3.0.html',
  authorUrl: 'https://github.com/yeahzelin',
  repo: 'https://github.com/yeahzelin/PubMed-tracker',
  dataRepo: 'https://github.com/yeahzelin/journal-rank-data',
  upstreamJcr: 'https://github.com/hitfyd/ShowJCR',
  ncbiPolicy: 'https://www.ncbi.nlm.nih.gov/home/about/policies/'
};

/** "© 2026 yeahzelin" */
function copyrightLine() {
  return '\u00A9 ' + APP_META.year + ' ' + APP_META.author;
}

/* --------------------------------------------------------------------------
 * 安全 DOM 构建
 * 全站禁止 innerHTML 字符串拼接。所有用户/远端文本一律走 textContent。
 * 这是旧版 skill 转义 bug 的根因修复。
 * ----------------------------------------------------------------------- */

/** el('div.cls#id', {attr:v}, [children|string]) */
function el(spec, attrs, kids) {
  var m = String(spec).match(/^([a-zA-Z0-9]+)((?:[.#][^.#]+)*)$/);
  var tag = m ? m[1] : spec;
  var node = document.createElement(tag);
  if (m && m[2]) {
    var parts = m[2].match(/[.#][^.#]+/g) || [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p.charAt(0) === '#') node.id = p.slice(1);
      else node.classList.add(p.slice(1));
    }
  }
  if (attrs) {
    for (var k in attrs) {
      if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') { node.textContent = String(v); continue; }
      if (k === 'html') { throw new Error('html attr forbidden'); }
      if (k.slice(0, 2) === 'on' && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v);
        continue;
      }
      if (k === 'style' && typeof v === 'object') {
        for (var s in v) { if (Object.prototype.hasOwnProperty.call(v, s)) node.style[s] = v[s]; }
        continue;
      }
      if (k === 'dataset' && typeof v === 'object') {
        for (var d in v) { if (Object.prototype.hasOwnProperty.call(v, d)) node.dataset[d] = v[d]; }
        continue;
      }
      node.setAttribute(k, v === true ? '' : String(v));
    }
  }
  if (kids !== null && kids !== undefined) appendKids(node, kids);
  return node;
}

function appendKids(node, kids) {
  if (Array.isArray(kids)) {
    for (var i = 0; i < kids.length; i++) appendKids(node, kids[i]);
    return;
  }
  if (kids === null || kids === undefined || kids === false || kids === '') return;
  if (kids instanceof Node) { node.appendChild(kids); return; }
  node.appendChild(document.createTextNode(String(kids)));
}

/** SVG 元素构建（命名空间正确） */
function svgEl(tag, attrs, kids) {
  var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  if (attrs) {
    for (var k in attrs) {
      if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') { n.textContent = String(v); continue; }
      n.setAttribute(k, String(v));
    }
  }
  if (kids) appendKids(n, kids);
  return n;
}

function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }

function mount(node, kids) { clear(node); appendKids(node, kids); return node; }

function $(sel, root) { return (root || document).querySelector(sel); }
function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

/* --------------------------------------------------------------------------
 * PubMed 标题内联标记白名单渲染
 * PubMed 标题/摘要里合法存在 <i> <b> <sub> <sup> <u>，直接 textContent 会
 * 显示成裸标签，直接 innerHTML 又不安全。用 DOMParser 解析后按白名单重建。
 * ----------------------------------------------------------------------- */
var INLINE_OK = { i: 1, b: 1, u: 1, sub: 1, sup: 1, em: 1, strong: 1 };

function renderInline(str, target) {
  target = target || document.createDocumentFragment();
  var s = String(str == null ? '' : str);
  if (s.indexOf('<') === -1) {
    target.appendChild(document.createTextNode(s));
    return target;
  }
  var doc;
  try {
    doc = new DOMParser().parseFromString('<r>' + s + '</r>', 'text/html');
  } catch (e) {
    target.appendChild(document.createTextNode(s));
    return target;
  }
  var root = doc.body.firstChild;
  if (!root) { target.appendChild(document.createTextNode(s)); return target; }
  walkInline(root, target);
  return target;
}

function walkInline(src, dst) {
  for (var n = src.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 3) {
      dst.appendChild(document.createTextNode(n.nodeValue));
    } else if (n.nodeType === 1) {
      var tag = n.tagName.toLowerCase();
      if (INLINE_OK[tag]) {
        var e = document.createElement(tag);
        walkInline(n, e);
        dst.appendChild(e);
      } else {
        walkInline(n, dst);
      }
    }
  }
}

/** 纯文本版（用于评分、搜索、导出） */
function stripTags(str) {
  var s = String(str == null ? '' : str);
  if (s.indexOf('<') === -1) return s;
  var d = document.createElement('div');
  try { d.textContent = ''; var f = renderInline(s); d.appendChild(f); return d.textContent; }
  catch (e) { return s.replace(/<[^>]*>/g, ''); }
}

/* --------------------------------------------------------------------------
 * 日期
 * ----------------------------------------------------------------------- */
function pad2(n) { return (n < 10 ? '0' : '') + n; }

function toISO(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

/** PubMed 需要 YYYY/MM/DD */
function toPubmedDate(iso) { return String(iso || '').replace(/-/g, '/'); }

function daysAgo(n) { var d = new Date(); d.setDate(d.getDate() - n); return d; }

function todayISO() { return toISO(new Date()); }

function fmtDateCN(iso) {
  if (!iso) return '';
  var p = String(iso).split('-');
  if (p.length < 3) return iso;
  return p[0] + i18n('年') + parseInt(p[1], 10) + i18n('月') + parseInt(p[2], 10) + i18n('日');
}

function fmtDateShort(iso) {
  if (!iso) return '';
  var p = String(iso).split('-');
  if (p.length < 3) return iso;
  return parseInt(p[1], 10) + i18n('月') + parseInt(p[2], 10) + i18n('日');
}

function fmtRelative(ts) {
  if (!ts) return i18n('从未');
  var diff = Date.now() - new Date(ts).getTime();
  if (diff < 0) return i18n('刚刚');
  var m = Math.floor(diff / 60000);
  if (m < 1) return i18n('刚刚');
  if (m < 60) return m + i18n(' 分钟前');
  var h = Math.floor(m / 60);
  if (h < 24) return h + i18n(' 小时前');
  var d = Math.floor(h / 24);
  if (d < 30) return d + i18n(' 天前');
  return Math.floor(d / 30) + i18n(' 个月前');
}

function dayDiff(isoA, isoB) {
  var a = new Date(isoA + 'T00:00:00');
  var b = new Date(isoB + 'T00:00:00');
  return Math.round((b - a) / 86400000);
}

/* --------------------------------------------------------------------------
 * 杂项
 * ----------------------------------------------------------------------- */
function uid(prefix) {
  return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

function debounce(fn, ms) {
  var t = null;
  return function () {
    var self = this, a = arguments;
    clearTimeout(t);
    t = setTimeout(function () { fn.apply(self, a); }, ms);
  };
}

function chunk(arr, n) {
  var out = [];
  for (var i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

function uniq(arr) {
  var seen = Object.create(null), out = [];
  for (var i = 0; i < arr.length; i++) {
    var k = String(arr[i]);
    if (!seen[k]) { seen[k] = 1; out.push(arr[i]); }
  }
  return out;
}

/** 按值降序取 topN 的 [key,count] 数组 */
function topCounts(map, n) {
  var arr = [];
  for (var k in map) { if (Object.prototype.hasOwnProperty.call(map, k)) arr.push([k, map[k]]); }
  arr.sort(function (a, b) { return b[1] - a[1] || String(a[0]).localeCompare(String(b[0])); });
  return n ? arr.slice(0, n) : arr;
}

/* --------------------------------------------------------------------------
 * 关键词匹配：词边界，不是子串
 * 旧版用 `kw in text` 导致 "ai" 命中 "pain"、"ct" 命中 "detect"、
 * "bovine" 把体外牛牙实验误判为兽医文献。这里全部改成边界匹配。
 * ----------------------------------------------------------------------- */
var _reCache = Object.create(null);

function kwRegex(kw) {
  var hit = _reCache[kw];
  if (hit) return hit;
  var esc = String(kw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 词首/词尾若为字母数字则要求边界；连字符、斜杠等符号结尾则放宽
  var head = /^[a-z0-9]/i.test(kw) ? '(?<![a-z0-9])' : '';
  var tail = /[a-z0-9]$/i.test(kw) ? '(?![a-z0-9])' : '';
  var re;
  try {
    re = new RegExp(head + esc + tail, 'i');
  } catch (e) {
    // Safari < 16.4 不支持 lookbehind，降级成捕获组方案
    re = new RegExp('(^|[^a-z0-9])' + esc + '($|[^a-z0-9])', 'i');
  }
  _reCache[kw] = re;
  return re;
}

function hasKw(text, kw) {
  if (!text || !kw) return false;
  return kwRegex(kw).test(text);
}

/** 返回命中的关键词数组 */
function matchKws(text, list) {
  var out = [];
  if (!text || !list) return out;
  for (var i = 0; i < list.length; i++) {
    if (hasKw(text, list[i])) out.push(list[i]);
  }
  return out;
}

/* --------------------------------------------------------------------------
 * CSV 导出（RFC 4180 + UTF-8 BOM，Excel 直接打开不乱码）
 * ----------------------------------------------------------------------- */
function csvCell(v) {
  var s = (v === null || v === undefined) ? '' : String(v);
  s = s.replace(/\r\n|\r|\n/g, ' ');
  if (/[",;\t]/.test(s) || s !== s.trim()) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function toCSV(rows) {
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    out.push(rows[i].map(csvCell).join(','));
  }
  return '\ufeff' + out.join('\r\n');
}

function downloadBlob(filename, text, mime) {
  var blob = new Blob([text], { type: (mime || 'text/plain') + ';charset=utf-8' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
}

function pickFile(accept) {
  return new Promise(function (resolve) {
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept || '';
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (!f) { resolve(null); return; }
      var fr = new FileReader();
      fr.onload = function () { resolve({ name: f.name, text: String(fr.result) }); };
      fr.onerror = function () { resolve(null); };
      fr.readAsText(f, 'utf-8');
    });
    inp.click();
  });
}

/* --------------------------------------------------------------------------
 * Toast
 * ----------------------------------------------------------------------- */
function toast(msg, kind, ms) {
  var wrap = document.getElementById('toastwrap');
  if (!wrap) return;
  var t = el('div.toast', { text: msg });
  if (kind) t.classList.add(kind);
  wrap.appendChild(t);
  setTimeout(function () {
    t.style.transition = 'opacity .3s';
    t.style.opacity = '0';
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 320);
  }, ms || 3000);
}

/* --------------------------------------------------------------------------
 * 图标（内联 SVG path，不用 emoji）
 * ----------------------------------------------------------------------- */
var ICONS = {
  refresh: 'M21 12a9 9 0 1 1-3-6.7M21 4v5h-5',
  plus: 'M12 5v14M5 12h14',
  edit: 'M11 4H4v16h16v-7M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6',
  down: 'M12 3v13M6 11l6 6 6-6M4 21h16',
  up: 'M12 21V8M6 13l6-6 6 6M4 3h16',
  x: 'M18 6 6 18M6 6l12 12',
  check: 'M20 6 9 17l-5-5',
  ext: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3',
  star: 'M12 2.5l2.9 5.9 6.6.9-4.8 4.6 1.2 6.5L12 17.3 6.1 20.4l1.2-6.5-4.8-4.6 6.6-.9z',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  book: 'M4 19.5V5.5A2.5 2.5 0 0 1 6.5 3H19a1 1 0 0 1 1 1v13M6.5 17H20v3.5a.5.5 0 0 1-.5.5H6.5A2.5 2.5 0 0 1 4 18.5',
  spark: 'M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1',
  alert: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM3.6 9h16.8M3.6 15h16.8M12 3c2.5 2.5 2.5 15.5 0 18M12 3c-2.5 2.5-2.5 15.5 0 18',
  caret: 'M6 9l6 6 6-6'
};

function icon(name, size, stroke) {
  var d = ICONS[name];
  if (!d) return document.createTextNode('');
  var paths = d.split('M').filter(Boolean).map(function (p) { return 'M' + p; });
  var kids = paths.map(function (p) { return svgEl('path', { d: p }); });
  return svgEl('svg', {
    width: size || 15, height: size || 15, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', 'stroke-width': stroke || 2, 'stroke-linecap': 'round',
    'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false'
  }, kids);
}
