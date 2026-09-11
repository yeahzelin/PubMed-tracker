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
 * 存储层
 *  - 设置 / 检索任务：localStorage（体积小，需同步读取）
 *  - 文献记录：IndexedDB（无 5MB 限制）；若 IndexedDB 不可用（部分浏览器在
 *    file:// 下禁用），自动降级到 localStorage 分片存储，并给出容量警告。
 * ========================================================================== */

var LS_SETTINGS = 'wb_pmwb_settings_v1';
var LS_ART_PREFIX = 'wb_pmwb_arts_';
var LS_MODE = 'wb_pmwb_storagemode';

var DB_NAME = 'pmwb';
var DB_VER = 2;
var DB_STORE = 'articles';
var DB_JR = 'jrdata';        // 在线分区表缓存（manifest 选择 + 各大类分片）
var LS_JR_PREFIX = 'wb_pmwb_jr_';   // 降级模式下的分区表键前缀

var _db = null;
var _dbFailed = false;
var STORAGE_MODE = 'idb'; // 'idb' | 'ls'

/* ------------------------------ 默认设置 ------------------------------ */

function defaultWeights() {
  return {
    domain: 30,      // 领域契合
    topic: 30,       // 主题/临床价值
    journal: 25,     // 期刊质量
    method: 15,      // 方法学
    highThreshold: 75,   // 高相关阈值（百分制）
    minDomainHits: 2     // 高相关所需的最少领域命中数
  };
}

function newTask(name) {
  return {
    id: uid('t'),
    name: name || i18n('新检索'),
    topic: '',                 // 领域主题描述，作为相关性判定线索 / AI 提示词
    query: '',                 // PubMed 检索式
    enabled: true,
    scoring: true,             // 相关性判定开关：true=检索后评分/分级/看板；false=仅按时间罗列
    color: '#2563eb',
    kw: {
      anatomy: [],             // 解剖/部位
      modality: [],            // 技术/模态
      disease: [],             // 疾病
      tech: []                 // 方法/算法
    },
    exclude: [],               // 排除词（命中即降权）
    vetoJournal: [],           // 期刊名含这些词直接否决（如 vet / veterinary）
    weights: defaultWeights(),
    lastRun: null,
    lastFrom: null,
    lastTo: null,
    createdAt: Date.now()
  };
}

function defaultSettings() {
  return {
    version: 1,
    tasks: [],
    activeTaskId: null,
    lang: 'zh',                 // 'zh' | 'en'
    dateFrom: toISO(daysAgo(1)),
    dateTo: todayISO(),
    quickRange: '1',
    dateType: 'edat',            // edat=收录日期, pdat=出版日期
    ncbi: { apiKey: '', email: '', tool: 'pubmed-workbench' },
    ai: {
      enabled: false,
      provider: 'openai',
      endpoint: 'https://api.openai.com/v1/chat/completions',
      apiKey: '',
      model: 'gpt-4o-mini',
      concurrency: 3,
      maxPerRun: 60,
      doTldr: true,
      doRelevance: true,
      translateTldr: false,     // 更新时自动把英文「一句话」译成中文（需已配置 AI）
      judgeThreshold: 30,       // 单次 AI 研判超过此篇数弹出二次确认
      rateLimitWait: 60         // HKU 网关 429 后等待的秒数（限额恢复窗口）
    },
    ui: {
      sortBy: 'score',           // score | date | journal
      hideLow: false,
      pageSize: 50,
      backupNagAt: 0,
      todayCollapsed: false      // 「今天要处理」区块是否折叠
    },
    journalOverrides: null,      // 用户导入的期刊表（覆盖内置）
    activeDomains: null,         // 加载哪些领域的期刊：null = 全部；数组 = 仅列出的领域
    journalOnlineUrl: '',        // 旧版：单文件 JSON 地址（保留字段以兼容旧备份）
    journalOnline: {             // 在线分区表（GitHub 仓库 + 按学科按需拉取）
      src: '',                   // 用户填的仓库地址/直链，空则用默认仓库
      base: '',                  // 上次成功读取时命中的基址（带尾斜杠）
      edition: '',               // 选中的版本，如 cas2025 / xr2026
      groups: [],                // 整个勾选的大类 slug
      subs: [],                  // 勾选的小类数字 id
      updated: '',               // 数据版本日期
      count: 0                   // 已缓存条数
    },
    lastBackupAt: 0
  };
}

