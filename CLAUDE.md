# CLEXYT / CLEVITA website

Static site (HTML/CSS/JS, no build step). Work happens on branch `site-refresh`; `main` is live.
`C:\Users\cletu\Desktop\clexyt-website-v2` is an old copy that matches `main` (audited 2026-11-27). Don't use it as a source.

## Rules (from the owner)
1. Plan first. Show the plan and wait for an explicit "go" before changing anything.
2. One change at a time, and commit each change on its own.
3. Never push without asking.
4. Shell: no `cd`, no pipes, no `;` / `&&` chains. Use Read/Grep/Glob for files, and run git as single plain commands (e.g. `git diff main..site-refresh -- booking.html`).
5. Copy rules: don't use elevate, seamless, cutting-edge, unlock, empower, revolutionize, next-level, solutions-driven, em dashes, or emoji bullets.
6. Don't touch these: booking page and its JS, Formspree, WhatsApp links, update_calendar.py, starfield.js logic, page transitions, games page, the quote generator, the soil-testing content.

## The plan
0. Sync check against clexyt-website-v2 (report only, never copy)
1. Homepage stats bar replaced with 3 text proofs (no counters)
2. Footer: (c) 2026, CLEVITA on tech/agri pages, CLEXYT Studio on photography
3. Nav: Photography, Portfolio, Apps & Systems, Agri & Research, Our Work, Contact, Book Now, plus "Here for vibes" kept
4. Homepage tech panel "from R6,000"; photo panel "From R800" + UP Faculty of Engineering credit
5. Section accents: amber photography, #00e5c7 apps, muted green agri, dark background; text contrast passes WCAG AA
6. Warp intro once per session + Skip button
7. Photography effects stronger, never covering photos or Book Now; prefers-reduced-motion respected
8. apps.html: 8 packages at exact prices (Trial Capture Kit R6,000 + R150/mo; Analysis Pack from R1,800; Sign-In R6,500 + R300/mo; Data Capture App from R15,000; Multi-User System R32,000 "Recommended"; Full Ops from R60,000; Server Setup R3,500; Hosting from R450/mo), anchor line "Agencies typically quote R50,000+ for a custom app", "Works anywhere" grid, proof line, WhatsApp + "Free 15-minute scoping call" on every card
9. Copy rules applied on all pages
10. Themes A/B/C with a Shift+T dev switcher, clearly marked for removal
11. Photography: full-width hero from own images, one "Book a shoot" button, bigger gallery with full-screen view + lazy-load, "From R800" + UP credit near the top
12. Untouched check (see rule 6)
13. No broken links or image paths

## Status (audit 2026-11-27)
- DONE: 1, 2, 3, 4, 6, 7, 8, 10, 11, 13
- PARTIAL 5: the accent colours only exist in themes B/C (style.css:44-62). Every page is set to `data-theme="A"`, which is cyan everywhere. `--muted` (style.css:18, white at 35% alpha) is about 3.1:1 on --ink, which fails AA, and it's used for body text site-wide (e.g. the proof strip, style.css:729). booking.html, games.html and portfolio.html have no `data-section` and don't load theme-dev.js.
- PARTIAL 9: no banned words, but many visible em dashes remain (page titles, consulting, examples, games, photography, services, booking). services.html:755 splits the soil-tier option text on the em dash, so lines 444-445 and 755 have to change together.
- 12: booking/games changed only in nav and footer (booking footer: Johannesburg to Pretoria). script.js: cursor colours now use CSS vars, and the stats counter was removed (item 1). starfield.js, update_calendar.py and sw.js are unchanged. Soil/quote content: colour-only changes. The old app price cards on services.html were replaced by a link box to apps.html.

## Follow-up (done 2026-11-27)
All six fixes are done and committed (not pushed): theme B fixed on the 7 themed pages, `--muted` at 55% (AA), visible em dashes removed, sw.js cache `clexyt-v3`, "Our Work page" wording, unused counter CSS removed, theme-dev.js deleted.

## Round 2 (done 2026-11-27, owner-approved, not pushed)
- Bank on booking + services: Standard Bank.
- "Our Work" renamed to "See the Apps".
- Nav split by side. Photo pages (photography, booking): CLEXYT logo, Photography / Portfolio / Contact / Book Now. Tech pages (apps, consulting, services, examples): CLEVITA logo, Apps & Systems / Agri & Research / See the Apps / Contact / Book consultation (WhatsApp). Homepage, contact and games keep the full menu.
- UP Faculty of Engineering credit removed everywhere (owner's request).
- examples.html: one section per package with screenshot/video placeholders that swap to real files in images/examples/ (see the README there). Every apps.html card has a "See example" link.
- booking.html: the owner OK'd visual and wording changes (amber, clearer steps). Its `<script>` is still untouched. The photography "Book This Session" links were fixed so each pre-selects the right package.
- Homepage panels: frosted text box. Mobile pass checked all 8 pages at 390px.
- To preview at phone width without a server: load pages in 390px iframes and screenshot them with headless Edge (a headless window can't go below about 500px).

## Round 3 (2026-11-28, not pushed)
- push.py: builds images/examples/manifest.json from the drop folders, runs update_gallery.py, shows changes, asks y/n, commits, pushes main (if on site-refresh it fast-forwards main first).
- Media drop folders: images/examples/{eggsact,feedalot,analysis,servers}/. examples.html shows those files shuffled, with a full-screen viewer; mock screens stay until a folder has files. The file name becomes the caption.
- Demos (sample data, clearly marked DEMO): demos/analysis/ (ANOVA + Tukey computed in the browser; open on a step with #step1..#step5) and demos/servers/ (simulated dashboard). Linked from examples.html.
- .gitignore keeps `*-OLD-*` backup folders out. _headers: no-cache for eggsact-worker/sw.js and the examples manifest.

## Still open (owner's call)
- games.html has no `data-theme`, so it still uses the old cyan look.
- Em dashes remain in the soil-testing and quote-generator text on services.html (383-475, 575, 755-824). services.html:755 splits the option text on the em dash, so 444-445 and 755 have to change together.
- The contact.html footer email differs from the other pages.
- Bump the sw.js `CACHE` name whenever style.css, script.js or index.html change.
