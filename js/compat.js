// Runs first, on every browser. Plain ES5 on purpose: old TV browsers must be able to read it.
(function () {
  var root = document.documentElement;

  // 1. Scale the whole UI with the screen. 1280x720 = 100%; 1080p = 150%; 4K = 300%; small laptop/TV shrinks.
  function fit() {
    var scale = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
    if (window.innerHeight > window.innerWidth) scale = window.innerWidth / 480;
    root.style.fontSize = (16 * Math.max(0.7, Math.min(scale, 3))).toFixed(2) + 'px';
  }
  fit();
  window.addEventListener('resize', fit);

  // 2. Flexbox gap detection.
  var box = document.createElement('div');
  box.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute';
  box.appendChild(document.createElement('div'));
  box.appendChild(document.createElement('div'));
  root.appendChild(box);
  if (box.scrollHeight !== 1) root.className += ' no-flexgap';
  root.removeChild(box);

  // 3. Small polyfills the game needs.
  if (!Element.prototype.replaceChildren) Element.prototype.replaceChildren = function () {
    while (this.firstChild) this.removeChild(this.firstChild);
    for (var i = 0; i < arguments.length; i++) this.appendChild(arguments[i]);
  };
  function at(n) { n = Math.trunc(n) || 0; if (n < 0) n += this.length; return this[n]; }
  if (!Array.prototype.at) Object.defineProperty(Array.prototype, 'at', { configurable: true, writable: true, value: at });
  if (!window.globalThis) window.globalThis = window;

  if (window.Blob && !Blob.prototype.arrayBuffer) Blob.prototype.arrayBuffer = function () {
    var blob = this;
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
      r.readAsArrayBuffer(blob);
    });
  };

  // 4. Modern browsers run the source modules; older ones run the pre-built bundle.
  var page = document.currentScript.getAttribute('data-page');
  var modern = window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('importmap');
  var forced = /[?&]legacy=1/.test(location.search);
  // TV chips are weak: old browsers and TV browsers get the light graphics mode. ?hd=1 forces full quality, ?lite=1 forces light.
  var tv = /TV|AFT|BRAVIA|Web0S|Tizen|HbbTV/i.test(navigator.userAgent);
  window.APEX_LITE = /[?&]lite=1/.test(location.search) || (!/[?&]hd=1/.test(location.search) && (tv || !modern));
  var s = document.createElement('script');
  if (modern && !forced) { s.type = 'module'; s.src = 'js/' + page + '.js'; }
  else s.src = 'js/legacy/' + page + '.js';
  s.onerror = function () {
    var el = document.getElementById('loading-status');
    if (el) el.textContent = 'Game file load nahi hui. Page refresh karein.';
  };
  document.body.appendChild(s);
})();
