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
 * 设置面板：检索任务管理 / NCBI / AI / 期刊表 / 数据备份
 * ========================================================================== */

function modal(title, bodyNode, footerNodes, opts) {
  opts = opts || {};
  var slot = document.getElementById('modalSlot');
  var mask = el('div.mask', {
    onclick: function (e) { if (e.target === mask && !opts.sticky) closeModal(); }
  });
  var box = el('div.modal', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, [
    el('div.modal-h', null, [
      el('h2', { text: title }),
      el('button.btn.btn-icon.btn-ghost', {
        type: 'button', 'aria-label': i18n('关闭'), onclick: closeModal
      }, [icon('x', 17)])
    ]),
    el('div.modal-b', null, [bodyNode]),
    footerNodes ? el('div.modal-f', null, footerNodes) : null
  ]);
  mask.appendChild(box);
  mount(slot, mask);
  document.body.style.overflow = 'hidden';
  var first = box.querySelector('input,select,textarea,button');
  if (first && !opts.noFocus) setTimeout(function () { try { first.focus(); } catch (e) { } }, 40);
  return { mask: mask, box: box };
}

function closeModal() {
  clear(document.getElementById('modalSlot'));
  document.body.style.overflow = '';
}

document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && document.getElementById('modalSlot').firstChild) closeModal();
});

/* ------------------------------ 主设置 ------------------------------ */

var _settingsTab = 'tasks';

function openSettings(tab, taskId) {
  _settingsTab = tab || 'tasks';
  var body = el('div');
  var tabsRow = el('div.subtabs', null, [
    subtab('tasks', i18n('检索任务')), subtab('ncbi', 'NCBI'),
    subtab('ai', i18n('AI 研判')), subtab('journal', i18n('期刊分区表')),
    subtab('data', i18n('数据备份')), subtab('about', i18n('关于'))
  ]);
  var content = el('div');
  body.appendChild(tabsRow);
  body.appendChild(content);

  function subtab(k, label) {
    return el('button.subtab', {
      type: 'button', role: 'tab', 'aria-selected': _settingsTab === k ? 'true' : 'false',
      onclick: function () {
        _settingsTab = k;
        $$('.subtab', tabsRow).forEach(function (b, i) {
          var keys = ['tasks', 'ncbi', 'ai', 'journal', 'data', 'about'];
          b.setAttribute('aria-selected', keys[i] === k ? 'true' : 'false');
        });
        mount(content, paneFor(k));
      }
    }, [el('span', { text: label })]);
  }

  mount(content, paneFor(_settingsTab));
  modal(i18n('设置'), body, [
    el('div.spacer'),
    el('button.btn.btn-pri', { type: 'button', onclick: closeModal }, [el('span', { text: i18n('完成') })])
  ]);

  if (taskId) setTimeout(function () { openTaskEditor(Settings.task(taskId)); }, 30);
}

function paneFor(k) {
  if (k === 'ncbi') return paneNcbi();
  if (k === 'ai') return paneAi();
  if (k === 'journal') return paneJournal();
  if (k === 'data') return paneData();
  if (k === 'about') return paneAbout();
  return paneTasks();
}

/* ------------------------------ 任务列表 ------------------------------ */

function paneTasks() {
  var wrap = el('div');
  var list = el('div.tasklist');

  Settings.tasks().forEach(function (t) {
    var row = el('div.tkrow' + (t.enabled ? '' : '.off'), null, [
      el('i.swatch', { style: { background: t.color || '#2563eb' } }),
      el('div.info', null, [
        el('div.nm', { text: t.name }),
        el('div.dz', { title: t.query, text: t.topic || t.query || i18n('（未填写）') }),
        el('span', {
          style: {
            marginTop: '4px', fontSize: '11px', display: 'inline-block',
            color: (t.scoring === false ? '#8b929b' : '#0b6b45'),
            fontWeight: '600'
          },
          text: (t.scoring === false ? i18n('○ 仅按时间罗列') : i18n('● 相关性判定开'))
        })
      ]),
      el('label.sw', { title: t.enabled ? i18n('已启用（显示为标签页）') : i18n('已停用') }, [
        (function () {
          var i = el('input', {
            type: 'checkbox', 'aria-label': i18n('启用 ') + t.name,
            onchange: function (e) {
              t.enabled = e.target.checked;
              Settings.save();
              row.classList.toggle('off', !t.enabled);
              renderTabs();
              if (!t.enabled && Settings.get().activeTaskId === t.id) {
                var f = Settings.enabledTasks()[0];
                Settings.get().activeTaskId = f ? f.id : null;
                Settings.save();
                renderTabs(); renderPanel();
              }
            }
          });
          i.checked = !!t.enabled;
          return i;
        })(),
        el('i')
      ]),
      el('button.btn.btn-sm.btn-icon', {
        type: 'button', title: i18n('编辑'), onclick: function () { openTaskEditor(t); }
      }, [icon('edit', 14)]),
      el('button.btn.btn-sm.btn-icon.btn-danger', {
        type: 'button', title: i18n('删除'),
        onclick: function () { confirmDeleteTask(t); }
      }, [icon('trash', 14)])
    ]);
    list.appendChild(row);
  });

  wrap.appendChild(list);
  wrap.appendChild(el('div', { style: { marginTop: '14px', display: 'flex', gap: '8px', flexWrap: 'wrap' } }, [
    el('button.btn.btn-pri', {
      type: 'button', onclick: function () { openTaskEditor(null); }
    }, [icon('plus', 14), el('span', { text: i18n('新建检索任务') })])
  ]));
  wrap.appendChild(el('p.hint', {
    style: { marginTop: '12px', fontSize: '12.5px', color: '#8b929b', lineHeight: '1.6' },
    text: i18n('开关打开的任务会显示为首页标签页；关掉的任务保留配置和已抓数据，只是不显示。新建任务时可直接粘贴 PubMed 结果页网址，会自动提取检索式。')
  }));
  return wrap;
}

function confirmDeleteTask(t) {
  var body = el('div', null, [
    el('p', { style: { margin: '0 0 10px' }, text: i18n('确定删除检索任务「') + t.name + i18n('」吗？') }),
    el('p', { style: { margin: '0', fontSize: '13px', color: '#8b929b' }, text: i18n('该任务下已抓取的全部文献记录也会一并删除，此操作不可撤销。建议先导出备份。') })
  ]);
  modal(i18n('删除确认'), body, [
    el('div.spacer'),
    el('button.btn', { type: 'button', onclick: function () { openSettings('tasks'); } }, [el('span', { text: i18n('取消') })]),
    el('button.btn.btn-danger', {
      type: 'button',
      onclick: function () {
        Settings.removeTask(t.id).then(function () {
          delete UI.arts[t.id];
          delete UI.stats[t.id];
          toast('已删除「' + t.name + '」', 'ok');
          renderTabs(); renderPanel(); refreshTodo();
          openSettings('tasks');
        });
      }
    }, [icon('trash', 14), el('span', { text: i18n('确认删除') })])
  ], { sticky: true });
}

/* ------------------------------ 任务编辑器 ------------------------------ */

