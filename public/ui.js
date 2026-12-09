/* Presentation helpers: greeting, quick actions, savings-rate mirror. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var h = new Date().getHours();
  $('greeting').textContent = (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + '. Let\u2019s get to work.';
  $('today').textContent = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });

  function go(id, focusId) {
    var el = $(id);
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (focusId) setTimeout(function () { $(focusId).focus({ preventScroll: true }); }, 350);
  }
  function setType(v) {
    var r = document.querySelector('input[name="type"][value="' + v + '"]');
    r.checked = true;
    r.dispatchEvent(new Event('change', { bubbles: true }));
  }
  document.querySelector('.quick').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-q]');
    if (!b) return;
    var q = b.getAttribute('data-q');
    if (q === 'income' || q === 'expense') { setType(q); go('add', 'txAmount'); }
    else if (q === 'budget') go('budget', 'budgetTotal');
    else $('exportBtn').click();
  });

  // keep the second savings-rate tile in sync with the main one
  var src = $('sumRate'), dst = $('sumRate2');
  function sync() { dst.textContent = src.textContent; }
  new MutationObserver(sync).observe(src, { childList: true, characterData: true, subtree: true });
  sync();
})();
