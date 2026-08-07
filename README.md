# PubMed 多领域文献追踪工作台

一个纯前端、零依赖的单文件网页工具：从 NCBI PubMed 按你配置的检索式抓取每日新发表文献，
用**本地规则 + 可选 AI** 给每篇打相关性分、生成一句话总结，并支持期刊分区 / 影响因子参考、数据导出备份。

数据全部存在**本机浏览器**（IndexedDB，失败时降级到 localStorage），不上传任何服务器。
AI 研判是可选的——不填 Key 就完全用本地规则。

---

## 0. 快速开始（本地部署）

本工具是**零依赖单文件网页应用**，三种方式任选其一即可在本地跑起来：

1.  **最省事（无需安装）**：下载 `dist/pubmed-workbench.html`，双击用浏览器打开即可。
    （部分浏览器对 `file://` 下的网络请求有限制，推荐用下面的本地服务器。）

2.  **本地服务器（推荐）**：装了 Node 或 Python 任选其一，在项目根目录执行：

    - `node serve.js` 然后打开 <http://localhost:8766/>

    - 或 `python -m http.server 8766` 然后打开 <http://localhost:8766/pubmed-workbench.html>

    - Windows 也可直接双击 `start.cmd`（会自动 build + 启动）。

3.  **从源码构建**：改完 `src/` 后 `python build.py` 重新生成 `dist/`，再按方式 2 启动。

> 数据全部存在**本机浏览器**（IndexedDB），不上传任何服务器；AI 研判为可选功能，不填 Key 即纯本地规则。

也可以把 `dist/pubmed-workbench.html` 托管到任意静态空间（GitHub Pages / Netlify / Nginx 等），或作为 PWA 添加到手机桌面。

**环境要求**：仅需一个现代浏览器；本地服务器二选一 —— Node.js（≥14）或 Python（≥3.8）。无需 `npm install`、无需数据库。

---

## 1. 目录结构

    PubMed-tracker/
    ├── build.py                 # 构建脚本：把 src/ 拼成单文件 dist/pubmed-workbench.html
    ├── serve.js                # 本地静态服务器（node），自动打开浏览器
    ├── start.cmd / start.sh    # 一键启动（先 build 再 serve）
    ├── src/
    │   ├── shell.html          # 页面骨架（含 /*__CSS__*/ 与 /*__JS__*/ 占位符）
    │   ├── style.css           # 全部样式
    │   └── js/
    │       ├── util.js         # el / mount / clear / clamp / sleep 等基础工具
    │       ├── journals.js     # 内置 ISSN/刊名/分区/IF 索引
    │       ├── store.js        # 数据层（IndexedDB + localStorage 降级）、默认设置
    │       ├── pubmed.js       # NCBI E-utilities 抓取、检索式解析
    │       ├── scoring.js      # 本地规则打分（领域契合/主题价值/期刊/方法学）
    │       ├── biblio.js       # 文献去重、PMID 处理
    │       ├── ai.js           # ★ AI 相关性研判（多服务商适配，含 HKU 网关）
    │       ├── charts.js       # 内联 SVG 图
    │       ├── render.js       # 列表/卡片渲染、optEl 等
    │       ├── settings.js     # 设置面板（任务 / NCBI / AI / 期刊表 / 数据备份）
    │       └── app.js          # 启动、事件绑定、定时刷新
    ├── tools/
    │   ├── build_journal_data.py     # ETL：抓 ShowJCR 原始表，JOIN 后按学科拆分
    │   ├── publish_journal_data.py   # 把产物推到 GitHub 数据仓库
    │   ├── _jrharness.js             # 在线分区表取数链路测试（node）
    │   └── _uiharness.js             # 设置面板在线拉取 UI 测试（node）
    ├── dist/
    │   └── pubmed-workbench.html  # 构建产物（单文件，可直接双击或部署）
    └── journal-data-out/       # ETL 产物（已独立发布到 journal-rank-data 仓库，不进本仓库）

> 构建时 `build.py` 会拒绝任何外部 `src=`/`href=` 资源引用（ncbi.nlm.nih.gov 除外），
> 保证产物离线可用、纯单文件。

---

## 2. 运行与构建

**开发预览（改完 src 后重新生成并本地打开）：**

```bash
python build.py        # 重新生成 dist/pubmed-workbench.html
# 然后任选其一启动本地服务：
node serve.js          # 或
python -m http.server 8766
```

也可直接双击 `dist/pubmed-workbench.html` 在浏览器打开（部分浏览器对本地 fetch 有限制，建议用上面的本地服务器）。

**部署：** 单文件 HTML，可直接托管到任意静态空间，或作为 PWA 添加到手机桌面。

---

## 3. 设置面板里的 AI 研判

入口：右上角齿轮 → “AI 研判” 标签页。