function openTaskEditor(task) {
  var isNew = !task;
  var t = task ? JSON.parse(JSON.stringify(task)) : newTask('');

  function tf(label, val, hint, attrs) {
    var input = el('input', mergeDeep({ type: 'text', value: val || '' }, attrs || {}));
    return { node: el('div.frow', null, [el('label', { text: label }), input, hint ? el('div.hint', { text: hint }) : null]), input: input };
  }
  function ta(label, val, hint, rows) {
    var input = el('textarea', { rows: rows || 3, text: val || '' });
    return { node: el('div.frow', null, [el('label', { text: label }), input, hint ? el('div.hint', { text: hint }) : null]), input: input };
  }
  function num(label, val) {
    var input = el('input', { type: 'number', value: String(val), min: '0', max: '100', step: '1' });
    return { node: el('div.frow', null, [el('label', { text: label }), input]), input: input };
  }

  var fName = tf(i18n('领域名称（标签页显示）'), t.name, i18n('例如：口腔颌面影像 · CBCT/AI'));
  var fTopic = ta(i18n('领域主题描述'), t.topic, i18n('一句话说清你关心什么。这段话既是你自己的判定线索，也是 AI 研判的提示词。写得越具体，相关性判断越准。'), 2);

  var scoringChk = el('input', { type: 'checkbox' });
  scoringChk.checked = (t.scoring !== false);
  var scoringRow = el('div.frow', null, [
    el('label', { text: i18n('启用相关性判定') }),
    el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, [
      scoringChk,
      el('span.hint', { style: { marginTop: '0' },
        text: i18n('开启：检索后按领域/主题/期刊/方法学四维评分并分级，显示计量看板。关闭：仅按时间从近到远罗列文献，不做相关性研判。') })
    ])
  ]);

  var fQuery = ta(i18n('PubMed 检索式'), t.query,
    i18n('直接粘贴 PubMed 检索式，或粘贴 PubMed 结果页网址（自动提取 term）。不要写日期限定，时间窗由顶部日期选择器控制。'), 5);
  fQuery.input.classList.add('mono');

  var testOut = el('div.hint', { text: '' });
  var testBtn = el('button.btn.btn-sm', {
    type: 'button',
    onclick: function () {
      var q = extractQuery(fQuery.input.value);
      if (typeof q === 'object') { testOut.textContent = i18n('这是 RSS 链接，无法反解检索式。请在 PubMed 页面复制检索式原文。'); return; }
      fQuery.input.value = q;
      testOut.textContent = i18n('检索中…');
      testBtn.disabled = true;
      var s = Settings.get();
      testQuery(q, s.dateFrom, s.dateTo).then(function (r) {
        var msg = i18n('命中 ') + r.count + i18n(' 篇（') + s.dateFrom + ' – ' + s.dateTo + '）';
        if (r.warnings && r.warnings.length) msg += i18n('｜注意：') + r.warnings.join('；');
        testOut.textContent = msg;
        if (r.translation) {
          testOut.appendChild(el('div.mono-blk', { style: { marginTop: '6px' }, text: i18n('PubMed 实际解析为：\n') + r.translation }));
        }
      }).catch(function (e) {
        testOut.textContent = '× ' + e.message;
      }).then(function () { testBtn.disabled = false; });
    }
  }, [icon('spark', 13), el('span', { text: i18n('试跑检索式') })]);

  var aiQueryLbl = el('span', { text: 'AI 设计检索式' });
  var aiQueryBtn = el('button.btn.btn-sm.btn-ai', { type: 'button' }, [icon('spark', 13), aiQueryLbl]);
  aiQueryBtn.onclick = function () {
    if (!AI.available()) { toast('请先在「设置 → AI」中启用并填写 Key / 模型', 'err', 4000); return; }
    aiQueryBtn.disabled = true;
    var prev = aiQueryLbl.textContent; aiQueryLbl.textContent = '生成中…';
    AI.designQuery(fName.input.value, fTopic.input.value).then(function (q) {
      fQuery.input.value = q;
      var err = validateQuery(q);
      testOut.textContent = err ? ('已填入（但检索式可能有问题：' + err + '，建议手动修正）') : '已生成检索式并填入 ✓';
    }).catch(function (e) {
      testOut.textContent = '× ' + e.message;
    }).then(function () { aiQueryBtn.disabled = false; aiQueryLbl.textContent = prev; });
  };

  var kw = t.kw || {};
  var fAnat = ta(i18n('解剖 / 部位关键词'), (kw.anatomy || []).join(', '), i18n('英文，逗号或换行分隔。用于「领域契合」维度。'), 2);
  var fMod = ta(i18n('技术 / 模态关键词'), (kw.modality || []).join(', '), i18n('如 CBCT、panoramic、intraoral scanner。同属「领域契合」维度。'), 2);
  var fDis = ta(i18n('疾病 / 问题关键词'), (kw.disease || []).join(', '), i18n('用于「主题与临床价值」维度。'), 2);
  var fTech = ta(i18n('方法 / 算法关键词'), (kw.tech || []).join(', '), i18n('同属「主题与临床价值」维度。'), 2);
  var fEx = ta(i18n('排除词'), (t.exclude || []).join(', '), i18n('命中即扣分。标题命中扣得更狠。全部走词边界匹配，不会出现 “ai” 误命中 “pain” 这类问题。'), 2);
  var fVeto = ta(i18n('期刊否决词'), (t.vetoJournal || []).join(', '), i18n('期刊名里含这些词的直接整体降权，如 veterinary。'), 1);

  var aiKwLbl = el('span', { text: 'AI 设计词表' });
  var aiKwBtn = el('button.btn.btn-sm.btn-ai', { type: 'button' }, [icon('spark', 13), aiKwLbl]);
  var kwMsg = el('div.hint', { text: '' });
  aiKwBtn.onclick = function () {
    if (!AI.available()) { toast('请先在「设置 → AI」中启用并填写 Key / 模型', 'err', 4000); return; }
    aiKwBtn.disabled = true;
    var prev = aiKwLbl.textContent; aiKwLbl.textContent = '生成中…';
    AI.designKeywords(fName.input.value, fTopic.input.value, fQuery.input.value).then(function (kw) {
      fAnat.input.value = (kw.anatomy || []).join(', ');
      fMod.input.value = (kw.modality || []).join(', ');
      fDis.input.value = (kw.disease || []).join(', ');
      fTech.input.value = (kw.tech || []).join(', ');
      kwMsg.textContent = '已生成 4 类关键词并填入 ✓（可继续手动微调）';
    }).catch(function (e) {
      kwMsg.textContent = '× ' + e.message;
    }).then(function () { aiKwBtn.disabled = false; aiKwLbl.textContent = prev; });
  };

  var W = t.weights || defaultWeights();
  var wD = num(i18n('领域契合 %'), W.domain);
  var wT = num(i18n('主题价值 %'), W.topic);
  var wJ = num(i18n('期刊质量 %'), W.journal);
  var wM = num(i18n('方法学 %'), W.method);
  var wTh = num(i18n('高相关阈值'), W.highThreshold);
  var wMin = num(i18n('高相关最少领域命中数'), W.minDomainHits);

  var colorIn = el('input', { type: 'color', value: t.color || '#2563eb', style: { width: '52px', height: '40px', padding: '3px' } });

  var body = el('div', null, [
    fName.node,
    el('div.frow', null, [
      el('label', { text: i18n('标签颜色') }),
      el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, [colorIn,
        el('span.hint', { style: { marginTop: '0' }, text: i18n('用于标签页色块，方便一眼区分领域') })])
    ]),
    fTopic.node,
    scoringRow,
    fQuery.node,
    el('div.frow', { style: { marginTop: '-8px' } }, [
      el('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } }, [
        aiQueryBtn,
        testBtn,
        el('button.btn.btn-sm.btn-ghost', {
          type: 'button',
          onclick: function () { window.open('https://pubmed.ncbi.nlm.nih.gov/advanced/', '_blank', 'noopener'); }
        }, [icon('ext', 13), el('span', { text: i18n('去 PubMed 高级检索') })])
      ]),
      testOut
    ]),
    el('hr', { style: { border: 'none', borderTop: '1px solid #e3e6ea', margin: '18px 0' } }),
    el('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '6px' } }, [
      el('div', { style: { fontSize: '13.5px', fontWeight: '600' }, text: i18n('相关性判定词表') }),
      aiKwBtn
    ]),
    el('div.hint', { style: { marginBottom: '8px' }, text: '可点右上「AI 设计词表」，根据你填写的领域名称、主题描述与检索式，一键生成 4 类关键词（需先在「设置 → AI」配置并启用）。生成后仍可手动微调。' }),
    fAnat.node, fMod.node, fDis.node, fTech.node, fEx.node, fVeto.node,
    kwMsg,
    el('hr', { style: { border: 'none', borderTop: '1px solid #e3e6ea', margin: '18px 0' } }),
    el('div', { style: { fontSize: '13.5px', fontWeight: '600', marginBottom: '10px' }, text: i18n('评分权重') }),
    el('div.frow-2', null, [wD.node, wT.node]),
    el('div.frow-2', null, [wJ.node, wM.node]),
    el('div.frow-2', null, [wTh.node, wMin.node]),
    el('div.hint', { text: i18n('四个权重会自动归一化，不必凑满 100。阈值指综合分达到多少算「高相关」。') })
  ]);

  function splitKw(s) {
    return uniq(String(s || '').split(/[,\n;，、]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean));
  }

  modal(isNew ? i18n('新建检索任务') : i18n('编辑：') + t.name, body, [
    el('div.spacer'),
    el('button.btn', { type: 'button', onclick: function () { openSettings('tasks'); } }, [el('span', { text: i18n('取消') })]),
    el('button.btn.btn-pri', {
      type: 'button',
      onclick: function () {
        var q = extractQuery(fQuery.input.value);
        if (typeof q === 'object') { toast('RSS 链接无法反解检索式，请粘贴检索式原文', 'err', 5000); return; }
        var err = validateQuery(q);
        if (!fName.input.value.trim()) { toast('请填写领域名称', 'err'); return; }
        if (err) { toast('检索式有问题：' + err, 'err', 5000); return; }

        t.name = fName.input.value.trim();
        t.topic = fTopic.input.value.trim();
        t.query = q;
        t.scoring = !!scoringChk.checked;
        t.color = colorIn.value;
        t.kw = {
          anatomy: splitKw(fAnat.input.value),
          modality: splitKw(fMod.input.value),
          disease: splitKw(fDis.input.value),
          tech: splitKw(fTech.input.value)
        };
        t.exclude = splitKw(fEx.input.value);
        t.vetoJournal = splitKw(fVeto.input.value);
        t.weights = {
          domain: parseInt(wD.input.value, 10) || 0,
          topic: parseInt(wT.input.value, 10) || 0,
          journal: parseInt(wJ.input.value, 10) || 0,
          method: parseInt(wM.input.value, 10) || 0,
          highThreshold: clamp(parseInt(wTh.input.value, 10) || 75, 30, 99),
          minDomainHits: clamp(parseInt(wMin.input.value, 10) || 0, 0, 10)
        };
        if (!(t.weights.domain + t.weights.topic + t.weights.journal + t.weights.method)) {
          toast('权重不能全为 0', 'err'); return;
        }

        if (isNew) {
          Settings.addTask(t);
          Settings.get().activeTaskId = t.id;
        } else {
          var orig = Settings.task(t.id);
          for (var k in t) if (Object.prototype.hasOwnProperty.call(t, k)) orig[k] = t[k];
        }
        Settings.save();
        toast(isNew ? i18n('已创建「') + t.name + '」' : i18n('已保存'), 'ok');
        renderTabs();
        // 词表/权重变了，重算该任务已缓存文献的分数
        rescoreTask(t.id).then(function () {
          renderPanel();
          refreshTodo();
        });
        openSettings('tasks');
      }
    }, [icon('check', 14), el('span', { text: isNew ? i18n('创建') : i18n('保存') })])
  ], { sticky: true });
}

