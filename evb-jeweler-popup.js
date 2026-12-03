/*
 * "Get it evaluated by a jeweler" pop-up for the gold, diamond, silver and
 * jewelry pages (the sell pages, the calculators, the guides and the blog
 * posts about them). It opens 2 seconds after the page loads, with a photo of
 * a jeweler inspecting a stone and two ways to reach the shop: call or text.
 * On the home page it opens after 12 seconds instead, worded for jewelry.
 *
 * Three versions, each visitor gets one and keeps it (localStorage):
 *   a - "Get your gold evaluated by a jeweler": Call / Text us
 *   b - "Got something to sell?": pick a day to come in, then text to book
 *   c - "Not sure what it's worth?": text a photo, or call
 * The words say gold, diamond, silver, platinum, gemstone or jewelry to match
 * the page (read from its address, title and heading).
 *
 * It waits while another dialog is up (closure notice, the welcome game, a
 * panel pop-up from evb-popups.js, What's New) and, while it is up, carries the
 * evbbp class so those wait for it: evb-popups.js and evb-spin.js already hold
 * back for ".evbbp.is-open". It sits under the cookie notice (z-index 99999 vs
 * 100000) so the notice can still be answered.
 *
 * Closed with the X, the backdrop or Esc: it stays away for a day. After a
 * call or text tap: a week. Add ?jeweler=a, ?jeweler=b or ?jeweler=c to a page
 * address to see that version again right away.
 *
 * Views and clicks go to dataLayer as popup_view / popup_click with popup_id
 * jeweler-a, jeweler-b or jeweler-c, and the call/text links are named for
 * the site analytics with data-track. Everything shown is set as text.
 *
 * Which pages load it is decided when the page is edited (a script tag after
 * evb-popups.js); the shop's hours below mirror the home page's schema.
 */