/* ------------------------------ 设置读写 ------------------------------ */

var Settings = {
  data: null,

  load: function () {
    var raw = null;
    try { raw = localStorage.getItem(LS_SETTINGS); } catch (e) { }
    var d = defaultSettings();
    if (raw) {
      try {
        var p = JSON.parse(raw);
        d = mergeDeep(d, p);
      } catch (e) {
        console.warn(i18n('设置解析失败，已重置'), e);
      }
    }
    if (!d.tasks || !d.tasks.length) d.tasks = seedTasks();
    // 补齐旧版本缺字段
    for (var i = 0; i < d.tasks.length; i++) {
      var t = d.tasks[i];
      if (!t.kw) t.kw = { anatomy: [], modality: [], disease: [], tech: [] };
      if (!t.weights) t.weights = defaultWeights();
      if (!t.exclude) t.exclude = [];
      if (!t.vetoJournal) t.vetoJournal = [];
      if (t.scoring === undefined || t.scoring === null) t.scoring = true; // 旧任务默认开启
      if (!t.id) t.id = uid('t');
    }
    if (!d.activeTaskId || !d.tasks.some(function (x) { return x.id === d.activeTaskId; })) {
      var first = d.tasks.filter(function (x) { return x.enabled; })[0] || d.tasks[0];
      d.activeTaskId = first ? first.id : null;
    }
    // 内置期刊库现作为默认库全程索引，不再由用户勾选领域筛选（领域面板已隐藏）
    if (d.activeDomains) d.activeDomains = null;
    Settings.data = d;
    return d;
  },

  save: function () {
    try {
      localStorage.setItem(LS_SETTINGS, JSON.stringify(Settings.data));
      return true;
    } catch (e) {
      toast('设置保存失败：本地存储可能已满', 'err', 5000);
      console.error(e);
      return false;
    }
  },

  get: function () { return Settings.data || Settings.load(); },

  tasks: function () { return Settings.get().tasks; },

  enabledTasks: function () {
    return Settings.get().tasks.filter(function (t) { return t.enabled; });
  },

  task: function (id) {
    var ts = Settings.get().tasks;
    for (var i = 0; i < ts.length; i++) if (ts[i].id === id) return ts[i];
    return null;
  },

  addTask: function (t) {
    Settings.get().tasks.push(t);
    Settings.save();
    return t;
  },

  removeTask: function (id) {
    var d = Settings.get();
    d.tasks = d.tasks.filter(function (t) { return t.id !== id; });
    if (d.activeTaskId === id) {
      var f = d.tasks.filter(function (x) { return x.enabled; })[0] || d.tasks[0];
      d.activeTaskId = f ? f.id : null;
    }
    Settings.save();
    return Store.dropTask(id);
  },

  reset: function () {
    try { localStorage.removeItem(LS_SETTINGS); } catch (e) { }
    Settings.data = null;
    return Settings.load();
  }
};

function mergeDeep(base, patch) {
  if (patch === null || patch === undefined) return base;
  if (Array.isArray(patch)) return patch;
  if (typeof patch !== 'object') return patch;
  var out = {};
  var k;
  for (k in base) if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
  for (k in patch) {
    if (!Object.prototype.hasOwnProperty.call(patch, k)) continue;
    if (out[k] && typeof out[k] === 'object' && !Array.isArray(out[k]) &&
      patch[k] && typeof patch[k] === 'object' && !Array.isArray(patch[k])) {
      out[k] = mergeDeep(out[k], patch[k]);
    } else {
      out[k] = patch[k];
    }
  }
  return out;
}

/* ------------------------------ IndexedDB ------------------------------ */

