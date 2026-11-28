#!/usr/bin/env python3
"""
CLEXYT / CLEVITA - push the website live
========================================
Double-click this file, or run:   python push.py

What it does, in order:
  1. Updates the "See the Apps" media list (images/examples/manifest.json)
     from whatever you dropped into images/examples/<app>/
  2. Updates the photo gallery list (runs update_gallery.py)
  3. Shows you every file that changed and asks before doing anything
  4. Saves (commits) the changes and pushes them to GitHub
  5. Netlify picks it up and the live site updates in 1-3 minutes

Nothing is pushed until you type  y
"""

import json
import os
import subprocess
import sys
from datetime import datetime

SITE = os.path.dirname(os.path.abspath(__file__))
EXAMPLES = os.path.join(SITE, 'images', 'examples')
APPS = ['eggsact', 'feedalot', 'analysis', 'servers']

IMAGE_EXT = {'.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif'}
VIDEO_EXT = {'.mp4', '.webm', '.mov'}
WARN_MB = 25     # files bigger than this make the site slow to load
LIMIT_MB = 95    # GitHub refuses files over 100 MB


def git(*args, check=True, capture=False):
    """Run one git command inside the site folder."""
    return subprocess.run(['git', *args], cwd=SITE, check=check,
                          text=True, capture_output=capture)


def git_out(*args):
    return git(*args, capture=True).stdout.strip()


def ask(question):
    try:
        return input(question).strip().lower()
    except EOFError:
        return ''


def finish(code=0):
    # keep the window open when the file was double-clicked
    if os.name == 'nt':
        ask('\nPress Enter to close...')
    sys.exit(code)


def build_examples_manifest():
    """Scan images/examples/<app>/ and write the list the page reads."""
    manifest = {'_updated': datetime.now().isoformat(timespec='seconds')}
    too_big = []
    print('See the Apps media:')
    for app in APPS:
        folder = os.path.join(EXAMPLES, app)
        os.makedirs(folder, exist_ok=True)
        images, videos = [], []
        for name in sorted(os.listdir(folder)):
            path = os.path.join(folder, name)
            if not os.path.isfile(path):
                continue
            ext = os.path.splitext(name)[1].lower()
            size_mb = os.path.getsize(path) / (1024 * 1024)
            if ext in IMAGE_EXT or ext in VIDEO_EXT:
                if size_mb > LIMIT_MB:
                    too_big.append((app, name, size_mb))
                    continue
                if size_mb > WARN_MB:
                    print(f'   note: {app}/{name} is {size_mb:.0f} MB, it will load slowly')
                (images if ext in IMAGE_EXT else videos).append(name)
        manifest[app] = {'images': images, 'videos': videos}
        print(f'   {app:9s} {len(images)} image(s), {len(videos)} video(s)')

    with open(os.path.join(EXAMPLES, 'manifest.json'), 'w', encoding='utf-8') as fp:
        json.dump(manifest, fp, indent=2)

    if too_big:
        print('\nThese files are too big for GitHub (over 100 MB) and were left out:')
        for app, name, mb in too_big:
            print(f'   {app}/{name}  ({mb:.0f} MB)')
        print('Shrink them (e.g. export the video at 720p) and run push.py again.')
        print('Move them out of the folder for now, or the push will fail.')
        finish(1)


def build_gallery_manifest():
    script = os.path.join(SITE, 'update_gallery.py')
    if os.path.exists(script):
        print('\nPhoto gallery:')
        env = dict(os.environ, PYTHONIOENCODING='utf-8')
        subprocess.run([sys.executable, script], cwd=SITE, env=env,
                       capture_output=True, text=True, encoding='utf-8',
                       errors='replace')
        print('   gallery list updated')


def main():
    os.chdir(SITE)
    print('=' * 52)
    print(' Push the website live')
    print('=' * 52)

    try:
        branch = git_out('rev-parse', '--abbrev-ref', 'HEAD')
    except (subprocess.CalledProcessError, FileNotFoundError):
        print('Git is not set up in this folder. Nothing was pushed.')
        finish(1)

    build_examples_manifest()
    build_gallery_manifest()

    # Work in progress lives on site-refresh; the live site is main.
    if branch != 'main':
        print(f'\nYou are on the "{branch}" branch, the live site is "main".')
        if ask(f'Save changes here, then put "{branch}" live on main? (y/n) ') != 'y':
            print('Stopped. Nothing was pushed.')
            finish(0)

    changes = git_out('status', '--short')
    if changes:
        print('\nChanged files:')
        print(changes)
    else:
        print('\nNo changed files.')

    ahead = '0'
    if not changes:
        git('fetch', 'origin', check=False, capture=True)
        ahead = git_out('rev-list', '--count', 'origin/main..HEAD') or '0'
        if ahead == '0' and branch == 'main':
            print('The live site is already up to date. Nothing to push.')
            finish(0)

    if ask('\nPush this to the live site? (y/n) ') != 'y':
        print('Stopped. Nothing was pushed.')
        finish(0)

    if changes:
        msg = ask('Short note about this update (Enter to skip): ')
        msg = msg or f'site update {datetime.now():%Y-%m-%d %H:%M}'
        git('add', '-A')
        git('commit', '-m', msg)

    try:
        if branch != 'main':
            git('switch', 'main')
            git('merge', '--ff-only', branch)
        # pick up anything pushed from another computer/script first
        git('pull', '--rebase', 'origin', 'main')
        git('push', 'origin', 'main')
    except subprocess.CalledProcessError:
        print('\nThe push did not go through. Your changes are saved locally.')
        print('Copy the message above and send it to Claude to sort out.')
        finish(1)

    print('\nDone. Pushed to GitHub. The live site updates in 1-3 minutes.')
    print('On your phone, refresh the page (or close and reopen it) to see it.')
    finish(0)


if __name__ == '__main__':
    main()
