// Runs before the first paint of Play, Friends, Profile and Settings (a classic script in <head>,
// so it is listening when the browser reveals the page). A page reached by a tab move slides in
// from that side (base.css has the motion); any other arrival between these pages stays instant.
// wayfinding.ts writes the direction just before a tab move.
(function () {
  function take() {
    try {
      var d = sessionStorage.getItem('gg-tab-in');
      sessionStorage.removeItem('gg-tab-in');
      return d === 'next' || d === 'prev' ? d : null;
    } catch (e) {
      return null;
    }
  }
  addEventListener('pagereveal', function (e) {
    var vt = e.viewTransition;
    var dir = take();
    if (!vt) return;
    if (!dir || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      vt.skipTransition();
      return;
    }
    var root = document.documentElement;
    root.setAttribute('data-tab-in', dir);
    vt.finished.finally(function () {
      root.removeAttribute('data-tab-in');
    });
  });
})();