function idbOpen() {
  if (_db) return Promise.resolve(_db);
  if (_dbFailed) return Promise.reject(new Error('idb unavailable'));
  return new Promise(function (resolve, reject) {
    var req;
    try {
      if (!window.indexedDB) throw new Error('no indexedDB');
      req = indexedDB.open(DB_NAME, DB_VER);
    } catch (e) {
      _dbFailed = true; reject(e); return;
    }
    var settled = false;
    var timer = setTimeout(function () {
      if (!settled) { settled = true; _dbFailed = true; reject(new Error('idb timeout')); }
    }, 4000);

    req.onupgradeneeded = function (ev) {
      var db = ev.target.result;
      var st;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        st = db.createObjectStore(DB_STORE, { keyPath: 'key' });
      } else {
        st = req.transaction.objectStore(DB_STORE);
      }
      if (!st.indexNames.contains('taskId')) st.createIndex('taskId', 'taskId', { unique: false });
      if (!st.indexNames.contains('byTaskDate')) st.createIndex('byTaskDate', ['taskId', 'edat'], { unique: false });
      if (!st.indexNames.contains('pmid')) st.createIndex('pmid', 'pmid', { unique: false });
      // v2：在线分区表。数据量可达两万余条，localStorage 放不下，单独开一个仓
      if (!db.objectStoreNames.contains(DB_JR)) {
        db.createObjectStore(DB_JR, { keyPath: 'key' });
      }
    };
    req.onsuccess = function () {
      if (settled) return;
      settled = true; clearTimeout(timer);
      _db = req.result;
      _db.onversionchange = function () { try { _db.close(); } catch (e) { } _db = null; };
      resolve(_db);
    };
    req.onerror = function () {
      if (settled) return;
      settled = true; clearTimeout(timer);
      _dbFailed = true;
      reject(req.error || new Error('idb open error'));
    };
    req.onblocked = function () { console.warn('idb blocked'); };
  });
}

function idbTx(mode) {
  return idbOpen().then(function (db) {
    return db.transaction(DB_STORE, mode).objectStore(DB_STORE);
  });
}

function reqP(r) {
  return new Promise(function (res, rej) {
    r.onsuccess = function () { res(r.result); };
    r.onerror = function () { rej(r.error); };
  });
}

/* ---------------------- 在线分区表缓存（独立于文献库） ----------------------
 * 结构：
 *   { key:'meta',  … }                     选择状态 / 来源 / 统计
 *   { key:'rows:<edition>:<group>', rows }  单个大类的行（已按选择过滤）
 * 分片存放的理由：勾选变化时只需增删受影响的大类，不必整表重写。
 * IndexedDB 不可用时降级到 localStorage，并对条数设硬上限——两万条 JSON
 * 约 2 MB，塞进 5 MB 配额里会把文献库挤爆。
 * ------------------------------------------------------------------------ */

var JR_LS_CAP = 4000;

function jrIdbTx(mode) {
  return idbOpen().then(function (db) {
    if (!db.objectStoreNames.contains(DB_JR)) throw new Error('jrdata store missing');
    return db.transaction(DB_JR, mode).objectStore(DB_JR);
  });
}

function jrLsKeys() {
  var out = [];
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf(LS_JR_PREFIX) === 0) out.push(k);
    }
  } catch (e) { }
  return out;
}