- **启用开关**：不启用时纯本地规则打分。

- **服务商**：见下表。选带固定模型列表的预设（HKU 四个网关、DeepSeek）时，“模型名”变成可下拉选择的
  输入框（点右侧箭头或聚焦即展开候选，也可直接手填任意模型名），且**默认保持空白、不预填默认模型**，
  由用户主动选择或输入；“API 地址”自动填好网关根地址（一般不用改）。

- **API Key**：只存本机浏览器。**部署到公网时不要填 Key。**

- **AI 分权重 %**：综合分 \= 规则分 ×(1− 权重) + AI 分 × 权重，默认 50。

- **单次研判阈值（篇）**：待研判篇数超过此值，点「AI 研判」会先二次确认（默认 30）。

- **429 限额等待（秒）**：HKU 网关返回 429 时，整批自动暂停这么久再继续（默认 60）。

- **测试连接**：用一篇内置样例文献试跑一次，验证 Key / 地址 / 模型是否通。

> **触发方式（重要）**：点「更新本页 / 更新全部」只跑**本地规则打分**，不再自动烧 AI 调用。
> AI 研判由面板筛选框右侧的 **「AI 研判」** 按钮显式触发——它只研判**尚未研判**的文献，
> 进度条显示在筛选框上方（含「停止研判」按钮），中途停止后下次点击会从**断点续判**。
> 单篇文章卡片上仍有「AI 研判这一篇 / 重新 AI 研判」可逐篇触发。

AI 只会收到「领域主题 + 标题 + 摘要」，不会发送任何本地隐私数据。

---

## 4. 已支持的服务商（兼容 HKU 网关）

| 选项                               | 协议                                | 鉴权头                  | 备注                                                                                                                                            |
| ---------------------------------- | ----------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenAI                             | OpenAI Chat Completions             | `Authorization: Bearer` | 通用                                                                                                                                            |
| DeepSeek                           | OpenAI 兼容                         | `Authorization: Bearer` | endpoint `https://api.deepseek.com/chat/completions`（**无 **`/v1`）；模型 `deepseek-v4-flash` / `deepseek-v4-pro`（旧 `deepseek-chat` 已停用） |
| 硅基流动 SiliconFlow               | OpenAI 兼容                         | `Authorization: Bearer` |                                                                                                                                                 |
| 阿里百炼 / 通义                    | OpenAI 兼容                         | `Authorization: Bearer` |                                                                                                                                                 |
| 本地 Ollama                        | OpenAI 兼容                         | `Authorization: Bearer` | `localhost`                                                                                                                                     |
| **HKU Azure OpenAI（学生 student）**   | OpenAI Chat Completions（地址特殊） | `api-key`               | 网关根 `https://api.hku.hk/openai/student`（学生账号）                                                                                          |
| **HKU AWS Bedrock Claude（学生 student）** | Bedrock Converse                    | `api-key`               | 网关根 `https://api.hku.hk/claude/student`（学生账号）                                                                                        |
| **HKU Azure OpenAI（教工 staff）**     | OpenAI Chat Completions（地址特殊） | `api-key`               | 网关根 `https://api.hku.hk/openai`（教工账号）                                                                                                  |
| **HKU AWS Bedrock Claude（教工 staff）** | Bedrock Converse                    | `api-key`               | 网关根 `https://api.hku.hk/claude`（教工账号）                                                                                                |
| 自定义                             | OpenAI 兼容                         | `Authorization: Bearer` | 自己填 endpoint                                                                                                                                 |

> **HKU 网关限额速览**（设置面板里按所选服务商也会显示）：OpenAI（学生/教工）多数模型约 3–5 次/分钟、日配额 300 次/天（gpt-5.5 为 150 次/天）；Claude（学生）haiku/sonnet-4.6/sonnet-5 日 300 次/天、opus-4.6 日 150 次/天；Claude（教工）3 次/分钟，haiku/sonnet 系列日 300 + 月 900，opus-4.6 日 150 + 月 450，总上限 500 次/天。超限返回 429 时工作台会自动按「429 限额等待」秒数暂停整批后继续。

## 5. 在线分区表（在线拉取的期刊分区表）

### 5.1 它解决什么问题

内置的「口腔种子表」只覆盖牙科，且影响因子 / 分区会随时间过期。在线分区表从 GitHub 仓库**按需拉取**，覆盖两套分区体系、21 个大类 / 285 小类、合计约 4.4 万本刊，且可随时重跑 ETL 刷新。

**三层数据源优先级**（高优先级覆盖低优先级）：

1.  **内置口腔种子表**（离线，开箱即用）

2.  **在线分区表**（GitHub 拉取，覆盖内置表）

3.  **用户自定义 CSV**（设置面板导入，最高优先级）

### 5.2 数据来源与合规