/* ------------------------------ NCBI ------------------------------ */

function paneNcbi() {
  var s = Settings.get();
  var kIn = el('input', { type: 'text', value: s.ncbi.apiKey || '', placeholder: i18n('可留空') });
  var eIn = el('input', { type: 'text', value: s.ncbi.email || '', placeholder: 'you@example.com' });
  var dSel = el('select', null, [
    optEl('edat', i18n('收录日期（EDAT，推荐：追新用这个）'), s.dateType),
    optEl('pdat', i18n('出版日期（PDAT）'), s.dateType)
  ]);

  return el('div', null, [
    el('div.frow', null, [
      el('label', { text: i18n('NCBI API Key（可选）') }), kIn,
      el('div.hint', { text: i18n('不填也能用，速率 3 次/秒；填了提升到 10 次/秒，抓大批量更稳。到 NCBI 账号 → Settings → API Key Management 免费申领。') })
    ]),
    el('div.frow', null, [
      el('label', { text: i18n('联系邮箱（可选）') }), eIn,
      el('div.hint', { text: i18n('NCBI 建议在请求中带上邮箱，遇到异常流量时他们会先联系你而不是直接封 IP。') })
    ]),
    el('div.frow', null, [
      el('label', { text: i18n('日期字段') }), dSel,
      el('div.hint', { text: i18n('EDAT 是文献进入 PubMed 的日期，最适合「每天看新的」。PDAT 是期刊出版日期，会出现大量回溯条目。') })
    ]),
    el('button.btn.btn-pri', {
      type: 'button',
      onclick: function () {
        s.ncbi.apiKey = kIn.value.trim();
        s.ncbi.email = eIn.value.trim();
        s.dateType = dSel.value;
        Settings.save();
        Rate.configure(!!s.ncbi.apiKey);
        toast('已保存', 'ok');
      }
    }, [icon('check', 14), el('span', { text: i18n('保存') })])
  ]);
}

/* ------------------------------ AI ------------------------------ */

/* 自绘 combobox 全局事件：点外部 / 滚动 / 缩放时关闭已注册的下拉层 */
var _comboReg = [];
var _comboGlobalBound = false;
function _registerCombo(wrap, list, close) {
  _comboReg.push({ wrap: wrap, list: list, close: close });
  if (_comboGlobalBound) return;
  _comboGlobalBound = true;
  document.addEventListener('click', function (e) {
    for (var i = 0; i < _comboReg.length; i++) {
      var w = _comboReg[i];
      if (!w.wrap.parentNode) continue; // 已脱离 DOM（面板重建）
      if (w.wrap.classList.contains('open') && !w.wrap.contains(e.target)) w.close();
    }
  });
  document.addEventListener('scroll', function (e) {
    for (var i = 0; i < _comboReg.length; i++) {
      var w = _comboReg[i];
      if (!w.wrap.parentNode) continue;
      if (w.wrap.classList.contains('open') && !w.list.contains(e.target)) w.close();
    }
  }, true);
  window.addEventListener('resize', function () {
    for (var i = 0; i < _comboReg.length; i++) {
      var w = _comboReg[i];
      if (w.wrap.classList.contains('open')) w.close();
    }
  });
}