var JRStore = {

  /** 是否走 IndexedDB（降级模式下容量受限，UI 需要据此提示） */
  durable: function () { return STORAGE_MODE === 'idb'; },

  capacity: function () { return STORAGE_MODE === 'idb' ? Infinity : JR_LS_CAP; },

  getMeta: function () {
    if (STORAGE_MODE === 'ls') {
      try {
        var s = localStorage.getItem(LS_JR_PREFIX + 'meta');
        return Promise.resolve(s ? JSON.parse(s) : null);
      } catch (e) { return Promise.resolve(null); }
    }
    return jrIdbTx('readonly').then(function (st) { return reqP(st.get('meta')); })
      .then(function (r) { return r ? r.value : null; })
      .catch(function () { return null; });
  },

  setMeta: function (meta) {
    if (STORAGE_MODE === 'ls') {
      try { localStorage.setItem(LS_JR_PREFIX + 'meta', JSON.stringify(meta)); } catch (e) { }
      return Promise.resolve(true);
    }
    return jrIdbTx('readwrite').then(function (st) {
      return reqP(st.put({ key: 'meta', value: meta }));
    }).then(function () { return true; });
  },

  /** 整体替换所有分片。chunks = [{id:'cas2025:medicine', rows:[…]}, …] */
  replaceChunks: function (chunks) {
    if (STORAGE_MODE === 'ls') {
      var total = 0;
      chunks.forEach(function (c) { total += c.rows.length; });
      jrLsKeys().forEach(function (k) {
        if (k !== LS_JR_PREFIX + 'meta') { try { localStorage.removeItem(k); } catch (e) { } }
      });
      if (total > JR_LS_CAP) {
        return Promise.reject(new Error(
          i18n('当前浏览器不可用 IndexedDB，在线分区表最多缓存 ') + JR_LS_CAP +
          i18n(' 条，本次选择了 ') + total + i18n(' 条。请少选一些学科，或改用本地服务器打开。')));
      }
      try {
        chunks.forEach(function (c) {
          localStorage.setItem(LS_JR_PREFIX + 'rows:' + c.id, JSON.stringify(c.rows));
        });
      } catch (e) {
        return Promise.reject(new Error(i18n('本地存储写入失败（容量不足）')));
      }
      return Promise.resolve(total);
    }
    return idbOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(DB_JR, 'readwrite');
        var st = tx.objectStore(DB_JR);
        var cur = st.openCursor();
        cur.onsuccess = function (ev) {
          var c = ev.target.result;
          if (!c) return;
          if (String(c.key).indexOf('rows:') === 0) c.delete();
          c.continue();
        };
        var n = 0;
        chunks.forEach(function (c) {
          st.put({ key: 'rows:' + c.id, rows: c.rows });
          n += c.rows.length;
        });
        tx.oncomplete = function () { res(n); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  },

  /** 读回全部行（顺序无关，调用方自行索引） */
  allRows: function () {
    if (STORAGE_MODE === 'ls') {
      var out = [];
      jrLsKeys().forEach(function (k) {
        if (k === LS_JR_PREFIX + 'meta') return;
        try {
          var a = JSON.parse(localStorage.getItem(k));
          if (a && a.length) out = out.concat(a);
        } catch (e) { }
      });
      return Promise.resolve(out);
    }
    return jrIdbTx('readonly').then(function (st) { return reqP(st.getAll()); })
      .then(function (recs) {
        var out = [];
        (recs || []).forEach(function (r) {
          if (String(r.key).indexOf('rows:') === 0 && r.rows) out = out.concat(r.rows);
        });
        return out;
      })
      .catch(function () { return []; });
  },

  clear: function () {
    if (STORAGE_MODE === 'ls') {
      jrLsKeys().forEach(function (k) { try { localStorage.removeItem(k); } catch (e) { } });
      return Promise.resolve(true);
    }
    return jrIdbTx('readwrite').then(function (st) { return reqP(st.clear()); })
      .then(function () { return true; })
      .catch(function () { return false; });
  }
};

/* ------------------------- localStorage 降级实现 ------------------------- */

var LS_CAP = 600; // 每任务最多保留条数（降级模式）

function lsKey(taskId) { return LS_ART_PREFIX + taskId; }

function lsRead(taskId) {
  try {
    var s = localStorage.getItem(lsKey(taskId));
    return s ? JSON.parse(s) : [];
  } catch (e) { return []; }
}

function lsWrite(taskId, arr) {
  if (arr.length > LS_CAP) {
    arr = arr.slice().sort(function (a, b) {
      return String(b.edat || '').localeCompare(String(a.edat || ''));
    }).slice(0, LS_CAP);
  }
  try {
    localStorage.setItem(lsKey(taskId), JSON.stringify(arr));
    return true;
  } catch (e) {
    toast('本地存储已满，旧记录被裁剪。建议尽快导出备份。', 'err', 6000);
    try {
      localStorage.setItem(lsKey(taskId), JSON.stringify(arr.slice(0, Math.floor(arr.length / 2))));
    } catch (e2) { }
    return false;
  }
}

/* ------------------------------ 统一接口 ------------------------------ */

var Store = {

  init: function () {
    return idbOpen().then(function () {
      STORAGE_MODE = 'idb';
      try { localStorage.setItem(LS_MODE, 'idb'); } catch (e) { }
      return 'idb';
    }).catch(function (e) {
      STORAGE_MODE = 'ls';
      console.warn(i18n('IndexedDB 不可用，降级到 localStorage：'), e && e.message);
      try { localStorage.setItem(LS_MODE, 'ls'); } catch (e2) { }
      return 'ls';
    });
  },

  mode: function () { return STORAGE_MODE; },

  /** 批量写入 / 更新（同 key 覆盖，但保留 starred / read / 已有 AI 结果） */
  putMany: function (arts) {
    if (!arts || !arts.length) return Promise.resolve(0);
    if (STORAGE_MODE === 'ls') {
      var byTask = {};
      arts.forEach(function (a) { (byTask[a.taskId] = byTask[a.taskId] || []).push(a); });
      Object.keys(byTask).forEach(function (tid) {
        var cur = lsRead(tid);
        var idx = {};
        cur.forEach(function (a, i) { idx[a.key] = i; });
        byTask[tid].forEach(function (a) {
          if (idx[a.key] !== undefined) cur[idx[a.key]] = mergeArticle(cur[idx[a.key]], a);
          else cur.push(a);
        });
        lsWrite(tid, cur);
      });
      return Promise.resolve(arts.length);
    }
    return idbOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(DB_STORE, 'readwrite');
        var st = tx.objectStore(DB_STORE);
        var n = 0;
        arts.forEach(function (a) {
          var g = st.get(a.key);
          g.onsuccess = function () {
            st.put(g.result ? mergeArticle(g.result, a) : a);
            n++;
          };
        });
        tx.oncomplete = function () { res(n); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  },

  /** 单条局部更新 */
  patch: function (key, patch) {
    if (STORAGE_MODE === 'ls') {
      var tid = String(key).split(':')[0];
      var cur = lsRead(tid);
      for (var i = 0; i < cur.length; i++) {
        if (cur[i].key === key) { cur[i] = mergeDeep(cur[i], patch); break; }
      }
      lsWrite(tid, cur);
      return Promise.resolve(true);
    }
    return idbOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(DB_STORE, 'readwrite');
        var st = tx.objectStore(DB_STORE);
        var g = st.get(key);
        g.onsuccess = function () {
          if (g.result) st.put(mergeDeep(g.result, patch));
        };
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  },

  /** 取某任务在 [from,to] 内的记录（ISO 日期，闭区间）；from 为空则不限 */
  query: function (taskId, from, to) {
    var filt = function (arr) {
      return arr.filter(function (a) {
        if (a.taskId !== taskId) return false;
        var d = a.edat || a.pdat || '';
        if (from && d && d < from) return false;
        if (to && d && d > to) return false;
        if (!d && (from || to)) return false;
        return true;
      });
    };
    if (STORAGE_MODE === 'ls') return Promise.resolve(filt(lsRead(taskId)));
    return idbTx('readonly').then(function (st) {
      return reqP(st.index('taskId').getAll(taskId));
    }).then(filt);
  },

  all: function (taskId) {
    if (STORAGE_MODE === 'ls') return Promise.resolve(lsRead(taskId));
    return idbTx('readonly').then(function (st) {
      return reqP(st.index('taskId').getAll(taskId));
    });
  },

  allEverything: function () {
    if (STORAGE_MODE === 'ls') {
      var out = [];
      Settings.tasks().forEach(function (t) { out = out.concat(lsRead(t.id)); });
      return Promise.resolve(out);
    }
    return idbTx('readonly').then(function (st) { return reqP(st.getAll()); });
  },

  count: function (taskId) {
    return Store.all(taskId).then(function (a) { return a.length; });
  },

  dropTask: function (taskId) {
    if (STORAGE_MODE === 'ls') {
      try { localStorage.removeItem(lsKey(taskId)); } catch (e) { }
      return Promise.resolve(true);
    }
    return idbOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(DB_STORE, 'readwrite');
        var st = tx.objectStore(DB_STORE);
        var cur = st.index('taskId').openCursor(IDBKeyRange.only(taskId));
        cur.onsuccess = function (ev) {
          var c = ev.target.result;
          if (c) { c.delete(); c.continue(); }
        };
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  },

  clearAll: function () {
    if (STORAGE_MODE === 'ls') {
      var keys = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(LS_ART_PREFIX) === 0) keys.push(k);
      }
      keys.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) { } });
      return Promise.resolve(true);
    }
    return idbTx('readwrite').then(function (st) { return reqP(st.clear()); });
  }
};

