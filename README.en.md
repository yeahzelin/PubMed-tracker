# PubMed-tracker · PubMed Multi-Topic Literature Tracking Workbench

> A pure-frontend, zero-dependency single-file web tool: automatically fetches newly published PubMed articles based on your custom search queries, scores each article for relevance with **local rules + optional AI**, and provides journal quartile / impact factor references, data export and backup. All data stays **in your browser** — nothing is uploaded to any server.

English · [**中文**](./README.md)

![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg)
![Platform](https://img.shields.io/badge/Platform-Web-brightgreen)
![Dependency](https://img.shields.io/badge/Dependency-Zero-orange)
![Data](https://img.shields.io/badge/Data-Local%20Only-important)

---

## ✨ Features

- **Zero-dependency single file**: the whole app is one HTML file — double-click and go. No install, no build, no database.
- **Multi-topic tracking**: each task maps to a PubMed query (free combination of MeSH / Title / Abstract terms); maintain as many tasks as you like.
- **Dual scoring engines**: local rules (domain fit / topical value / journal prestige / methodology) + optional AI judgment, merged into a composite rank.
- **Journal quartile / IF reference**: built-in dental seed list + online quartile tables (~44,000 journals) + user-imported CSV, merged from three tiers automatically.
- **Many AI providers**: OpenAI, DeepSeek, SiliconFlow, Alibaba Bailian/Tongyi, local Ollama, and HKU gateways (Azure OpenAI / Bedrock Claude, both student & staff) — all compatible.
- **Privacy first**: settings, tasks and articles are stored locally (IndexedDB, falling back to localStorage); AI only receives "domain topic + title + abstract".
- **Bilingual UI** (Chinese / English), inline SVG charts, JSON backup export.
- **Deployable**: host the single file on any static space (GitHub Pages / Netlify / Nginx); Vercel config included; can be added to a phone home screen as a PWA.

---

## 🚀 Quick Start (Local Deployment)

Pick any one of the three ways:

**Option 1 — Open directly (easiest)**

Download `dist/pubmed-workbench.html` and double-click to open it in a browser.
(Some browsers restrict network requests under `file://`; if fetching fails, use Option 2.)

**Option 2 — Local server (recommended)**

With either Node.js or Python installed, run from the project root:

```bash
# Node
node serve.js
# or Python
python -m http.server 8766
```

Then open <http://localhost:8766/> (with Python, visit <http://localhost:8766/pubmed-workbench.html>).
On Windows you can also double-click `start.cmd` (builds then serves automatically).

**Option 3 — Build from source**

```bash
python build.py        # generates dist/pubmed-workbench.html
node serve.js          # or python -m http.server 8766
```

**Deploy to static hosting**: upload `dist/pubmed-workbench.html` to any static host (Vercel is pre-configured via `vercel.json` — set Root Directory to `dist/` and `/` rewrites to the workbench automatically). You can also "Add to Home Screen" and use it as a PWA.

**Requirements**: just a modern browser; for the local server you need Node.js ≥ 14 or Python ≥ 3.8. No `npm install`, no database.

---

## 📖 Usage

### 1. Configure tracking tasks

Gear icon (top right) → "Tasks" tab: create a task, give it a name and a PubMed query, then click "Update this page / Update all" to fetch new articles within the date window. Fetching uses NCBI E-utilities; an optional API Key raises your rate limit.

### 2. AI relevance judgment (optional)

Gear icon (top right) → "AI Judgment" tab.

- **Enable toggle**: when off, only local rules score articles.
- **Provider & model**: see table below. For presets with a fixed model list (four HKU gateways, DeepSeek), the "Model" field becomes a selectable combo box (click the arrow or focus to expand candidates; you may also type any model name) and stays **blank by default** instead of pre-filling; the "API URL" is auto-filled with the gateway root — usually no change needed.
- **API Key**: stored only in your browser. **Do not enter a key in a public deployment.**
- **AI weight %**: composite score = rule score ×(1 − weight) + AI score × weight (default 50).
- **Batch threshold (articles)**: when pending articles exceed this, clicking "AI Judgment" asks for confirmation first (default 30).
- **429 cooldown (seconds)**: when the HKU gateway returns 429, the batch auto-pauses for this many seconds before continuing (default 60).
- **Test connection**: runs one built-in sample article to verify key / URL / model.

> **How to trigger (important)**: "Update this page / Update all" only runs **local rule scoring** and never burns AI quota. AI judgment is **explicitly triggered** via the **"AI Judgment"** button next to the filter bar — it only processes articles not yet judged, shows progress above the filter bar (with a "Stop" button), and **resumes from where it left off** if stopped. Each article card also has "AI-judge this one / Re-judge" for one-off calls.
>
> AI only receives "domain topic + title + abstract" — never any other local data.

### 3. Supported providers

| Option | Protocol | Auth header | Notes |
| --- | --- | --- | --- |
| OpenAI | OpenAI Chat Completions | `Authorization: Bearer` | Generic |
| DeepSeek | OpenAI-compatible | `Authorization: Bearer` | endpoint `https://api.deepseek.com/chat/completions` (**no `/v1`**); models `deepseek-v4-flash` / `deepseek-v4-pro` |
| SiliconFlow | OpenAI-compatible | `Authorization: Bearer` | |
| Alibaba Bailian / Tongyi | OpenAI-compatible | `Authorization: Bearer` | |
| Local Ollama | OpenAI-compatible | `Authorization: Bearer` | `localhost` |
| **HKU Azure OpenAI (student)** | OpenAI Chat Completions (special URL) | `api-key` | gateway root `https://api.hku.hk/openai/student` |
| **HKU Bedrock Claude (student)** | Bedrock Converse | `api-key` | gateway root `https://api.hku.hk/claude/student` |
| **HKU Azure OpenAI (staff)** | OpenAI Chat Completions (special URL) | `api-key` | gateway root `https://api.hku.hk/openai` |
| **HKU Bedrock Claude (staff)** | Bedrock Converse | `api-key` | gateway root `https://api.hku.hk/claude` |
| Custom | OpenAI-compatible | `Authorization: Bearer` | bring your own endpoint |

> **HKU rate-limit quick reference** (also shown in settings per provider): OpenAI (student/staff) ~3–5 req/min for most models, daily quota 300/day (some models 150/day); Claude (student) haiku/sonnet series 300/day, opus 150/day; Claude (staff) 3 req/min, 300/day + 900/month. On 429 the workbench auto-pauses the batch for the "429 cooldown" seconds and continues.

### 4. Journal quartile / impact factor

The journal reference in the article list comes from **three tiers** (higher priority overrides lower):

1. **Built-in dental seed list** (offline, works out of the box, covers core dental journals)
2. **Online quartile tables** (fetched on demand from GitHub; two quartile systems, 21 groups / 285 subclasses, ~44,000 journals; refreshable by re-running the ETL)
3. **User-imported CSV** (imported in settings; highest priority)

**Using the online tables** (Settings → "Journals" → "Online quartile tables"):

1. **Fill in the repo address**: default `yeahzelin/journal-rank-data` (official). Accepts a bare `owner/repo` name, a full GitHub link, or a jsDelivr direct link.
2. **Read directory**: fetches `manifest.json`, pick a version (e.g. `cas2025` / `xr2026`), then tick the groups / subclasses you need (search, select-all / invert, and a dentistry preset are supported).
3. **Fetch & cache**: downloads the selected CSVs into browser IndexedDB with **three-way concurrency**; the journal reference now comes from the online tables and re-scoring applies automatically. "Clear" reverts to the built-in list.

> Data derives from [hitfyd/ShowJCR](https://github.com/hitfyd/ShowJCR) (**GPL-3.0**) and is published in the separate repo `yeahzelin/journal-rank-data` (not this repo). Once fetched it is cached locally and **works offline**.

---

## 🛠 Development

### Directory layout

```
PubMed-tracker/
├── build.py                  # build script: stitches src/ into the single-file dist/pubmed-workbench.html
├── serve.js                  # local static server (Node), opens the browser automatically
├── start.cmd / start.sh      # one-click start (build, then serve)
├── stop.bat
├── vercel.json               # Vercel config (/ → pubmed-workbench.html)
├── src/
│   ├── shell.html            # page skeleton (contains /*__CSS__*/ and /*__JS__*/ placeholders)
│   ├── style.css             # all styles
│   ├── i18n_keys.json/.txt   # i18n key inventory (build-time validation)
│   └── js/
│       ├── util.js           # helpers: el / mount / clear / clamp / sleep ...
│       ├── journals.js       # built-in ISSN/title/quartile/IF index
│       ├── store.js          # data layer (IndexedDB + localStorage fallback), default settings
│       ├── pubmed.js         # NCBI E-utilities fetching, query parsing
│       ├── scoring.js        # local rule scoring (domain/topic/journal/methodology)
│       ├── biblio.js         # article dedup, PMID handling
│       ├── ai.js             # ★ AI relevance judgment (multi-provider, incl. HKU gateways)
│       ├── charts.js         # inline SVG charts
│       ├── render.js         # list/card rendering
│       ├── settings.js       # settings panel (tasks / NCBI / AI / journals / backup)
│       ├── i18n.js           # Chinese/English dictionaries
│       └── app.js            # bootstrap, event binding, scheduled refresh
├── tools/
│   ├── build_journal_data.py     # ETL: scrapes ShowJCR raw tables, JOINs, splits by discipline
│   ├── publish_journal_data.py   # publishes artifacts to the GitHub data repo (journal-rank-data)
│   └── _jrharness.js / _uiharness.js   # dev harnesses (online-table pipeline / settings UI)
└── dist/
    ├── pubmed-workbench.html  # ★ build output (single file, double-click or deploy)
    └── vercel.json            # Vercel config (used when deploying dist/)
```

> `build.py` rejects any external `src=`/`href=` resource reference (except ncbi.nlm.nih.gov), guaranteeing an offline, truly single-file artifact.

### Run & build

```bash
python build.py        # regenerate dist/pubmed-workbench.html
node serve.js          # local preview (or python -m http.server 8766)
```

### Refreshing the online journal data (maintainers)

```bash
python tools/build_journal_data.py    # regenerate data (writes to journal-data-out/, not in this repo)
python tools/publish_journal_data.py --push   # publish to yeahzelin/journal-rank-data
```

The publish script uses an **isolated git worktree** so it never touches this repo's version control; artifacts are fully rewritten on each run and pushed as a single `--force` commit.

---

## 📄 Data sources & licenses

| Part | License | Notes |
| --- | --- | --- |
| Tool code (this repo) | **GPL-3.0** | Copyleft: free to use, modify, and commercially use; derivatives must be released under GPL-3.0 |
| Journal quartile data (separate repo [journal-rank-data](https://github.com/yeahzelin/journal-rank-data)) | **GPL-3.0** | Derived from [hitfyd/ShowJCR](https://github.com/hitfyd/ShowJCR) (GPL-3.0), consistent with the code license |

---

## ❓ FAQ

**Q: How do I use the AI features?**
Settings → AI Judgment → enable the toggle, pick a provider, enter your key, click "Test connection" to verify, then go back to the article list and click "AI Judgment" to batch-process. Without a key, everything still works using local rules only.

**Q: HKU gateway won't connect?**
The HKU gateways require a valid key issued by the university and are subject to rate limits; "Test connection" reports detailed errors when unreachable.

**Q: Is it safe to deploy publicly?**
It is safe as long as you **do not enter an API key in the deployed copy**. Keys are stored only in your browser; leave the public deployment keyless and rely on local rules.

**Q: Can I lose data / how to back up?**
Data lives in your browser's IndexedDB and is not normally lost. Export an archive regularly via Settings → Backup → "Export JSON backup".

---

## 💾 Backup & rollback

- This repo is under Git; every change has a commit history — roll back anytime with `git checkout` / `git revert`.
- Your working data (articles / tasks): use Settings → Backup → "Export JSON backup", and store the file somewhere else on your machine.
- Both source and build output are versioned; `python build.py` rebuilds `dist/` from `src/` at any time.

---

## 📄 License

Both the tool code and the journal quartile data are licensed under **GPL-3.0** (see "Data sources & licenses" above).