function paneAi() {
  var c = Settings.get().ai;
  var enable = el('input', { type: 'checkbox' });
  enable.checked = !!c.enabled;
  var translateChk = el('input', { type: 'checkbox' });
  translateChk.checked = !!c.translateTldr;

  var provider = el('select', null, [
    optEl('openai', 'OpenAI', c.provider),
    optEl('deepseek', 'DeepSeek', c.provider),
    optEl('siliconflow', i18n('硅基流动 SiliconFlow'), c.provider),
    optEl('dashscope', i18n('阿里百炼 / 通义（兼容模式）'), c.provider),
    optEl('ollama', i18n('本地 Ollama（OpenAI 兼容）'), c.provider),
    optEl('hkuOpenai', i18n('HKU Azure OpenAI（学生 student）'), c.provider),
    optEl('hkuClaude', i18n('HKU AWS Bedrock Claude（学生 student）'), c.provider),
    optEl('hkuOpenaiStaff', i18n('HKU Azure OpenAI（教工 staff）'), c.provider),
    optEl('hkuClaudeStaff', i18n('HKU AWS Bedrock Claude（教工 staff）'), c.provider),
    optEl('custom', i18n('自定义'), c.provider)
  ]);
  var ep = el('input', { type: 'text', value: c.endpoint || '' });
  var key = el('input', { type: 'password', value: c.apiKey || '', placeholder: i18n('sk-… 或 HKU 网关 key') });
  var conc = el('input', { type: 'number', value: String(c.concurrency || 3), min: '1', max: '30' });
  var maxN = el('input', { type: 'number', value: String(c.maxPerRun || 60), min: '5', max: '300' });
  var blend = el('input', { type: 'number', value: String(Math.round((c.blend === undefined ? 0.5 : c.blend) * 100)), min: '0', max: '100' });
  var judgeThr = el('input', { type: 'number', value: String(c.judgeThreshold || 30), min: '1', max: '9999' });
  var rateWait = el('input', { type: 'number', value: String(c.rateLimitWait || 60), min: '1', max: '3600' });

  // 模型控件：自绘 combobox —— 点箭头/聚焦展开候选，也可直接手动输入。
  // 不用原生 <input list>+<datalist>：多数浏览器对它不显示可点击箭头，只能靠打字触发。
  // 下拉层用 position:fixed 定位，避免被设置弹窗（.mask 滚动容器）裁剪。
  // 预设带 models 列表的（HKU 四个网关、DeepSeek 等）提供候选，其余为纯自由输入。
  var modelInput = null; // 实际模型输入框，保存/测试时读取其值
  function buildModelCtl(pv) {
    var pre = AI.presets[pv];
    var hasModels = !!(pre && pre.models && pre.models.length);
    if (!hasModels) {
      modelInput = el('input', { type: 'text', value: c.model || '' });
      return modelInput;
    }
    var input = el('input', {
      type: 'text',
      // 带固定模型列表的预设不预填默认模型：仅当已保存的模型恰好在该列表里才回显，
      // 否则保持空白，让用户在下拉里选或直接输入（避免把其它 provider 的旧 model 带过来）。
      value: (c.model && pre.models.indexOf(c.model) >= 0) ? c.model : '',
      autocomplete: 'off'
    });
    modelInput = input;
    var list = el('div.combo-list');
    var wrap = el('div.combo', null, [
      input,
      el('button.combo-arrow', { type: 'button', 'aria-label': i18n('选择模型') }, [icon('down', 15)]),
      list
    ]);
    function close() { wrap.classList.remove('open'); }
    function render() {
      clear(list);
      var q = input.value.trim().toLowerCase();
      var hits = pre.models.filter(function (m) { return !q || m.toLowerCase().indexOf(q) !== -1; });
      if (!hits.length) {
        list.appendChild(el('div.combo-empty', { text: i18n('没有匹配项，可直接输入') }));
        return;
      }
      hits.forEach(function (m) {
        var b = el('button.combo-opt', { type: 'button', text: m });
        if (m === input.value.trim()) b.classList.add('cur');
        b.addEventListener('mousedown', function (e) { e.preventDefault(); }); // 保持输入框焦点
        b.addEventListener('click', function () { input.value = m; close(); });
        list.appendChild(b);
      });
    }
    function open() {
      render();
      var r = input.getBoundingClientRect();
      list.style.left = r.left + 'px';
      list.style.width = Math.max(r.width, 220) + 'px';
      var spaceBelow = window.innerHeight - (r.bottom + 8);
      if (spaceBelow < 160) {
        list.style.top = (r.top - 4) + 'px';
        list.style.transform = 'translateY(-100%)'; // 向上展开
        list.style.maxHeight = Math.min(224, Math.max(120, r.top - 12)) + 'px';
      } else {
        list.style.top = (r.bottom + 4) + 'px';
        list.style.transform = 'none';
        list.style.maxHeight = Math.min(224, Math.max(120, spaceBelow - 8)) + 'px';
      }
      wrap.classList.add('open');
    }
    wrap.querySelector('.combo-arrow').addEventListener('click', function () {
      if (wrap.classList.contains('open')) close(); else open();
    });
    input.addEventListener('focus', open);
    input.addEventListener('input', function () { if (wrap.classList.contains('open')) render(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' || e.key === 'Esc') close();
      if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); open(); }
    });
    _registerCombo(wrap, list, close);
    return wrap;
  }
  var modelCtl = buildModelCtl(c.provider);

  // 网关相关提示：HKU 用 api-key 头、地址取网关根
  var epHint = el('div.hint');
  var keyHint = el('div.hint');
  var limitHint = el('div.hint');
  function refreshHints(pv) {
    var pre = AI.presets[pv];
    if (pre && pre.kind && pre.kind.indexOf('hku') === 0) {
      epHint.textContent = i18n('HKU 网关地址（模型名会自动拼到请求路径上，一般不需要改）。');
      keyHint.textContent = i18n('Key 保存在本机浏览器。HKU 网关用 `api-key` 请求头鉴权（不是 OpenAI 的 Bearer）。部署到公网时请勿填 Key。');
      if (pv === 'hkuOpenai') {
        limitHint.textContent = i18n('HKU OpenAI（学生）速率参考：多数模型 3–5 次/分钟，日配额 300 次/天（gpt-5.5 为 150 次/天）。');
      } else if (pv === 'hkuOpenaiStaff') {
        limitHint.textContent = i18n('HKU OpenAI（教工）速率参考：多数模型 3–5 次/分钟，日配额约 300 次/天。');
      } else if (pv === 'hkuClaude') {
        limitHint.textContent = i18n('HKU Claude（学生）配额参考：claude-haiku-4.5 / sonnet-4.6 / sonnet-5 日配额 300 次/天，claude-opus-4.6 为 150 次/天。');
      } else if (pv === 'hkuClaudeStaff') {
        limitHint.textContent = i18n('HKU Claude（教工）配额参考：3 次/分钟；haiku-4.5 / sonnet-4.6 / sonnet-5 日 300 次/天 + 月 900 次/月，opus-4.6 日 150 次/天 + 月 450 次/月，总上限 500 次/天。');
      } else {
        limitHint.textContent = '';
      }
    } else {
      epHint.textContent = '';
      keyHint.textContent = i18n('Key 只保存在本机浏览器里。如果你把这个页面部署到公网，请不要在部署版里填 Key。');
      limitHint.textContent = '';
    }
  }
  refreshHints(c.provider);

  provider.addEventListener('change', function () {
    var pre = AI.presets[provider.value];
    if (pre && pre.endpoint) ep.value = pre.endpoint;
    else if (pre && pre.base) ep.value = pre.base;
    var fresh = buildModelCtl(provider.value);
    if (modelCtl.parentNode) modelCtl.parentNode.replaceChild(fresh, modelCtl);
    modelCtl = fresh;
    refreshHints(provider.value);
  });

  var testOut = el('div.hint');

  return el('div', null, [
    el('div.frow', null, [
      el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, [
        el('label.sw', null, [enable, el('i')]),
        el('span', { style: { fontWeight: '600', fontSize: '14px' }, text: i18n('启用 AI 相关性研判') })
      ]),
      el('div.hint', { text: i18n('不启用时，工作台完全用本地规则打分与生成一句话总结，不联任何 AI 服务。启用后，每篇会把「领域主题 + 标题 + 摘要」发给你配置的模型，返回 0–100 相关分、一句话总结和判定理由。不会发送任何本地隐私数据。') })
    ]),
    (I18N_current !== 'en') ? el('div.frow', null, [
      el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, [
        el('label.sw', null, [translateChk, el('i')]),
        el('span', { style: { fontWeight: '600', fontSize: '14px' }, text: i18n('一句话中文翻译（更新时自动翻译）') })
      ]),
      el('div.hint', { text: i18n('开启后，每次更新会把每篇英文「一句话总结」译成中文，卡片上中英对照显示。需先启用 AI 并填好 Key；也可在卡片上单独点「译」按钮逐篇翻译。') })
    ]) : el('div.frow', null, [
      el('div.hint', { text: i18n('英文界面下不启用「一句话」中文翻译；切换回中文后，可在此开启。') })
    ]),
    el('div.frow', null, [el('label', { text: i18n('服务商') }), provider]),
    el('div.frow', null, [el('label', { text: i18n('API 地址') }), ep, epHint]),
    el('div.frow', null, [el('label', { text: 'API Key' }), key, keyHint]),
    el('div.frow', null, [el('label', { text: i18n('模型名') }), modelCtl]),
    el('div.frow-2', null, [
      el('div.frow', null, [el('label', { text: i18n('并发数') }), conc]),
      el('div.frow', null, [el('label', { text: i18n('每次最多研判篇数') }), maxN])
    ]),
    el('div.frow', null, [
      el('label', { text: i18n('AI 分权重 %') }), blend,
      el('div.hint', { text: i18n('综合分 = 规则分 ×(1−权重) + AI 分 ×权重。默认 50，两边各占一半。设 0 则只用规则分，AI 结果仅作参考展示。') })
    ]),
    el('div.frow-2', null, [
      el('div.frow', null, [el('label', { text: i18n('单次研判阈值（篇）') }), judgeThr]),
      el('div.frow', null, [el('label', { text: i18n('429 限额等待（秒）') }), rateWait])
    ]),
    limitHint,
    el('div.hint', { text: i18n('更新文献时只跑本地规则打分；AI 研判改由面板上的「AI 研判」按钮显式触发。待研判篇数超过「单次阈值」会二次确认；HKU 网关返回 429 时，按「限额等待」秒数自动暂停整批，恢复后再继续。') }),
    el('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, [
      el('button.btn.btn-pri', {
        type: 'button',
        onclick: function () {
          var preChosen = AI.presets[provider.value];
          var epVal = ep.value.trim() || (preChosen && preChosen.base) || '';
          c.enabled = enable.checked;
          c.translateTldr = translateChk.checked;
          c.provider = provider.value;
          c.endpoint = epVal;
          c.apiKey = key.value.trim();
          c.model = modelInput.value.trim();
          c.concurrency = clamp(parseInt(conc.value, 10) || 3, 1, 30);
          c.maxPerRun = clamp(parseInt(maxN.value, 10) || 60, 5, 300);
          c.blend = clamp((parseInt(blend.value, 10) || 0) / 100, 0, 1);
          c.judgeThreshold = clamp(parseInt(judgeThr.value, 10) || 30, 1, 9999);
          c.rateLimitWait = clamp(parseInt(rateWait.value, 10) || 60, 1, 3600);
          Settings.save();
          toast('已保存', 'ok');
        }
      }, [icon('check', 14), el('span', { text: i18n('保存') })]),
      el('button.btn', {
        type: 'button',
        onclick: function (e) {
          var btn = e.currentTarget;
          var preChosen = AI.presets[provider.value];
          c.endpoint = ep.value.trim() || (preChosen && preChosen.base) || '';
          c.apiKey = key.value.trim();
          c.model = modelInput.value.trim(); c.enabled = true;
          Settings.save();
          btn.disabled = true;
          testOut.textContent = i18n('测试中…');
          AI.callOne({
            titleText: 'Deep learning for automatic tooth segmentation on cone-beam CT.',
            abstract: 'We trained a 3D U-Net on 300 CBCT scans and achieved a Dice score of 0.95 for tooth segmentation.',
            pubTypes: ['Journal Article'], journal: 'J Dent Res'
          }, { topic: i18n('口腔颌面影像 AI 分割'), name: 'test' }).then(function (r) {
            testOut.textContent = i18n('连接成功。返回：相关性 ') + r.score + '，' + r.verdict + '，' + r.tldr;
          }).catch(function (err) {
            testOut.textContent = '× ' + err.message;
          }).then(function () { btn.disabled = false; });
        }
      }, [icon('spark', 14), el('span', { text: i18n('测试连接') })])
    ]),
    testOut
  ]);
}

