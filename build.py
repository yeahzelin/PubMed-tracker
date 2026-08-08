# PubMed-tracker - PubMed multi-domain literature tracker
# Copyright (C) 2026 yeahzelin <yeahzelin@gmail.com>
#
# SPDX-License-Identifier: GPL-3.0-or-later
# This file is part of PubMed-tracker, distributed WITHOUT ANY WARRANTY.
# See the LICENSE file (GNU GPL v3) for the full terms.
"""Build the single-file workbench HTML from src/ parts.

Usage:  python build.py
Output: dist/pubmed-workbench.html
"""
import os
import re
import sys
import datetime

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'src')
DIST = os.path.join(ROOT, 'dist')

JS_ORDER = [
    'util.js',
    'i18n.js',
    'journals.js',
    'store.js',
    'pubmed.js',
    'scoring.js',
    'biblio.js',
    'ai.js',
    'charts.js',
    'render.js',
    'settings.js',
    'app.js',
]


def read(path):
    with open(path, 'r', encoding='utf-8') as f:
        return f.read()


def main():
    shell = read(os.path.join(SRC, 'shell.html'))
    css = read(os.path.join(SRC, 'style.css'))

    js_parts = []
    for name in JS_ORDER:
        p = os.path.join(SRC, 'js', name)
        if not os.path.exists(p):
            print('  ! missing %s' % name)
            continue
        body = read(p)
        js_parts.append('/* ===== %s ===== */\n%s' % (name, body))
    js = '\n\n'.join(js_parts)

    stamp = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')

    out = shell.replace('/*__CSS__*/', css)
    out = out.replace('/*__JS__*/', js)
    out = out.replace('__BUILD__', stamp)

    # sanity: no placeholder left, no external refs
    leftovers = [t for t in ('/*__CSS__*/', '/*__JS__*/', '__BUILD__') if t in out]
    if leftovers:
        print('FAIL unresolved placeholders: %s' % leftovers)
        return 1

    # Reject external *resource* references so the artifact stays offline-capable.
    # Plain hyperlinks (<a href="https://...">) are allowed on purpose: the footer
    # and the About panel must link to the author, the source repo and the license.
    res_tags = r'(?:script|link|img|iframe|source|video|audio|embed|object|track)'
    bad = re.findall(
        r'<' + res_tags + r'\b[^>]*?(?:src|href|data)\s*=\s*["\'](?:https?:)?//[^"\']+',
        out, re.I)
    bad += re.findall(r'url\(\s*["\']?(?:https?:)?//[^)]+', out, re.I)
    bad = [b for b in bad if 'ncbi.nlm.nih.gov' not in b]
    if bad:
        print('FAIL external resource reference found: %s' % bad[:5])
        return 1

    # The single file is the primary distribution form, so it must carry the
    # copyright / license notices required by GPL-3.0.
    for token in ('Copyright (C) 2026 yeahzelin',
                  'SPDX-License-Identifier: GPL-3.0-or-later'):
        if token not in out:
            print('FAIL missing legal notice in artifact: %s' % token)
            return 1

    os.makedirs(DIST, exist_ok=True)
    target = os.path.join(DIST, 'pubmed-workbench.html')
    with open(target, 'w', encoding='utf-8') as f:
        f.write(out)

    # index.html is the same artifact under the name static hosts serve by
    # default; write it here so the two copies can never drift apart.
    mirror = os.path.join(DIST, 'index.html')
    with open(mirror, 'w', encoding='utf-8') as f:
        f.write(out)

    size = os.path.getsize(target)
    print('OK  %s  (%.1f KB)' % (target, size / 1024.0))
    print('OK  %s  (mirror)' % mirror)
    return 0


if __name__ == '__main__':
    sys.exit(main())
