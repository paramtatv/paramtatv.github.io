/* Sanskrit wording for the lesson pages under /learn/sa/.
   Loaded after the unchanged /learn/assets/lesson-v2.js. That file writes a few
   English strings at run time (test feedback, score line, share messages and the
   test-result share text). This file swaps each one for Sanskrit as soon as it
   appears, and points the result share links at the Sanskrit text.
   No cookies, no analytics, no storage. */
(function () {
  'use strict';

  var TAG = '#LearnSanskritAsASystem';
  var COURSE = 'संस्कृतव्यवस्थायाः क्रमिकः अध्ययनमार्गः';

  function withTag(text) {
    text = String(text || '');
    return text.indexOf(TAG) >= 0 ? text : (text ? text + ' ' : '') + TAG;
  }
  function resultText(correct, total, title) {
    return withTag('मया ' + title + ' इत्यस्य परीक्षायां ' + correct + '/' + total + ' अङ्काः प्राप्ताः — ' + COURSE);
  }
  // Same links as lesson-v2.js builds.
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

  // English run-time string -> Sanskrit, or null when the string is not one of them.
  function sa(s) {
    var m;
    if (s === 'Correct. ') return 'सम्यक्। ';
    if (s === 'Not quite. ') return 'न सम्यक्। ';
    if ((m = /^The answer is: ([\s\S]*)\. $/.exec(s))) return 'उत्तरम्: ' + m[1] + '। ';
    if ((m = /^Your score: (\d+) of (\d+)\.$/.exec(s))) return 'तव अङ्काः: ' + m[1] + '/' + m[2] + '।';
    if ((m = /^(\d+) of (\d+) answered\.$/.exec(s))) return m[2] + ' प्रश्नेषु ' + m[1] + ' प्रश्नानाम् उत्तराणि दत्तानि।';
    if (s === 'Finish the test to share your score.') return 'स्वान् अङ्कान् प्रसारयितुं परीक्षां समापय।';
    if (s === 'Result and link copied.') return 'फलं सम्पर्कः च प्रतिलिखितौ।';
    if (s === 'Link copied.') return 'सम्पर्कः प्रतिलिखितः।';
    if (s === 'Paused while you scroll') return 'त्वं पृष्ठं चालयसि, अतः अनुसरणं क्षणं स्थगितम्';
    return null;
  }
  // "I scored 5/6 on <title> — ..." -> [5, 6], else null.
  function parseResult(s) {
    var m = /^I scored (\d+)\/(\d+) on /.exec(String(s || ''));
    return m ? [parseInt(m[1], 10), parseInt(m[2], 10)] : null;
  }

  var api = { TAG: TAG, COURSE: COURSE, withTag: withTag, resultText: resultText, shareLinks: shareLinks, sa: sa, parseResult: parseResult };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  if (typeof document === 'undefined') return;

  var doc = document;
  var cfgEl = doc.getElementById('lesson-config');
  if (!cfgEl) return;
  var cfg = JSON.parse(cfgEl.textContent);

  function fixText(node) {
    var t = sa(node.nodeValue);
    if (t !== null) node.nodeValue = t;
  }
  function fixEl(el) {
    if (!el) return;
    for (var n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) fixText(n);
      else if (n.nodeType === 1 && n.tagName === 'B' && n.firstChild && n.firstChild.nodeType === 3) fixText(n.firstChild);
    }
  }
  function fixAll() {
    Array.prototype.forEach.call(doc.querySelectorAll('.q__fb, #quiz-score, .share__msg'), fixEl);
    var f = doc.getElementById('follow');
    if (f && sa(f.title) !== null) f.title = sa(f.title);
    var bar = doc.getElementById('share-result');
    if (bar) {
      var r = parseResult(bar.getAttribute('data-text'));
      if (r) {
        var text = resultText(r[0], r[1], cfg.title);
        var links = shareLinks(text, cfg.url);
        Array.prototype.forEach.call(bar.querySelectorAll('[data-net]'), function (a) {
          var k = a.getAttribute('data-net');
          if (links[k]) a.href = links[k];
        });
        bar.setAttribute('data-text', text);
        var msg = bar.querySelector('.share__msg');
        if (msg) msg.textContent = 'प्रसारणाय सज्जम्: ' + text;
      }
      var m2 = bar.querySelector('.share__msg');
      var rr = m2 && /^Ready to share: /.test(m2.textContent) ? parseResult(m2.textContent.slice(16)) : null;
      if (rr) m2.textContent = 'प्रसारणाय सज्जम्: ' + resultText(rr[0], rr[1], cfg.title);
    }
  }
  fixAll();
  if ('MutationObserver' in window) {
    new MutationObserver(fixAll).observe(doc.body, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ['data-text', 'title']
    });
  }
})();