/** 覆盖写入时保留用户态与已算好的结果 */
function mergeArticle(oldA, newA) {
  var m = mergeDeep(oldA, newA);
  m.starred = oldA.starred || newA.starred || false;
  m.read = oldA.read || newA.read || false;
  if (oldA.ai && !newA.ai) m.ai = oldA.ai;
  if (oldA.tldr && !newA.tldr) m.tldr = oldA.tldr;
  if (oldA.tldrCn && !newA.tldrCn) m.tldrCn = oldA.tldrCn;
  if (oldA.abstractCn && !newA.abstractCn) m.abstractCn = oldA.abstractCn;
  m.savedAt = oldA.savedAt || newA.savedAt;
  m.firstSeen = oldA.firstSeen || oldA.savedAt || newA.savedAt;
  return m;
}

/* ------------------------- 备份：导出 / 导入 ------------------------- */

function exportBackup() {
  return Store.allEverything().then(function (arts) {
    var payload = {
      _type: 'pubmed-workbench-backup',
      _version: 1,
      exportedAt: new Date().toISOString(),
      settings: Settings.get(),
      articles: arts
    };
    var name = 'pubmed-workbench-backup-' + todayISO() + '.json';
    downloadBlob(name, JSON.stringify(payload), 'application/json');
    Settings.get().lastBackupAt = Date.now();
    Settings.save();
    return arts.length;
  });
}