数据派生自 [hitfyd/ShowJCR](https://github.com/hitfyd/ShowJCR)（**GPL-3.0**）。ETL 脚本 `tools/build_journal_data.py` 负责：

### 5.3 仓库结构（发布格式）

即 `journal-rank-data/` 仓库内容（独立于本仓库，由 `tools/publish_journal_data.py` 发布）：

    journal-rank-data/
    ├── manifest.json                 # 索引：editions[] → groups[] → subs[]，含每小类的跨大类条数
    ├── LICENSE                       # GPL-3.0（数据衍生自 GPL-3.0 作品）
    └── data/
        ├── cas2025/<group-slug>.csv  # 每个大类一文件
        └── xr2026/<group-slug>.csv

CSV 行格式：`name,cnname,issn,if,quartile,cas,top,sub,warn`

- `issn`：多个刊号用 `;` 分隔；`sub`：小类 id 用 `|` 分隔。

- `quartile` \= JCR 分区；`cas` \= 大类分区（1–4）；`top` \= 顶刊标记（是/Top）；`warn` \= 预警 / 在评提示。

- **在线表用严格 CSV 解析（只认逗号）**，避免 `issn` 列内的 `;` 被当成列分隔符导致整行右移错位（这一 bug 在测试阶段已修复）。

### 5.4 小类跨大类

一个小类可能出现在**最多 16 个大类文件**里（例如 sub 22）。勾选某小类时，取数器会拉回**所有含该小类的文件**，再本地按 ISSN 去重合并，保证 **100% 覆盖**；若只取首个文件会漏掉约 17%。

设置面板里小类后标注的「跨 N 类」黄色标记，就是在提示这个跨文件情况。

### 5.5 设置面板三步用法

入口：右上角齿轮 → “期刊表” 标签页 → “在线分区表” 子面板。

1.  **填仓库地址**：默认 `yeahzelin/journal-rank-data`（官方库）。支持三种写法：

    - 仓库名 `owner/repo`（自动转 jsDelivr + raw\.githubusercontent 双源）

    - 完整 `https://github.com/owner/repo`

    - jsDelivr 直链 `https://cdn.jsdelivr.net/gh/owner/repo@main`

    - 也可填任意静态目录（末尾带不带 `manifest.json` 都行；`?v=2` / `#hash` 等会被自动剥离）。

2.  **读取目录**：点「读取目录」拉取 `manifest.json`，版本下拉出现 `cas2025` / `xr2026`；下方勾选树支持大类整选 / 半选、小类单独勾，以及搜索（中英文）、全选 / 全不选 / 反选、口腔医学预设（`DENTIST|ORAL|MAXILLOFACIAL|STOMATOL|CRANIOFACIAL|OTORHINOLARYNG`）。

3.  **拉取缓存**：点「拉取」按勾选**三路并发**下载对应大类 CSV，写入浏览器 IndexedDB（`jrdata` store），构建期刊索引；之后文献列表的期刊参考即来自在线表，重新评分自动生效。点「清除」可回落到内置表。

### 5.6 发布到你的仓库（ETL → push）

- 重新生成数据：`python tools/build_journal_data.py`（产物写入 `journal-data-out/`）。

- 推送：

  ```bash
  python tools/publish_journal_data.py --push
  ```

  - 脚本用**隔离的 git worktree**（`--git-dir .git-publish --work-tree journal-data-out`），不碰工作区自身的版本控制。

  - 首次推送需先在 <https://github.com/new> 手动创建空仓库（public，不要勾 README / .gitignore / LICENSE）。

  - 单分支 `main`、`--force` 单提交（产物每跑全量重写，无需保留历史）。

  - 仓库大小告警阈值 90 MB。

### 5.7 CDN 与离线

- 取数源优先级：**jsDelivr 优先**（全球 CDN、CORS `*`），raw\.githubusercontent 兜底。

- 拉取后缓存在本机 IndexedDB，**离线也能用**；换库或清缓存才会重新下载。

---

## 6. 已知边界 / 注意点

- **HKU 网关可用性**：开发者使用 HKU 网关进行 AI 功能测试，用户若使用 HKU 网关，需依赖学校发放的有效 Key，且需在配额内。连接不通时“测试连接”会给出错误明细。

- **隐私**：Key 仅存本机；公网部署请勿在部署版填 Key。

---

## 7. 回滚 / 备份

- 本仓库已启用 Git，所有改动均有提交历史，可随时 `git checkout` / `git revert` 回滚到任意历史版本。

- 工作数据（文献/任务）随时可用“设置 → 数据备份 → 导出 JSON 备份”做用户级备份；建议把导出的 JSON 存到本机其它位置。

- 源码与构建产物均已纳入版本控制，`python build.py` 可随时从 `src/` 重建 `dist/`。
