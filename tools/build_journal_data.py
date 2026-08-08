# PubMed-tracker - PubMed multi-domain literature tracker
# Copyright (C) 2026 yeahzelin <yeahzelin@gmail.com>
#
# SPDX-License-Identifier: GPL-3.0-or-later
# This file is part of PubMed-tracker, distributed WITHOUT ANY WARRANTY.
# See the LICENSE file (GNU GPL v3) for the full terms.
"""Build journal-rank-data: fetch upstream ShowJCR raw CSVs, join, split by category.

Upstream : https://github.com/hitfyd/ShowJCR  (GPL-3.0)
Output   : journal-data-out/
             manifest.json
             README.md
             data/<edition>/<group-slug>.csv

Design notes
------------
* CAS "upgraded" tables carry no impact factor (they use a transcendence index),
  so IF/Quartile must be joined in from the JCR table by ISSN.
* Category labels ship with the data (21 majors / ~285 minors). No classifier
  needs to be trained -- splitting is a group-by.
* Minor categories are NOT emitted as separate files. A major-category CSV is
  at most ~0.5 MB (~130 KB over the wire once gzipped), and every row carries
  its minor-category ids, so the front end filters locally. This keeps the
  repository at ~45 files instead of ~600.

Usage:  python tools/build_journal_data.py [--cache _tmp_probe]
"""

import argparse
import csv
import io
import json
import os
import re
import sys
import unicodedata
import urllib.request
from collections import Counter, OrderedDict

UPSTREAM_DIR = (
    'https://raw.githubusercontent.com/hitfyd/ShowJCR/master/'
    '%E4%B8%AD%E7%A7%91%E9%99%A2%E5%88%86%E5%8C%BA%E8%A1%A8%E5%8F%8A'
    'JCR%E5%8E%9F%E5%A7%8B%E6%95%B0%E6%8D%AE%E6%96%87%E4%BB%B6'
)
UPSTREAM_REPO = 'https://github.com/hitfyd/ShowJCR'

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'journal-data-out')

# Fixed slugs for the 21 CAS major categories. Keeping them stable matters:
# they become URL path segments the web app caches against.
MAJOR_SLUG = {
    '医学': 'medicine',
    '社会学': 'sociology',
    '工程技术': 'engineering',
    '文学': 'literature',
    '生物学': 'biology',
    '管理学': 'management',
    '农林科学': 'agriculture',
    '教育学': 'education',
    '数学': 'mathematics',
    '哲学': 'philosophy',
    '历史学': 'history',
    '经济学': 'economics',
    '计算机科学': 'computer-science',
    '心理学': 'psychology',
    '地球科学': 'geoscience',
    '环境科学与生态学': 'environment',
    '材料科学': 'materials',
    '化学': 'chemistry',
    '艺术学': 'art',
    '物理与天体物理': 'physics',
    '综合性期刊': 'multidisciplinary',
    '法学': 'law',
    '天文学': 'astronomy',
}

CSV_COLUMNS = ['name', 'cnname', 'issn', 'if', 'quartile', 'cas', 'top', 'sub', 'warn']


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------

def log(msg):
    sys.stdout.write(msg + '\n')
    sys.stdout.flush()


def fetch(fname, cache_dir):
    """Download an upstream CSV, caching it on disk."""
    if cache_dir:
        os.makedirs(cache_dir, exist_ok=True)
        local = os.path.join(cache_dir, fname)
        if os.path.exists(local) and os.path.getsize(local) > 0:
            log('  cached  %s (%.1f KB)' % (fname, os.path.getsize(local) / 1024.0))
            with open(local, 'r', encoding='utf-8', errors='replace') as f:
                return f.read()
    url = UPSTREAM_DIR + '/' + fname
    log('  fetch   %s' % fname)
    req = urllib.request.Request(url, headers={'User-Agent': 'journal-rank-data/1.0'})
    with urllib.request.urlopen(req, timeout=180) as resp:
        raw = resp.read().decode('utf-8', errors='replace')
    if cache_dir:
        with open(os.path.join(cache_dir, fname), 'w', encoding='utf-8') as f:
            f.write(raw)
    return raw


