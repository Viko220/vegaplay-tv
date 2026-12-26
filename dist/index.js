(function () {
  if (window.top !== window.self || window.__VEGATV__) return;
  window.__VEGATV__ = true;

  var SELECTOR = 'a[href],button,input,select,textarea,[role="button"],[tabindex]:not([tabindex="-1"]),[onclick]';
  var ARROWS = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
  var current = null;
  var controls = false;

  var style = document.createElement('style');
  style.textContent = '.vtv-focus{outline:4px solid #fff!important;outline-offset:3px!important;box-shadow:0 0 18px #e50914!important}';
  (document.head || document.documentElement).appendChild(style);

  function visible(el) {
    var r = el.getBoundingClientRect();
    var s = getComputedStyle(el);
    return r.width > 10 && r.height > 10 && s.visibility !== 'hidden' && s.opacity !== '0' && !el.disabled;
  }

  function watching() { return location.pathname.indexOf('/watch/') === 0 && !!video(); }

  // Also find player buttons that are plain divs with a pointer cursor
  function items() {
    var player = watching();
    return Array.prototype.filter.call(document.querySelectorAll(player ? '*' : SELECTOR), function (el) {
      if (player && !el.matches(SELECTOR)) {
        var p = el.parentElement;
        if (!el.click || getComputedStyle(el).cursor !== 'pointer') return false;
        if (p && getComputedStyle(p).cursor === 'pointer') return false;
        if (el.querySelector(SELECTOR) || el.querySelector('video')) return false;
      }
      return visible(el);
    });
  }

  // The player hides its bar until the mouse moves
  function wake() {
    var v = video();
    if (v) v.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: innerWidth / 2, clientY: innerHeight - 60 }));
  }

  function openControls() {
    controls = true;
    wake();
    setTimeout(function () {
      var low = items().filter(onScreen).sort(function (x, y) {
        var a = x.getBoundingClientRect(), b = y.getBoundingClientRect();
        return (b.top - a.top) || (a.left - b.left);
      });
      if (low[0]) focusOn(low[0]);
      else controls = false;
    }, 300);
  }

  function closeControls() {
    controls = false;
    if (current) current.classList.remove('vtv-focus');
    current = null;
  }

  var last = null; // where the highlight was, in page coordinates

  function focusOn(el) {
    if (current) current.classList.remove('vtv-focus');
    current = el;
    el.classList.add('vtv-focus');
    el.style.scrollMargin = '100px 40px'; // keep clear of fixed headers and edges
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    var r = el.getBoundingClientRect();
    last = { path: location.href, x: r.left + r.width / 2 + scrollX, y: r.top + r.height / 2 + scrollY };
  }

  function onScreen(el) {
    var r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  }

  // If the site redraws the page, stay near the old spot instead of jumping to the top
  function recover(list) {
    var x = innerWidth / 2, y = innerHeight / 2;
    if (last && last.path === location.href) { x = last.x - scrollX; y = last.y - scrollY; }
    var best = null, bestD = Infinity;
    list.filter(onScreen).forEach(function (el) {
      var r = el.getBoundingClientRect();
      var d = Math.pow(r.left + r.width / 2 - x, 2) + Math.pow(r.top + r.height / 2 - y, 2);
      if (d < bestD) { bestD = d; best = el; }
    });
    return best;
  }

  function move(dir) {
    var list = items();
    if (!current || !document.contains(current) || !visible(current) || !onScreen(current)) {
      var near = recover(list);
      if (near) focusOn(near);
      else scroll(dir);
      return;
    }
    var a = current.getBoundingClientRect();
    var vertical = dir === 'up' || dir === 'down';
    var sign = dir === 'down' || dir === 'right' ? 1 : -1;
    var best = null, bestScore = Infinity;
    list.forEach(function (el) {
      if (el === current) return;
      var b = el.getBoundingClientRect();
      var dx = (b.left + b.width / 2) - (a.left + a.width / 2);
      var dy = (b.top + b.height / 2) - (a.top + a.height / 2);
      var main = (vertical ? dy : dx) * sign;
      if (main <= 5) return;
      // Gap between the two boxes across the direction of travel (0 if they line up)
      var gap = vertical ? Math.max(0, b.left - a.right, a.left - b.right)
                         : Math.max(0, b.top - a.bottom, a.top - b.bottom);
      // Left/Right prefer the same row, then fall back to anything visible
      if (!vertical && gap > 0 && !onScreen(el)) return;
      var score = main + gap * 3 + Math.abs(vertical ? dx : dy) * 0.3 + (!vertical && gap > 0 ? 10000 : 0);
      if (score < bestScore) { bestScore = score; best = el; }
    });
    if (best) focusOn(best);
    else scroll(dir);
  }

  function scroll(dir) {
    if (controls) return;
    if (dir === 'up') window.scrollBy(0, -innerHeight / 2);
    if (dir === 'down') window.scrollBy(0, innerHeight / 2);
  }

  function video() { return document.querySelector('video'); }
  function fullscreen() { return document.fullscreenElement || document.webkitFullscreenElement; }

  function goFullscreen(el) {
    var f = el.requestFullscreen || el.webkitRequestFullscreen;
    if (f) f.call(el);
  }

  function exitFullscreen() {
    var f = document.exitFullscreen || document.webkitExitFullscreen;
    if (f) f.call(document);
  }

  function toggle(v) { if (v.paused) v.play(); else v.pause(); }
  function seek(v, s) { v.currentTime = Math.max(0, v.currentTime + s); }

  function select() {
    if (!current || !document.contains(current)) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(current.tagName)) current.focus();
    // Fullscreen the whole page, so the player's bottom bar stays visible
    else if ((current.getAttribute('href') || '').indexOf('/watch/') !== -1) goFullscreen(document.documentElement);
    current.click();
  }

  function onKey(e) {
    var code = e.keyCode;
    var tag = document.activeElement && document.activeElement.tagName;
    var typing = tag === 'INPUT' || tag === 'TEXTAREA';
    var v = video();
    var player = watching();
    var handled = true;
    if (!player) controls = false;

    if (code === 10009 || code === 27) {
      if (controls) closeControls();
      else if (typing) document.activeElement.blur();
      else if (fullscreen()) exitFullscreen();
      else if (location.pathname !== '/') history.back();
      else handled = false;
    } else if (typing && code !== 38 && code !== 40) {
      return;
    } else if (player && code === 13 && !fullscreen()) {
      goFullscreen(document.documentElement);
      v.play();
    } else if (player && !controls && (code === 37 || code === 39)) {
      seek(v, code === 37 ? -10 : 10);
    } else if (player && !controls && code === 13) {
      toggle(v);
    } else if (player && !controls && (code === 38 || code === 40)) {
      openControls();
    } else if (ARROWS[code]) {
      if (typing) document.activeElement.blur();
      if (player) wake();
      move(ARROWS[code]);
    } else if (code === 13) {
      select();
      if (controls) wake();
    } else if (v && code === 10252) {
      toggle(v);
    } else if (v && code === 415) {
      v.play();
    } else if (v && (code === 19 || code === 413)) {
      v.pause();
    } else if (v && (code === 412 || code === 417)) {
      seek(v, code === 412 ? -10 : 10);
    } else {
      handled = false;
    }

    // Stop the site's player from also using the key (e.g. arrows changing volume)
    if (handled) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }

  window.addEventListener('keydown', onKey, true);

  // Resume: remember the position of each movie or episode
  function key() { return 'vtv:' + location.pathname + location.search; }

  document.addEventListener('timeupdate', function (e) {
    var v = e.target;
    if (location.pathname.indexOf('/watch/') !== 0 || !v.duration || v.vtvKey !== key()) return;
    try {
      if (v.currentTime > v.duration * 0.95) localStorage.removeItem(key());
      else if (v.currentTime > 30) localStorage.setItem(key(), Math.floor(v.currentTime));
    } catch (err) {}
  }, true);

  document.addEventListener('playing', function (e) {
    var v = e.target;
    if (location.pathname.indexOf('/watch/') !== 0 || v.vtvKey === key()) return;
    v.vtvKey = key();
    try {
      var t = Number(localStorage.getItem(key()));
      if (t > v.currentTime && t < v.duration) v.currentTime = t;
    } catch (err) {}
  }, true);
})();
