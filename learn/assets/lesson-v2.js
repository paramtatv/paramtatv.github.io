/* Capsule lesson pages: video-to-text sync, step bar, mini-player, test, share bars.
   v2: shared texts (test result and page) carry the hashtag #LearnSanskritAsASystem.
   No cookies, no analytics, no storage. The page works without this file:
   the video is a plain embed, the step bar holds plain links, the test shows
   its answers in <details>. */
(function () {
  'use strict';

  /* ---------- pure helpers (also unit-tested under node) ---------- */

  // Index of the chapter playing at time t (seconds). Chapters are sorted by start time.
  function chapterIndex(chapters, t) {
    if (!chapters || !chapters.length) return -1;
    if (typeof t !== 'number' || !(t >= 0)) return 0;
    var idx = 0;
    for (var i = 0; i < chapters.length; i++) {
      if (chapters[i].t <= t + 0.05) idx = i; else break;
    }
    return idx;
  }

  // key: correct option index per question; answers: chosen index or null.
  function scoreQuiz(key, answers) {
    var correct = 0, answered = 0;
    for (var i = 0; i < key.length; i++) {
      var a = answers[i];
      if (a === null || a === undefined) continue;
      answered++;
      if (a === key[i]) correct++;
    }
    return { correct: correct, answered: answered, total: key.length, done: answered === key.length };
  }

  var TAG = '#LearnSanskritAsASystem';

  // Adds the course hashtag once to a text that is about to be shared.
  function withTag(text) {
    text = String(text || '');
    return text.indexOf(TAG) >= 0 ? text : (text ? text + ' ' : '') + TAG;
  }

  function resultText(correct, total, title) {
    return withTag('I scored ' + correct + '/' + total + ' on ' + title + ' — Learn Sanskrit as a system, step by step');
  }

  function shareLinks(text, url) {
    var e = encodeURIComponent;
    return {
      x: 'https://x.com/intent/post?text=' + e(text + ' @sanskritAI') + '&url=' + e(url),
      linkedin: 'https://www.linkedin.com/sharing/share-offsite/?url=' + e(url),
      whatsapp: 'https://wa.me/?text=' + e(text + ' ' + url),
      facebook: 'https://www.facebook.com/sharer/sharer.php?u=' + e(url),
      telegram: 'https://t.me/share/url?url=' + e(url) + '&text=' + e(text),
      email: 'mailto:?subject=' + e(text) + '&body=' + e(text + '\n\n' + url)
    };
  }

  var api = { TAG: TAG, withTag: withTag, chapterIndex: chapterIndex, scoreQuiz: scoreQuiz, resultText: resultText, shareLinks: shareLinks };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  if (typeof document === 'undefined') return;

  /* ---------- page ---------- */

  var doc = document, root = doc.documentElement;
  root.classList.add('js');
  var cfgEl = doc.getElementById('lesson-config');
  if (!cfgEl) return;
  var cfg = JSON.parse(cfgEl.textContent);
  var chapters = cfg.chapters;          // [{t, target}]
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function now() { return Date.now(); }
  function $(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function $all(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }

  // masthead height -> --mh, so the step bar sits just under it
  var masthead = $('.masthead');
  function setMh() { if (masthead) root.style.setProperty('--mh', masthead.offsetHeight + 'px'); }
  setMh();
  window.addEventListener('resize', setMh);

  /* step bar */
  var stepLinks = $all('.stepbar__list a');
  var followBtn = $('#follow');
  var progress = $('.stepbar__progress span');
  var stepbar = $('.stepbar');
  var follow = true;
  var holdUntil = 0;          // user is scrolling: no auto-scroll until this time
  var progUntil = 0;          // we are scrolling: ignore scroll events until this time
  var HOLD_MS = 8000;
  if (followBtn) {
    followBtn.hidden = false;
    followBtn.addEventListener('click', function () {
      follow = !follow;
      followBtn.setAttribute('aria-pressed', follow ? 'true' : 'false');
      holdUntil = 0;
      followBtn.classList.remove('is-held');
    });
  }

  function userScrolled() {
    holdUntil = now() + HOLD_MS;
    if (followBtn && follow) {
      followBtn.classList.add('is-held');
      followBtn.title = 'Paused while you scroll';
    }
  }
  window.addEventListener('wheel', userScrolled, { passive: true });
  window.addEventListener('touchstart', userScrolled, { passive: true });
  window.addEventListener('touchmove', userScrolled, { passive: true });
  window.addEventListener('keydown', function (e) {
    if (/^(PageUp|PageDown|ArrowUp|ArrowDown|Home|End| )$/.test(e.key)) userScrolled();
  });
  window.addEventListener('scroll', function () { if (now() > progUntil) userScrolled(); }, { passive: true });

  function scrollToTarget(id) {
    var el = doc.getElementById(id);
    if (!el) return;
    var offset = (masthead ? masthead.offsetHeight : 0) + (stepbar ? stepbar.offsetHeight : 0) + 10;
    var top = el.getBoundingClientRect().top + window.pageYOffset - offset;
    progUntil = now() + (reduceMotion ? 300 : 1500);
    window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? 'instant' : 'smooth' });
  }

  var currentTarget = null;
  function markTarget(id) {
    currentTarget = id;
    $all('section.block').forEach(function (s) { s.classList.toggle('is-current', s.id === id); });
    var passed = true;
    stepLinks.forEach(function (a) {
      var on = a.getAttribute('data-target') === id;
      if (on) passed = false;
      a.classList.toggle('is-current', on);
      a.classList.toggle('is-done', passed && !on);
      if (on) {
        a.setAttribute('aria-current', 'step');
        var list = a.closest('.stepbar__list');
        if (list) {
          var l = a.offsetLeft - list.offsetLeft;
          if (l < list.scrollLeft || l + a.offsetWidth > list.scrollLeft + list.clientWidth) {
            list.scrollLeft = Math.max(0, l - 20);
          }
        }
      } else a.removeAttribute('aria-current');
    });
  }

  /* player */
  var player = null, ready = false, playing = false, started = false, timer = null, lastIdx = -1;
  var frame = $('.player__frame'), box = $('.player__box'), closeBtn = $('.player__close');
  var miniDismissed = false, bannerVisible = true;

  function updateMini() {
    if (!frame) return;
    var mini = started && !bannerVisible && !miniDismissed;
    frame.classList.toggle('is-mini', mini);
  }
  if (closeBtn) closeBtn.addEventListener('click', function () {
    miniDismissed = true; updateMini();
    if (player && ready && player.pauseVideo) player.pauseVideo();
  });
  if (box && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      bannerVisible = entries[0].isIntersecting;
      if (bannerVisible) miniDismissed = false;
      updateMini();
    }, { threshold: 0.25 }).observe(box);
  }

  function tick() {
    if (!player || !ready) return;
    var t = player.getCurrentTime ? player.getCurrentTime() : 0;
    var d = player.getDuration ? player.getDuration() : 0;
    if (progress && d > 0) progress.style.width = Math.min(100, (t / d) * 100).toFixed(2) + '%';
    var idx = chapterIndex(chapters, t);
    if (idx < 0 || idx === lastIdx) return;
    lastIdx = idx;
    var target = chapters[idx].target;
    if (target === currentTarget) return;
    markTarget(target);
    if (follow && now() > holdUntil) scrollToTarget(target);
  }
  setInterval(function () {
    if (followBtn && now() > holdUntil) followBtn.classList.remove('is-held');
  }, 1000);

  function onState(e) {
    playing = e.data === 1; // YT.PlayerState.PLAYING
    if (playing) { started = true; updateMini(); }
    if (playing && !timer) timer = setInterval(tick, 500);
    if (!playing && timer) { clearInterval(timer); timer = null; tick(); }
  }

  window.onYouTubeIframeAPIReady = function () {
    if (!doc.getElementById('yt-frame')) return;
    player = new window.YT.Player('yt-frame', {
      events: {
        onReady: function () { ready = true; },
        onStateChange: onState
      }
    });
  };
  var s = doc.createElement('script');
  s.src = 'https://www.youtube.com/iframe_api';
  s.async = true;
  doc.head.appendChild(s);

  // clicking a step: seek the video (if it is ready) and go to the text
  stepLinks.forEach(function (a) {
    a.addEventListener('click', function (e) {
      var target = a.getAttribute('data-target');
      var seek = a.getAttribute('data-seek');
      e.preventDefault();
      if (seek !== null && player && ready && player.seekTo) {
        player.seekTo(parseFloat(seek), true);
        lastIdx = chapterIndex(chapters, parseFloat(seek));
        if (!playing && player.playVideo) player.playVideo();
      }
      holdUntil = 0;
      markTarget(target);
      scrollToTarget(target);
      if (history.replaceState) history.replaceState(null, '', '#' + target);
    });
  });

  /* ---------- test ---------- */
  var quiz = $('#quiz');
  var items = quiz ? $all('.q', quiz) : [];
  var key = items.map(function (li) { return parseInt(li.getAttribute('data-answer'), 10); });
  var answers = items.map(function () { return null; });
  var scoreEl = $('#quiz-score'), resetBtn = $('#quiz-reset');
  var resultBar = $('#share-result');

  items.forEach(function (li, qi) {
    var fs = $('fieldset', li);
    var fb = $('.q__fb', li);
    var labels = $all('label', li);
    var rightText = labels[key[qi]] ? labels[key[qi]].textContent.trim() : '';
    var why = li.getAttribute('data-why') || '';
    $all('input', li).forEach(function (inp) {
      inp.addEventListener('change', function () {
        var v = parseInt(inp.value, 10);
        answers[qi] = v;
        fs.disabled = true;
        labels.forEach(function (lb, i) {
          if (i === key[qi]) lb.classList.add('is-right');
          else if (i === v) lb.classList.add('is-wrong');
        });
        fb.hidden = false;
        fb.innerHTML = '';
        var b = doc.createElement('b');
        if (v === key[qi]) { b.className = 'ok'; b.textContent = 'Correct. '; fb.appendChild(b); }
        else {
          b.className = 'no'; b.textContent = 'Not quite. '; fb.appendChild(b);
          fb.appendChild(doc.createTextNode('The answer is: ' + rightText + '. '));
        }
        fb.appendChild(doc.createTextNode(why));
        updateScore();
      });
    });
  });

  function updateScore() {
    var r = scoreQuiz(key, answers);
    if (!scoreEl) return;
    if (r.done) {
      scoreEl.textContent = 'Your score: ' + r.correct + ' of ' + r.total + '.';
      if (resetBtn) resetBtn.hidden = false;
      enableResult(r.correct, r.total);
    } else {
      scoreEl.textContent = r.answered ? (r.answered + ' of ' + r.total + ' answered.') : '';
    }
  }

  if (resetBtn) resetBtn.addEventListener('click', function () {
    items.forEach(function (li, qi) {
      answers[qi] = null;
      var fs = $('fieldset', li);
      fs.disabled = false;
      $all('input', li).forEach(function (inp) { inp.checked = false; });
      $all('label', li).forEach(function (lb) { lb.classList.remove('is-right', 'is-wrong'); });
      var fb = $('.q__fb', li); fb.hidden = true; fb.innerHTML = '';
    });
    resetBtn.hidden = true;
    disableResult();
    updateScore();
    var first = $('input', quiz);
    if (first) first.focus();
  });

  /* ---------- share bars ---------- */
  function fillBar(bar, text, url) {
    var links = shareLinks(text, url);
    $all('[data-net]', bar).forEach(function (a) {
      var net = a.getAttribute('data-net');
      if (links[net]) {
        a.href = links[net];
        a.classList.remove('is-disabled');
        a.removeAttribute('aria-disabled');
        a.removeAttribute('tabindex');
      }
    });
    bar.setAttribute('data-text', text);
    bar.setAttribute('data-url', url);
    $all('button[data-act]', bar).forEach(function (b) { b.disabled = false; b.classList.remove('is-disabled'); });
  }

  function msg(bar, t) {
    var m = $('.share__msg', bar);
    if (m) m.textContent = t;
  }

  function wireActions(bar) {
    var shareBtn = $('button[data-act="webshare"]', bar);
    if (shareBtn) shareBtn.hidden = !navigator.share;
    $all('button[data-act]', bar).forEach(function (b) {
      b.addEventListener('click', function () {
        var text = bar.getAttribute('data-text'), url = bar.getAttribute('data-url');
        if (!url) return;
        if (b.getAttribute('data-act') === 'webshare') {
          navigator.share({ title: cfg.title, text: text, url: url }).catch(function () {});
          return;
        }
        var copy = bar.id === 'share-result' ? text + ' ' + url : url;
        var done = function () { msg(bar, bar.id === 'share-result' ? 'Result and link copied.' : 'Link copied.'); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(copy).then(done, function () { fallbackCopy(copy); done(); });
        } else { fallbackCopy(copy); done(); }
      });
    });
  }

  function fallbackCopy(t) {
    var ta = doc.createElement('textarea');
    ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    doc.body.appendChild(ta); ta.select();
    try { doc.execCommand('copy'); } catch (e) { /* ignore */ }
    doc.body.removeChild(ta);
  }

  var pageBar = $('#share-page');
  if (pageBar) { fillBar(pageBar, withTag(cfg.shareText), cfg.url); wireActions(pageBar); }

  function enableResult(c, t) {
    if (!resultBar) return;
    fillBar(resultBar, resultText(c, t, cfg.title), cfg.url);
    msg(resultBar, 'Ready to share: ' + resultText(c, t, cfg.title));
  }
  function disableResult() {
    if (!resultBar) return;
    $all('[data-net]', resultBar).forEach(function (a) {
      a.removeAttribute('href'); a.classList.add('is-disabled');
      a.setAttribute('aria-disabled', 'true'); a.setAttribute('tabindex', '-1');
    });
    $all('button[data-act]', resultBar).forEach(function (b) { b.disabled = true; b.classList.add('is-disabled'); });
    resultBar.removeAttribute('data-text'); resultBar.removeAttribute('data-url');
    msg(resultBar, 'Finish the test to share your score.');
  }
  if (resultBar) { resultBar.hidden = false; wireActions(resultBar); disableResult(); }
})();
