#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
if [ ! -f dist/pubmed-workbench.html ]; then
  echo "[错误] 未找到 dist/pubmed-workbench.html，请先运行 build.py"
  exit 1
fi
echo "正在启动本地服务器，浏览器将自动打开…"
node serve.js
