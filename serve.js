/*
 * PubMed-tracker - PubMed multi-domain literature tracker
 * Copyright (C) 2026 yeahzelin <yeahzelin@gmail.com>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 * This file is part of PubMed-tracker, distributed WITHOUT ANY WARRANTY.
 * See the LICENSE file (GNU GPL v3) for the full terms.
 */
'use strict';
/*
 * Zero-dependency local static server.
 *   - Serves dist/ over http://localhost
 *   - Avoids the CORS / blocked cross-origin requests to NCBI that happen with file://
 *   - Uses only Node built-in modules, no npm install needed
 *
 * Usage: node serve.js   then open http://localhost:8766/
 *        or on Windows, just double-click start.cmd
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const ROOT = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT) || 8766;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.woff2': 'font/woff2'
};

const server = http.createServer(function (req, res) {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/pubmed-workbench.html';
  const file = path.normalize(path.join(ROOT, p));
  // Prevent directory traversal
  if (!file.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
  fs.readFile(file, function (err, data) {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

function openBrowser(url) {
  const cmd = process.platform === 'darwin' ? 'open' :
              process.platform === 'win32' ? 'start ""' :
              'xdg-open';
  try { exec(cmd + ' ' + url); } catch (e) { /* ignore: user can open manually */ }
}

server.on('error', function (e) {
  if (e && e.code === 'EADDRINUSE') {
    console.error('Port ' + PORT + ' is already in use by another instance.');
    process.exit(2);
  }
  console.error('Server failed to start: ' + (e && e.message));
  process.exit(1);
});

server.listen(PORT, '127.0.0.1', function () {
  const url = 'http://localhost:' + PORT + '/';
  console.log('==================================================');
  console.log('  PubMed Workbench is running');
  console.log('  ' + url);
  console.log('  Your browser will open automatically; press Ctrl+C to stop');
  console.log('==================================================');
  setTimeout(function () { openBrowser(url); }, 800);
});
