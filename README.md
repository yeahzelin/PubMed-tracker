# PubMed-tracker · PubMed 多领域文献追踪工作台

> 纯前端、零依赖的单文件网页工具：按你配置的检索式自动抓取 PubMed 每日新发表文献，用**本地规则 + 可选 AI** 给每篇打相关性分并生成一句话总结，支持期刊分区 / 影响因子参考、数据导出与备份。数据 100% 存在**本机浏览器**，不上传任何服务器。

[**English**](./README.en.md) · 中文

![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0--or--later-blue.svg)
![Platform](https://img.shields.io/badge/Platform-Web-brightgreen)
![Dependency](https://img.shields.io/badge/Dependency-Zero-orange)
![Data](https://img.shields.io/badge/Data-Local%20Only-important)

**作者** [yeahzelin](https://github.com/yeahzelin) · **许可** GPL-3.0-or-later · **版权** Copyright (C) 2026 yeahzelin

> 📌 版本号含义与升级规则见 [CHANGELOG.md](./CHANGELOG.md)（开发者备忘，**不展示**在软件「关于」页等用户端界面）。

---

## ✨ 特性

- **零依赖单文件**：整个应用就是一个 HTML 文件，双击即用，无需安装、无需构建、无需数据库。
- **多领域文献追踪**：一个任务对应一个 PubMed 检索式（自由组合 MeSH / Title / Abstract），可维护多个任务。
- **双引擎打分**：本地规则（领域契合 / 主题价值 / 期刊声望 / 方法学）+ 可选 AI 研判，综合排序。
- **期刊分区 / IF 参考**：内置口腔种子表 + 在线分区表（覆盖约 4.4 万刊）+ 用户自定义 CSV，三级数据源自动合并。
- **AI 服务商丰富**：OpenAI、DeepSeek、硅基流动、通义、本地 Ollama、HKU 网关（Azure OpenAI / Bedrock Claude，学生 & 教工），全部兼容。
- **隐私优先**：设置、任务、文献全部存本机（IndexedDB，失败降级 localStorage）；AI 仅收到「领域主题 + 标题 + 摘要」。
- **中英双语界面**，内联 SVG 图表，支持导出 JSON 备份。
- **可部署**：单文件可托管到任意静态空间（GitHub Pages / Netlify / Nginx），已内置 Vercel 配置，也可作为 PWA 添加到手机桌面。

---

## 🚀 快速开始（本地部署）

三种方式任选其一：

**方式一：直接打开（最省事）**

下载 `dist/pubmed-workbench.html`，双击用浏览器打开即可。
（部分浏览器对 `file://` 下的网络请求有限制，若抓取失败请改用方式二。）

**方式二：本地服务器（推荐）**

已装 Node.js 或 Python 任选其一，在项目根目录执行：

```bash
# Node
node serve.js
# 或 Python
python -m http.server 8766
```

然后打开 <http://localhost:8766/>（Python 方式访问 <http://localhost:8766/pubmed-workbench.html>）。
Windows 用户也可直接双击 `start.cmd`（自动 build + 启动）。

> **Windows 一键启停（后台运行）**
> - `start.cmd` / `start中文版.bat`：启动**固定端口 8766** 的本地服务器，并以**隐藏后台进程**方式运行——关掉启动窗口服务器仍继续运行；若 8766 已有服务会询问是否重启。运行日志写入 `server.log`。
> - 停止：`stop.bat`（按端口 8766 找到进程并结束）。
> - 端口固定为 8766，避免多开占用多个端口。

**方式三：从源码构建**

```bash
python build.py        # 生成 dist/pubmed-workbench.html
node serve.js          # 或 python -m http.server 8766
```

**部署到静态空间**：把 `dist/pubmed-workbench.html` 上传到任意静态托管即可（Vercel 已内置 `vercel.json`，Root Directory 设为 `dist/` 后 `/` 自动重写到工作台）。也可「添加到主屏幕」作为 PWA 使用。

**环境要求**：仅需一个现代浏览器；本地服务器二选一 —— Node.js ≥ 14 或 Python ≥ 3.8。无需 `npm install`、无需数据库。

---

## 📖 使用说明

### 1. 配置检索任务

右上角齿轮 → 「任务」标签页：新建任务、填写领域名称与 PubMed 检索式，点「更新本页 / 更新全部」即可抓取该任务下日期窗口内的新文献。抓取走 NCBI E-utilities，可配置 API Key 提高限额。

### 2. AI 相关性研判（可选）

入口：右上角齿轮 → 「AI 研判」标签页。

- **启用开关**：不启用时纯本地规则打分。
- **服务商与模型**：见下表。选带固定模型列表的预设（HKU 四个网关、DeepSeek）时，「模型名」变成可下拉选择的输入框（点右侧箭头或聚焦即展开候选，也可手填任意模型名），且默认保持空白、不预填；「API 地址」自动填好网关根地址，一般不用改。
- **API Key**：只存本机浏览器。**部署到公网时不要填 Key。**
- **AI 分权重 %**：综合分 = 规则分 ×(1 − 权重) + AI 分 × 权重，默认 50。
- **单次研判阈值（篇）**：待研判篇数超过此值时，点「AI 研判」会先二次确认（默认 30）。
- **429 限额等待（秒）**：HKU 网关返回 429 时，整批自动暂停这么久再继续（默认 60）。
- **测试连接**：用一篇内置样例文献试跑，验证 Key / 地址 / 模型是否可用。

> **触发方式（重要）**：点「更新本页 / 更新全部」只跑**本地规则打分**，不会自动消耗 AI 额度。AI 研判由筛选框右侧的 **「AI 研判」** 按钮**显式触发**——它只研判尚未研判的文献，进度条显示在筛选框上方（含「停止研判」按钮），中途停止后下次点击会从**断点续判**。单篇文章卡片上也有「AI 研判这一篇 / 重新 AI 研判」可逐篇触发。
>
> AI 只会收到「领域主题 + 标题 + 摘要」，不会发送任何本地隐私数据。

### 3. 支持的服务商

| 选项 | 协议 | 鉴权头 | 备注 |
| --- | --- | --- | --- |
| OpenAI | OpenAI Chat Completions | `Authorization: Bearer` | 通用 |
| DeepSeek | OpenAI 兼容 | `Authorization: Bearer` | endpoint `https://api.deepseek.com/chat/completions`（**无 `/v1`**）；模型 `deepseek-v4-flash` / `deepseek-v4-pro` |
| 硅基流动 SiliconFlow | OpenAI 兼容 | `Authorization: Bearer` | |
| 阿里百炼 / 通义 | OpenAI 兼容 | `Authorization: Bearer` | |
| 本地 Ollama | OpenAI 兼容 | `Authorization: Bearer` | `localhost` |
| **HKU Azure OpenAI（学生）** | OpenAI Chat Completions（地址特殊） | `api-key` | 网关根 `https://api.hku.hk/openai/student` |
| **HKU Bedrock Claude（学生）** | Bedrock Converse | `api-key` | 网关根 `https://api.hku.hk/claude/student` |
| **HKU Azure OpenAI（教工）** | OpenAI Chat Completions（地址特殊） | `api-key` | 网关根 `https://api.hku.hk/openai` |
| **HKU Bedrock Claude（教工）** | Bedrock Converse | `api-key` | 网关根 `https://api.hku.hk/claude` |
| 自定义 | OpenAI 兼容 | `Authorization: Bearer` | 自己填 endpoint |

> **HKU 网关限额速览**（设置面板按所选服务商也会显示）：OpenAI（学生/教工）多数模型约 3–5 次/分钟、日配额 300 次/天（部分模型 150 次/天）；Claude（学生）haiku/sonnet 系列日 300 次/天、opus 日 150 次/天；Claude（教工）3 次/分钟、日 300 + 月 900。超限返回 429 时工作台会按「429 限额等待」秒数自动暂停整批后继续。

### 4. 期刊分区 / 影响因子

文献列表的期刊参考来自**三级数据源**（高优先级覆盖低优先级）：

1. **内置口腔种子表**（离线，开箱即用，覆盖牙科核心刊）
2. **在线分区表**（从 GitHub 按需拉取，覆盖两套分区体系、21 大类 / 285 小类、约 4.4 万刊，可随时重跑 ETL 刷新）
3. **用户自定义 CSV**（设置面板导入，最高优先级）

**使用在线分区表**（入口：设置 → 「期刊表」→「在线分区表」）：

1. **填仓库地址**：默认 `yeahzelin/journal-rank-data`（官方库），支持仓库名 / 完整 GitHub 链接 / jsDelivr 直链三种写法。
2. **读取目录**：拉取 `manifest.json`，选择分区版本（如 `cas2025` / `xr2026`），勾选需要的大类 / 小类（支持搜索、全选 / 反选、口腔医学预设）。
3. **拉取缓存**：按勾选**三路并发**下载 CSV 写入本机 IndexedDB，之后文献的期刊参考即来自在线表，重新评分自动生效；点「清除」可回落到内置表。

> 数据派生自 [hitfyd/ShowJCR](https://github.com/hitfyd/ShowJCR)（**GPL-3.0**），发布在独立仓库 `yeahzelin/journal-rank-data`，不在本仓库内。拉取后缓存在本机，**离线也能用**。

---

## 🛠 构建与开发

### 目录结构

```
PubMed-tracker/
├── LICENSE                   # GNU GPL v3 全文
├── CITATION.cff              # 引用信息（GitHub「Cite this repository」）
├── build.py                  # 构建脚本：把 src/ 拼成单文件 dist/pubmed-workbench.html
├── serve.js                  # 本地静态服务器（Node），自动打开浏览器
├── start.cmd / start.sh      # 一键启动（先 build 再 serve）
├── stop.bat
├── vercel.json               # Vercel 部署配置（/ → pubmed-workbench.html）
├── src/
│   ├── shell.html            # 页面骨架（含 /*__CSS__*/ 与 /*__JS__*/ 占位符）
│   ├── style.css             # 全部样式
│   ├── i18n_keys.json/.txt   # 国际化 key 清单（构建校验用）
│   └── js/
│       ├── util.js           # el / mount / clear / clamp / sleep 等基础工具
│       ├── journals.js       # 内置 ISSN/刊名/分区/IF 索引
│       ├── store.js          # 数据层（IndexedDB + localStorage 降级）、默认设置
│       ├── pubmed.js         # NCBI E-utilities 抓取、检索式解析
│       ├── scoring.js        # 本地规则打分（领域契合/主题价值/期刊/方法学）
│       ├── biblio.js         # 文献去重、PMID 处理
│       ├── ai.js             # ★ AI 相关性研判（多服务商适配，含 HKU 网关）
│       ├── charts.js         # 内联 SVG 图
│       ├── render.js         # 列表/卡片渲染
│       ├── settings.js       # 设置面板（任务 / NCBI / AI / 期刊表 / 数据备份）
│       ├── i18n.js           # 中英双语字典
│       └── app.js            # 启动、事件绑定、定时刷新
├── tools/
│   ├── build_journal_data.py     # ETL：抓 ShowJCR 原始表，JOIN 后按学科拆分
│   ├── publish_journal_data.py   # 把产物发布到 GitHub 数据仓库（journal-rank-data）
│   └── _jrharness.js / _uiharness.js   # 开发测试（在线表链路 / 设置面板 UI）
└── dist/
    ├── pubmed-workbench.html  # ★ 构建产物（单文件，可直接双击或部署）
    └── vercel.json            # Vercel 配置（部署 dist/ 时使用）
```

> 构建时 `build.py` 会拒绝任何外部 `src=`/`href=` 资源引用（ncbi.nlm.nih.gov 除外），保证产物离线可用、纯单文件。

### 运行与构建

```bash
python build.py        # 重新生成 dist/pubmed-workbench.html
node serve.js          # 本地预览（或 python -m http.server 8766）
```

### 更新在线分区表数据（维护者）

```bash
python tools/build_journal_data.py    # 重新生成数据（写入 journal-data-out/，不入本仓库）
python tools/publish_journal_data.py --push   # 发布到 yeahzelin/journal-rank-data
```

发布脚本使用**隔离的 git worktree**，不影响本仓库的版本控制；产物每跑全量重写，单提交 `--force` 推送。

---

## 👤 作者

| 项 | 内容 |
| --- | --- |
| 作者 / 维护者 | **yeahzelin**（[GitHub](https://github.com/yeahzelin)） |
| 联系方式 | <yeahzelin@gmail.com> · [提交 Issue](https://github.com/yeahzelin/PubMed-tracker/issues) |
| 源码仓库 | <https://github.com/yeahzelin/PubMed-tracker> |
| 版权 | Copyright (C) 2026 yeahzelin |

界面内也可查看完整声明：页脚「关于与许可」，或设置 → 「关于」标签页。

---

## 📄 版权与许可

**Copyright (C) 2026 yeahzelin**

> 本程序是自由软件：你可以依据自由软件基金会发布的 **GNU 通用公共许可证（GPL）第 3 版**，或（由你选择）任何更新的版本，重新发布和/或修改本程序。
>
> 本程序的发布是希望它能够有用，但**不附带任何担保**；甚至不包含对适销性或特定用途适用性的默示担保。详见 GNU 通用公共许可证。
>
> 你应当已随本程序收到一份 GNU 通用公共许可证副本；如果没有，请访问 <https://www.gnu.org/licenses/>。

SPDX 标识：`GPL-3.0-or-later` · 许可全文见本仓库 [LICENSE](./LICENSE)。

**这对你意味着什么**

- ✅ 自由使用、修改、私下部署、商业使用
- ✅ 再发布（含修改版），须**随附源码**、**保留本版权声明**、**以 GPL-3.0 或更新版本发布**
- ✅ 修改版须标注你所做的改动及日期
- ❌ 不得将本项目或其衍生作品并入闭源专有软件
- ❌ 不提供任何担保，作者不承担使用后果

### 数据来源与第三方声明

| 部分 | 许可 / 出处 | 说明 |
| --- | --- | --- |
| 工具代码（本仓库） | **GPL-3.0-or-later** | Copyleft：可自由使用、修改、商用，衍生作品须以 GPL-3.0 或更新版本发布 |
| 期刊分区数据（独立仓库 [journal-rank-data](https://github.com/yeahzelin/journal-rank-data)） | **GPL-3.0** | 数据派生自 [hitfyd/ShowJCR](https://github.com/hitfyd/ShowJCR)（GPL-3.0），与代码许可一致 |
| 文献元数据 | NCBI **PubMed E-utilities**（美国国立医学图书馆 NLM） | 遵循 [NLM 数据使用政策](https://www.ncbi.nlm.nih.gov/home/about/policies/)。本项目与 NLM / NCBI **无隶属关系**，未获其认可或背书 |
| AI 研判 | 由用户自行配置的第三方模型服务 | 输出与计费受各服务商条款约束，与本项目作者无关 |

期刊名称、商标及各服务商名称归其各自所有者所有，此处仅作说明性引用。

本项目**零运行时依赖**，不打包、不分发任何第三方代码库。

---

## ⚠️ 免责声明

- 本工具仅供**科研与信息检索参考**，**不构成医疗、临床、诊断或学术建议**，不得作为临床决策依据。
- 相关性评分、期刊分区与影响因子、AI 生成的总结**均可能不准确或已过时**，请以原始文献及官方 JCR / 中科院分区数据为准。
- 使用 NCBI E-utilities 与各 AI 服务商时，请自行遵守其服务条款与限额规定。
- 在适用法律允许的最大范围内，作者不对使用本工具造成的任何直接或间接损失承担责任。

---

## ❓ 常见问题（FAQ）

**Q：AI 功能怎么用？**
设置 → AI 研判 → 启用开关、选服务商、填 Key、点「测试连接」验证，然后回到文献列表点「AI 研判」按钮批量研判。不填 Key 完全用本地规则，不影响核心功能。

**Q：HKU 网关连不上？**
HKU 网关需要学校发放的有效 Key，且受配额限制；连接不通时「测试连接」会给出错误明细。

**Q：部署到公网安全吗？**
安全的前提是**不要在部署版里填 API Key**。Key 只存本机浏览器；公网部署版建议留空，用本地规则打分。

**Q：数据会不会丢 / 怎么备份？**
数据存本机 IndexedDB，正常不丢。建议定期用「设置 → 数据备份 → 导出 JSON 备份」导出存档。

---

## 💾 数据备份与回滚

- 本仓库已启用 Git，所有改动有提交历史，可随时 `git checkout` / `git revert` 回滚。
- 工作数据（文献 / 任务）用「设置 → 数据备份 → 导出 JSON 备份」做用户级备份，建议存到本机其它位置。
- 源码与构建产物均纳入版本控制，`python build.py` 可随时从 `src/` 重建 `dist/`。

---

## 🤝 参与贡献

欢迎提 Issue 与 Pull Request。提交 PR 即表示你同意以 **GPL-3.0-or-later** 许可你的贡献，并确认拥有相应的授权。请在改动的文件中保留既有的版权与许可头。

---

## 📄 License

```
PubMed-tracker — PubMed 多领域文献追踪工作台
Copyright (C) 2026 yeahzelin <yeahzelin@gmail.com>

This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.

This program is distributed in the hope that it will be useful, but WITHOUT
ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details.

You should have received a copy of the GNU General Public License along with
this program. If not, see <https://www.gnu.org/licenses/>.

SPDX-License-Identifier: GPL-3.0-or-later
```

许可全文见 [LICENSE](./LICENSE)；期刊分区数据同为 GPL-3.0（见上文「数据来源与第三方声明」）。
