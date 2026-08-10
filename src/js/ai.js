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
 * AI 相关性研判（可选，不填 key 就完全不启用）
 * 兼容 OpenAI Chat Completions 协议（OpenAI / DeepSeek / 通义 / 硅基流动 /
 * 本地 Ollama+OpenAI 兼容层 都能用，只改 endpoint + model）；
 * 另内置四个 HKU 网关：Azure OpenAI 与 Bedrock Claude 各分「学生 / 教工(staff)」
 * 两套（见 AI.presets 里的 kind 分支，请求/鉴权/响应解析各自不同；staff 与
 * student 的差异只在网关根地址，student 多一段 /student/）。
 * 只发送 标题 + 摘要 + 领域主题，不发送任何本地隐私数据。
 * ========================================================================== */

var AI = {

  // 全局限速时间戳：某次 429 后设为「恢复时间」，同批并发请求一起推迟到这里之后再发
  _rateUntil: 0,

  cfg: function () { return Settings.get().ai || {}; },

  available: function () {
    var c = AI.cfg();
    if (!(c.enabled && c.apiKey && c.model)) return false;
    var pre = AI.presets[c.provider];
    // HKU 网关允许不填完整地址，用预设 base 兜底
    return !!(c.endpoint || (pre && pre.base));
  },

  // 每个预设的 kind 决定「请求地址拼法 / 鉴权头 / 请求体 / 响应解析」：
  //   openai     → OpenAI Chat Completions 兼容（Authorization: Bearer，响应 choices[].message.content）
  //   hku-openai → HKU Azure OpenAI 网关（部署名嵌在路径里，api-key 头，响应同 OpenAI）
  //   hku-claude → HKU AWS Bedrock Claude 网关（Converse 协议，api-key 头，响应 output.message.content[].text）
  // HKU 网关都走 api.hku.hk，鉴权统一用 `api-key` 请求头（不是 Bearer）。
  // student（学生）与 staff（教工）各一对 OpenAI + Claude，差异只在网关根地址（staff 无 /student 段）。
  presets: {
    openai:      { kind: 'openai', endpoint: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini' },
    deepseek:    { kind: 'openai', endpoint: 'https://api.deepseek.com/chat/completions', model: 'deepseek-v4-flash',
                   models: ['deepseek-v4-flash', 'deepseek-v4-pro'] },
    siliconflow: { kind: 'openai', endpoint: 'https://api.siliconflow.cn/v1/chat/completions', model: 'Qwen/Qwen2.5-7B-Instruct' },
    dashscope:   { kind: 'openai', endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', model: 'qwen-plus' },
    ollama:      { kind: 'openai', endpoint: 'http://localhost:11434/v1/chat/completions', model: 'qwen2.5:7b' },
    hkuOpenai:   { kind: 'hku-openai', base: 'https://api.hku.hk/openai/student', model: 'gpt-4.1-nano',
                   models: ['gpt-4.1-nano','gpt-4.1-mini','gpt-4.1','o4-mini','gpt-5-nano','gpt-5-mini','gpt-5-chat','gpt-5.1','gpt-5.4','gpt-5.5'] },
    hkuClaude:   { kind: 'hku-claude', base: 'https://api.hku.hk/claude/student', model: 'claude-haiku-4.5',
                   models: ['claude-haiku-4.5','claude-sonnet-4.6','claude-sonnet-5','claude-opus-4.6'] },
    hkuOpenaiStaff: { kind: 'hku-openai', base: 'https://api.hku.hk/openai', model: 'gpt-4.1-nano',
                   models: ['gpt-4.1-nano','gpt-4.1-mini','gpt-4.1','o4-mini','gpt-5-nano','gpt-5-mini','gpt-5-chat','gpt-5.1','gpt-5.4','gpt-5.5'] },
    hkuClaudeStaff: { kind: 'hku-claude', base: 'https://api.hku.hk/claude', model: 'claude-haiku-4.5',
                   models: ['claude-haiku-4.5','claude-sonnet-4.6','claude-sonnet-5','claude-opus-4.6'] },
    custom:      { kind: 'openai', endpoint: '', model: '' }
  },

  buildPrompt: function (art, task) {
    var abs = (art.abstract || '').slice(0, 3000);
    var lines = [
      '你是文献筛选助手。下面给出一位研究者的研究方向，以及一篇 PubMed 文献。',
      '',
      '【研究方向】',
      task.topic || task.name,
      '',
      '【文献】',
      '标题：' + (art.titleText || stripTags(art.title)),
      '期刊：' + (art.journal || art.journalISO || '未知'),
      '类型：' + ((art.pubTypes || []).join(', ') || '未标注'),
      '摘要：' + (abs || '(无摘要)'),
      '',
      '请只输出一个 JSON 对象，不要任何解释文字、不要代码块围栏：',
      '{"relevance": 0-100 的整数, "verdict": "必读|值得看|可略过", "tldr": "用一句中文概括这篇文章做了什么、结论是什么，不超过60字", "why": "用一句中文说明它与该研究方向的关系，不超过40字"}'
    ];
    return lines.join('\n');
  },

  // 通用 POST：把「系统提示 + 用户文本」发给已配置的模型，返回 { __done, text }
  // 兼容 openai / hku-openai / hku-claude 三种 kind；统一 429/5xx 退避重试
  _post: function (systemHint, userText, tries, maxTokens) {
    tries = tries || 0;
    maxTokens = maxTokens || 600;
    var c = AI.cfg();
    var pre = AI.presets[c.provider];
    var kind = (pre && pre.kind) || 'openai';

    // 全局限速：若此前被网关限流，整批请求一起推迟到恢复时间之后再发
    if (AI._rateUntil && Date.now() < AI._rateUntil) {
      var w0 = AI._rateUntil - Date.now();
      if (typeof AIJob !== 'undefined') AIJob.waiting = true;
      return sleep(w0).then(function () { return AI._post(systemHint, userText, tries, maxTokens); });
    }

    var url, headers, body;
    if (kind === 'hku-claude') {
      // HKU AWS Bedrock Claude 网关
      // 地址形如 https://api.hku.hk/claude/student/model/{模型}/converse（路径含 /student/）
      // 鉴权用 api-key 请求头；请求体是 Bedrock Converse 协议（content 为 [{type,text}] 数组）
      url = (c.endpoint || pre.base) + '/model/' + encodeURIComponent(c.model) + '/converse';
      headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache', 'api-key': c.apiKey };
      // 注意：Converse 的 messages 只接受 user/assistant 角色，系统提示要并到 user 文本里
      body = {
        messages: [{ role: 'user', content: [{ type: 'text', text: systemHint + '\n\n' + userText }] }]
      };
    } else if (kind === 'hku-openai') {
      // HKU Azure OpenAI 学生网关
      // 地址形如 https://api.hku.hk/openai/student/deployments/{部署}/chat/completions?api-version=2025-04-01-preview
      url = (c.endpoint || pre.base) + '/deployments/' + encodeURIComponent(c.model) +
            '/chat/completions?api-version=2025-04-01-preview';
      headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache', 'api-key': c.apiKey };
      // 部署名已在路径里，body 不再带 model 字段
      body = {
        messages: [
          { role: 'system', content: systemHint },
          { role: 'user', content: userText }
        ]
      };
    } else {
      url = c.endpoint;
      headers = { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + c.apiKey };
      body = {
        model: c.model, temperature: 0.2, max_tokens: maxTokens,
        messages: [
          { role: 'system', content: systemHint },
          { role: 'user', content: userText }
        ]
      };
    }

    var maxRetries = 8;
    var rateWait = (parseInt(c.rateLimitWait, 10) || 60) * 1000; // 429 后等待毫秒数

    return fetch(url, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(body)
    }).then(function (r) {
      if (r.status === 429 || r.status >= 500) {
        if (tries < maxRetries) {
          // 429 = 触发网关限额，按设置的等待窗口退避；5xx = 服务抖动，指数退避
          var waitMs = (r.status === 429)
            ? rateWait
            : (Math.pow(2, tries) * 1200 + Math.random() * 500);
          // 抬高全局恢复时间戳，让同批其它并发请求一起等（避免雪崩）
          var until = Date.now() + waitMs;
          if (until > (AI._rateUntil || 0)) AI._rateUntil = until;
          if (typeof AIJob !== 'undefined') {
            AIJob.waiting = true;
            if (typeof updateAiJobBar === 'function') updateAiJobBar();
          }
          return sleep(waitMs).then(function () { return AI._post(systemHint, userText, tries + 1, maxTokens); });
        }
      }
      if (!r.ok) return r.text().then(function (t) {
        throw new Error('AI HTTP ' + r.status + ' ' + t.slice(0, 160));
      });
      return r.json();
    }).then(function (j) {
      if (j && j.__done) return j;
      var txt;
      if (kind === 'hku-claude') {
        txt = j && j.output && j.output.message && j.output.message.content &&
              j.output.message.content[0] && j.output.message.content[0].text;
      } else {
        txt = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      }
      if (typeof AIJob !== 'undefined') AIJob.waiting = false;
      return { __done: true, text: txt };
    });
  },

  callOne: function (art, task, tries) {
    if (!AI.available()) return Promise.reject(new Error('AI 未配置'));
    return AI._post('你是严谨的医学文献筛选助手，只输出 JSON。', AI.buildPrompt(art, task), tries, 300)
      .then(function (j) {
        var parsed = AI.parseJson(j.text);
        if (!parsed) throw new Error('AI 返回无法解析为 JSON');
        return {
          __done: true,
          score: clamp(parseInt(parsed.relevance, 10) || 0, 0, 100),
          verdict: String(parsed.verdict || '').slice(0, 12),
          tldr: String(parsed.tldr || '').slice(0, 200),
          why: String(parsed.why || '').slice(0, 160),
          at: Date.now(),
          model: AI.cfg().model
        };
      });
  },

  // 把一篇文献的「一句话 + 摘要全文」一起译成中文，一次请求同时返回两者
  // 返回 { tldrCn, abstractCn }
  translateArticle: function (a, tries) {
    if (!AI.available()) return Promise.reject(new Error('AI 未配置'));
    tries = tries || 0;
    var tldr = a.tldr || '';
    var abs = (a.abstract || '').slice(0, 10000);
    if (!/[a-zA-Z]{4}/.test(tldr) && !/[a-zA-Z]{4}/.test(abs)) return Promise.reject(new Error('无英文可翻译'));
    var sysHint = '你是专业的医学文献翻译助手。把用户提供的英文翻译成中文，保留医学专业术语。只输出一个 JSON 对象，不要任何解释、不要代码块、不要用引号或反引号包裹。JSON 结构为：{"tldr":"一句话的中文译文","abstract":"整段摘要的中文译文"}。若某一项原文为空，则对应译文也返回空字符串。';
    var userText = '【一句话（英文）】\n' + (tldr || '(无)') + '\n\n【摘要全文（英文）】\n' + (abs || '(无摘要)');
    return AI._post(sysHint, userText, tries, 8000).then(function (j) {
      var parsed = AI.parseJson(j.text);
      if (!parsed) throw new Error('AI 返回无法解析为 JSON');
      return {
        tldrCn: String(parsed.tldr || '').trim(),
        abstractCn: String(parsed.abstract || '').trim()
      };
    });
  },

  // 根据领域名 + 主题描述，让 AI 设计 PubMed 检索式
  designQuery: function (domain, topic, tries) {
    if (!AI.available()) return Promise.reject(new Error('AI 未配置'));
    tries = tries || 0;
    var sysHint = '你是 PubMed（Entrez E-utilities）检索式构建专家。根据研究者给出的领域名称和主题描述，构建一条高质量、可直接用于 esearch 的 PubMed 检索式。要求：结合 MeSH 主题词（可加 [MeSH Terms] 或 [MeSH Major Topic]）与自由词；合理使用 AND / OR / NOT 与括号分组；必要时用字段标签如 [Title/Abstract]；不要写任何日期限定（日期由系统另行控制）。只输出检索式本身，不要解释、不要代码块围栏、不要用引号或反引号包裹。';
    var userText = '【领域名称】\n' + (domain || '') + '\n\n【主题描述】\n' + (topic || '') + '\n\n请输出 PubMed 检索式：';
    return AI._post(sysHint, userText, tries, 400).then(function (j) {
      var t = (j.text || '').trim();
      t = t.replace(/^```(?:text|pubmed|bibtex|sql)?\s*/i, '').replace(/\s*```$/i, '');
      t = t.replace(/^["'\u0060\u2018\u2019\u201c\u201d]+|["'\u0060\u2018\u2019\u201c\u201d]+$/g, '').trim();
      return t;
    });
  },

  // 根据领域名 + 主题描述 + 检索式，让 AI 设计相关性判定词表（4 类）
  designKeywords: function (domain, topic, query, tries) {
    if (!AI.available()) return Promise.reject(new Error('AI 未配置'));
    tries = tries || 0;
    var sysHint = '你是医学文献筛选专家。根据研究者给出的领域名称、主题描述、以及 PubMed 检索式，提炼用于判定文献相关性的关键词。只输出一个 JSON 对象，不要任何解释或代码块围栏：{"anatomy":[解剖/部位类英文关键词或短语],"modality":[技术/模态类英文关键词或短语],"disease":[疾病/问题类英文关键词或短语],"tech":[方法/算法类英文关键词或短语]}。每类 4–12 个具体的英文医学术语，便于在标题/摘要中做词边界匹配。';
    var userText = '【领域名称】\n' + (domain || '') +
      '\n\n【主题描述】\n' + (topic || '') +
      '\n\n【PubMed 检索式】\n' + (query || '') +
      '\n\n请输出关键词 JSON：';
    return AI._post(sysHint, userText, tries, 600).then(function (j) {
      var parsed = AI.parseJson(j.text);
      if (!parsed) throw new Error('AI 返回无法解析为 JSON');
      var out = {};
      ['anatomy', 'modality', 'disease', 'tech'].forEach(function (k) {
        var v = parsed[k];
        if (Array.isArray(v)) out[k] = v.map(function (x) { return String(x).trim(); }).filter(Boolean);
        else out[k] = [];
      });
      return out;
    });
  },

  parseJson: function (txt) {
    if (!txt) return null;
    var s = String(txt).trim();
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    var i = s.indexOf('{'), j = s.lastIndexOf('}');
    if (i >= 0 && j > i) s = s.slice(i, j + 1);
    try { return JSON.parse(s); } catch (e) { }
    // 容错：去掉尾逗号再试
    try { return JSON.parse(s.replace(/,\s*([}\]])/g, '$1')); } catch (e2) { }
    return null;
  },

  /**
   * 批量跑，带并发控制
   * @param {array} arts 待评估（建议先按规则分排序取前 N）
   * @param {object} task
   * @param {object} cb {onOne(art,res), onProgress(done,total), onError(art,err)}
   */
  run: function (arts, task, cb) {
    cb = cb || {};
    var c = AI.cfg();
    if (!AI.available()) return Promise.resolve({ done: 0, failed: 0 });
    var list = arts.slice(0, c.maxPerRun || 60);
    var total = list.length;
    if (!total) return Promise.resolve({ done: 0, failed: 0 });

    var idx = 0, done = 0, failed = 0;
    var conc = clamp(parseInt(c.concurrency, 10) || 3, 1, 30);

    function worker() {
      if (idx >= list.length) return Promise.resolve();
      var a = list[idx++];
      return AI.callOne(a, task).then(function (res) {
        a.ai = res;
        applyAiToScore(a);
        if (cb.onOne) cb.onOne(a, res);
      }).catch(function (e) {
        failed++;
        if (cb.onError) cb.onError(a, e);
      }).then(function () {
        done++;
        if (cb.onProgress) cb.onProgress(done, total);
        return worker();
      });
    }

    var pool = [];
    for (var w = 0; w < conc; w++) pool.push(worker());
    return Promise.all(pool).then(function () {
      return { done: done - failed, failed: failed };
    });
  }
};

/** 把 AI 分与规则分混合（默认各占一半），并重算等级 */
function applyAiToScore(a) {
  if (!a.ai || typeof a.ai.score !== 'number' || !a.score) return;
  var b = Settings.get().ai.blend;
  if (typeof b !== 'number') b = 0.5;
  b = clamp(b, 0, 1);
  if (a.score.ruleTotal === undefined) a.score.ruleTotal = a.score.total;
  a.score.total = Math.round(a.score.ruleTotal * (1 - b) + a.ai.score * b);
  if (a.ai.tldr) a.tldr = a.ai.tldr;
  var W = Settings.task(a.taskId);
  var th = (W && W.weights && W.weights.highThreshold) || 75;
  if (a.score.total >= th && a.score.flags.indexOf('veto') === -1) a.score.level = 'high';
  else if (a.score.total >= 55) a.score.level = 'mid';
  else a.score.level = 'low';
  if (a.ai.why) {
    a.score.reasons = a.score.reasons.filter(function (r) { return r.indexOf('AI：') !== 0; });
    a.score.reasons.unshift('AI：' + a.ai.why + '（AI 给分 ' + a.ai.score + '）');
  }
}