def fetch_url(url, cache_dir, fname):
    """Download an arbitrary text file, caching it on disk."""
    if cache_dir:
        os.makedirs(cache_dir, exist_ok=True)
        local = os.path.join(cache_dir, fname)
        if os.path.exists(local) and os.path.getsize(local) > 0:
            with open(local, 'r', encoding='utf-8', errors='replace') as f:
                return f.read()
    req = urllib.request.Request(url, headers={'User-Agent': 'journal-rank-data/1.0'})
    with urllib.request.urlopen(req, timeout=120) as resp:
        raw = resp.read().decode('utf-8', errors='replace')
    if cache_dir:
        with open(os.path.join(cache_dir, fname), 'w', encoding='utf-8') as f:
            f.write(raw)
    return raw


def emit_license(cache_dir, out_dir):
    """The data is derived from a GPL-3.0 work, so the mirror must carry the licence."""
    try:
        text = fetch_url('https://www.gnu.org/licenses/gpl-3.0.txt', cache_dir, 'gpl-3.0.txt')
    except Exception as exc:
        log('  ! GPL text unavailable (%s); writing a pointer instead' % exc)
        text = ('This work is licensed under the GNU General Public License v3.0.\n'
                'Full text: https://www.gnu.org/licenses/gpl-3.0.txt\n')
    with open(os.path.join(out_dir, 'LICENSE'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    log('  LICENSE (%.1f KB)' % (len(text.encode('utf-8')) / 1024.0))


def rows_of(text):
    # Some upstream files ship a UTF-8 BOM; left in place it corrupts the first
    # header name ('\ufeffJournal') and silently drops every row of that file.
    return list(csv.DictReader(io.StringIO(text.lstrip('\ufeff'))))


def norm_issn(s):
    t = re.sub(r'[^0-9X]', '', (s or '').upper())
    return t[:4] + '-' + t[4:] if len(t) == 8 else ''


def norm_name(s):
    """Aggressive name key used only for matching the warning lists."""
    s = unicodedata.normalize('NFKD', (s or ''))
    return re.sub(r'[^a-z0-9]+', '', s.lower())


def slugify(s):
    s = unicodedata.normalize('NFKD', (s or ''))
    s = re.sub(r'[^A-Za-z0-9]+', '-', s).strip('-').lower()
    return re.sub(r'-{2,}', '-', s) or 'misc'


def split_bilingual(s):
    """'DENTISTRY, ORAL SURGERY & MEDICINE 牙科与口腔外科' -> (en, zh)."""
    s = (s or '').strip()
    if not s:
        return '', ''
    m = re.search(r'[\u4e00-\u9fff]', s)
    if not m:
        return s, ''
    return s[:m.start()].strip().rstrip(',').strip(), s[m.start():].strip()


def lead_int(s):
    m = re.match(r'\s*(\d+)', s or '')
    return int(m.group(1)) if m else 0


def to_float(s):
    s = (s or '').strip()
    if not s or s.upper() in ('N/A', 'NA', '-', '—'):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def best_q(vals):
    qs = sorted(v.strip().upper() for v in vals if re.match(r'^\s*Q[1-4]\s*$', v or ''))
    return qs[0] if qs else ''


# --------------------------------------------------------------------------
# sources
# --------------------------------------------------------------------------

def load_jcr(cache, year=2025):
    """ISSN -> {'if': float|None, 'q': 'Q1'..}"""
    text = fetch('JCR%d-UTF8.csv' % year, cache)
    idx = {}
    n = 0
    for r in rows_of(text):
        ifv = to_float(r.get('IF(%d)' % year))
        q = best_q([r.get('IF Quartile(%d)_%d' % (year, i), '') for i in range(1, 7)])
        rec = {'if': ifv, 'q': q}
        for key in (norm_issn(r.get('ISSN')), norm_issn(r.get('EISSN'))):
            if key:
                idx[key] = rec
        n += 1
    log('  JCR%d: %d journals, %d issn keys' % (year, n, len(idx)))
    return idx


def load_warnings(cache, years=(2025, 2024, 2023)):
    """normalised journal name -> 'reason (year)'"""
    out = {}
    for y in years:
        try:
            text = fetch('GJQKYJMD%d.csv' % y, cache)
        except Exception as exc:
            log('  ! warning list %d unavailable: %s' % (y, exc))
            continue
        cnt = 0
        for r in rows_of(text):
            name = (r.get('Journal') or '').strip()
            if not name:
                continue
            reason = ''
            for k, v in r.items():
                if k and k != 'Journal' and v and v.strip():
                    reason = v.strip()
                    break
            key = norm_name(name)
            # keep the most recent year only
            if key not in out:
                out[key] = '%s (%d)' % (reason or '预警', y)
            cnt += 1
        log('  warnings %d: %d entries' % (y, cnt))
    return out


def load_cnnames(cache, year=2026):
    """ISSN -> Chinese journal title.

    Only the XR table carries 中文刊名 upstream (about three dozen rows, all
    China-published journals). The CAS table has no such column at all, so we
    cross-fill it by ISSN — otherwise the cnname column would be dead weight
    in one of the two editions.
    """
    out = {}
    try:
        text = fetch('XR%d-UTF8.csv' % year, cache)
    except Exception as exc:
        log('  ! cnname source unavailable: %s' % exc)
        return out
    for r in rows_of(text):
        cn = (r.get('中文刊名') or '').strip()
        if not cn:
            continue
        for k in (norm_issn(r.get('ISSN')), norm_issn(r.get('EISSN'))):
            if k:
                out[k] = cn
    log('  cnnames: %d issn keys' % len(out))
    return out


# --------------------------------------------------------------------------
# edition builders -> list of record dicts
# --------------------------------------------------------------------------

def is_top(*vals):
    """Top-journal flag. CAS writes 是/否, XR writes Top/— for the same idea."""
    for v in vals:
        if (v or '').strip() in ('是', 'Top', 'TOP', 'Y', 'YES'):
            return 1
    return 0


def build_cas(cache, jcr, warn, cnnames=None, year=2025):
    text = fetch('FQBJCR%d-UTF8.csv' % year, cache)
    recs = []
    for r in rows_of(text):
        issns = [x for x in (norm_issn(p) for p in (r.get('ISSN/EISSN') or '').split('/')) if x]
        issns = list(OrderedDict.fromkeys(issns))
        j = None
        for k in issns:
            if k in jcr:
                j = jcr[k]
                break
        major = (r.get('大类') or '').strip()
        if not major:
            continue
        subs = []
        for i in range(1, 7):
            en, zh = split_bilingual(r.get('小类%d' % i))
            if en or zh:
                subs.append((en, zh))
        name = (r.get('Journal') or '').strip()
        cn = ''
        for k in issns:
            if cnnames and k in cnnames:
                cn = cnnames[k]
                break
        recs.append({
            'name': name,
            'cnname': cn,
            'issns': issns,
            'if': (j or {}).get('if'),
            'q': (j or {}).get('q', ''),
            'cas': lead_int(r.get('大类分区')),
            'top': is_top(r.get('Top')),
            'majors': [major],
            'subs': subs,
            'warn': warn.get(norm_name(name), ''),
        })
    return recs


def build_xr(cache, jcr, warn, year=2026):
    text = fetch('XR%d-UTF8.csv' % year, cache)
    recs = []
    for r in rows_of(text):
        issns = [x for x in (norm_issn(r.get('ISSN')), norm_issn(r.get('EISSN'))) if x]
        issns = list(OrderedDict.fromkeys(issns))
        j = None
        for k in issns:
            if k in jcr:
                j = jcr[k]
                break
        majors = []
        for key in ('大类中文名', '大类2中文名'):
            v = (r.get(key) or '').strip()
            if v and v not in majors:
                majors.append(v)
        if not majors:
            continue
        subs = []
        for i in range(1, 7):
            en = (r.get('小类%d英文名' % i) or '').strip()
            zh = (r.get('小类%d中文名' % i) or '').strip()
            if en or zh:
                subs.append((en, zh))
        name = (r.get('Journal') or r.get('刊名') or '').strip()
        flag = (r.get('预警标记') or '').strip()
        if flag.lower() == 'under review':
            flag = '在评 / Under Review (%d)' % year
        recs.append({
            'name': name,
            'cnname': (r.get('中文刊名') or '').strip(),
            'issns': issns,
            'if': (j or {}).get('if'),
            'q': (j or {}).get('q', ''),
            'cas': lead_int(r.get('大类新锐分区')),
            'top': is_top(r.get('Top'), r.get('大类2Top')),
            'majors': majors,
            'subs': subs,
            'warn': flag or warn.get(norm_name(name), ''),
        })
    return recs


# --------------------------------------------------------------------------
# emit
# --------------------------------------------------------------------------

def emit_edition(ed_id, label, note, recs, out_dir):
    """Write one CSV per major category, return the manifest fragment."""
    # 1. assign stable numeric ids to minor categories
    sub_key = OrderedDict()
    sub_rev = {}
    for rec in recs:
        for en, zh in rec['subs']:
            k = (en, zh)
            if k not in sub_key:
                sub_key[k] = len(sub_key) + 1
                sub_rev[sub_key[k]] = k
    sub_count = Counter()
    sub_spread = {}  # minor id -> Counter of major slugs holding its rows

    for rec in recs:
        ids = []
        for en, zh in rec['subs']:
            sid = sub_key[(en, zh)]
            ids.append(sid)
            sub_count[sid] += 1
            slugs = [MAJOR_SLUG.get(m) or slugify(m) for m in rec['majors']]
            sub_spread.setdefault(sid, Counter()).update(slugs)
        rec['sub_ids'] = ids

    # 2. bucket records by major category
    buckets = OrderedDict()
    for rec in recs:
        for m in rec['majors']:
            buckets.setdefault(m, []).append(rec)

    ed_dir = os.path.join(out_dir, 'data', ed_id)
    os.makedirs(ed_dir, exist_ok=True)

    groups = []
    for major, items in sorted(buckets.items(), key=lambda kv: -len(kv[1])):
        slug = MAJOR_SLUG.get(major) or slugify(major)
        path = os.path.join(ed_dir, slug + '.csv')
        items.sort(key=lambda r: (r['cas'] or 9, -(r['if'] or 0), r['name']))
        with open(path, 'w', encoding='utf-8', newline='') as f:
            w = csv.writer(f, lineterminator='\n')
            w.writerow(CSV_COLUMNS)
            for r in items:
                w.writerow([
                    r['name'], r['cnname'], ';'.join(r['issns']),
                    '' if r['if'] is None else ('%g' % r['if']),
                    r['q'], r['cas'] or '', r['top'] or '',
                    '|'.join(str(i) for i in r['sub_ids']), r['warn'],
                ])
        size = os.path.getsize(path)

        # Minor categories are nested under their dominant major so the UI tree
        # stays a tree. But a minor can straddle up to ~16 majors, so record the
        # full file spread: selecting a minor must pull every file holding its
        # rows, otherwise coverage silently drops to ~83%.
        local = Counter()
        for r in items:
            for sid in r['sub_ids']:
                local[sid] += 1
        subs = []
        for sid, _n in local.most_common():
            if sub_spread[sid].most_common(1)[0][0] != slug:
                continue
            en, zh = sub_rev[sid]
            subs.append({
                'id': sid, 'en': en, 'zh': zh or en,
                'n': sub_count[sid],
                'f': dict(sub_spread[sid]),
            })

        groups.append({
            'id': slug, 'label': major, 'n': len(items),
            'file': 'data/%s/%s.csv' % (ed_id, slug),
            'bytes': size, 'subs': subs,
        })
        log('    %-18s %5d journals  %7.1f KB  %3d subs' % (slug, len(items), size / 1024.0, len(subs)))

    withif = sum(1 for r in recs if r['if'] is not None)
    return {
        'id': ed_id,
        'label': label,
        'note': note,
        'total': len(recs),
        'withIF': withif,
        'columns': CSV_COLUMNS,
        'groups': groups,
    }


README_TMPL = """# journal-rank-data

Machine-readable journal ranking tables, split by subject category, for use as an
online lookup source in web tools.

Generated {stamp} by `tools/build_journal_data.py`.

## Editions

{editions}

## Layout

```
manifest.json                 index of editions / categories / file sizes
data/<edition>/<slug>.csv     one file per major category
```

## CSV columns

| column | meaning |
|---|---|
| `name` | journal title |
| `cnname` | Chinese title, when the source provides one |
| `issn` | ISSN and EISSN, `;`-separated |
| `if` | Journal Impact Factor (JCR {jcryear}), blank when unmatched |
| `quartile` | best JCR quartile across the journal's categories (`Q1`..`Q4`) |
| `cas` | major-category partition, `1`..`4` (1 is best) |
| `top` | `1` when flagged as a Top journal |
| `sub` | minor-category ids, `|`-separated; resolve via `manifest.json` |
| `warn` | non-empty when the journal appears on a watch list |

Minor categories are not separate files. Every row carries its minor-category
ids, so a client fetches one major-category CSV and filters locally.

A minor category can straddle several majors (`COMPUTER SCIENCE,
INTERDISCIPLINARY APPLICATIONS` appears under 16 of them). Each entry in
`manifest.json` therefore carries `n`, the global journal count, and `f`, a map
of `major-slug -> count` listing every file that holds its rows. To select a
minor category correctly, fetch all files named in `f` and filter by id —
nesting alone would only reach about 83% of the rows.

## Fetching

```
https://cdn.jsdelivr.net/gh/{repo}@main/manifest.json
https://raw.githubusercontent.com/{repo}/main/manifest.json
```

Both serve `Access-Control-Allow-Origin: *`, so browsers can read them directly.

## Provenance and licence

All source data is taken verbatim from [hitfyd/ShowJCR]({upstream}) and
reshaped; no values are altered. That project is GPL-3.0, and this derived
dataset is redistributed under the same terms. Underlying rankings belong to
their respective publishers (Chinese Academy of Sciences NSLC, Clarivate JCR).
For evaluation reference only -- not an authoritative citation source.
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cache', default=os.path.join(ROOT, '_tmp_probe'))
    ap.add_argument('--repo', default='yeahzelin/journal-rank-data')
    args = ap.parse_args()

    log('==> sources')
    jcr = load_jcr(args.cache, 2025)
    warn = load_warnings(args.cache)
    cnnames = load_cnnames(args.cache, 2026)

    os.makedirs(OUT, exist_ok=True)
    editions = []

    log('==> edition cas2025')
    recs = build_cas(args.cache, jcr, warn, cnnames, 2025)
    log('  %d records' % len(recs))
    editions.append(emit_edition(
        'cas2025',
        '中科院分区表升级版 2025',
        '大类分区 1-4 区来自中科院文献情报中心；影响因子与 Q 分区由 JCR 2025 按 ISSN 关联补入。',
        recs, OUT))

    log('==> edition xr2026')
    recs = build_xr(args.cache, jcr, warn, 2026)
    log('  %d records' % len(recs))
    editions.append(emit_edition(
        'xr2026',
        '新锐期刊分区表 2026',
        '大类分区为新锐分区 1-4 区，附中文刊名与期刊预警标记；影响因子与 Q 分区同样取自 JCR 2025。',
        recs, OUT))

    stamp = __import__('datetime').date.today().isoformat()
    manifest = {
        'schema': 1,
        'name': 'journal-rank-data',
        'updated': stamp,
        'upstream': UPSTREAM_REPO,
        'license': 'GPL-3.0',
        'editions': editions,
    }
    with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, separators=(',', ':'))

    ed_md = '\n'.join(
        '- **%s** (`%s`) — %d journals across %d categories, %d with an impact factor.'
        % (e['label'], e['id'], e['total'], len(e['groups']), e['withIF'])
        for e in editions)
    with open(os.path.join(OUT, 'README.md'), 'w', encoding='utf-8') as f:
        f.write(README_TMPL.format(stamp=stamp, editions=ed_md, jcryear=2025,
                                   repo=args.repo, upstream=UPSTREAM_REPO))

    emit_license(args.cache, OUT)

    total = sum(
        os.path.getsize(os.path.join(dp, fn))
        for dp, _, fns in os.walk(OUT) for fn in fns)
    nfiles = sum(len(fns) for _, _, fns in os.walk(OUT))
    log('==> done: %d files, %.2f MB in %s' % (nfiles, total / 1048576.0, OUT))
    log('    manifest %.1f KB' % (os.path.getsize(os.path.join(OUT, 'manifest.json')) / 1024.0))
    return 0


if __name__ == '__main__':
    sys.exit(main())
