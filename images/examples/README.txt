Screenshots and demo videos for the "See the Apps" page (examples.html).

There is one folder per app:

  eggsact\    EGGSACT
  feedalot\   FeedAlot
  analysis\   Analysis Pack
  servers\    Server Setup & Hosting

How to add media:
  1. Drop images (.jpg .png .webp) or videos (.mp4 .webm) into the right folder.
  2. Run push.py (double-click it in the website folder).
  3. The site shows them in that app's section, shuffled each time the page loads.
     Until a folder has files, the section shows mock screens instead.

The file name becomes the caption ("Worker sign in.jpg" shows "Worker sign in").
Phone screenshots in portrait look best. Keep images under ~500 KB and videos
short (under ~25 MB) so the page stays fast on mobile data.

manifest.json is written by push.py. Don't edit it by hand.