/* ------------------------------ 期刊表 ------------------------------ */

function paneJournal() {
  var s = Settings.get();

  var info = el('div.hint', {
    text: i18n('内置期刊库（默认全程索引）：') + Object.keys(JIDX.byIssn).length + i18n(' 条 ISSN / ') +
      Object.keys(JIDX.byName).length + i18n(' 条刊名已建索引。匹配严格走 ISSN 优先，不做模糊包含 —— ') +
      i18n('旧版那种 “J Dent” 蹭到 “J Dent Res” 影响因子的问题不会再出现。')
  });

  var status = el('div.hint');

  function refreshStatus() {
    var lines = [];
    var oi = jrOnlineInfo();
    if (oi) {
      lines.push(i18n('在线分区表：') + (oi.meta.label || oi.meta.edition || '') +
        '，' + oi.count + i18n(' 条') +
        (oi.meta.updated ? i18n('（数据版本 ') + oi.meta.updated + '）' : '') + '。');
    }
    if (s.journalOverrides && s.journalOverrides.length)
      lines.push(i18n('自定义期刊表：') + s.journalOverrides.length + i18n(' 条（已与内置、在线表合并）。'));
    status.textContent = lines.join(' ');
    info.textContent = i18n('内置期刊库（默认全程索引）：') + Object.keys(JIDX.byIssn).length + i18n(' 条 ISSN / ') +
      Object.keys(JIDX.byName).length + i18n(' 条刊名已建索引。匹配严格走 ISSN 优先，不做模糊包含。');
  }
  refreshStatus();

  /* ---------- 在线分区表（GitHub 仓库） ---------- */
  var onlinePane = paneJournalOnline(refreshStatus);

  /* ---------- 导入 CSV（与内置 / 在线合并，仅覆盖匹配部分） ---------- */
  var importWrap = el('div', { style: { display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' } }, [
    el('button.btn', {
      type: 'button',
      onclick: function () {
        pickFile('.csv,text/csv').then(function (f) {
          if (!f) return;
          var r = importJournalCSV(f.text);
          if (!r.ok) { toast('导入失败：' + (r.err || i18n('未知原因')), 'err', 5000); return; }
          toast('已导入 ' + r.ok + i18n(' 条期刊记录（与内置、在线表合并）'), 'ok');
          refreshStatus();
          rescoreAll();
        });
      }
    }, [icon('up', 14), el('span', { text: i18n('选择 CSV 文件') })]),
    el('button.btn.btn-ghost', {
      type: 'button',
      onclick: function () {
        downloadBlob('journal-template.csv',
          toCSV([['issn', 'name', 'if', 'quartile', 'cas'],
          ['0022-0345', 'Journal of Dental Research', '7.6', 'Q1', '1'],
          ['0300-5712', 'Journal of Dentistry', '4.8', 'Q1', '1']]), 'text/csv');
      }
    }, [icon('down', 14), el('span', { text: i18n('下载模板') })]),
    (s.journalOverrides) ? el('button.btn.btn-danger', {
      type: 'button',
      onclick: function () {
        s.journalOverrides = null;
        Settings.save();
        jrBuildIndex();
        refreshStatus();
        rescoreAll();
        status.textContent = i18n('已移除自定义期刊表，恢复为内置 + 在线表。');
      }
    }, [el('span', { text: i18n('移除自定义表') })]) : null
  ]);

  return el('div', null, [
    el('div.frow', null, [el('label', { text: i18n('当前分区表') }), info]),
    status,

    jrSectionTitle(i18n('① 在线分区表（按学科拉取）'),
      i18n('从 GitHub 仓库读取中科院 / 新锐分区表，按需只下载你要的学科，缓存在本机。同 ISSN 会覆盖内置表。')),
    onlinePane,

    jrSectionTitle(i18n('② 导入自定义期刊表（CSV）'),
      i18n('与内置、在线表「合并」而非替换：仅对 CSV 中能按 ISSN / 刊名匹配到的期刊做覆盖；匹配不到的仍沿用内置与在线表，CSV 里的新期刊也会被补录。')),
    el('div.hint', null, [
      el('span', { text: i18n('表头需包含：') }),
      el('code', { text: 'issn,name,if,quartile' }),
      el('span', { text: i18n('，可选第五列 ') }),
      el('code', { text: 'cas' }),
      el('span', { text: i18n('（中科院分区）。ISSN 写成 1234-5678 或 12345678 都行，一行一刊。') })
    ]),
    importWrap
  ]);
}

/** 三段式小标题 + 说明 */
function jrSectionTitle(title, hint) {
  return el('div', null, [
    el('hr', { style: { border: 'none', borderTop: '1px solid #e3e6ea', margin: '18px 0 12px' } }),
    el('div', { style: { fontSize: '13.5px', fontWeight: '600', marginBottom: '4px' }, text: title }),
    hint ? el('div.hint', { text: hint }) : null
  ]);
}

/* --------------------------- 在线分区表面板 ---------------------------
 * 流程：填仓库 → 读取目录（manifest.json）→ 勾大类 / 小类 → 拉取并缓存。
 * 小类可横跨多个大类文件，勾选后会自动把相关文件都取回再本地过滤。
 * -------------------------------------------------------------------- */

function paneJournalOnline(onChanged) {
  var s = Settings.get();
  var cfg = s.journalOnline || (s.journalOnline = { src: '', base: '', edition: '', groups: [], subs: [], updated: '', count: 0 });

  var state = {
    manifest: null,
    base: '',
    edition: null,
    groups: {},      // slug -> 1（整个大类）
    subs: {},        // subId -> 1
    filter: ''
  };
  (cfg.groups || []).forEach(function (g) { state.groups[g] = 1; });
  (cfg.subs || []).forEach(function (x) { state.subs[x] = 1; });

  /* --- 顶部：仓库地址 --- */
  var srcIn = el('input', {
    type: 'text',
    value: cfg.src || '',
    placeholder: JR_DEFAULT_REPO + i18n('（留空即用此默认库）')
  });
  srcIn.style.flex = '1'; srcIn.style.minWidth = '240px';

  var loadBtn = el('button.btn.btn-pri', { type: 'button' }, [icon('down', 14), el('span', { text: i18n('读取目录') })]);
  var resetBtn = el('button.btn.btn-ghost', {
    type: 'button',
    onclick: function () { srcIn.value = ''; }
  }, [el('span', { text: i18n('恢复默认库') })]);

  var srcHint = el('div.hint', {
    style: { fontSize: '12px', lineHeight: '1.7' },
    text: i18n('支持 owner/repo、owner/repo@分支、GitHub 页面链接、jsDelivr / raw 直链，或任意含 manifest.json 的静态目录。取数走 jsDelivr，失败自动回落 raw.githubusercontent。')
  });

  /* --- 中部：版本 + 工具条 + 树 --- */
  var body = el('div', { style: { display: 'none', marginTop: '12px' } });
  var edSel = el('select');
  edSel.style.minWidth = '220px';
  var edNote = el('div.hint', { style: { fontSize: '12px' } });

  var searchIn = el('input', { type: 'text', placeholder: i18n('搜索学科 / 小类（中英文均可）') });
  searchIn.style.flex = '1'; searchIn.style.minWidth = '180px';

  var summary = el('div.hint', { style: { fontSize: '12.5px', margin: '8px 0' } });
  var tree = el('div', {
    style: {
      maxHeight: '320px', overflowY: 'auto', border: '1px solid #e3e6ea',
      borderRadius: '8px', padding: '6px 10px', background: '#fbfcfd'
    }
  });

  var pullBtn = el('button.btn.btn-pri', { type: 'button' }, [icon('down', 14), el('span', { text: i18n('拉取并缓存到本地') })]);
  var clearBtn = el('button.btn.btn-danger', { type: 'button' }, [el('span', { text: i18n('清除在线缓存') })]);
  var progress = el('div.hint', { style: { fontSize: '12.5px', marginTop: '8px' } });

  var cached = jrOnlineInfo();
  if (cached) {
    progress.textContent = i18n('本机已缓存 ') + cached.count + i18n(' 条（来源 ') +
      (cached.meta.label || '?') + i18n('，数据版本 ') + (cached.meta.updated || '?') + i18n('）。');
  } else if (Store.mode && Store.mode() === 'ls') {
    progress.textContent = i18n('注意：当前浏览器不可用 IndexedDB，在线分区表最多只能缓存约 4000 条，请少选几个学科。');
  }

  function fmtKB(b) {
    if (!b) return '0 KB';
    return b < 1048576 ? (b / 1024).toFixed(0) + ' KB' : (b / 1048576).toFixed(2) + ' MB';
  }

  /* --- 勾选统计 --- */
  function selArrays() {
    return {
      edition: state.edition ? state.edition.id : '',
      groups: Object.keys(state.groups),
      subs: Object.keys(state.subs).map(Number)
    };
  }

  function refreshSummary() {
    if (!state.edition) { summary.textContent = ''; return; }
    var sel = selArrays();
    if (!sel.groups.length && !sel.subs.length) {
      summary.textContent = i18n('尚未勾选。勾一个大类＝整个学科；只勾小类＝仅该小类的期刊。');
      pullBtn.disabled = true;
      return;
    }
    pullBtn.disabled = false;
    var est = jrEstimate(state.edition, sel);
    summary.textContent = i18n('已选 ') + sel.groups.length + i18n(' 个大类 · ') + sel.subs.length +
      i18n(' 个小类 → 约 ') + est.rows + i18n(' 条期刊，需下载 ') + est.files +
      i18n(' 个文件（约 ') + fmtKB(est.bytes) + i18n('，gzip 后约四分之一）。');
  }

  /* --- 树渲染 --- */
  function matches(g, sub) {
    var q = state.filter;
    if (!q) return true;
    var hay = sub ? (sub.en + ' ' + sub.zh) : (g.label + ' ' + g.id);
    return hay.toLowerCase().indexOf(q) >= 0;
  }

  function renderTree() {
    tree.textContent = '';
    if (!state.edition) return;
    var q = state.filter;
    var any = false;

    state.edition.groups.forEach(function (g) {
      var subHits = (g.subs || []).filter(function (x) { return matches(g, x); });
      var groupHit = matches(g, null);
      if (q && !groupHit && !subHits.length) return;
      any = true;

      var subsToShow = (q && !groupHit) ? subHits : (g.subs || []);

      var gcb = el('input', { type: 'checkbox' });
      gcb.checked = !!state.groups[g.id];
      // 只勾了部分小类时给半选态，一眼能看出这个大类没整选
      var partial = !gcb.checked && (g.subs || []).some(function (x) { return state.subs[x.id]; });
      gcb.indeterminate = partial;
      gcb.addEventListener('change', function () {
        if (gcb.checked) {
          state.groups[g.id] = 1;
          // 整选大类时，本大类下的小类勾选就是冗余的，清掉避免重复拉文件
          (g.subs || []).forEach(function (x) { delete state.subs[x.id]; });
        } else {
          delete state.groups[g.id];
        }
        renderTree(); refreshSummary();
      });

      // 搜索命中时自动展开，方便直接勾
      var opened = !!(q && subHits.length);
      var subWrap = el('div', {
        style: {
          display: opened ? 'block' : 'none',
          margin: '2px 0 8px 26px', paddingLeft: '10px', borderLeft: '2px solid #e8ebef'
        }
      });

      var caret = el('button.btn.btn-ghost', {
        type: 'button',
        style: { padding: '1px 7px', fontSize: '11.5px', lineHeight: '1.5' },
        onclick: function () {
          opened = !opened;
          subWrap.style.display = opened ? 'block' : 'none';
          setCaret();
        }
      });
      function setCaret() {
        caret.textContent = (opened ? '▾ ' : '▸ ') + subsToShow.length + i18n(' 个小类');
      }
      setCaret();

      tree.appendChild(el('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 0' } }, [
        gcb,
        el('span', { style: { fontSize: '13px', fontWeight: '600' }, text: g.label }),
        el('span', { style: { color: '#8b929b', fontSize: '12px' }, text: g.n + i18n(' 刊 · ') + fmtKB(g.bytes) }),
        subsToShow.length ? caret : null
      ]));

      subsToShow.forEach(function (x) {
        var scb = el('input', { type: 'checkbox' });
        var implied = !!state.groups[g.id];
        scb.checked = implied || !!state.subs[x.id];
        scb.disabled = implied;
        scb.addEventListener('change', function () {
          if (scb.checked) state.subs[x.id] = 1; else delete state.subs[x.id];
          renderTree(); refreshSummary();
        });
        // 跨大类的小类要提醒：勾它会顺带下载别的学科文件
        var spread = Object.keys(x.f || {}).length;
        subWrap.appendChild(el('label', {
          style: { display: 'flex', alignItems: 'center', gap: '7px', padding: '2px 0', fontSize: '12.5px', cursor: implied ? 'default' : 'pointer', opacity: implied ? '0.55' : '1' }
        }, [
          scb,
          el('span', { text: x.zh || x.en }),
          el('span', { style: { color: '#9aa1a9', fontSize: '11.5px' }, text: x.en !== (x.zh || x.en) ? x.en : '' }),
          el('span', { style: { color: '#8b929b', fontSize: '11.5px' }, text: '· ' + x.n + i18n(' 刊') }),
          spread > 1 ? el('span', {
            style: { color: '#b8860b', fontSize: '11px' },
            title: i18n('该小类横跨 ') + spread + i18n(' 个大类，勾选会一并下载这些学科的文件'),
            text: i18n('跨 ') + spread + i18n(' 类')
          }) : null
        ]));
      });

      tree.appendChild(subWrap);
    });

    if (!any) tree.appendChild(el('div.hint', { text: i18n('没有匹配的学科或小类。') }));
  }

  searchIn.addEventListener('input', function () {
    state.filter = searchIn.value.trim().toLowerCase();
    renderTree();
  });

  /* --- 工具条按钮 --- */
  function selectAll() {
    state.groups = {}; state.subs = {};
    state.edition.groups.forEach(function (g) { state.groups[g.id] = 1; });
    renderTree(); refreshSummary();
  }
  function selectNone() {
    state.groups = {}; state.subs = {};
    renderTree(); refreshSummary();
  }
  function invert() {
    var next = {};
    state.edition.groups.forEach(function (g) { if (!state.groups[g.id]) next[g.id] = 1; });
    state.groups = next; state.subs = {};
    renderTree(); refreshSummary();
  }
  /* 本工作台是口腔科研用的，给一个一键预设省得在 285 个小类里翻 */
  var ORAL_RE = /DENTIST|ORAL|MAXILLOFACIAL|STOMATOL|CRANIOFACIAL|OTORHINOLARYNG/i;
  function presetOral() {
    state.groups = {}; state.subs = {};
    state.edition.groups.forEach(function (g) {
      (g.subs || []).forEach(function (x) {
        if (ORAL_RE.test(x.en) || /口腔|牙|颌面|耳鼻/.test(x.zh || '')) state.subs[x.id] = 1;
      });
    });
    renderTree(); refreshSummary();
    toast(i18n('已选中口腔相关小类 ') + Object.keys(state.subs).length + i18n(' 个'), 'ok');
  }

  var toolbar = el('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', margin: '10px 0 0' } }, [
    searchIn,
    el('button.btn.btn-ghost', { type: 'button', onclick: function () { selectAll(); } }, [el('span', { text: i18n('全选') })]),
    el('button.btn.btn-ghost', { type: 'button', onclick: function () { selectNone(); } }, [el('span', { text: i18n('全不选') })]),
    el('button.btn.btn-ghost', { type: 'button', onclick: function () { invert(); } }, [el('span', { text: i18n('反选') })]),
    el('button.btn.btn-ghost', { type: 'button', onclick: function () { presetOral(); } }, [el('span', { text: i18n('口腔医学预设') })])
  ]);

  /* --- 版本切换 --- */
  edSel.addEventListener('change', function () {
    state.edition = jrEdition(state.manifest, edSel.value);
    state.groups = {}; state.subs = {};
    edNote.textContent = state.edition.note || '';
    renderTree(); refreshSummary();
  });

  /* --- 读取目录 --- */
  loadBtn.addEventListener('click', function () {
    var input = srcIn.value.trim();
    var srcChanged = (cfg.src || '') !== input;
    loadBtn.disabled = true;
    progress.textContent = i18n('读取目录中…');
    jrFetchManifest(input).then(function (r) {
      state.manifest = r.manifest;
      state.base = r.base;
      cfg.src = input; cfg.base = r.base; Settings.save();

      edSel.textContent = '';
      r.manifest.editions.forEach(function (e) {
        edSel.appendChild(el('option', { value: e.id, text: e.label + '（' + e.total + i18n(' 刊）') }));
      });
      var want = cfg.edition && r.manifest.editions.some(function (e) { return e.id === cfg.edition; }) ? cfg.edition : r.manifest.editions[0].id;
      edSel.value = want;
      state.edition = jrEdition(r.manifest, want);
      edNote.textContent = state.edition.note || '';

      // 只有同一个库、同一个版本才恢复上次的勾选；换库或换版本一律清空，
      // 否则会拿旧库的小类 id 去新库里对号入座，勾出一堆风马牛不相及的学科
      if (srcChanged || cfg.edition !== want) { state.groups = {}; state.subs = {}; }

      body.style.display = 'block';
      renderTree(); refreshSummary();
      progress.textContent = i18n('目录已读取：') + r.manifest.editions.length + i18n(' 个版本，数据版本 ') +
        (r.manifest.updated || '?') + i18n('，来源 ') + (r.manifest.upstream || '?') + '。';
    }).catch(function (e) {
      progress.textContent = '';
      toast(i18n('读取目录失败：') + e.message, 'err', 7000);
    }).then(function () { loadBtn.disabled = false; });
  });

  /* --- 拉取 --- */
  pullBtn.addEventListener('click', function () {
    var sel = selArrays();
    if (!sel.groups.length && !sel.subs.length) { toast(i18n('请先勾选要加载的学科'), 'err'); return; }
    pullBtn.disabled = true; clearBtn.disabled = true;
    var t0 = Date.now();
    jrPullSelection(state.base, state.manifest, sel, function (done, total, slug) {
      progress.textContent = i18n('下载中 ') + done + '/' + total + '（' + slug + '）…';
    }).then(function (res) {
      progress.textContent = i18n('写入本地缓存…');
      var meta = {
        src: cfg.src || JR_DEFAULT_REPO,
        base: state.base,
        edition: state.edition.id,
        label: state.edition.label,
        updated: state.manifest.updated || '',
        groups: sel.groups,
        subs: sel.subs,
        count: res.count,
        at: Date.now()
      };
      return jrOnlineApply(res.chunks, meta).then(function (n) {
        cfg.edition = state.edition.id;
        cfg.groups = sel.groups;
        cfg.subs = sel.subs;
        cfg.updated = meta.updated;
        cfg.count = n;
        Settings.save();
        progress.textContent = i18n('已缓存 ') + n + i18n(' 条期刊，用时 ') +
          ((Date.now() - t0) / 1000).toFixed(1) + i18n(' 秒。评分已按新分区表重算。');
        toast(i18n('在线分区表已就绪：') + n + i18n(' 条'), 'ok');
        if (onChanged) onChanged();
        return rescoreAll();
      });
    }).catch(function (e) {
      progress.textContent = '';
      toast(i18n('拉取失败：') + e.message, 'err', 8000);
    }).then(function () { pullBtn.disabled = false; clearBtn.disabled = false; });
  });

  clearBtn.addEventListener('click', function () {
    jrOnlineClear().then(function () {
      cfg.groups = []; cfg.subs = []; cfg.count = 0; Settings.save();
      state.groups = {}; state.subs = {};
      if (state.edition) { renderTree(); refreshSummary(); }
      progress.textContent = i18n('已清除在线缓存，恢复为内置表 + 自定义表。');
      if (onChanged) onChanged();
      return rescoreAll();
    });
  });

  body.appendChild(el('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } }, [
    el('label', { style: { fontSize: '13px' }, text: i18n('版本：') }), edSel
  ]));
  body.appendChild(edNote);
  body.appendChild(toolbar);
  body.appendChild(summary);
  body.appendChild(tree);
  body.appendChild(el('div', { style: { display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' } }, [pullBtn, clearBtn]));

  return el('div', null, [
    el('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginTop: '8px' } }, [
      srcIn, loadBtn, resetBtn
    ]),
    srcHint,
    body,
    progress
  ]);
}

/* ------------------------------ 数据备份 ------------------------------ */

function paneData() {
  var s = Settings.get();
  var cnt = el('div.hint', { text: i18n('统计中…') });
  Store.allEverything().then(function (a) {
    cnt.textContent = i18n('当前共 ') + a.length + i18n(' 条文献记录，') + Settings.tasks().length + i18n(' 个检索任务。存储引擎：') +
      (Store.mode() === 'idb' ? i18n('IndexedDB（无 5MB 限制）') : i18n('localStorage 降级模式（每任务上限约 600 条，建议勤导出）'));
  });

  return el('div', null, [
    el('div.frow', null, [el('label', { text: i18n('当前数据量') }), cnt,
      el('div.hint', { text: i18n('上次备份：') + (s.lastBackupAt ? fmtRelative(s.lastBackupAt) : i18n('从未')) })]),
    el('div.frow', null, [
      el('label', { text: i18n('完整备份') }),
      el('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, [
        el('button.btn.btn-pri', {
          type: 'button',
          onclick: function () {
            exportBackup().then(function (n) { toast('已导出 ' + n + i18n(' 条记录'), 'ok'); });
          }
        }, [icon('down', 14), el('span', { text: i18n('导出 JSON 备份') })]),
        el('button.btn', {
          type: 'button',
          onclick: function () {
            pickFile('.json,application/json').then(function (f) {
              if (!f) return;
              toast('导入中…');
              importBackup(f.text).then(function (n) {
                toast('已恢复 ' + n + i18n(' 条记录'), 'ok', 4000);
                closeModal();
                bootReload();
              }).catch(function (e) { toast('导入失败：' + e.message, 'err', 5000); });
            });
          }
        }, [icon('up', 14), el('span', { text: i18n('导入恢复') })])
      ]),
      el('div.hint', { text: i18n('JSON 备份包含全部检索任务配置 + 全部文献记录 + 已读/收藏状态，导入不限条数。换电脑、换浏览器就靠它。') })
    ]),
    el('div.frow', null, [
      el('label', { text: i18n('导出表格') }),
      el('button.btn', {
        type: 'button',
        onclick: function () {
          Store.allEverything().then(function (a) {
            downloadBlob('pubmed-all-' + todayISO() + '.csv', articlesToCSV(a), 'text/csv');
            toast('已导出 ' + a.length + i18n(' 条'), 'ok');
          });
        }
      }, [icon('down', 14), el('span', { text: i18n('导出全部为 CSV') })]),
      el('div.hint', { text: i18n('CSV 带 UTF-8 BOM，Excel 直接双击打开中文不乱码。') })
    ]),
    el('hr', { style: { border: 'none', borderTop: '1px solid #e3e6ea', margin: '18px 0' } }),
    el('div.frow', null, [
      el('label', { text: i18n('危险操作') }),
      el('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, [
        el('button.btn.btn-danger', {
          type: 'button', onclick: function () { confirmClear('arts'); }
        }, [icon('trash', 14), el('span', { text: i18n('清空全部文献记录') })]),
        el('button.btn.btn-danger', {
          type: 'button', onclick: function () { confirmClear('all'); }
        }, [icon('trash', 14), el('span', { text: i18n('恢复出厂设置') })])
      ]),
      el('div.hint', { text: i18n('两个操作都会二次确认。清空前请先导出备份。') })
    ])
  ]);
}

