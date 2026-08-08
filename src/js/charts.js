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
 * 内联 SVG 图表（零依赖，不引任何图表库）
 * 全部用 svgEl 构建，文本走 textContent，不存在拼接转义问题。
 * ========================================================================== */

var PALETTE = ['#1d4ed8', '#3b82f6', '#60a5fa', '#93c5fd', '#cbd5e1', '#94a3b8'];
var Q_COLOR = { Q1: '#1d4ed8', Q2: '#3b82f6', Q3: '#93c5fd', Q4: '#cbd5e1', NA: '#e2e8f0' };
var LV_COLOR = { high: '#dc2626', mid: '#f59e0b', low: '#94a3b8' };

function polar(cx, cy, r, deg) {
  var a = (deg - 90) * Math.PI / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

function donutSlice(cx, cy, rOut, rIn, a0, a1) {
  var large = (a1 - a0) > 180 ? 1 : 0;
  var p0 = polar(cx, cy, rOut, a0);
  var p1 = polar(cx, cy, rOut, a1);
  var p2 = polar(cx, cy, rIn, a1);
  var p3 = polar(cx, cy, rIn, a0);
  return 'M' + p0[0].toFixed(2) + ' ' + p0[1].toFixed(2) +
    ' A' + rOut + ' ' + rOut + ' 0 ' + large + ' 1 ' + p1[0].toFixed(2) + ' ' + p1[1].toFixed(2) +
    ' L' + p2[0].toFixed(2) + ' ' + p2[1].toFixed(2) +
    ' A' + rIn + ' ' + rIn + ' 0 ' + large + ' 0 ' + p3[0].toFixed(2) + ' ' + p3[1].toFixed(2) + ' Z';
}

/**
 * 环形图
 * @param {array} data [{label, value, color}]
 * @param {object} o {size, centerTop, centerBottom}
 */
function chartDonut(data, o) {
  o = o || {};
  var size = o.size || 168;
  var cx = size / 2, cy = size / 2;
  var rOut = size / 2 - 6, rIn = rOut * 0.62;
  var total = data.reduce(function (s, d) { return s + (d.value || 0); }, 0);

  var kids = [];
  if (!total) {
    kids.push(svgEl('circle', { cx: cx, cy: cy, r: (rOut + rIn) / 2, fill: 'none', stroke: '#e2e8f0', 'stroke-width': rOut - rIn }));
  } else if (data.filter(function (d) { return d.value > 0; }).length === 1) {
    var only = data.filter(function (d) { return d.value > 0; })[0];
    kids.push(svgEl('circle', {
      cx: cx, cy: cy, r: (rOut + rIn) / 2, fill: 'none',
      stroke: only.color || PALETTE[0], 'stroke-width': rOut - rIn
    }));
  } else {
    var acc = 0;
    for (var i = 0; i < data.length; i++) {
      var v = data[i].value || 0;
      if (v <= 0) continue;
      var a0 = acc / total * 360;
      acc += v;
      var a1 = acc / total * 360;
      kids.push(svgEl('path', {
        d: donutSlice(cx, cy, rOut, rIn, a0, Math.min(a1, a0 + 359.9)),
        fill: data[i].color || PALETTE[i % PALETTE.length]
      }, [svgEl('title', { text: data[i].label + '：' + v })]));
    }
  }

  if (o.centerTop !== undefined) {
    kids.push(svgEl('text', {
      x: cx, y: cy - 2, 'text-anchor': 'middle', 'font-size': o.centerSize || 26,
      'font-weight': '700', fill: '#0f172a', text: String(o.centerTop)
    }));
  }
  if (o.centerBottom !== undefined) {
    kids.push(svgEl('text', {
      x: cx, y: cy + 18, 'text-anchor': 'middle', 'font-size': 11,
      fill: '#64748b', text: String(o.centerBottom)
    }));
  }

  return svgEl('svg', {
    viewBox: '0 0 ' + size + ' ' + size, width: size, height: size,
    role: 'img', class: 'chart-donut'
  }, kids);
}

/** 环形进度（单值百分比） */
function chartRing(pct, o) {
  o = o || {};
  var size = o.size || 120;
  var cx = size / 2, cy = size / 2, r = size / 2 - 9;
  var C = 2 * Math.PI * r;
  var p = clamp(pct, 0, 100);
  return svgEl('svg', { viewBox: '0 0 ' + size + ' ' + size, width: size, height: size, class: 'chart-ring' }, [
    svgEl('circle', { cx: cx, cy: cy, r: r, fill: 'none', stroke: '#e2e8f0', 'stroke-width': 10 }),
    svgEl('circle', {
      cx: cx, cy: cy, r: r, fill: 'none', stroke: o.color || '#2563eb', 'stroke-width': 10,
      'stroke-linecap': 'round', 'stroke-dasharray': C.toFixed(1),
      'stroke-dashoffset': (C * (1 - p / 100)).toFixed(1),
      transform: 'rotate(-90 ' + cx + ' ' + cy + ')'
    }),
    svgEl('text', { x: cx, y: cy + 2, 'text-anchor': 'middle', 'font-size': 22, 'font-weight': '700', fill: '#0f172a', text: p + '%' }),
    svgEl('text', { x: cx, y: cy + 20, 'text-anchor': 'middle', 'font-size': 10, fill: '#64748b', text: o.label || '' })
  ]);
}

/**
 * 横向条形图
 * @param {array} pairs [[label, value], ...]
 */
function chartBarsH(pairs, o) {
  o = o || {};
  if (!pairs || !pairs.length) return el('div.empty-mini', { text: i18n('暂无数据') });
  var rowH = o.rowH || 26;
  var labelW = o.labelW || 150;
  var W = o.width || 460;
  var H = pairs.length * rowH + 6;
  var max = pairs.reduce(function (m, p) { return Math.max(m, p[1]); }, 1);
  var barMax = W - labelW - 44;
  var kids = [];

  for (var i = 0; i < pairs.length; i++) {
    var y = i * rowH + 4;
    var w = Math.max(2, pairs[i][1] / max * barMax);
    var lbl = String(pairs[i][0]);
    if (lbl.length > 26) lbl = lbl.slice(0, 25) + '…';
    kids.push(svgEl('text', {
      x: labelW - 8, y: y + rowH / 2 + 4, 'text-anchor': 'end',
      'font-size': 11.5, fill: '#334155', text: lbl
    }, [svgEl('title', { text: String(pairs[i][0]) })]));
    kids.push(svgEl('rect', {
      x: labelW, y: y + 4, width: w, height: rowH - 12, rx: 3,
      fill: o.color || PALETTE[1]
    }, [svgEl('title', { text: pairs[i][0] + '：' + pairs[i][1] })]));
    kids.push(svgEl('text', {
      x: labelW + w + 6, y: y + rowH / 2 + 4, 'font-size': 11,
      fill: '#64748b', 'font-weight': '600', text: String(pairs[i][1])
    }));
  }

  return svgEl('svg', {
    viewBox: '0 0 ' + W + ' ' + H, width: '100%', height: H,
    preserveAspectRatio: 'xMinYMin meet', class: 'chart-bars'
  }, kids);
}

/**
 * 柱状趋势
 * @param {array} trend [{label(ISO), n}]
 */
function chartColumns(trend, o) {
  o = o || {};
  if (!trend || !trend.length) return el('div.empty-mini', { text: i18n('暂无数据') });
  var n = trend.length;
  var step = n > 60 ? 8 : (n > 30 ? 13 : (n > 14 ? 24 : 40));
  var W = Math.max(320, n * step + 40);
  var H = o.height || 130;
  var pad = { l: 28, r: 12, t: 12, b: 22 };
  var plotH = H - pad.t - pad.b;
  var max = trend.reduce(function (m, d) { return Math.max(m, d.n); }, 1);
  var kids = [];

  // 网格线
  for (var g = 0; g <= 2; g++) {
    var gy = pad.t + plotH * (g / 2);
    kids.push(svgEl('line', { x1: pad.l, y1: gy, x2: W - pad.r, y2: gy, stroke: '#eef2f7', 'stroke-width': 1 }));
    kids.push(svgEl('text', {
      x: pad.l - 6, y: gy + 3.5, 'text-anchor': 'end', 'font-size': 9.5, fill: '#94a3b8',
      text: String(Math.round(max * (1 - g / 2)))
    }));
  }

  var bw = Math.max(3, step - 4);
  for (var i = 0; i < n; i++) {
    var x = pad.l + i * step + 2;
    var h = trend[i].n / max * plotH;
    var y = pad.t + plotH - h;
    kids.push(svgEl('rect', {
      x: x, y: y, width: bw, height: Math.max(trend[i].n ? 2 : 0, h), rx: 2,
      fill: trend[i].n ? (o.color || '#3b82f6') : '#f1f5f9'
    }, [svgEl('title', { text: trend[i].label + '：' + trend[i].n + i18n(' 篇') })]));
  }

  // x 轴刻度：首、中、末
  var marks = uniq([0, Math.floor(n / 2), n - 1]);
  for (var m2 = 0; m2 < marks.length; m2++) {
    var mi = marks[m2];
    var lab = String(trend[mi].label).slice(5).replace('-', '/');
    kids.push(svgEl('text', {
      x: pad.l + mi * step + bw / 2, y: H - 6, 'text-anchor': mi === 0 ? 'start' : (mi === n - 1 ? 'end' : 'middle'),
      'font-size': 9.5, fill: '#94a3b8', text: lab
    }));
  }

  return svgEl('svg', {
    viewBox: '0 0 ' + W + ' ' + H, width: '100%', height: H,
    preserveAspectRatio: 'xMinYMin meet', class: 'chart-cols'
  }, kids);
}

/** 分段横条（一行显示构成比） */
function chartStackBar(data, o) {
  o = o || {};
  var W = 460, H = o.height || 18;
  var total = data.reduce(function (s, d) { return s + d.value; }, 0) || 1;
  var kids = [];
  var x = 0;
  for (var i = 0; i < data.length; i++) {
    var w = data[i].value / total * W;
    if (w <= 0) continue;
    kids.push(svgEl('rect', {
      x: x, y: 0, width: w, height: H,
      fill: data[i].color || PALETTE[i % PALETTE.length]
    }, [svgEl('title', { text: data[i].label + '：' + data[i].value + '（' + Math.round(data[i].value / total * 100) + '%）' })]));
    x += w;
  }
  return svgEl('svg', {
    viewBox: '0 0 ' + W + ' ' + H, width: '100%', height: H,
    preserveAspectRatio: 'none', class: 'chart-stack'
  }, kids);
}

/** 图例 */
function chartLegend(data) {
  return el('div.legend', null, data.filter(function (d) { return d.value > 0; }).map(function (d) {
    return el('span.legend-item', null, [
      el('i.dot', { style: { background: d.color } }),
      el('span', { text: d.label }),
      el('b', { text: String(d.value) })
    ]);
  }));
}

/** 关键词云（HTML，按频次分级字号） */
function kwCloud(pairs, onClick) {
  if (!pairs || !pairs.length) return el('div.empty-mini', { text: i18n('暂无关键词') });
  var max = pairs[0][1] || 1;
  var min = pairs[pairs.length - 1][1] || 1;
  return el('div.kwcloud', null, pairs.map(function (p) {
    var t = max === min ? 0.5 : (p[1] - min) / (max - min);
    var fs = (12 + t * 8).toFixed(1);
    var node = el('button.kwchip', {
      type: 'button',
      style: { fontSize: fs + 'px', opacity: (0.62 + t * 0.38).toFixed(2) },
      title: p[0] + '：' + p[1] + i18n(' 篇'),
      onclick: function () { if (onClick) onClick(p[0]); }
    }, [el('span', { text: p[0] }), el('sup', { text: String(p[1]) })]);
    return node;
  }));
}
