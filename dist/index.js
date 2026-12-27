// ==UserScript==
// @name     VegaPlay TV test
// @match    https://vegaplay.im/*
// @grant    none
// @noframes
// ==/UserScript==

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
      return visible(el) && !covered(el);
    });
  }

  // Skip things hidden underneath a popup or menu
  function covered(el) {
    var r = el.getBoundingClientRect();
    var x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
    var top = document.elementFromPoint(x, y);
    return !!top && !el.contains(top) && !top.contains(el);
  }

  function label(el) {
    return (el.innerText || el.getAttribute('aria-label') || el.title || '').trim();
  }

  function findButton(pattern) {
    return items().filter(function (el) { return onScreen(el) && pattern.test(label(el)); })[0];
  }

  // Channel buttons: previous / next page
  function changePage(step) {
    var all = Array.prototype.filter.call(document.querySelectorAll('a,button,[role="button"]'), visible);
    var active = all.filter(function (el) {
      return /^\d+$/.test(label(el)) && (el.getAttribute('aria-current') || /active|selected|current/i.test(el.className));
    })[0];
    var wanted = active && String(Number(label(active)) + step);
    var word = step > 0 ? /^(next( page)?\s*[\u203a\u00bb>\u2192]?|[\u203a\u00bb>\u2192])$/i
                        : /^([\u2039\u00ab<\u2190]?\s*prev(ious)?( page)?|[\u2039\u00ab<\u2190])$/i;
    var target = all.filter(function (el) { return label(el) === wanted; })[0] ||
                 all.filter(function (el) { return word.test(label(el)); })[0];
    if (target) target.click();
  }

  // Green button: jump between the site menu and the movies
  function toggleMenu() {
    var bar = 'nav,header,aside,[role="navigation"]';
    var inMenu = current && current.closest(bar);
    scrollTo(0, 0);
    var target = items().filter(function (el) {
      return onScreen(el) && !!el.closest(bar) === !inMenu;
    })[0];
    if (target) focusOn(target);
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
    if (cursorKey(code, e.repeat) || redKey(code, v, player)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (!player) hideBar();
    if (barKey(code, v, player)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }

    if (code === 10009 || code === 27) {
      if (controls) closeControls();
      else if (typing) document.activeElement.blur();
      else if (fullscreen()) exitFullscreen();
      else if (location.pathname !== '/') history.back();
      else handled = false;
    } else if (typing && code !== 38 && code !== 40) {
      return;
    } else if (code === 404 && player) {
      closeControls();
      if (bar) hideBar();
      else showBar();
    } else if (code === 404) {
      toggleMenu();
    } else if (code === 427 || code === 428) {
      if (!player) changePage(code === 427 ? 1 : -1);
    } else if (player && code === 13 && !fullscreen()) {
      goFullscreen(document.documentElement);
      v.play();
    } else if (player && !controls && (code === 37 || code === 39)) {
      seek(v, code === 37 ? -10 : 10);
    } else if (player && !controls && code === 13) {
      toggle(v);
    } else if (player && !controls && (code === 38 || code === 40)) {
      showBar(v);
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

  // Our own player bar: a timeline plus jump buttons
  var LABELS = ['-30s', '-10s', 'Play / Pause', '+10s', '+30s', 'Audio & subtitles'];
  var JUMPS = [-30, -10, 0, 10, 30];
  var bar = null, fill, time, cells, row, col = 2, timer;

  function clock(t) {
    t = Math.floor(t || 0);
    var m = Math.floor(t / 60) % 60, s = t % 60, h = Math.floor(t / 3600);
    return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function box(parent, css) {
    var el = document.createElement('div');
    el.style.cssText = css;
    parent.appendChild(el);
    return el;
  }

  function draw() {
    var v = video();
    if (!bar || !v) return;
    fill.style.width = (v.duration ? v.currentTime / v.duration * 100 : 0) + '%';
    time.textContent = clock(v.currentTime) + ' / ' + clock(v.duration);
    fill.parentNode.style.outline = row === 0 ? '4px solid #fff' : 'none';
    cells.forEach(function (c, i) { c.style.background = row === 1 && i === col ? '#e50914' : '#333'; });
  }

  function hideBar() {
    if (!bar) return;
    clearInterval(timer);
    bar.remove();
    bar = null;
  }

  function showBar() {
    bar = box(fullscreen() || document.body, 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;padding:20px 40px;background:rgba(0,0,0,.85);color:#fff;font:20px Arial;text-align:center');
    var line = box(bar, 'height:10px;background:#555;margin-bottom:10px');
    fill = box(line, 'height:100%;background:#e50914');
    time = box(bar, 'margin-bottom:10px');
    var buttons = box(bar, 'display:flex;justify-content:center;flex-wrap:wrap');
    cells = LABELS.map(function (text) {
      var c = box(buttons, 'margin:4px 8px;padding:10px 18px;border-radius:6px');
      c.textContent = text;
      return c;
    });
    row = 0;
    col = 2;
    timer = setInterval(draw, 500);
    draw();
  }

  // Returns true when the bar used the key
  function barKey(code, v, player) {
    if (!bar || !player) return false;
    if (code === 10009 || code === 27 || (code === 38 && row === 0)) hideBar();
    else if (code === 38) row = 0;
    else if (code === 40) row = 1;
    else if (code === 37 || code === 39) {
      var step = code === 37 ? -1 : 1;
      if (row === 0) seek(v, step * 10);
      else col = Math.max(0, Math.min(LABELS.length - 1, col + step));
    } else if (code === 13) {
      if (row === 0 || col === 2) toggle(v);
      else if (col < 5) seek(v, JUMPS[col]);
      else { hideBar(); openControls(); }
    } else return false;
    draw();
    return true;
  }

  // Click Skip Intro / Recap / Credits as soon as it appears
  var skipped = null;
  setInterval(function () {
    if (!video()) return;
    var found = Array.prototype.filter.call(document.querySelectorAll('body *'), function (el) {
      var t = (el.textContent || '').trim();
      return el.click && /^skip(\s+(the\s+)?(intro|recap|opening|outro|credits|ending|ad))?\s*[\u00bb\u203a\u2192>]*$/i.test(t) && visible(el);
    }).pop();
    if (found && found !== skipped) found.click();
    skipped = found || null;
  }, 700);

  // Red: fullscreen on or off
  function redKey(code, v, player) {
    if (code !== 403) return false;
    var frame = Array.prototype.filter.call(document.querySelectorAll('iframe'), function (f) {
      return f.getBoundingClientRect().width > 280;
    })[0];
    if (!player && !frame) return false;
    hideCursor();
    closeControls();
    if (fullscreen()) {
      hideBar();
      exitFullscreen();
    } else if (player) {
      goFullscreen(document.documentElement);
      hideBar();
    } else {
      goFullscreen(frame);
      frame.focus();
    }
    return true;
  }

  // Yellow: browser-like mode with a big cursor
  var pointer = null, px = 0, py = 0;

  function hideCursor() {
    if (pointer) pointer.remove();
    pointer = null;
  }

  function under() { return document.elementFromPoint(px, py); }

  function mouse(el, type) {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: px, clientY: py }));
  }

  function place() {
    (fullscreen() || document.body).appendChild(pointer);
    pointer.style.left = px + 'px';
    pointer.style.top = py + 'px';
    var el = under();
    if (el) { mouse(el, 'mouseover'); mouse(el, 'mousemove'); }
  }

  function cursorKey(code, repeat) {
    if (code === 405) {
      if (pointer) { hideCursor(); return true; }
      hideBar();
      closeControls();
      pointer = document.createElement('div');
      pointer.style.cssText = 'position:fixed;width:36px;height:36px;margin:-18px 0 0 -18px;border:5px solid #fff;border-radius:50%;background:rgba(229,9,20,.8);z-index:2147483647;pointer-events:none';
      px = innerWidth / 2;
      py = innerHeight / 2;
      place();
      return true;
    }
    if (!pointer) return false;
    var step = repeat ? 60 : 30;
    if (code === 10009 || code === 27) hideCursor();
    else if (ARROWS[code]) {
      // Pushing against the top or bottom edge scrolls the page
      if (code === 38 && py <= 40) scrollBy(0, -200);
      if (code === 40 && py >= innerHeight - 40) scrollBy(0, 200);
      if (code === 37) px = Math.max(5, px - step);
      if (code === 39) px = Math.min(innerWidth - 5, px + step);
      if (code === 38) py = Math.max(5, py - step);
      if (code === 40) py = Math.min(innerHeight - 5, py + step);
      place();
    } else if (code === 13) {
      var el = under();
      if (el) {
        ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(function (t) { mouse(el, t); });
        if (el.focus) el.focus();
      }
    } else return false;
    return true;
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

// Firefox testing only: R = Red, G = Green, Y = Yellow, U / D = Channel Up / Down
document.addEventListener('keydown', function (e) {
  var code = { r: 403, g: 404, y: 405, u: 427, d: 428 }[e.key.toLowerCase()];
  if (!code || e.ctrlKey || e.metaKey || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  document.dispatchEvent(new KeyboardEvent('keydown', { keyCode: code, bubbles: true }));
}, true);