/* ------------------------------ 关于 / 版权与许可 ------------------------------
 * GPLv3 §5(d) 要求交互式界面展示 Appropriate Legal Notices：
 * 版权声明、无担保声明、可依本许可再发布的说明，以及查看许可全文的方式。
 * 本面板即为该声明的承载位置。
 * ------------------------------------------------------------------------- */

function paneAbout() {
  var M = APP_META;
  var stampEl = document.getElementById('buildStamp');
  var stamp = stampEl ? stampEl.textContent : '';

  function lnk(href, txt) {
    return el('a', { href: href, target: '_blank', rel: 'noopener noreferrer', text: txt || href });
  }
  function blk(cls, titleTxt, kids) {
    return el('div.about-blk' + cls, null, [el('h4', { text: titleTxt })].concat(kids));
  }

  return el('div', null, [

    blk('', i18n('软件信息'), [
      el('p', null, [
        el('strong', { text: M.name }),
        ' \u00B7 ' + i18n('PubMed 多领域文献追踪工作台')
      ]),
      el('p.about-meta', {
        text: i18n('版本 ') + M.version + (stamp ? i18n('，构建于 ') + stamp : '')
      }),
      el('p', null, [
        i18n('作者：'), lnk(M.authorUrl, M.author), ' \u00B7 ',
        el('a', { href: 'mailto:' + M.email, text: M.email })
      ]),
      el('p', null, [i18n('源码仓库：'), lnk(M.repo)])
    ]),

    blk('', i18n('版权与许可'), [
      el('p', null, [el('strong', { text: 'Copyright (C) ' + M.year + ' ' + M.author })]),
      el('div.about-lic', {
        text: i18n('本程序是自由软件：你可以依据自由软件基金会发布的 GNU 通用公共许可证（GPL）第 3 版，或（由你选择）任何更新的版本，重新发布和/或修改本程序。\n\n本程序的发布是希望它能够有用，但不附带任何担保；甚至不包含对适销性或特定用途适用性的默示担保。详见 GNU 通用公共许可证。\n\n你应当已随本程序收到一份 GNU 通用公共许可证副本；如果没有，请访问 https://www.gnu.org/licenses/ 。')
      }),
      el('p', null, [
        i18n('许可证：'), el('strong', { text: M.license }), ' \u00B7 ',
        lnk(M.licenseUrl, i18n('查看许可证全文')), ' \u00B7 ',
        lnk(M.repo + '/blob/main/LICENSE', i18n('仓库内 LICENSE 文件'))
      ]),
      el('p.about-meta', { text: i18n('这是自由软件，欢迎在遵守上述条款的前提下再发布；衍生作品须同样以 GPL-3.0 或更新版本发布，并保留本版权声明。') })
    ]),

    blk('', i18n('数据来源与第三方声明'), [
      el('p', null, [
        i18n('文献元数据来自 '), lnk('https://www.ncbi.nlm.nih.gov/books/NBK25501/', 'NCBI PubMed E-utilities'),
        i18n('（美国国立医学图书馆 NLM），使用须遵守其 '), lnk(M.ncbiPolicy, i18n('数据使用政策')),
        i18n('。本工具与 NLM / NCBI 无隶属关系，亦未获其认可或背书。')
      ]),
      el('p', null, [
        i18n('期刊分区与影响因子数据派生自 '), lnk(M.upstreamJcr, 'hitfyd/ShowJCR'),
        i18n('（GPL-3.0），经独立仓库 '), lnk(M.dataRepo, 'journal-rank-data'),
        i18n(' 分发，与本工具许可一致。')
      ]),
      el('p', null, [
        i18n('AI 研判由你自行配置的第三方模型服务完成，其输出与计费受各服务商条款约束，与本工具作者无关。')
      ]),
      el('p.about-meta', { text: i18n('期刊名称、商标及各服务商名称归其各自所有者所有，此处仅作说明性引用。') })
    ]),

    blk('', i18n('隐私'), [
      el('p', { text: i18n('全部设置、检索任务与文献记录仅保存在本机浏览器（IndexedDB，失败时降级 localStorage），不上传任何服务器，作者无法访问。') }),
      el('p', { text: i18n('启用 AI 研判时，仅「领域主题 + 标题 + 摘要」会发送至你配置的服务商；API Key 仅存本机，不随备份文件之外的任何渠道外传。') })
    ]),

    blk('.about-warn', i18n('免责声明'), [
      el('p', { text: i18n('本工具仅供科研与信息检索参考，不构成医疗、临床、诊断或学术建议，不得作为临床决策依据。') }),
      el('p', { text: i18n('相关性评分、期刊分区与影响因子、AI 生成的总结均可能不准确或已过时，请以原始文献及官方 JCR / 中科院分区数据为准。') }),
      el('p', { text: i18n('在适用法律允许的最大范围内，作者不对使用本工具造成的任何直接或间接损失承担责任。') })
    ])

  ]);
}