(function () {
  'use strict';

  var w = window;
  var d = document;
  var html = d.documentElement;
  var PATH = location.pathname;

  if (w.__evbJewelerPopup) return;
  w.__evbJewelerPopup = true;
  // Never in the middle of paying, or on the 404 page.
  if (/^\/store\/(checkout|order)\b/.test(PATH)) return;
  if (d.querySelector('.p404-ad')) return;

  // The home page gets a longer first look at the shop before it opens.
  var HOME = PATH === '/' || PATH === '/index.html';
  var OPEN_AFTER_MS = HOME ? 12000 : 2000;
  var CLOSED_FOR_MS = 24 * 60 * 60 * 1000;
  var ACTED_FOR_MS = 7 * 24 * 60 * 60 * 1000;
  var IMAGE_WAIT_MS = 4000;
  var GIVE_UP_MS = 3 * 60 * 1000;
  var SEEN_KEY = 'evb_jp_seen';
  var VERSION_KEY = 'evb_jp_v';
  var VERSIONS = ['a', 'b', 'c'];

  var PHONE = '917-608-8939';
  var TEL = 'tel:9176088939';
  var SMS = 'sms:9176088939';
  var IMAGE = '/jeweler-inspecting-gemstone.webp';

  // Sunday = 0. Close is in hours; a visit needs the half hour before it.
  var HOURS = {
    0: { open: 12.5, close: 18, label: '12:30 – 6 PM' },
    1: { open: 12.5, close: 18.5, label: '12:30 – 6:30 PM' },
    2: { open: 12.5, close: 18.5, label: '12:30 – 6:30 PM' },
    3: { open: 12.5, close: 18.5, label: '12:30 – 6:30 PM' },
    4: { open: 12.5, close: 18.5, label: '12:30 – 6:30 PM' },
    5: { open: 11, close: 15, label: '11 AM – 3 PM' }
  };

  function get(k) { try { return w.localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { w.localStorage.setItem(k, v); } catch (e) { /* private mode */ } }

  var force = (/[?&]jeweler=([abc])\b/i.exec(location.search) || [])[1];
  if (force) force = force.toLowerCase();

  // --- Whether to show, and which version -------------------------------

  function wanted() {
    if (force) return true;
    var seen = (get(SEEN_KEY) || '').split('|');
    var until = Number(seen[0]) || 0;
    return Date.now() >= until;
  }

  function remember(ms) { set(SEEN_KEY, String(Date.now() + ms)); }

  function pickVersion() {
    if (force) return force;
    var v = get(VERSION_KEY);
    if (VERSIONS.indexOf(v) < 0) {
      v = VERSIONS[Math.floor(Math.random() * VERSIONS.length)];
      set(VERSION_KEY, v);
    }
    return v;
  }

  // --- What the page is about -------------------------------------------

  // "gold", "diamond", "silver", "platinum", "gemstone", or "jewelry" when it
  // is about several (or jewelry in general). Read from the address, the title
  // and the first heading, not the body text.
  function topic() {
    if (HOME) return 'jewelry';
    var h1 = d.querySelector('h1');
    var hay = (PATH + ' ' + d.title + ' ' + (h1 ? h1.textContent : '')).toLowerCase().replace(/[-_/]+/g, ' ');
    var found = [];
    if (/\bgold|karat|\b1[048]k\b|bullion|scrap/.test(hay)) found.push('gold');
    if (/silver|sterling/.test(hay)) found.push('silver');
    if (/diamond|engagement|\bgia\b|tennis/.test(hay)) found.push('diamond');
    if (/platinum|\bpt\s?9/.test(hay)) found.push('platinum');
    if (/ruby|sapphire|emerald|gemstone/.test(hay)) found.push('gemstone');
    return found.length === 1 ? found[0] : 'jewelry';
  }

  var SELL_WORDS = {
    gold: 'gold', silver: 'silver', platinum: 'platinum', jewelry: 'jewelry',
    diamond: 'a diamond', gemstone: 'a gemstone'
  };

  // --- The days to come in (version b) ----------------------------------

  function newYorkNow() {
    var parts = {};
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', hourCycle: 'h23'
    }).formatToParts(new Date()).forEach(function (p) { parts[p.type] = Number(p.value); });
    return parts;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // The next days the shop is open, as { top, bottom, long, hours }. Today
  // counts only while there is still time to be seen; closed dates posted on
  // the site (EVB_CLOSED_DATES, "YYYY-MM-DD") are skipped.
  function openDays(max) {
    var now = newYorkNow();
    var nowHours = now.hour + now.minute / 60;
    var closed = w.EVB_CLOSED_DATES || [];
    var days = [];
    for (var i = 0; i < 14 && days.length < max; i++) {
      var day = new Date(Date.UTC(now.year, now.month - 1, now.day + i));
      var hours = HOURS[day.getUTCDay()];
      var iso = day.getUTCFullYear() + '-' + pad(day.getUTCMonth() + 1) + '-' + pad(day.getUTCDate());
      if (!hours || closed.indexOf(iso) >= 0) continue;
      if (i === 0 && nowHours > hours.close - 0.5) continue;
      var fmt = function (opts) { return new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: 'UTC' }, opts)).format(day); };
      days.push({
        top: i === 0 ? 'Today' : fmt({ weekday: 'short' }),
        bottom: fmt({ month: 'short', day: 'numeric' }),
        when: i === 0 ? 'today' : (i === 1 ? 'tomorrow' : 'on ' + fmt({ weekday: 'long', month: 'long', day: 'numeric' })),
        short: i === 0 ? 'today' : (i === 1 ? 'tomorrow' : fmt({ weekday: 'short' })),
        hours: hours.label
      });
    }
    return days;
  }

  // --- The words for each version ---------------------------------------

  function smsLink(text) {
    return SMS + '?&body=' + encodeURIComponent(text);
  }

  function copy(version, t) {
    if (version === 'b') {
      return {
        title: 'Got something to sell?',
        text: 'Get evaluated by the jeweler and pick a day to come in.',
        sms: function (when) {
          return 'Hi, I have ' + SELL_WORDS[t] + ' to sell and would like the jeweler to evaluate it. Can I come in ' + when + '?';
        }
      };
    }
    if (version === 'c') {
      return {
        title: 'Not sure what your ' + t + ' is worth?',
        text: 'Text a photo of it to our jeweler and get a first idea of the value before you come in.',
        sms: 'Hi, I’d like your jeweler to take a look at my ' + t + '. Here’s a photo:'
      };
    }
    return {
      title: 'Get your ' + t + ' evaluated by a jeweler',
      text: 'Call or text and our jeweler will tell you what it’s worth. It’s free, and you decide after you hear the offer.',
      sms: 'Hi, I’d like your jeweler to evaluate my ' + t + '.'
    };
  }

  // --- Look: the same white card and orange as the shop's other pop-ups,
  // in Material 3 shapes (28px card, full-round buttons, 8px chips).

  var CSS =
    '.evbj{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;visibility:hidden;pointer-events:none}' +
    '.evbj.is-open{visibility:visible;pointer-events:auto}' +
    'html.evbj-lock{overflow:hidden}' +
    '.evbj-backdrop{position:absolute;inset:0;background:rgba(20,14,8,.6);opacity:0;transition:opacity .3s ease}' +
    '.evbj.is-open .evbj-backdrop{opacity:1}' +
    '.evbj-card{position:relative;display:flex;width:100%;max-width:700px;max-height:calc(100vh - 32px);overflow:hidden;background:#fff;border-radius:28px;box-shadow:0 8px 12px 6px rgba(0,0,0,.15),0 4px 4px rgba(0,0,0,.3);' +
      'opacity:0;transform:translateY(24px) scale(.97);transition:opacity .45s cubic-bezier(.2,0,0,1),transform .45s cubic-bezier(.2,0,0,1)}' +
    '.evbj.is-open .evbj-card{opacity:1;transform:none}' +
    '.evbj-x{position:absolute;top:12px;right:12px;z-index:5;width:40px;height:40px;display:flex;align-items:center;justify-content:center;border:0;border-radius:50%;background:rgba(255,255,255,.92);color:#3d3a36;cursor:pointer;padding:0;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:background .2s}' +
    '.evbj-x:hover{background:#fff}' +
    '.evbj-x svg{width:20px;height:20px}' +
    '.evbj-media{position:relative;flex:0 0 42%;min-height:360px;margin:0;overflow:hidden;background:#2a2118}' +
    '.evbj-img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:cover;object-position:42% 50%}' +
    '.evbj-body{flex:1;display:flex;flex-direction:column;justify-content:center;min-width:0;overflow-y:auto;padding:36px 32px 28px}' +
    '.evbj-title{margin:0 0 10px;padding-right:30px;font:800 24px/1.2 "Montserrat",sans-serif;letter-spacing:-.01em;color:#1c1a17}' +
    '.evbj-text{margin:0 0 20px;font:400 15px/1.55 "Poppins","Inter",sans-serif;color:#57534e}' +
    '.evbj-days{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:0 0 10px;padding:0;border:0}' +
    '.evbj-day{display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:0;padding:8px 4px;border:1px solid #d6d3d1;border-radius:12px;background:#fff;color:#44403c;cursor:pointer;font:600 11px/1.3 "Poppins","Inter",sans-serif;transition:background .15s,border-color .15s,color .15s}' +
    '.evbj-day b{display:block;font:700 13px/1.3 "Montserrat",sans-serif}' +
    '.evbj-day:hover{background:#fff7ed;border-color:#fdba74}' +
    '.evbj-day[aria-checked="true"]{background:#ffedd5;border-color:#f97316;color:#9a3412}' +
    '.evbj-hours{margin:0 0 20px;font:500 12.5px/1.4 "Poppins","Inter",sans-serif;color:#78716c}' +
    '.evbj-btns{display:flex;flex-direction:column;gap:10px;margin-bottom:18px}' +
    '.evbj-btn{display:flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 24px;border:1.5px solid transparent;border-radius:24px;background:#f97316;color:#fff;font:700 14px "Montserrat",sans-serif;letter-spacing:.01em;text-decoration:none;cursor:pointer;transition:background .2s,box-shadow .2s}' +
    '.evbj-btn:hover{background:#ea580c;color:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3)}' +
    '.evbj-btn svg{width:18px;height:18px;flex-shrink:0}' +
    '.evbj-btn2{background:#ffedd5;color:#9a3412}' +
    '.evbj-btn2:hover{background:#fed7aa;color:#7c2d12;box-shadow:none}' +
    '.evbj-addr{margin:0;padding-top:14px;border-top:1px solid #f0ebe6;font:500 12px "Poppins","Inter",sans-serif;color:#78716c}' +
    '.evbj-x:focus-visible,.evbj-btn:focus-visible,.evbj-day:focus-visible{outline:3px solid #f97316;outline-offset:2px}' +
    '@media (max-width:640px){' +
      '.evbj-card{max-width:400px;flex-direction:column;overflow-y:auto}' +
      '.evbj-media{flex:none;height:170px;min-height:0}' +
      '.evbj-img{object-position:45% 40%}' +
      '.evbj-body{flex:none;overflow:visible;padding:22px 20px 20px}' +
      '.evbj-title{font-size:20px}' +
      '.evbj-text{font-size:14px;margin-bottom:16px}' +
    '}' +
    '@media (prefers-reduced-motion:reduce){.evbj-card,.evbj-backdrop{transition:none}}';

  var ICON_PHONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1-9.4 0-17-7.6-17-17 0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1L6.6 10.8z"/></svg>';
  var ICON_TEXT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  function el(tag, cls, text) {
    var e = d.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  function push(name, id, title, button) {
    w.dataLayer = w.dataLayer || [];
    var ev = { event: name, popup_id: id, popup_title: title, page_path: PATH };
    if (button) ev.popup_button = button;
    w.dataLayer.push(ev);
  }

  // --- Build and open ---------------------------------------------------

  function build(version, t, hasImage, close) {
    var words = copy(version, t);
    var id = 'jeweler-' + version;
    var titleId = 'evbjTitle';

    var style = el('style');
    style.textContent = CSS;
    d.head.appendChild(style);

    var root = el('div', 'evbj evbbp');
    var backdrop = el('div', 'evbj-backdrop');
    backdrop.setAttribute('data-close', '');
    var card = el('div', 'evbj-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', titleId);

    var x = el('button', 'evbj-x');
    x.type = 'button';
    x.setAttribute('data-close', '');
    x.setAttribute('aria-label', 'Close');
    x.innerHTML = ICON_CLOSE;
    card.appendChild(x);

    if (hasImage) {
      var media = el('div', 'evbj-media');
      var img = el('img', 'evbj-img');
      img.src = IMAGE;
      img.alt = 'A jeweler inspecting a stone through a loupe';
      img.decoding = 'async';
      media.appendChild(img);
      card.appendChild(media);
    }

    var body = el('div', 'evbj-body');
    var title = el('h2', 'evbj-title', words.title);
    title.id = titleId;
    body.appendChild(title);
    body.appendChild(el('p', 'evbj-text', words.text));

    function link(label, href, icon, second, track) {
      var a = el('a', 'evbj-btn' + (second ? ' evbj-btn2' : ''));
      a.href = href;
      a.setAttribute('data-track', 'jeweler-popup-' + track + '-' + version);
      a.innerHTML = icon;
      a.appendChild(el('span', '', label));
      a.addEventListener('click', function () {
        push('popup_click', id, words.title, track);
        remember(ACTED_FOR_MS);
      });
      return a;
    }

    var btns = el('div', 'evbj-btns');
    if (version === 'b') {
      var days = openDays(4);
      var chosen = 0;
      var text = typeof words.sms === 'function' ? words.sms : null;
      var textBtn = link('Text to book', text && days.length ? smsLink(text(days[0].when)) : SMS, ICON_TEXT, false, 'text');
      var hours = el('p', 'evbj-hours');
      if (days.length) {
        var group = el('div', 'evbj-days');
        group.setAttribute('role', 'radiogroup');
        group.setAttribute('aria-label', 'Day to come in');
        var chips = days.map(function (day, i) {
          var chip = el('button', 'evbj-day');
          chip.type = 'button';
          chip.setAttribute('role', 'radio');
          chip.appendChild(el('b', '', day.top));
          chip.appendChild(d.createTextNode(day.bottom));
          chip.addEventListener('click', function () { choose(i); });
          group.appendChild(chip);
          return chip;
        });
        var choose = function (i) {
          chosen = i;
          chips.forEach(function (c, j) { c.setAttribute('aria-checked', j === i ? 'true' : 'false'); });
          hours.textContent = 'Open ' + days[i].short + ', ' + days[i].hours;
          textBtn.href = smsLink(text(days[i].when));
        };
        body.appendChild(group);
        body.appendChild(hours);
        choose(chosen);
      }
      btns.appendChild(textBtn);
      btns.appendChild(link('Call ' + PHONE, TEL, ICON_PHONE, true, 'call'));
    } else {
      btns.appendChild(link(version === 'c' ? 'Text a photo' : 'Text us', smsLink(words.sms), ICON_TEXT, false, 'text'));
      btns.appendChild(link('Call ' + PHONE, TEL, ICON_PHONE, true, 'call'));
    }
    body.appendChild(btns);
    body.appendChild(el('p', 'evbj-addr', '39 Avenue A, East Village, NYC'));
    card.appendChild(body);

    root.appendChild(backdrop);
    root.appendChild(card);
    d.body.appendChild(root);

    root.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) close();
    });
    root.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') close();
      if (e.key === 'Tab') {
        var f = root.querySelectorAll('button, a[href]');
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && d.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && d.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    return { root: root, id: id, title: words.title };
  }

  function open(version, t, hasImage) {
    var lastFocus = d.activeElement;
    var built;
    function close() {
      if (!built.root.classList.contains('is-open')) return;
      built.root.classList.remove('is-open');
      html.classList.remove('evbj-lock');
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    }
    built = build(version, t, hasImage, close);
    void built.root.offsetWidth;
    built.root.classList.add('is-open');
    html.classList.add('evbj-lock');
    setTimeout(function () {
      var x = built.root.querySelector('.evbj-x');
      if (x) x.focus({ preventScroll: true });
    }, 250);
    // Counts as seen from the moment it opens, so leaving the page with it
    // up doesn't bring it straight back on the next one.
    if (!force) remember(CLOSED_FOR_MS);
    push('popup_view', built.id, built.title);
  }

  function shown(node) {
    if (!node || !node.getClientRects().length) return false;
    var cs = w.getComputedStyle(node);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
  }

  // The closure notice, the welcome game, a panel pop-up, What's New.
  function otherDialogOpen() {
    return !!d.getElementById('evbClosure') ||
      html.hasAttribute('data-evb-spin') ||
      !!d.querySelector('.evbp.is-open, .evbbp.is-open') ||
      shown(d.getElementById('wnWrap'));
  }

  function start() {
    if (!wanted()) return;
    var version = pickVersion();
    var t = topic();
    var began = Date.now();

    // The photo loads while the 2 seconds run; if it can't, open without it.
    var hasImage = true;
    var img = new Image();
    var imgDone = false;
    img.onload = function () { imgDone = true; };
    img.onerror = function () { imgDone = true; hasImage = false; };
    img.src = IMAGE;

    setTimeout(function fire() {
      if (Date.now() - began > GIVE_UP_MS) return;
      if (otherDialogOpen() || (!imgDone && Date.now() - began < OPEN_AFTER_MS + IMAGE_WAIT_MS)) return setTimeout(fire, 500);
      open(version, t, hasImage);
    }, OPEN_AFTER_MS);
  }

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start);
  else start();
})();
