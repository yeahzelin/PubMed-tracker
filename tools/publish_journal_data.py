# PubMed-tracker - PubMed multi-domain literature tracker
# Copyright (C) 2026 yeahzelin <yeahzelin@gmail.com>
#
# SPDX-License-Identifier: GPL-3.0-or-later
# This file is part of PubMed-tracker, distributed WITHOUT ANY WARRANTY.
# See the LICENSE file (GNU GPL v3) for the full terms.
"""Publish journal-data-out/ to a GitHub repository.

The data directory is a generated mirror, not source code: every run of
build_journal_data.py rewrites it wholesale. So this script keeps a single
commit on the branch and force-pushes, instead of accumulating history for
a 3 MB blob set.

The git metadata lives in .git-publish/ next to the data (outside the pushed
tree) so the workspace's own version control, if any, stays untouched.

Prerequisites
-------------
* git on PATH (Git for Windows ships Git Credential Manager, which will pop a
  browser sign-in on the first push).
* The target repository must already exist on GitHub. Create it empty --
  no README, no .gitignore, no licence -- at https://github.com/new

Usage
-----
    python tools/publish_journal_data.py                       # dry run
    python tools/publish_journal_data.py --push                # really push
    python tools/publish_journal_data.py --push --repo me/data --branch main
"""

import argparse
import os
import shutil
import subprocess
import sys
import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'journal-data-out')
GITDIR = os.path.join(ROOT, '.git-publish')


def log(msg):
    sys.stdout.write(msg + '\n')
    sys.stdout.flush()


def git(*args, **kw):
    """Run git against the data tree with an out-of-tree .git directory."""
    cmd = ['git', '--git-dir', GITDIR, '--work-tree', DATA] + list(args)
    check = kw.pop('check', True)
    res = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8',
                         errors='replace')
    if res.stdout.strip():
        log('    ' + res.stdout.strip().replace('\n', '\n    '))
    if check and res.returncode != 0:
        log('    ' + (res.stderr or '').strip().replace('\n', '\n    '))
        raise SystemExit('git %s failed (exit %d)' % (args[0], res.returncode))
    return res


def survey():
    files, total = 0, 0
    for dp, dns, fns in os.walk(DATA):
        dns[:] = [d for d in dns if d != '.git']
        for fn in fns:
            files += 1
            total += os.path.getsize(os.path.join(dp, fn))
    return files, total


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--repo', default='yeahzelin/journal-rank-data',
                    help='owner/repo, or a full https:// remote URL')
    ap.add_argument('--branch', default='main')
    ap.add_argument('--message', default='')
    ap.add_argument('--push', action='store_true',
                    help='actually push; without it the script only reports')
    ap.add_argument('--fresh', action='store_true',
                    help='discard .git-publish/ and start over')
    args = ap.parse_args()

    if not os.path.isdir(DATA):
        raise SystemExit('missing %s -- run tools/build_journal_data.py first' % DATA)

    files, total = survey()
    log('==> payload: %d files, %.2f MB' % (files, total / 1048576.0))
    if total > 90 * 1048576:
        raise SystemExit('payload above GitHub comfort limits; aborting')

    remote = args.repo
    if not remote.startswith('http'):
        remote = 'https://github.com/%s.git' % remote

    if not args.push:
        log('==> dry run. Would push to %s (branch %s)' % (remote, args.branch))
        log('    Create the repository first (empty, no README) at https://github.com/new')
        log('    Then re-run with --push')
        return 0

    if args.fresh and os.path.isdir(GITDIR):
        shutil.rmtree(GITDIR)

    if not os.path.isdir(GITDIR):
        log('==> git init')
        subprocess.run(['git', 'init', '--bare', GITDIR], check=True,
                       capture_output=True)
        git('config', 'core.autocrlf', 'false')
        git('config', 'core.bare', 'false')

    # identity: fall back to a bot identity if the machine has none configured
    if not subprocess.run(['git', 'config', 'user.email'],
                          capture_output=True, text=True).stdout.strip():
        git('config', 'user.email', 'journal-rank-data@localhost')
        git('config', 'user.name', 'journal-rank-data builder')

    git('remote', 'remove', 'origin', check=False)
    git('remote', 'add', 'origin', remote)

    log('==> staging')
    git('add', '--all', '--force', DATA)

    stamp = datetime.datetime.now().strftime('%Y-%m-%d')
    msg = args.message or ('journal rank tables %s (%d files, %.2f MB)'
                           % (stamp, files, total / 1048576.0))
    log('==> commit')
    git('checkout', '-B', args.branch, check=False)
    res = git('commit', '-m', msg, check=False)
    if res.returncode != 0 and 'nothing to commit' not in (res.stdout + res.stderr):
        log('    ' + (res.stderr or '').strip())
        raise SystemExit('commit failed')

    log('==> push (force) -> %s %s' % (remote, args.branch))
    log('    A browser sign-in may appear on first use.')
    res = git('push', '--force', 'origin', args.branch, check=False)
    if res.returncode != 0:
        log('    ' + (res.stderr or '').strip())
        log('')
        log('    If this says "Repository not found", create it first (empty) at:')
        log('      https://github.com/new')
        raise SystemExit(1)

    owner_repo = args.repo if not args.repo.startswith('http') else args.repo
    log('')
    log('==> done. The web app can now point at:  %s' % owner_repo)
    log('    jsDelivr: https://cdn.jsdelivr.net/gh/%s@%s/manifest.json'
        % (owner_repo, args.branch))
    log('    (jsDelivr caches for ~12 h; use ?_=<timestamp> to bust it after an update)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