function confirmClear(what) {
  var isAll = what === 'all';
  var body = el('div', null, [
    el('p', { style: { margin: '0 0 10px', fontWeight: '600' }, text: isAll ? i18n('恢复出厂设置？') : i18n('清空全部文献记录？') }),
    el('p', { style: { margin: '0 0 12px', fontSize: '13.5px', color: '#5a6068' },
      text: isAll ? i18n('会删除所有检索任务配置、所有文献记录、NCBI 与 AI 设置，回到初装状态。') : i18n('会删除所有已抓取的文献记录（含已读/收藏标记），检索任务配置保留。') }),
    el('p', { style: { margin: '0', fontSize: '13px', color: '#d0342c' }, text: i18n('此操作不可撤销。') })
  ]);
  modal(i18n('二次确认'), body, [
    el('button.btn', {
      type: 'button',
      onclick: function () { exportBackup().then(function () { toast('已先导出备份', 'ok'); }); }
    }, [icon('down', 14), el('span', { text: i18n('先导出备份') })]),
    el('div.spacer'),
    el('button.btn', { type: 'button', onclick: function () { openSettings('data'); } }, [el('span', { text: i18n('取消') })]),
    el('button.btn.btn-danger', {
      type: 'button',
      onclick: function () {
        Store.clearAll().then(function () {
          if (isAll) {
            Settings.reset();
            try { localStorage.removeItem(LS_SETTINGS); } catch (e) { }
          }
          closeModal();
          toast(isAll ? i18n('已恢复出厂设置') : i18n('已清空文献记录'), 'ok');
          bootReload();
        });
      }
    }, [el('span', { text: i18n('确认清除') })])
  ], { sticky: true });
}
