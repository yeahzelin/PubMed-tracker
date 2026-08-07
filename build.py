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

    bad = re.findall(r'(?:src|href)\s*=\s*["\'](https?:)?//[^"\']+', out)
    bad = [b for b in bad if 'ncbi.nlm.nih.gov' not in b]
    if bad:
        print('FAIL external resource reference found: %s' % bad[:5])
        return 1

    os.makedirs(DIST, exist_ok=True)
    target = os.path.join(DIST, 'pubmed-workbench.html')
    with open(target, 'w', encoding='utf-8') as f:
        f.write(out)

    size = os.path.getsize(target)
    print('OK  %s  (%.1f KB)' % (target, size / 1024.0))
    return 0


if __name__ == '__main__':
    sys.exit(main())
