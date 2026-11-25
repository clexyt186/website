/* ═══════════════════════════════════════════════════════════════
   DEV ONLY: THEME SWITCHER. DELETE BEFORE PUSHING.
   To remove: delete this file and the one line
     <script src="theme-dev.js"></script>   <!-- DEV ONLY -->
   from the <head> of each page (search for "theme-dev.js").
   Then set the chosen theme on each page's <html data-theme="...">.

   Shift+T cycles A (Current) → B (Split) → C (Bold).
   The choice is remembered in localStorage so it follows you
   across pages while you compare.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  var THEMES = ['A', 'B', 'C'];
  var NAMES  = { A: 'A · Current', B: 'B · Split', C: 'C · Bold' };
  var html = document.documentElement;

  function get() { try { return localStorage.getItem('clxDevTheme'); } catch (e) { return null; } }
  function set(t) { try { localStorage.setItem('clxDevTheme', t); } catch (e) {} }

  var saved = get();
  if (THEMES.indexOf(saved) !== -1) html.setAttribute('data-theme', saved);

  var badge;
  function showBadge() {
    if (!badge) {
      badge = document.createElement('div');
      badge.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483646;' +
        'font:700 11px/1 "Space Mono",monospace;letter-spacing:.08em;padding:7px 10px;' +
        'background:rgba(0,0,0,.8);color:#fff;border:1px solid var(--accent);border-radius:4px;' +
        'pointer-events:none;';
      document.body.appendChild(badge);
    }
    var t = html.getAttribute('data-theme') || 'A';
    badge.textContent = 'THEME ' + NAMES[t] + '  (Shift+T)';
  }

  document.addEventListener('keydown', function (e) {
    if (!e.shiftKey || (e.key !== 'T' && e.key !== 't')) return;
    var tag = (e.target && e.target.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag) || (e.target && e.target.isContentEditable)) return;
    var cur = html.getAttribute('data-theme') || 'A';
    var next = THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length];
    html.setAttribute('data-theme', next);
    set(next);
    showBadge();
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showBadge);
  else showBadge();
})();
/* ═══ END DEV ONLY ═══ */