function importBackup(text) {
  var p;
  try { p = JSON.parse(text); } catch (e) { return Promise.reject(new Error(i18n('文件不是合法 JSON'))); }
  if (!p || p._type !== 'pubmed-workbench-backup') {
    return Promise.reject(new Error(i18n('不是本工作台的备份文件')));
  }
  if (p.settings) {
    Settings.data = mergeDeep(defaultSettings(), p.settings);
    Settings.save();
  }
  var arts = Array.isArray(p.articles) ? p.articles : [];
  if (!arts.length) return Promise.resolve(0);
  // 分批写，避免一次性事务过大（不设条数上限）
  var batches = chunk(arts, 500);
  var i = 0;
  function step() {
    if (i >= batches.length) return Promise.resolve(arts.length);
    return Store.putMany(batches[i++]).then(step);
  }
  return step();
}

/* ------------------------------ 预置示例任务 ------------------------------ */

function seedTasks() {
  var a = newTask(i18n('口腔颌面影像 · CBCT/AI'));
  a.topic = i18n('口腔颌面部影像学，重点关注 CBCT、全景片、根尖片的人工智能自动分析、分割与诊断');
  a.query = '(("cone beam computed tomography"[Title/Abstract] OR CBCT[Title/Abstract] OR "panoramic radiograph*"[Title/Abstract] OR "dental radiograph*"[Title/Abstract]) AND ("deep learning"[Title/Abstract] OR "machine learning"[Title/Abstract] OR "artificial intelligence"[Title/Abstract] OR "convolutional neural network"[Title/Abstract] OR segmentation[Title/Abstract]))';
  a.color = '#2563eb';
  a.kw.anatomy = ['tooth', 'teeth', 'dental', 'dentition', 'maxilla', 'mandible', 'maxillofacial', 'craniofacial', 'temporomandibular', 'alveolar', 'periodontal', 'oral', 'jaw', 'condyle', 'root canal', 'gingiva'];
  a.kw.modality = ['cbct', 'cone beam', 'panoramic', 'radiograph', 'radiography', 'periapical', 'bitewing', 'cephalometric', 'intraoral scan', 'intraoral scanner', 'computed tomography', 'mri', 'ultrasound'];
  a.kw.disease = ['caries', 'periodontitis', 'periapical lesion', 'impacted', 'cyst', 'odontogenic', 'osteonecrosis', 'malocclusion', 'fracture', 'oral cancer', 'squamous cell carcinoma'];
  a.kw.tech = ['deep learning', 'machine learning', 'artificial intelligence', 'convolutional', 'neural network', 'segmentation', 'transformer', 'u-net', 'unet', 'nnu-net', 'radiomics', 'yolo', 'classification', 'detection'];
  a.exclude = ['veterinary', 'canine model', 'rat', 'mice', 'murine', 'porcine', 'sheep', 'rabbit'];
  a.vetoJournal = ['veterinary', 'vet'];

  var b = newTask(i18n('口内扫描 · 数字化牙科'));
  b.topic = i18n('口内扫描仪、数字化印模、三维网格处理与牙齿/牙龈自动分割');
  b.query = '(("intraoral scanner"[Title/Abstract] OR "intraoral scanning"[Title/Abstract] OR "digital impression"[Title/Abstract] OR "3D mesh"[Title/Abstract] OR "dental model"[Title/Abstract]) AND (accuracy[Title/Abstract] OR trueness[Title/Abstract] OR segmentation[Title/Abstract] OR "deep learning"[Title/Abstract]))';
  b.color = '#0891b2';
  b.kw.anatomy = ['tooth', 'teeth', 'dental', 'gingiva', 'gingival', 'dentition', 'arch', 'occlusal', 'crown', 'abutment', 'implant'];
  b.kw.modality = ['intraoral scanner', 'intraoral scanning', 'digital impression', 'optical impression', 'ios', 'cad/cam', 'cad-cam', '3d printing', 'stl', 'mesh', 'point cloud'];
  b.kw.disease = ['plaque', 'gingivitis', 'wear', 'erosion', 'edentulous', 'malocclusion'];
  b.kw.tech = ['segmentation', 'deep learning', 'registration', 'trueness', 'accuracy', 'reproducibility', 'meshsegnet', 'point net', 'pointnet'];
  b.exclude = ['veterinary', 'rat', 'mice', 'murine'];
  b.vetoJournal = ['veterinary'];

  var c = newTask(i18n('正畸 · 数字化与AI'));
  c.topic = i18n('口腔正畸领域的数字化诊断、隐形矫治、头影测量自动化与治疗结果预测');
  c.query = '((orthodontic*[Title/Abstract] OR "clear aligner"[Title/Abstract] OR cephalometric[Title/Abstract]) AND ("artificial intelligence"[Title/Abstract] OR "deep learning"[Title/Abstract] OR "machine learning"[Title/Abstract] OR automated[Title/Abstract] OR digital[Title/Abstract]))';
  c.color = '#7c3aed';
  c.enabled = false;
  c.kw.anatomy = ['tooth', 'teeth', 'dental', 'maxilla', 'mandible', 'skeletal', 'craniofacial', 'arch', 'incisor', 'molar', 'canine tooth'];
  c.kw.modality = ['cephalometric', 'cbct', 'intraoral scan', 'photograph', 'lateral cephalogram', 'panoramic'];
  c.kw.disease = ['malocclusion', 'class ii', 'class iii', 'crowding', 'open bite', 'crossbite', 'skeletal discrepancy'];
  c.kw.tech = ['deep learning', 'machine learning', 'artificial intelligence', 'landmark detection', 'automated', 'prediction', 'aligner', 'treatment planning'];
  c.exclude = ['veterinary', 'rat', 'mice'];
  c.vetoJournal = ['veterinary'];

  return [a, b, c];
}
