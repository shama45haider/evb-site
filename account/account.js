/* EVB Rewards — the /account/ page.
 *
 * Sign-in is an emailed 6-digit code (Supabase Auth email OTP): no password
 * to make up or forget, and the same two steps whether the account is new or
 * not. Everything about the member comes from one call, member_me() (panel
 * migration 0069), which only ever answers about the signed-in member.
 *
 * ?preview, ?preview=signin|code|welcome|empty|climb|failed renders sample data without
 * touching Supabase — for checking the design before accounts go live.
 */
(function () {
  'use strict';

  var host = document.getElementById('acctHost');
  if (!host) return;

  var PENDING_KEY = 'evb_acct_pending';
  // Where the email's sign-in link comes back to, if the template sends a
  // link instead of (or as well as) the code. Supabase only honours it when
  // it's listed under Authentication → URL Configuration → Redirect URLs.
  var ACCOUNT_URL = location.origin + '/account/';
  var HANDOFF_KEY = 'evb_acct_email';
  var RESEND_SECONDS = 60;

  var cfg = window.EVB_ACCOUNT_CONFIG || {};
  // The panel reads the ID with Gemini (/api/member-id/read) and is where the
  // member's QR code points (panel migration 0075).
  var PANEL = String(cfg.panelUrl || 'https://panel.eastvillagebuyers.com').replace(/\/+$/, '');
  // Where to go once signed in and set up: checkout sends people here first
  // (?next=/store/checkout/). Kept for the tab, across the emailed-code step.
  var NEXT_KEY = 'evb_acct_next';
  // What points buy (panel migration 0077): one prize per order, $20 off at
  // most, and points lapse 60 days after the member's last visit or order.
  // member_me sends the real ones in rules; these are for the signed-out
  // pages, previews, and a panel that hasn't run 0077 yet.
  var PRIZES = [
    { code: 'free_shipping', label: 'Free standard shipping', short: 'Free ship', points: 100 },
    { code: 'off_10', label: '$10 off an order', short: '$10 off', points: 200 },
    { code: 'off_15', label: '$15 off an order', short: '$15 off', points: 300 },
    { code: 'off_20', label: '$20 off an order', short: '$20 off', points: 400 }
  ];
  var EXPIRE_DAYS = 60;
  // The most free shipping takes off (the Worker's SHIPPING_OFFER_CAP).
  var SHIP_CAP = '$20';
  // Points this close to lapsing get the warning colour.
  var EXPIRE_SOON_DAYS = 14;
  // Member levels, by lifetime points: what buying and selling has earned at
  // 1 point per $1, not what's left after expiry or prizes, and not level
  // boosts or bonuses. Each level up earns faster (mult) and gets more
  // birthday points (bday) — panel migration 0090. member_me sends the real
  // ones in rules.levels; these are for the signed-out pages and previews.
  // The code is the card's colour class (Diamond's card is black).
  var TIERS = [
    { code: 'bronze', name: 'Bronze', min: 0, mult: 1, bday: 50 },
    { code: 'silver', name: 'Silver', min: 500, mult: 1.25, bday: 100 },
    { code: 'gold', name: 'Gold', min: 1500, mult: 1.5, bday: 200 },
    { code: 'black', name: 'Diamond', min: 4000, mult: 2, bday: 500 }
  ];
  // The levels in use: TIERS with whatever member_me sent (levelsOf).
  var LEVELS = TIERS;
  // Where an invite link's code waits until the friend is signed in (0080).
  var REF_KEY = 'evb_acct_ref';
  var store = window.EVB_STORE_CONFIG || {};
  var biz = store.business || { phone: '917-608-8939', phoneHref: 'tel:9176088939', email: 'help@eastvillagebuyers.com' };
  var sb = null;
  var resendTimer = null;

  /* ------------------------------------------------------------ helpers */

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(cents) {
    var n = Number(cents) || 0;
    return '$' + (n / 100).toLocaleString('en-US', { minimumFractionDigits: n % 100 ? 2 : 0, maximumFractionDigits: 2 });
  }
  function num(n) { return (Number(n) || 0).toLocaleString('en-US'); }
  // A points multiplier: 1.25 → "1.25×", 2 → "2×".
  function times(m) { return (Math.round((Number(m) || 1) * 100) / 100) + '×'; }
  // ['a', 'b', 'c'] → "a, b and c"
  function andList(a) { return a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a.join(''); }
  // "Silver, Gold and Diamond" and "1.25×, 1.5× and 2×": the levels above
  // Bronze and what each earns.
  function upperLevels(list) {
    var up = (list || TIERS).slice(1);
    return {
      names: andList(up.map(function (t) { return t.name; })),
      mults: andList(up.map(function (t) { return times(t.mult); }))
    };
  }
  // TIERS with the levels member_me sent (0090), matched in order; ours when
  // it sent none or a different number of them.
  function levelsOf(rules) {
    var sent = rules && rules.levels;
    if (!sent || sent.length !== TIERS.length) return TIERS;
    return TIERS.map(function (t, i) {
      var s = sent[i] || {};
      return { code: t.code, name: s.name || t.name, min: Number(s.minPoints) || 0,
        mult: Number(s.multiplier) || 1, bday: Number(s.birthdayPoints) || t.bday };
    });
  }
  // A level's name from member_me's code for it ('gold', 'diamond').
  function levelName(code) {
    var i = ['bronze', 'silver', 'gold', 'diamond'].indexOf(code);
    return i >= 0 && LEVELS[i] ? LEVELS[i].name : '';
  }
  function date(v) {
    var d = new Date(v);
    return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  function firstName(name) { return String(name || '').trim().split(/\s+/)[0] || ''; }
  function ss(k, v) {
    try {
      if (v === undefined) return sessionStorage.getItem(k);
      if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v);
    } catch (e) { return null; }
  }
  function push(name, extra) {
    window.dataLayer = window.dataLayer || [];
    var o = { event: name, page_path: location.pathname };
    for (var k in extra) o[k] = extra[k];
    window.dataLayer.push(o);
  }
  function validEmail(v) { return /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(v); }

  var ICON = {
    star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>',
    gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/></svg>',
    key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    store: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/><path d="M3 9h18"/></svg>',
    bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
    cash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/></svg>',
    swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4 3 8l4 4"/><path d="M3 8h14"/><path d="m17 20 4-4-4-4"/><path d="M21 16H7"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    sparkle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    award: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="9" r="6"/><path d="M8.6 13.8 7 22l5-3 5 3-1.6-8.2"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    cake: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21v-7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7"/><path d="M4 16c1.5 1.3 3 1.3 4 0s2.5-1.3 4 0 2.5 1.3 4 0 2.5-1.3 4 0"/><path d="M2 21h20M12 12V8"/><path d="M12 8c-1.1 0-1.8-.9-1.4-2L12 3l1.4 3c.4 1.1-.3 2-1.4 2z"/></svg>',
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.3a6.5 6.5 0 0 1 3.5 5.7"/></svg>',
    link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.3-3.3a4.5 4.5 0 0 0-6.4-6.4L12 5.6"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.3 3.3a4.5 4.5 0 0 0 6.4 6.4l1.3-1.3"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    truck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h11v10H3z"/><path d="M14 9h4l3 3v4h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/></svg>',
    box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5"/><path d="M12 13v8"/></svg>',
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/></svg>',
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12Z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>',
    layers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>',
    camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5L5 20"/></svg>',
    idcard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="2"/><circle cx="8.5" cy="11" r="2.2"/><path d="M5.5 16c.6-1.6 1.7-2.4 3-2.4s2.4.8 3 2.4"/><path d="M14 10h5M14 13h4"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    shieldAlert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M12 8.5v4.5M12 16.2v.01"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="m9 12 2 2 4-4"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    crown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 11H5z"/><path d="M5 21h14"/></svg>',
    flame: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22c4 0 7-2.7 7-6.8 0-3.4-2.3-5.7-3.9-7.6-.4 2-1.4 3.2-2.6 3.7C12.8 7.6 11.4 4.3 8.5 2c.3 3.4-1.4 5.6-2.8 7.5C4.6 11 4 12.6 4 14.9 4 19.2 7.6 22 12 22z"/></svg>',
    watch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="6"/><path d="M12 9.5V12l1.5 1.5"/><path d="M9 6.5 9.5 2h5l.5 4.5M9 17.5l.5 4.5h5l.5-4.5"/></svg>',
    gem: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M12 21 8 9l4-6 4 6z"/></svg>',
    coin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/><path d="M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/></svg>',
    glasses: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="6.5" cy="15" r="3.5"/><circle cx="17.5" cy="15" r="3.5"/><path d="M10 15c1.3-1 2.7-1 4 0M3 15V9l2-3M21 15V9l-2-3"/></svg>',
    shirt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3 3 6l2 5 3-1v11h8V10l3 1 2-5-5-3c-.5 1.5-2 2.5-4 2.5S8.5 4.5 8 3z"/></svg>',
    gamepad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 11v3M5.5 12.5h3M15.5 12h.01M18 14h.01"/></svg>',
    shoe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 18v-6l4-1 3-5 3 2c1 3 4 4 8 5 1.2.3 2 1.3 2 2.5V18z"/><path d="M2 15h20M10 9l1.6.9M8.6 11.2l1.6.9"/></svg>',
    zap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
    trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 16v5M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/></svg>',
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7-4.4-9-9a4.6 4.6 0 0 1 9-3 4.6 4.6 0 0 1 9 3c-2 4.6-9 9-9 9z"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    qr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h3v3"/></svg>',
    sliders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>'
  };

  function spinner(label) { return '<span class="acct-spin" aria-hidden="true"></span>' + esc(label); }

  function setBusy(btn, busy, label) {
    if (!btn) return;
    if (busy) { btn.dataset.label = btn.textContent; btn.disabled = true; btn.innerHTML = spinner(label); }
    else { btn.disabled = false; btn.textContent = btn.dataset.label || label; }
  }

  function render(html) {
    host.innerHTML = html;
    var first = host.querySelector('[autofocus]');
    if (first && window.matchMedia('(min-width: 700px)').matches) first.focus();
  }

  /* Supabase's messages are written for developers; these are for customers. */
  function friendly(err) {
    var m = String((err && (err.message || err.error_description)) || err || '');
    if (/signups? not allowed|signup.*disabled/i.test(m)) return 'We couldn’t make your account just now. Please try again in a minute, or call us at ' + biz.phone + '.';
    if (/rate limit|only request this after|too many/i.test(m)) {
      var s = /after (\d+) seconds?/.exec(m);
      return s ? 'Please wait ' + s[1] + ' seconds, then try again.' : 'Too many tries. Please wait a minute and try again.';
    }
    if (/expired|invalid|otp/i.test(m)) return 'That code didn’t work. Check the newest email from us, or send a new code.';
    if (/fetch|network|load failed/i.test(m)) return 'We couldn’t reach our server. Check your connection and try again.';
    if (/Enter your name|phone number|can.t be changed/i.test(m)) return m;
    return 'Something went wrong. Please try again, or call us at ' + biz.phone + '.';
  }

  /* ------------------------------------------------------------ signed out */

  // The intro plays its entrance once; the code and welcome steps redraw
  // it, and replaying it every step would be noise.
  var introPlayed = false;

  function heroIntro() {
    var play = !introPlayed;
    introPlayed = true;
    // "$20" from the top prize's "$20 off an order".
    var topOff = (/\$\d+/.exec(PRIZES[PRIZES.length - 1].label) || ['$20'])[0];
    return '' +
      '<div class="acct-intro' + (play ? ' acct-intro--play' : '') + '">' +
        '<span class="acct-deco" aria-hidden="true">' +
          '<span class="acct-orb acct-orb--a"></span>' +
          '<span class="acct-orb acct-orb--b"></span>' +
          '<span class="acct-spark acct-spark--a">' + ICON.sparkle + '</span>' +
          '<span class="acct-spark acct-spark--b">' + ICON.sparkle + '</span>' +
        '</span>' +
        inviteNote() +
        '<h1 class="acct-title"><span class="acct-word" style="--i:1">Shop with us.</span> ' +
          '<em class="acct-word" style="--i:2">Get rewarded.' +
            '<svg class="acct-squiggle" viewBox="0 0 220 16" preserveAspectRatio="none" aria-hidden="true"><path d="M3 11 C 45 3, 85 15, 125 8 S 190 3, 217 9"/></svg>' +
          '</em></h1>' +
        '<p class="acct-lede" style="--i:3">Earn <strong>1 point per $1</strong> when you buy from us, online or in the shop, or sell to us.</p>' +
        '<ul class="acct-perks">' +
          perk(ICON.gift, 'Up to ' + topOff + ' off online orders', 'Free shipping (up to ' + SHIP_CAP + ') from ' + num(PRIZES[0].points) + ' points.', 4) +
          perk(ICON.award, 'Level up to earn up to ' + times(TIERS[TIERS.length - 1].mult) + ' points',
            upperLevels().names + ' earn ' + upperLevels().mults + ', plus bigger birthday bonuses.', 5) +
          perk(ICON.idcard, 'No ID needed to sell', 'Yours stays on file.', 6) +
          perk(ICON.cake, 'Birthday and invite bonuses', 'Plus members-only deals.', 7) +
          perk(ICON.key, 'No password', 'We email you a code.', 8) +
        '</ul>' +
      '</div>';
  }
  // The member number from an invite link, and once looked up (panel 0082)
  // who it is and what the bonus is. Kept with the number so every step of
  // signing up can say it.
  var inviteInfo = null;
  function inviteCode() {
    if (inviteInfo && inviteInfo.preview) return inviteInfo.code;
    try { return localStorage.getItem(REF_KEY); } catch (e) { return null; }
  }
  function inviteNote() {
    var code = inviteCode();
    if (!code) return '';
    var info = inviteInfo && inviteInfo.code === code ? inviteInfo : {};
    var name = info.firstName ? esc(info.firstName) : '';
    var who = name || 'your friend';
    var min = money(info.minCents || 2500);
    return '<div class="acct-invited" id="acctInvited">' +
      '<span class="acct-invited-icon" aria-hidden="true">' + ICON.users + '</span>' +
      '<div class="acct-invited-text">' +
        '<b>' + (name ? name + ' invited you' : 'A friend invited you') + '</b>' +
        '<span>Spend <strong>' + min + '+</strong> on your first purchase, online or in the shop: you get <strong>' + num(info.friendPoints || 50) + ' points</strong>, ' + who + ' gets ' + num(info.points || 100) + '.</span>' +
      '</div>' +
    '</div>';
  }
  // Asks who sent the invite, then redraws the note with their name.
  function loadInvite() {
    var code = inviteCode();
    if (!code || !sb) return;
    sb.rpc('member_invite_preview', { p_code: code }).then(function (r) {
      if (r.error || !r.data) return;
      inviteInfo = r.data;
      try { localStorage.setItem(REF_KEY + '_info', JSON.stringify(r.data)); } catch (e) {}
      var note = document.getElementById('acctInvited');
      if (note) note.outerHTML = inviteNote();
    }, function () {});
  }
  function perk(icon, title, text, i) {
    return '<li class="acct-perk" style="--i:' + i + '"><span class="acct-perk-icon">' + icon + '</span><div><b>' + title + '</b><span>' + text + '</span></div></li>';
  }

  // The prizes member_me sent, smallest first, with the short names the ring
  // uses; ours when it sent none.
  function prizesOf(rules) {
    var list = rules && rules.prizes && rules.prizes.length ? rules.prizes : PRIZES;
    return list.map(function (p) {
      var ours = PRIZES.filter(function (q) { return q.code === p.code; })[0];
      return { code: p.code, label: p.label, points: Number(p.points) || 0, short: ours ? ours.short : p.label };
    }).sort(function (a, b) { return a.points - b.points; });
  }
  // "100 points = $5 off, 200 = $10 off, 250 = free shipping, 400 = $20 off"
  function prizeLadder(prizes) {
    return (prizes || PRIZES).map(function (p, i) {
      var what = p.code === 'free_shipping' ? 'free shipping (up to ' + SHIP_CAP + ')' : p.label.replace(/ an order$/, '');
      return num(p.points) + (i === 0 ? ' points' : '') + ' = ' + what;
    }).join(', ');
  }
  // "Use your points for free shipping or up to $20 off." The tickets above
  // it show what each one costs.
  function prizeSummary(prizes) {
    var top = (/\$\d+/.exec(prizes[prizes.length - 1].label) || ['$20'])[0];
    var ship = prizes.some(function (p) { return p.code === 'free_shipping'; });
    return 'Use your points for ' + (ship ? 'free shipping or ' : '') + 'up to ' + top + ' off.';
  }
  // One prize as a ticket: the value big ("Free" shipping, "$10" off) over a
  // large faded icon, then its points under a perforation. Ready ones are
  // filled in; the next one up is ringed; the rest are tinted with a lock.
  // Each step up the ladder gets a stronger colour (.acct-prize--t1…t4).
  function prizeCard(p, i, bal, isNext) {
    var have = bal >= p.points;
    var ship = p.code === 'free_shipping';
    var amount = /\$\d+/.exec(p.label);
    var big = ship ? 'Free' : amount ? amount[0] : p.short;
    var small = ship ? 'shipping, up to ' + SHIP_CAP : amount ? 'off an order' : '';
    var icon = ship ? ICON.truck : ICON.tag;
    var state = have ? 'is-ready' : isNext ? 'is-next' : 'is-locked';
    var flag = have
      ? '<span class="acct-prize-flag">' + ICON.check + 'Ready</span>'
      : isNext
        ? '<span class="acct-prize-flag">Next up</span>'
        : '<span class="acct-prize-flag acct-prize-flag--lock">' + ICON.lock + '<span class="acct-sr">Locked</span></span>';
    return '<li class="acct-prize acct-prize--t' + Math.min(i + 1, 4) + ' ' + state + '">' +
      '<span class="acct-prize-top">' +
        '<span class="acct-prize-icon" aria-hidden="true">' + icon + '</span>' + flag +
      '</span>' +
      '<span class="acct-prize-value"><b>' + esc(big) + '</b>' + (small ? '<small>' + small + '</small>' : '') + '</span>' +
      '<span class="acct-prize-foot">' +
        '<span class="acct-prize-pts">' + ICON.star + num(p.points) + ' pts</span>' +
        '<span class="acct-prize-state">' + (have ? 'Yours to use' : num(p.points - bal) + ' to go') + '</span>' +
      '</span>' +
    '</li>';
  }
  // The road to the top prize: a stop for each one, filled up to the
  // balance, with the member's spot marked on it.
  function prizeRoad(prizes, bal) {
    var top = prizes[prizes.length - 1].points || 1;
    var at = function (pts) { return Math.min(pts / top, 1) * 100; };
    return '<div class="acct-prize-road" aria-hidden="true">' +
      '<span class="acct-prize-you' + (at(bal) > 80 ? ' is-end' : at(bal) < 20 ? ' is-start' : '') + '" style="--at:' + at(bal) + '%"><b>You</b> · ' + num(bal) + ' pts</span>' +
      '<span class="acct-prize-track"><i style="--p:' + at(bal) + '%"></i></span>' +
      prizes.map(function (p, i) {
        return '<span class="acct-prize-stop acct-prize--t' + Math.min(i + 1, 4) + (bal >= p.points ? ' is-ready' : '') + '" style="--at:' + at(p.points) + '%">' +
          '<i>' + (bal >= p.points ? ICON.check : '') + '</i><small>' + esc(p.short) + '</small></span>';
      }).join('') +
    '</div>';
  }
  function daysLeft(at) {
    return Math.max(Math.ceil((new Date(at).getTime() - Date.now()) / 864e5), 0);
  }

  function renderEmail(prefill, error) {
    stopResendTimer();
    render(
      '<div class="acct-hero">' + heroIntro() +
        '<div class="acct-card-stage">' +
          '<span class="acct-float acct-float--pts" aria-hidden="true">' + ICON.star + '+450 pts</span>' +
          '<span class="acct-float acct-float--off" aria-hidden="true">' + ICON.truck + 'Free shipping</span>' +
          '<div class="acct-card acct-fade" style="animation-delay:.08s">' +
            '<h2 class="acct-card-title">' + (ss(NEXT_KEY) ? 'Sign in to check out' : 'Sign in or create your account') + '</h2>' +
            '<p class="acct-card-sub">' + (ss(NEXT_KEY)
              ? 'Online orders are for members. New here? Join free with your email.'
              : 'We’ll email you a code. New here? This makes your free account.') + '</p>' +
            '<form id="acctEmailForm" novalidate>' +
              '<label class="acct-label" for="acctEmail">Email address</label>' +
              '<input class="acct-input" id="acctEmail" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="you@example.com" required autofocus value="' + esc(prefill || '') + '">' +
              '<p class="acct-error" id="acctErr" role="alert">' + esc(error || '') + '</p>' +
              '<button class="evb-btn evb-btn--primary acct-btn acct-btn--go" type="submit">Email me a code</button>' +
            '</form>' +
            '<p class="acct-fine">Use the email you shop with so recent orders count. By joining you agree to our <a href="/cookie-policy/">privacy &amp; cookie policy</a>.</p>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
    var form = document.getElementById('acctEmailForm');
    var input = document.getElementById('acctEmail');
    var err = document.getElementById('acctErr');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = input.value.trim().toLowerCase();
      if (!validEmail(email)) {
        input.setAttribute('aria-invalid', 'true');
        err.textContent = 'Enter a full email address, like you@example.com.';
        input.focus();
        return;
      }
      input.removeAttribute('aria-invalid');
      err.textContent = '';
      sendCode(email, form.querySelector('button'), err);
    });
  }

  // Anyone can make an account, and Rewards are on from the start
  // (store_settings.rewards_open, panel 0072). closed() only picks which
  // screen the ?preview pages show.
  function closed() { return window.EVB_REWARDS_OPEN === false; }

  function sendCode(email, btn, errEl) {
    if (!sb) return renderCode(email);
    setBusy(btn, true, 'Sending…');
    sb.auth.signInWithOtp({ email: email, options: { shouldCreateUser: true, emailRedirectTo: ACCOUNT_URL } }).then(function (res) {
      setBusy(btn, false, 'Email me a code');
      if (res.error) { if (errEl) errEl.textContent = friendly(res.error); return; }
      ss(PENDING_KEY, JSON.stringify({ email: email, sentAt: Date.now() }));
      push('account_code_sent', {});
      renderCode(email);
    }, function (e) {
      setBusy(btn, false, 'Email me a code');
      if (errEl) errEl.textContent = friendly(e);
    });
  }

  function renderCode(email, error) {
    var boxes = '';
    for (var i = 0; i < 6; i++) boxes += '<span class="acct-code-box" aria-hidden="true"></span>';
    render(
      '<div class="acct-hero">' + heroIntro() +
        '<div class="acct-card acct-fade">' +
          '<h2 class="acct-card-title">Check your email</h2>' +
          '<p class="acct-card-sub">We sent a code to <b>' + esc(email) + '</b>. Not there? Check spam.</p>' +
          '<form id="acctCodeForm" novalidate>' +
            '<label class="acct-label" for="acctCode">Your code</label>' +
            '<div class="acct-code" id="acctCodeWrap">' + boxes +
              '<input class="acct-code-input" id="acctCode" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" aria-describedby="acctErr" autofocus>' +
            '</div>' +
            '<p class="acct-error" id="acctErr" role="alert">' + esc(error || '') + '</p>' +
            '<button class="evb-btn evb-btn--primary acct-btn acct-btn--go" type="submit">Sign in</button>' +
          '</form>' +
          '<div class="acct-links">' +
            '<button type="button" class="acct-link" id="acctBack">Use a different email</button>' +
            '<button type="button" class="acct-link" id="acctResend" disabled>Send a new code</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );

    var input = document.getElementById('acctCode');
    var wrap = document.getElementById('acctCodeWrap');
    var form = document.getElementById('acctCodeForm');
    var err = document.getElementById('acctErr');
    var cells = wrap.querySelectorAll('.acct-code-box');

    function paint() {
      var v = input.value;
      var focused = document.activeElement === input;
      for (var i = 0; i < 6; i++) {
        cells[i].textContent = v[i] || '';
        cells[i].classList.toggle('is-filled', !!v[i]);
        cells[i].classList.toggle('is-active', focused && i === Math.min(v.length, 5));
      }
    }
    input.addEventListener('input', function () {
      input.value = input.value.replace(/\D/g, '').slice(0, 6);
      wrap.classList.remove('is-bad');
      err.textContent = '';
      paint();
      if (input.value.length === 6) verify();
    });
    input.addEventListener('focus', paint);
    input.addEventListener('blur', paint);
    wrap.addEventListener('click', function () { input.focus(); });
    paint();

    function verify() {
      var code = input.value;
      if (code.length !== 6) { err.textContent = 'Enter all 6 digits of the code.'; input.focus(); return; }
      if (!sb) return previewAfterCode();
      var btn = form.querySelector('button');
      setBusy(btn, true, 'Signing in…');
      input.disabled = true;
      sb.auth.verifyOtp({ email: email, token: code, type: 'email' }).then(function (res) {
        if (res.error) {
          setBusy(btn, false, 'Sign in');
          input.disabled = false;
          input.value = '';
          paint();
          wrap.classList.add('is-bad');
          err.textContent = friendly(res.error);
          input.focus();
          return;
        }
        ss(PENDING_KEY, null);
        push('account_signed_in', {});
        loadMe();
      }, function (e) {
        setBusy(btn, false, 'Sign in');
        input.disabled = false;
        err.textContent = friendly(e);
      });
    }
    form.addEventListener('submit', function (e) { e.preventDefault(); verify(); });

    document.getElementById('acctBack').addEventListener('click', function () {
      ss(PENDING_KEY, null);
      renderEmail(email);
    });
    var resend = document.getElementById('acctResend');
    resend.addEventListener('click', function () {
      if (!sb) return startResendTimer(resend, RESEND_SECONDS);
      resend.disabled = true;
      sb.auth.signInWithOtp({ email: email, options: { shouldCreateUser: true, emailRedirectTo: ACCOUNT_URL } }).then(function (res) {
        if (res.error) { err.textContent = friendly(res.error); resend.disabled = false; return; }
        ss(PENDING_KEY, JSON.stringify({ email: email, sentAt: Date.now() }));
        err.textContent = '';
        input.value = '';
        paint();
        startResendTimer(resend, RESEND_SECONDS);
        input.focus();
      }, function (e) { err.textContent = friendly(e); resend.disabled = false; });
    });

    var pending = parsePending();
    var elapsed = pending && pending.email === email ? Math.floor((Date.now() - pending.sentAt) / 1000) : 0;
    startResendTimer(resend, Math.max(RESEND_SECONDS - elapsed, 0));
  }

  function startResendTimer(btn, seconds) {
    stopResendTimer();
    var left = seconds;
    function tick() {
      if (!document.body.contains(btn)) return stopResendTimer();
      if (left <= 0) { btn.disabled = false; btn.textContent = 'Send a new code'; return stopResendTimer(); }
      btn.disabled = true;
      btn.textContent = 'New code in 0:' + (left < 10 ? '0' : '') + left;
      left--;
    }
    tick();
    if (left >= 0) resendTimer = setInterval(tick, 1000);
  }
  function stopResendTimer() { if (resendTimer) { clearInterval(resendTimer); resendTimer = null; } }

  function parsePending() {
    try {
      var p = JSON.parse(ss(PENDING_KEY) || 'null');
      // A code is good for an hour; past that, start over.
      return p && p.email && Date.now() - p.sentAt < 55 * 60 * 1000 ? p : null;
    } catch (e) { return null; }
  }

  /* ------------------------------------------------------------ dashboard */

  // Everything the member has done with the shop (member_history, panel
  // migration 0070): what they bought, sold to us, traded, and every online
  // order with where it is. One column, quiet surfaces, motion only where it
  // explains something — numbers counting up, a row opening.

  var ONLINE_STATUS = {
    awaiting_details: 'Confirming', details_received: 'Order placed', preparing: 'Preparing',
    ready_for_pickup: 'Ready for pickup', picked_up: 'Picked up', shipped: 'Shipped',
    delivered: 'Delivered', cancelled: 'Cancelled'
  };
  var CARRIER = { usps: 'USPS', ups: 'UPS', fedex: 'FedEx', dhl: 'DHL' };
  var FILTERS = [['all', 'All'], ['bought', 'Bought'], ['sold', 'Sold to us'], ['online', 'Online']];
  var PAGE = 8;

  var KIND = {
    online: { label: 'Online order', icon: function () { return ICON.bag; } },
    store:  { label: 'Bought in the shop', icon: function () { return ICON.store; } },
    sold:   { label: 'Sold to us', icon: function () { return ICON.cash; } },
    trade:  { label: 'Trade', icon: function () { return ICON.swap; } },
    // Points staff gave at the counter by scanning the member's QR (0075).
    visit:  { label: 'Shop visit', icon: function () { return ICON.qr; } },
    // Birthday and invite points (0080).
    bonus:  { label: 'Bonus points', icon: function () { return ICON.gift; } }
  };
  var VISIT_LABEL = { bought: 'You bought', sold: 'You sold us', traded: 'You traded' };
  var BONUS_LABEL = { birthday: 'Birthday points', referral: 'A friend you invited shopped', referred: 'Joined with a friend’s invite', game: 'Mystery box prize' };

  // The ledger's visit rows and bonuses as history entries, so they sit with
  // the rest.
  function withVisits(me) {
    var visits = (me.activity || []).filter(function (a) { return a.kind === 'visit'; }).map(function (a) {
      var boost = Math.max(Number(a.boostPoints) || 0, 0);
      return { kind: 'visit', visitKind: a.visitKind, reference: 'Scanned at the counter', occurredAt: a.createdAt,
        items: [], totalCents: a.visitCents || 0, points: a.points + boost, boost: boost, boostLevel: a.boostLevel };
    }).concat(((me.bonuses && me.bonuses.history) || []).map(function (b) {
      return { kind: 'bonus', bonus: b.bonus, reference: BONUS_LABEL[b.bonus] || 'Bonus points', occurredAt: b.createdAt,
        items: [], totalCents: 0, points: b.points };
    }));
    var history = withBoosts(me);
    if (!visits.length) return history;
    return history.concat(visits).sort(function (a, b) { return new Date(b.occurredAt) - new Date(a.occurredAt); });
  }
  // The history with each order's or counter sale's level boost (0090) added
  // to its points, matched by its reference.
  function withBoosts(me) {
    var by = {};
    (me.boosts || []).forEach(function (b) { if (b.reference) by[b.reference] = b; });
    return (me.history || []).map(function (e) {
      var b = e.kind !== 'sold' && by[e.reference];
      if (!b || !(b.points > 0)) return e;
      var c = {};
      for (var k in e) c[k] = e[k];
      c.points = (Number(e.points) || 0) + b.points;
      c.boost = b.points;
      c.boostLevel = b.level;
      return c;
    });
  }

  // A photo for every row: the item's own Square photo when it has one,
  // otherwise the store department photo for what it is (the same photos
  // as /store/'s department tiles), otherwise the plain icon.
  var DEPT_IMG = {
    sneakers:    ['/air-jordan-1-high-chicago.webp', true],
    watch:       ['/watch-tag-heuer-formula-1-green-dial.webp', true],
    jewelry:     ['/diamond-tennis-bracelet.webp', true],
    gold:        ['/goldcoincanada.webp', false],
    silver:      ['/davidyurmansterlingsilver.webp', true],
    handbag:     ['/lvhandbag.webp', false],
    sunglasses:  ['/dior-sunglasses.webp', true],
    streetwear:  ['/streetwear-main.webp', true],
    electronics: ['/ps5.webp', false],
    collectible: ['/pokemon-booster-box.webp', false]
  };
  var CATEGORY_ALIAS = { jacket: 'streetwear', beanie: 'streetwear', glasses: 'sunglasses', belt: 'handbag' };
  var GUESS = [
    ['sneakers', /jordan|dunk|yeezy|nike|sneaker|air force|new balance|travis|asics|kobe/i],
    ['watch', /rolex|omega|watch|datejust|submariner|cartier|audemars|patek|heuer|seiko|breitling/i],
    ['electronics', /iphone|ipad|macbook|ps5|playstation|xbox|nintendo|switch|airpods|camera|console/i],
    ['collectible', /pok[e\u00e9]mon|card|plush|figure|funko|bearbrick|hot wheels|lego|milo|booster/i],
    ['sunglasses', /sunglass|glasses|eyewear/i],
    ['gold', /\bcoins?\b|bullion|\bbar\b|krugerrand|eagle|maple leaf/i],
    ['silver', /silver|sterling/i],
    ['jewelry', /chain|ring\b|bracelet|necklace|earring|pendant|cuban|rope|diamond|tennis/i],
    ['handbag', /\bbag\b|purse|louis vuitton|\blv\b|chanel|herm[e\u00e8]s|tote|wallet|neverfull/i],
    ['streetwear', /tee\b|t-shirt|hoodie|shirt|jacket|supreme|chrome hearts|hellstar|bape|denim|jeans|pants|beanie/i]
  ];

  function deptOf(item) {
    var c = item && item.category ? CATEGORY_ALIAS[item.category] || item.category : '';
    if (DEPT_IMG[c]) return c;
    for (var i = 0; i < GUESS.length; i++) if (GUESS[i][1].test(item && item.name || '')) return GUESS[i][0];
    return '';
  }

  // <img> for one item, or '' when there is nothing to show.
  function itemImg(item) {
    if (item && item.imageUrl && /^https:\/\//.test(item.imageUrl)) {
      return '<img src="' + esc(item.imageUrl) + '" alt="" loading="lazy" onerror="this.parentNode.classList.add(\'is-blank\');this.remove()">';
    }
    var d = DEPT_IMG[deptOf(item)];
    return d ? '<img src="' + d[0] + '" alt="" loading="lazy"' + (d[1] ? '' : ' class="is-cutout"') + '>' : '';
  }

  function rowThumb(e) {
    var items = (e.items || []).filter(function (i) { return e.kind !== 'trade' || i.side !== 'in'; });
    var img = itemImg(items[0] || (e.items || [])[0]);
    return '<span class="acct-thumb' + (img ? '' : ' is-blank') + '">' +
      (img || KIND[e.kind].icon()) +
      '<span class="acct-thumb-badge" aria-hidden="true">' + KIND[e.kind].icon() + '</span>' +
    '</span>';
  }

  function inFilter(e, f) {
    if (f === 'all') return true;
    if (e.kind === 'bonus') return false;
    if (e.kind === 'visit') return f === (e.visitKind === 'bought' ? 'bought' : 'sold');
    if (f === 'online') return e.kind === 'online';
    if (f === 'sold') return e.kind === 'sold' || e.kind === 'trade';
    return e.kind === 'store' || e.kind === 'online' || e.kind === 'trade';
  }

  function isOpenOrder(e) {
    return e.kind === 'online' && ['awaiting_details', 'details_received', 'preparing', 'shipped', 'ready_for_pickup'].indexOf(e.status) >= 0;
  }
  function activeBuyback(e) {
    var b = e.buyback;
    return b && (b.status === 'offered' || b.status === 'awaiting_payment') && b.expiresAt && new Date(b.expiresAt) > new Date();
  }

  function totals(history) {
    var t = { bought: 0, sold: 0, orders: 0 };
    history.forEach(function (e) {
      if (e.kind === 'online' && e.status !== 'cancelled') { t.bought += Math.max((e.totalCents || 0) - (e.refundedCents || 0), 0); t.orders++; }
      if (e.kind === 'store') t.bought += e.totalCents || 0;
      if (e.kind === 'sold') t.sold += e.totalCents || 0;
      if (e.kind === 'trade') {
        t.sold += e.tradeInCents || 0;
        if (e.tradeCashDirection === 'customer_pays') t.bought += e.totalCents || 0;
      }
    });
    return t;
  }

  function renderDash(me, opts) {
    opts = opts || {};
    var rules = me.rules || { pointsPerDollar: 1 };
    LEVELS = levelsOf(rules);
    var prizes = prizesOf(rules);
    var expireDays = rules.expireDays || EXPIRE_DAYS;
    var bal = Math.max(Number(me.balance) || 0, 0);
    // The ring fills toward the next prize, and stays full at the top one.
    var best = prizes.filter(function (p) { return bal >= p.points; }).pop();
    var next = prizes.filter(function (p) { return bal < p.points; })[0];
    var goal = (next || prizes[prizes.length - 1]).points;
    var into = Math.min(bal, goal);
    var pct = Math.round((into / goal) * 100);
    var ready = best ? best.label + ' ready' : '';
    // Prizes go on online orders only, shipped or picked up (panel 0078).
    var useIt = 'Use it on an online order — shipped or picked up at the shop. Text us after you order and we’ll take it off.';
    var pointsLine = !best
      ? '<b>' + num(next.points - bal) + ' points</b> to ' + esc(next.label)
      : next
        ? useIt + ' <b>' + num(next.points - bal) + ' more</b> for ' + esc(next.label) + '.'
        : useIt + ' One prize per order.';
    // "Your points expire on Dec 25" while there's anything to lose; after a
    // lapse, say so once on the zero balance.
    var expiry = '';
    if (bal > 0 && me.pointsExpireAt) {
      var left = daysLeft(me.pointsExpireAt);
      expiry = '<p class="acct-points-expire' + (left <= EXPIRE_SOON_DAYS ? ' is-soon' : '') + '">' + ICON.clock +
        '<span>Your points expire on <b>' + esc(date(me.pointsExpireAt)) + '</b>' +
        (left <= EXPIRE_SOON_DAYS ? ' \u2014 ' + (left === 1 ? 'tomorrow' : 'in ' + left + ' days') : '') +
        '. Buy from us or sell to us before then and they last another ' + expireDays + ' days.</span></p>';
    } else if (Number(me.expiredPoints) > 0 && me.pointsExpiredAt && Date.now() - new Date(me.pointsExpiredAt).getTime() < 30 * 864e5) {
      expiry = '<p class="acct-points-expire is-soon">' + ICON.clock + '<span>' + num(me.expiredPoints) +
        ' points expired on ' + esc(date(me.pointsExpiredAt)) + '. Earn more on your next visit \u2014 they last ' + expireDays + ' days from each one.</span></p>';
    }
    var history = withVisits(me);
    var sum = totals(me.history || []);

    var live = history.filter(isOpenOrder).map(liveOrder)
      .concat(history.filter(activeBuyback).map(liveBuyback));

    render(
      '<div class="acct-dash">' +
        (opts.preview ? '<span class="acct-preview-tag acct-rise">Preview · sample data</span>' : '') +

        '<header class="acct-dash-head acct-rise">' +
          '<h1 class="acct-hi"><span class="acct-hi-avatar" data-avatar aria-hidden="true">' + esc((firstName(me.fullName) || '?').charAt(0)) + '</span>' +
            '<span>Hi, ' + esc(firstName(me.fullName) || 'there') + '</span></h1>' +
          '<button type="button" class="acct-textbtn" id="acctSignOut">Sign out</button>' +
        '</header>' +

        idNotice(me) +
        qrCard(me, 0) +
        tierCard(me) +

        '<section class="acct-points acct-rise" style="--d:60ms" aria-label="Your points">' +
          '<div class="acct-points-main">' +
            '<span class="acct-points-label">Your points</span>' +
            '<p class="acct-points-num" data-count="' + bal + '">' + num(bal) + '</p>' +
            (ready ? '<span class="acct-points-ready">' + esc(ready) + '</span>' : '') +
            '<p class="acct-points-sub">' + pointsLine + '</p>' +
            expiry +
          '</div>' +
          '<div class="acct-ring" role="progressbar" aria-valuemin="0" aria-valuemax="' + goal + '" aria-valuenow="' + into + '" aria-label="Points toward ' + esc((next || best).label) + '">' +
            '<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="acct-ring-track" cx="60" cy="60" r="52"/><circle class="acct-ring-fill" cx="60" cy="60" r="52" pathLength="100" data-pct="' + pct + '"/></svg>' +
            '<span class="acct-ring-text"><b>' + esc((next || best).short) + '</b><small>' + num(into) + ' / ' + num(goal) + '</small></span>' +
          '</div>' +
        '</section>' +

        '<section class="acct-prizes acct-rise" style="--d:80ms" aria-label="Prizes">' +
          '<div class="acct-prizes-head">' +
            '<div class="acct-prizes-title"><h2>Prizes</h2><p>For online orders, shipped or picked up. One per order.</p></div>' +
            (best ? '<span class="acct-prizes-count">' + prizes.filter(function (p) { return bal >= p.points; }).length + ' of ' + prizes.length + ' ready</span>' : '') +
          '</div>' +
          prizeRoad(prizes, bal) +
          '<ul class="acct-prize-list">' +
            prizes.map(function (p, i) { return prizeCard(p, i, bal, next && p.code === next.code); }).join('') +
          '</ul>' +
          (ready
            ? '<a class="acct-prize-go" href="/store/"><span>Use one on your next online order</span><b>Shop now' + ICON.arrow + '</b></a>'
            : '') +
        '</section>' +

        '<a class="acct-visit acct-rise" style="--d:100ms" href="https://maps.google.com/?q=39+Avenue+A+New+York+NY+10009" target="_blank" rel="noopener">' +
          '<img class="acct-visit-img" src="/east-village-buyers-storefront-39-avenue-a.webp" alt="The East Village Buyers storefront at 39 Avenue A" loading="lazy" width="960" height="675">' +
          '<span class="acct-visit-text">' +
            '<b>Earn in the shop too</b>' +
            '<span>Show your member code at the counter, or give us your member number <strong>' + esc(me.memberNumber) + '</strong>.</span>' +
            '<span class="acct-visit-addr">' + ICON.pin + '39 Avenue A, East Village</span>' +
          '</span>' +
          '<span class="acct-visit-go" aria-hidden="true">' + ICON.arrow + '</span>' +
        '</a>' +

        (live.length ? '<section class="acct-live acct-rise" style="--d:140ms" aria-label="Happening now">' +
          '<h2 class="acct-section-title">Happening now</h2>' + live.join('') + '</section>' : '') +

        '<div id="acctDeals"></div>' +
        badgesSection(me, sum, history) +
        bonusSection(me) +
        '<div id="acctTexts"></div>' +

        '<section class="acct-section acct-rise" style="--d:220ms">' +
          '<div class="acct-section-head">' +
            '<h2 class="acct-section-title">History</h2>' +
            '<div class="acct-seg" role="tablist" aria-label="Filter history">' +
              '<span class="acct-seg-pill" aria-hidden="true"></span>' +
              FILTERS.map(function (f, i) {
                return '<button type="button" role="tab" class="acct-seg-btn" data-filter="' + f[0] + '" aria-selected="' + (i === 0) + '">' + f[1] + '</button>';
              }).join('') +
            '</div>' +
          '</div>' +
          '<div id="acctHistory"></div>' +
        '</section>' +

        '<section class="acct-section acct-rise" style="--d:260ms">' +
          '<h2 class="acct-section-title">How it works</h2>' +
          '<ol class="acct-steps">' +
            '<li><span class="acct-step-n" aria-hidden="true">1</span><b>Earn</b><span>' + rules.pointsPerDollar + ' point for every $1 when you buy from us online or in the shop, or sell to us.</span></li>' +
            '<li><span class="acct-step-n" aria-hidden="true">2</span><b>Get a prize</b><span>' + prizeSummary(prizes) + ' One per online order.</span></li>' +
            '<li><span class="acct-step-n" aria-hidden="true">3</span><b>Come back</b><span>Points last ' + expireDays + ' days from your last visit or order. Every visit resets the clock.</span></li>' +
            '<li><span class="acct-step-n" aria-hidden="true">4</span><b>Level up</b><span>' +
              andList(LEVELS.slice(1).map(function (t, j) { return esc(t.name) + ' at ' + num(t.min) + (j ? '' : ' lifetime points'); })) +
              ' earn ' + upperLevels(LEVELS).mults + ' points, and get ' +
              andList(LEVELS.slice(1).map(function (t) { return num(t.bday); })) + ' birthday points.</span></li>' +
          '</ol>' +
        '</section>' +

        '<p class="acct-foot-note">Want to close your account? Email <a href="mailto:' + esc(biz.email) + '">' + esc(biz.email) + '</a>.</p>' +
      '</div>'
    );

    revealOnScroll(host, function (el) { countUp(el.querySelectorAll('[data-count]')); });
    countUp(host.querySelectorAll('.acct-rise:not(.is-waiting) [data-count]'));
    var ring = host.querySelector('.acct-ring-fill');
    if (ring) setTimeout(function () { ring.style.strokeDashoffset = String(100 - Number(ring.dataset.pct)); }, 250);

    bindHistory(history, me);
    bindInvite();
    bindBadges(me);
    bindIdNotice(me);
    fillQr(me);
    fillAvatar(me);
    document.getElementById('acctSignOut').addEventListener('click', function () {
      if (!sb) return renderEmail();
      sb.auth.signOut().then(function () { forgetMember(); renderEmail(); }, function () { forgetMember(); renderEmail(); });
    });
    dealsSection(opts);
    textsSection(me);
  }

  /* ------------------------------------------------------------ deals by text */

  // Deals, new arrivals and order updates by text from the shop's texting
  // number (panel migration 0092, /api/member-texts). Separate from the
  // new-arrival emails (marketingOptIn). Nothing shows until the panel says
  // where the member stands, so a panel without 0092 shows nothing at all.
  // Keep TEXTS_CONSENT word for word the same as TEXT_SIGNUP_CONSENT in the
  // panel (src/lib/sms/consent.ts) and on /text-deals/: it's what gets stored.
  var TEXTS_FROM = '(914) 800-0220';
  var TEXTS_CONSENT = 'Yes, send me recurring automated texts with deals, new arrivals and order updates from East Village Buyers at the number I entered. Msg frequency varies. Msg & data rates may apply. Reply HELP for help, STOP to opt out. Consent is not a condition of purchase.';
  var TEXTS_DOWN = 'Texts can’t be changed just now. Try again later.';

  function phoneDigits(v) {
    var d = String(v || '').replace(/\D/g, '');
    return d.length === 11 && d.charAt(0) === '1' ? d.slice(1) : d;
  }

  function prettyPhone(v) {
    var d = phoneDigits(v);
    return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : String(v || '');
  }

  // The previews (no Supabase) answer after a moment, as if the panel had.
  function textsCall(body) {
    if (!sb) {
      return new Promise(function (resolve) {
        setTimeout(function () {
          resolve(body.action === 'on' ? { subscribed: true, status: 'subscribed', phone: '+1' + phoneDigits(body.phone) }
            : body.action === 'off' ? { subscribed: false } : { subscribed: false, phone: null });
        }, body.action === 'status' ? 0 : 600);
      });
    }
    return panelPost('/api/member-texts', body, TEXTS_DOWN);
  }

  function textsSection(me) {
    var slot = document.getElementById('acctTexts');
    if (!slot) return;
    textsCall({ action: 'status' }).then(function (state) {
      if (slot.isConnected) drawTexts(slot, me, state, '');
    }, function () {});
  }

  function drawTexts(slot, me, state, note) {
    var on = !!state.subscribed;
    var wrap = document.createElement('div');
    wrap.innerHTML = '<section class="acct-section acct-texts' + (on ? ' is-on' : '') + '" id="acctTexts" aria-labelledby="acctTextsTitle">' +
      '<div class="acct-texts-head">' +
        '<span class="acct-texts-icon" aria-hidden="true">' + ICON.chat + '</span>' +
        '<div class="acct-texts-copy">' +
          '<h2 class="acct-section-title" id="acctTextsTitle">Deals by text' + (on ? '<span class="acct-texts-on">On</span>' : '') + '</h2>' +
          '<p>' + (on
            ? 'We text <b>' + esc(prettyPhone(state.phone)) + '</b> from ' + TEXTS_FROM + ' with deals, new arrivals and order updates.'
            : 'Get deals, new arrivals and updates on your online orders, texted to you from ' + TEXTS_FROM + '.') + '</p>' +
        '</div>' +
      '</div>' +
      (note ? '<p class="acct-texts-note" role="status">' + esc(note) + '</p>' : '') +
      (on
        ? '<button type="button" class="acct-textbtn acct-texts-stop" id="acctTextsStop">Stop texts</button>'
        : '<button type="button" class="acct-invite-btn acct-texts-open" id="acctTextsOpen" aria-expanded="false" aria-controls="acctTextsForm">Sign up for texts</button>' +
          '<form class="acct-texts-form" id="acctTextsForm" hidden novalidate>' +
            '<label class="acct-label" for="acctTextsPhone">Mobile number</label>' +
            '<input class="acct-input" id="acctTextsPhone" type="tel" inputmode="tel" autocomplete="tel-national" maxlength="20" placeholder="(212) 555-0123" value="' + esc(prettyPhone(state.phone || me.phone)) + '">' +
            '<label class="acct-check"><input type="checkbox" id="acctTextsAgree"><span>' + esc(TEXTS_CONSENT) +
              ' See our <a href="/privacy/">Privacy Policy</a> and <a href="/privacy/#text-messages">Text Terms</a>.</span></label>' +
            '<button type="submit" class="evb-btn evb-btn--primary acct-btn" id="acctTextsGo">Sign me up</button>' +
          '</form>') +
      '<p class="acct-error" id="acctTextsErr" role="alert"></p>' +
    '</section>';
    var sec = wrap.firstChild;
    slot.parentNode.replaceChild(sec, slot);

    var err = document.getElementById('acctTextsErr');
    function fail(e) { err.textContent = e && e.shown ? e.message : TEXTS_DOWN; }

    if (on) {
      var stop = document.getElementById('acctTextsStop');
      stop.addEventListener('click', function () {
        err.textContent = '';
        setBusy(stop, true, 'Stopping…');
        textsCall({ action: 'off' }).then(function () {
          drawTexts(sec, me, { subscribed: false, phone: state.phone }, 'Texts are off. We won’t text you deals or order updates.');
          var again = document.getElementById('acctTextsOpen');
          if (again) again.focus();
        }, function (e) { setBusy(stop, false, 'Stop texts'); fail(e); });
      });
      return;
    }

    var open = document.getElementById('acctTextsOpen');
    var form = document.getElementById('acctTextsForm');
    var phone = document.getElementById('acctTextsPhone');
    var agree = document.getElementById('acctTextsAgree');
    var go = document.getElementById('acctTextsGo');
    open.addEventListener('click', function () {
      var show = form.hidden;
      form.hidden = !show;
      open.setAttribute('aria-expanded', String(show));
      if (show) (phoneDigits(phone.value).length === 10 ? agree : phone).focus();
    });
    phone.addEventListener('input', function () { phone.removeAttribute('aria-invalid'); err.textContent = ''; });
    agree.addEventListener('change', function () { if (agree.checked) err.textContent = ''; });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (go.disabled) return;
      if (phoneDigits(phone.value).length !== 10) {
        phone.setAttribute('aria-invalid', 'true');
        err.textContent = 'Enter a 10-digit US mobile number.';
        phone.focus();
        return;
      }
      if (!agree.checked) {
        err.textContent = 'Tick the box to agree to get texts.';
        agree.focus();
        return;
      }
      err.textContent = '';
      setBusy(go, true, 'Signing you up…');
      textsCall({ action: 'on', phone: phone.value }).then(function (j) {
        if (j.status === 'blocked') {
          setBusy(go, false, 'Sign me up');
          err.textContent = 'That number replied STOP to our texts before, so we can’t text it. To get texts again, text START to ' + TEXTS_FROM + '.';
          return;
        }
        drawTexts(sec, me, { subscribed: true, phone: j.phone || phone.value },
          j.status === 'already' ? 'That number already gets our texts.' : 'You’re signed up. We’ll text you from ' + TEXTS_FROM + ' to confirm.');
        var title = document.getElementById('acctTextsTitle');
        if (title) { title.setAttribute('tabindex', '-1'); title.focus(); }
      }, function (e) { setBusy(go, false, 'Sign me up'); fail(e); });
    });
  }

  /* ------------------------------------------------------------ level, stats, badges, bonuses */

  function tierOf(points) {
    var i = 0;
    while (i + 1 < LEVELS.length && points >= LEVELS[i + 1].min) i++;
    return i;
  }

  // The member's level as a coloured card under the greeting: what it gives
  // them (0090), and a bar to the next one with what that adds.
  function tierCard(me) {
    var pts = Math.max(Number(me.lifetimePoints) || 0, 0);
    var i = tierOf(pts);
    var t = LEVELS[i], next = LEVELS[i + 1];
    // Along the whole ladder, so the bar lines up with the level names above it.
    var pct = next ? Math.round(((i + (pts - t.min) / (next.min - t.min)) / (LEVELS.length - 1)) * 100) : 100;
    var since = me.joinedAt ? new Date(me.joinedAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : '';
    var boosted = Math.max(Number(me.boostPoints) || 0, 0);
    var perks = [
      [ICON.zap, t.mult > 1 ? '<b>' + times(t.mult) + '</b> points' : '<b>1</b> point per $1'],
      [ICON.cake, '<b>' + num(t.bday) + '</b> birthday points']
    ];
    return '<section class="acct-tier acct-tier--' + t.code + ' acct-rise" style="--d:30ms" aria-label="Member level">' +
      '<div class="acct-tier-main">' +
        '<p class="acct-tier-name">' + esc(t.name) + ' member</p>' +
        '<p class="acct-tier-sub">' + num(pts) + ' lifetime points' + (since ? ' since ' + esc(since) : '') + '</p>' +
        '<ul class="acct-tier-perks" aria-label="Your level’s perks">' + perks.map(function (p) {
          return '<li><span aria-hidden="true">' + p[0] + '</span>' + p[1] + '</li>';
        }).join('') + '</ul>' +
        (boosted ? '<p class="acct-tier-boost">+' + num(boosted) + ' extra points from your level so far</p>' : '') +
      '</div>' +
      '<div class="acct-tier-next">' +
        '<ol class="acct-tier-steps" aria-hidden="true">' + LEVELS.map(function (x, j) {
          return '<li class="' + (j < i ? 'is-past' : j === i ? 'is-now' : '') + '">' + esc(x.name) + '</li>';
        }).join('') + '</ol>' +
        '<span class="acct-tier-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '" aria-label="' + (next ? 'Progress to ' + esc(next.name) : 'Top level') + '"><i style="--p:' + pct + '%"></i></span>' +
        '<small>' + (next
          ? '<b>' + num(next.min - pts) + '</b> more points to ' + esc(next.name) + ': ' + times(next.mult) + ' points and ' + num(next.bday) + ' on your birthday'
          : 'Top level — you’re one of our best') + '</small>' +
      '</div>' +
    '</section>';
  }

  // This week's deals: the pieces square-worker.js marked down 5–8% for the
  // week, from the store catalog. Filled in once the catalog loads; nothing
  // shows if there are none. The previews mark a few of the live listings.
  var DEAL_SHOW = 4;

  function dealsSection(opts) {
    var C = window.EVB_CATALOG;
    if (!C) return;
    C.load().then(function (all) {
      var slot = document.getElementById('acctDeals');
      if (!slot) return;
      var deals = all.filter(function (p) { return p.deal; });
      if (!deals.length && opts.preview) {
        deals = all.slice(0, DEAL_SHOW).map(function (p, i) {
          var pct = [7, 5, 8, 6][i];
          return Object.assign({}, p, {
            compareAt: p.price, price: Math.round(p.price * (100 - pct) / 100),
            deal: { pct: pct, ends: weekEnd() }
          });
        });
      }
      deals = deals.slice(0, DEAL_SHOW);
      if (!deals.length) return;
      slot.outerHTML = '<section class="acct-section acct-deals" aria-labelledby="acctDealsTitle">' +
        '<div class="acct-deals-head">' +
          '<div class="acct-prizes-title"><h2 id="acctDealsTitle">This week’s deals</h2><p>A few pieces marked down for the week. The price you see is the price at checkout.</p></div>' +
          '<span class="acct-deals-ends">' + ICON.clock + esc(dealEnds(deals[0].deal.ends)) + '</span>' +
        '</div>' +
        '<ul class="acct-deal-list">' + deals.map(dealCard).join('') + '</ul>' +
        '<a class="acct-deals-all" href="/store/">See everything in the store' + ICON.arrow + '</a>' +
      '</section>';
    }, function () { });
  }

  function dealCard(p, i) {
    var href = '/store/item/' + encodeURIComponent(p.slug) + '/';
    return '<li class="acct-deal" style="--i:' + i + '"><a href="' + esc(href) + '">' +
      '<span class="acct-deal-img"><img src="' + esc(p.images[0]) + '" alt="" loading="lazy" decoding="async">' +
        '<span class="acct-deal-pct">' + p.deal.pct + '% off</span></span>' +
      '<span class="acct-deal-name">' + esc(p.title) + '</span>' +
      '<span class="acct-deal-price"><b>' + money(p.price) + '</b><s>' + money(p.compareAt) + '</s></span>' +
    '</a></li>';
  }

  // The Sunday this week's deals end on, as YYYY-MM-DD (previews only; the
  // Worker sends the real one).
  function weekEnd() {
    var d = new Date();
    d.setDate(d.getDate() + (7 - d.getDay()) % 7);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // "Ends Sunday", "Ends tonight", or "Ends in 3 days".
  function dealEnds(ymd) {
    var parts = String(ymd || '').split('-');
    var end = new Date(+parts[0], +parts[1] - 1, +parts[2]);
    var now = new Date();
    var days = Math.round((end - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
    if (isNaN(days) || days < 0) return 'This week only';
    if (days === 0) return 'Ends tonight';
    if (days === 1) return 'Ends tomorrow';
    return 'Ends in ' + days + ' days';
  }

  // Badges for the things members do with us, in groups. All worked out here
  // from what member_me sends (history is its last 300 rows, activity its
  // last 50); birthday and invite ones need panel 0080. Counted ones carry
  // [have, goal] so locked badges can show how far along the member is.
  var BADGE_GROUPS = [
    ['start', 'Getting started'], ['shop', 'Shopping'], ['sell', 'Selling and trading'],
    ['visits', 'Visits'], ['points', 'Points'], ['prizes', 'Prizes'],
    ['level', 'Levels and loyalty'], ['dept', 'Collections'], ['friends', 'Friends and bonuses']
  ];
  // Item departments (deptOf) with a badge each.
  var DEPT_BADGES = [
    ['sneakers', 'Sneakerhead', 'Buy or sell sneakers', 'steps', 'orange'],
    ['watch', 'Timekeeper', 'Buy or sell a watch', 'watch', 'blue'],
    ['jewelry', 'Iced out', 'Buy or sell jewelry', 'diamond', 'teal'],
    ['gold', 'Gold rush', 'Buy or sell gold coins or bullion', 'toll', 'gold'],
    ['silver', 'Silver lining', 'Buy or sell silver', 'flare', 'silver'],
    ['handbag', 'Bag check', 'Buy or sell a designer bag', 'local_mall', 'pink'],
    ['sunglasses', 'Shady', 'Buy or sell sunglasses', 'eyeglasses', 'violet'],
    ['streetwear', 'Streetwise', 'Buy or sell streetwear', 'apparel', 'red'],
    ['electronics', 'Tech head', 'Buy or sell electronics', 'sports_esports', 'blue'],
    ['collectible', 'Collector', 'Buy or sell a collectible', 'toys', 'amber']
  ];

  function badgesOf(me, sum, history) {
    var done = history.filter(function (e) { return e.kind !== 'bonus' && !(e.kind === 'online' && e.status === 'cancelled'); });
    var life = Number(me.lifetimePoints) || 0;
    var b = me.bonuses;
    function count(fn) { return done.filter(fn).length; }
    function isBuy(e) { return e.kind === 'online' || e.kind === 'store' || (e.kind === 'visit' && e.visitKind === 'bought'); }
    var buys = count(isBuy);
    var shopBuys = count(function (e) { return e.kind === 'store' || (e.kind === 'visit' && e.visitKind === 'bought'); });
    var sells = count(function (e) { return e.kind === 'sold' || (e.kind === 'visit' && e.visitKind === 'sold'); });
    var trades = count(function (e) { return e.kind === 'trade' || (e.kind === 'visit' && e.visitKind === 'traded'); });
    var online = done.filter(function (e) { return e.kind === 'online'; });
    var biggestBuy = Math.max.apply(null, [0].concat(done.filter(isBuy).map(function (e) {
      return Math.max((e.totalCents || 0) - (e.refundedCents || 0), 0);
    })));
    var biggestSale = Math.max.apply(null, [0].concat(done.filter(function (e) { return e.kind === 'sold'; }).map(function (e) { return e.totalCents || 0; })));

    // Months the member came in or ordered: the longest run in a row, and
    // the most visits and points in one month.
    var perMonth = {}, ptsMonth = {};
    done.forEach(function (e) {
      var d = new Date(e.occurredAt);
      if (!isNaN(d)) perMonth[d.getFullYear() * 12 + d.getMonth()] = (perMonth[d.getFullYear() * 12 + d.getMonth()] || 0) + 1;
    });
    history.forEach(function (e) {
      var d = new Date(e.occurredAt);
      if (e.points > 0 && !isNaN(d)) ptsMonth[d.getFullYear() * 12 + d.getMonth()] = (ptsMonth[d.getFullYear() * 12 + d.getMonth()] || 0) + e.points;
    });
    var months = Object.keys(perMonth).map(Number).sort(function (x, y) { return x - y; });
    var run = 0, streak = 0;
    months.forEach(function (m, i) { run = i && m === months[i - 1] + 1 ? run + 1 : 1; streak = Math.max(streak, run); });
    var busiest = Math.max.apply(null, [0].concat(months.map(function (m) { return perMonth[m]; })));
    var bestPts = Math.max.apply(null, [0].concat(Object.keys(ptsMonth).map(function (m) { return ptsMonth[m]; })));
    var weekend = done.some(function (e) { var day = new Date(e.occurredAt).getDay(); return day === 0 || day === 6; });

    var depts = {};
    done.forEach(function (e) { (e.items || []).forEach(function (it) { var d = deptOf(it); if (d) depts[d] = true; }); });

    var redeems = (me.activity || []).filter(function (a) { return a.kind === 'redeem'; });
    var saved = redeems.reduce(function (n, a) { return n + (Number(a.creditCents) || 0); }, 0);
    var prizes = prizesOf(me.rules);
    var low = prizes[0], top = prizes[prizes.length - 1];

    var joined = me.joinedAt ? new Date(me.joinedAt) : null;
    var memberMonths = joined && !isNaN(joined) ? Math.max(Math.floor((Date.now() - joined) / (30.44 * 864e5)), 0) : 0;
    var rf = (b && b.referral) || {};

    // [group, name, how to earn it, icon, tone, earned or [have, goal], unit, secret, [action, button]]
    // A secret badge only shows once it's earned.
    var list = [
      ['start', 'Welcome', 'Join EVB Rewards', 'waving_hand', 'orange', true],
      ['start', 'Verified', 'Get your ID checked', 'verified_user', 'teal', me.idStatus === 'verified'],
      ['start', 'Picture perfect', 'Add a profile photo', 'photo_camera', 'pink', !!me.avatarPath, '', false, ['photo', 'Add a photo']],
      ['start', 'In the loop', 'Get new-arrival emails', 'mail', 'blue', !!me.marketingOptIn, '', false, ['emails', 'Turn on']],
      ['start', 'Founding member', 'Joined EVB Rewards in 2026', 'crown', 'gold', !!joined && joined < new Date('2027-01-01T05:00:00Z'), '', true],

      ['shop', 'First buy', 'Buy something from us', 'shopping_bag', 'orange', sum.bought > 0 || buys > 0],
      ['shop', 'Online shopper', 'Place an online order', 'local_shipping', 'blue', sum.orders > 0],
      ['shop', 'Counter find', 'Buy something in the shop on Avenue A', 'storefront', 'violet', shopBuys > 0],
      ['shop', 'Picked up', 'Pick up an online order at the shop', 'location_on', 'teal', online.some(function (e) { return e.fulfillment === 'pickup'; })],
      ['shop', 'Fast lane', 'Choose express shipping', 'bolt', 'amber', online.some(function (e) { return /express|overnight|priority/i.test(e.shipService || ''); })],
      ['shop', 'Repeat customer', 'Buy from us 5 times', 'favorite', 'red', [buys, 5]],
      ['shop', 'Big ticket', 'Spend $500 or more at once', 'sell', 'green', biggestBuy >= 50000],
      ['shop', 'Treat yourself', 'Spend $250 with us', 'redeem', 'pink', [sum.bought, 25000], 'money'],
      ['shop', 'Big spender', 'Spend $1,000 with us', 'payments', 'gold', [sum.bought, 100000], 'money'],
      ['shop', 'High roller', 'Spend $5,000 with us', 'diamond', 'black', [sum.bought, 500000], 'money'],

      ['sell', 'First sale', 'Sell something to us', 'attach_money', 'green',
        sum.sold > 0 || done.some(function (e) { return e.kind === 'visit' && e.visitKind !== 'bought'; })],
      ['sell', 'First trade', 'Trade something in for something new', 'swap_horiz', 'violet', trades > 0],
      ['sell', 'Swap master', 'Trade with us 3 times', 'cached', 'blue', [trades, 3]],
      ['sell', 'Steady seller', 'Sell to us 5 times', 'handshake', 'teal', [sells, 5]],
      ['sell', 'Big sale', 'Sell us $1,000 or more at once', 'trending_up', 'amber', biggestSale >= 100000],
      ['sell', 'Cashed in', 'Sell or trade in $1,000 with us', 'paid', 'gold', [sum.sold, 100000], 'money'],
      ['sell', 'Top seller', 'Sell or trade in $10,000 with us', 'emoji_events', 'black', [sum.sold, 1000000], 'money'],

      ['visits', 'Regular', 'Shop, sell or order 5 times', 'door_open', 'violet', [done.length, 5]],
      ['visits', 'Familiar face', 'Shop, sell or order 10 times', 'face', 'blue', [done.length, 10]],
      ['visits', 'Local legend', 'Shop, sell or order 25 times', 'star', 'gold', [done.length, 25]],
      ['visits', 'Avenue A icon', 'Shop, sell or order 50 times', 'crown', 'black', [done.length, 50]],
      ['visits', 'Weekender', 'Visit or order on a Saturday or Sunday', 'sunny', 'amber', weekend],
      ['visits', 'Busy month', 'Visit or order 3 times in one month', 'calendar_month', 'teal', [busiest, 3]],
      ['visits', 'On a roll', 'Visit or order 3 months in a row', 'local_fire_department', 'red', [streak, 3], 'months'],
      ['visits', 'Hot streak', 'Visit or order 6 months in a row', 'whatshot', 'orange', [streak, 6], 'months'],

      ['points', 'First points', 'Earn your first points', 'auto_awesome', 'orange', life > 0],
      ['points', 'Century', 'Earn 100 points', 'star', 'amber', [life, 100], 'points'],
      ['points', '500 club', 'Earn 500 points', 'stars', 'teal', [life, 500], 'points'],
      ['points', '1K club', 'Earn 1,000 points', 'hotel_class', 'amber', [life, 1000], 'points'],
      ['points', '2.5K club', 'Earn 2,500 points', 'rocket_launch', 'violet', [life, 2500], 'points'],
      ['points', '5K club', 'Earn 5,000 points', 'emoji_events', 'gold', [life, 5000], 'points'],
      ['points', 'Points legend', 'Earn 10,000 points', 'crown', 'black', [life, 10000], 'points'],
      ['points', 'Big month', 'Earn 500 points in one month', 'bar_chart', 'green', [bestPts, 500], 'points'],

      ['prizes', 'Prize winner', 'Use points for a prize', 'redeem', 'pink', redeems.length > 0],
      ['prizes', 'First prize', 'Use points for ' + low.label.charAt(0).toLowerCase() + low.label.slice(1), 'local_shipping', 'blue',
        redeems.some(function (a) { return a.prize === low.code; })],
      ['prizes', 'Top shelf', 'Use points for ' + top.label.charAt(0).toLowerCase() + top.label.slice(1), 'military_tech', 'gold',
        redeems.some(function (a) { return a.prize === top.code; })],
      ['prizes', 'Prize hunter', 'Use points for 5 prizes', 'card_giftcard', 'violet', [redeems.length, 5]],
      ['prizes', 'Smart saver', 'Save $50 with prizes', 'savings', 'green', [saved, 5000], 'money'],

      ['level', LEVELS[1].name + ' level', 'Reach ' + LEVELS[1].name + ' at ' + num(LEVELS[1].min) + ' lifetime points', 'workspace_premium', 'silver', [life, LEVELS[1].min], 'points'],
      ['level', LEVELS[2].name + ' level', 'Reach ' + LEVELS[2].name + ' at ' + num(LEVELS[2].min) + ' lifetime points', 'workspace_premium', 'gold', [life, LEVELS[2].min], 'points'],
      ['level', LEVELS[3].name + ' level', 'Reach ' + LEVELS[3].name + ' at ' + num(LEVELS[3].min) + ' lifetime points', 'crown', 'black', [life, LEVELS[3].min], 'points'],
      ['level', 'Settling in', 'Be a member for 3 months', 'event', 'teal', [memberMonths, 3], 'months'],
      ['level', 'Half a year', 'Be a member for 6 months', 'calendar_month', 'blue', [memberMonths, 6], 'months'],
      ['level', 'One year in', 'Be a member for a year', 'cake', 'pink', [memberMonths, 12], 'months'],
      ['level', 'Old friend', 'Be a member for 2 years', 'favorite', 'red', [memberMonths, 24], 'months']
    ];
    DEPT_BADGES.forEach(function (d) { list.push(['dept', d[1], d[2], d[3], d[4], !!depts[d[0]]]); });
    list.push(['dept', 'All-rounder', 'Buy or sell in 5 different collections', 'category', 'violet', [Object.keys(depts).length, 5]]);
    if (b) {
      list.push(['friends', 'Birthday', 'Get your birthday points', 'cake', 'pink', !!(b.birthday && b.birthday.receivedEver)]);
      list.push(['friends', 'Plus one', 'Join with a friend’s invite', 'person_add', 'teal', !!rf.friendBonus, '', !rf.canLink]);
      list.push(['friends', 'Friend bringer', 'Invite a friend who shops', 'group_add', 'blue', (rf.rewarded || 0) > 0]);
      list.push(['friends', 'Crew', 'Invite 3 friends who shop', 'group', 'violet', [rf.rewarded || 0, 3], 'friends']);
      list.push(['friends', 'Squad goals', 'Invite 5 friends who shop', 'groups', 'gold', [rf.rewarded || 0, 5], 'friends']);
    }
    return list.map(function (x) {
      var n = Array.isArray(x[5]) ? x[5] : null;
      var have = n ? Math.max(Number(n[0]) || 0, 0) : 0;
      return {
        group: x[0], name: x[1], hint: x[2], icon: x[3], tone: x[4],
        earned: n ? have >= n[1] : !!x[5], have: have, goal: n ? n[1] : 0, unit: x[6] || '', secret: !!x[7],
        action: x[8] || null
      };
    }).filter(function (x) { return x.earned || !x.secret; });
  }

  // "3 of 5", "$420 of $1,000", "2 of 6 months"
  function badgeCount(x) {
    if (x.unit === 'money') return money(Math.min(x.have, x.goal)) + ' of ' + money(x.goal);
    return num(Math.min(x.have, x.goal)) + ' of ' + num(x.goal) + (x.unit ? ' ' + x.unit : '');
  }

  // Each group of badges sits in its own Material 3 shape — a scalloped
  // cookie, a clover, a flower — drawn as a wave around a circle:
  // [lobes, depth]. Earned ones fill in with the badge's tonal colour.
  // The birthday card borrows one for its cake.
  var BADGE_SHAPES = {
    start: [4, 0.08], shop: [9, 0.055], sell: [4, 0.2], visits: [8, 0.06], points: [12, 0.04],
    prizes: [6, 0.15], level: [5, 0.08], dept: [7, 0.06], friends: [3, 0.1],
    birthday: [10, 0.06]
  };
  var shapePaths = {};
  function badgeShape(group) {
    if (shapePaths[group]) return shapePaths[group];
    var s = BADGE_SHAPES[group] || [0, 0], n = s[0], k = s[1], d = '';
    for (var a = 0; a < 180; a++) {
      var t = (a / 180) * Math.PI * 2;
      var r = 48 * (1 - k + k * Math.cos(n * t));
      d += (a ? 'L' : 'M') + (50 + r * Math.sin(t)).toFixed(2) + ' ' + (50 - r * Math.cos(t)).toFixed(2);
    }
    return (shapePaths[group] = '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="' + d + 'Z"/></svg>');
  }

  function badgeItem(x, i) {
    var pct = x.goal && !x.earned ? Math.round(Math.min(x.have / x.goal, 1) * 100) : 0;
    return '<li class="acct-badge acct-badge--' + x.tone + (x.earned ? ' is-earned' : '') + '">' +
      '<span class="acct-badge-icon" aria-hidden="true">' + badgeShape(x.group) + '<i class="acct-sym">' + x.icon + '</i></span>' +
      '<b>' + esc(x.name) + '</b>' +
      '<span><span class="acct-sr">' + (x.earned ? 'Unlocked: ' : 'Locked: ') + '</span>' + esc(x.hint) +
        (x.goal && !x.earned
          ? '<span class="acct-badge-prog"><span class="acct-badge-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></span><small>' + badgeCount(x) + '</small></span>'
          : '') +
      '</span>' +
      (x.action && !x.earned ? '<button type="button" class="acct-badge-go" data-badge-go="' + x.action[0] + '">' + x.action[1] + '</button>' : '') +
    '</li>';
  }

  // Earned badges up front, the three locked ones closest to done, and every
  // badge by group behind "See all".
  function badgesSection(me, sum, history) {
    var list = badgesOf(me, sum, history);
    var earned = list.filter(function (x) { return x.earned; });
    var close = list.filter(function (x) { return !x.earned; }).map(function (x, i) {
      return { x: x, i: i, p: x.goal ? Math.min(x.have / x.goal, 1) : 0 };
    }).sort(function (a, c) { return c.p - a.p || a.i - c.i; }).slice(0, 3).map(function (o) { return o.x; });
    var pct = Math.round((earned.length / list.length) * 100);
    var SHOW = 12;
    return '<section class="acct-section acct-rise" style="--d:200ms" id="acctBadges">' +
      '<div class="acct-section-head">' +
        '<h2 class="acct-section-title">Badges</h2>' +
        '<span class="acct-badges-count">' + earned.length + ' of ' + list.length + ' unlocked</span>' +
      '</div>' +
      '<span class="acct-badges-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '" aria-label="Badges unlocked"><i style="--p:' + pct + '%"></i></span>' +
      (close.length
        ? '<div class="acct-badges-next"><p class="acct-badges-sub">Up next</p>' +
            '<ul class="acct-badges acct-badges--next">' + close.map(badgeItem).join('') + '</ul></div>'
        : '') +
      '<div class="acct-badges-short">' +
        '<p class="acct-badges-sub">Unlocked</p>' +
        '<ul class="acct-badges">' + earned.slice(0, SHOW).map(badgeItem).join('') + '</ul>' +
        (earned.length > SHOW ? '<p class="acct-badges-more">+' + (earned.length - SHOW) + ' more unlocked</p>' : '') +
      '</div>' +
      '<div class="acct-badges-all" id="acctBadgesAll" hidden>' + BADGE_GROUPS.map(function (g) {
        var inGroup = list.filter(function (x) { return x.group === g[0]; });
        if (!inGroup.length) return '';
        return '<div class="acct-badges-group">' +
          '<p class="acct-badges-sub">' + g[1] + '<span>' + inGroup.filter(function (x) { return x.earned; }).length + ' of ' + inGroup.length + '</span></p>' +
          '<ul class="acct-badges">' + inGroup.map(badgeItem).join('') + '</ul>' +
        '</div>';
      }).join('') + '</div>' +
      '<button type="button" class="acct-badges-toggle" aria-expanded="false" aria-controls="acctBadgesAll">' +
        '<span>See all ' + list.length + ' badges</span>' + ICON.back +
      '</button>' +
    '</section>';
  }

  function bindBadges(me) {
    var sec = document.getElementById('acctBadges');
    if (!sec) return;
    // The photo step from sign-up, on its own: the only place to add one.
    Array.prototype.forEach.call(sec.querySelectorAll('[data-badge-go="photo"]'), function (b) {
      b.addEventListener('click', function () { startOnboarding(me, { step: 'photo', only: true }); });
    });
    // New-arrival emails, turned on in one tap: the only place to now.
    Array.prototype.forEach.call(sec.querySelectorAll('[data-badge-go="emails"]'), function (b) {
      b.addEventListener('click', function () {
        if (!sb) { b.textContent = 'On'; b.disabled = true; return; }
        setBusy(b, true, 'Turning on…');
        sb.rpc('member_update_profile', { p_full_name: me.fullName, p_phone: me.phone || null, p_marketing_opt_in: true }).then(function (res) {
          if (res.error) { setBusy(b, false, 'Turn on'); return; }
          loadMe();
        }, function () { setBusy(b, false, 'Turn on'); });
      });
    });
    var btn = sec.querySelector('.acct-badges-toggle');
    var all = sec.querySelector('.acct-badges-all'), short = sec.querySelector('.acct-badges-short');
    var label = btn.querySelector('span').textContent;
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open));
      all.hidden = !open;
      short.hidden = open;
      btn.querySelector('span').textContent = open ? 'Show fewer' : label;
      if (!open) sec.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
  }

  // How long until the birthday month starts: "12 days to go", "5 months to go".
  function bdCountdown(bd) {
    if (bd.thisMonth) return '<span class="acct-bday-chip">It’s your birthday month</span>';
    if (!bd.month) return '';
    var now = new Date();
    var start = new Date(now.getFullYear(), bd.month - 1, 1);
    if (start <= now) start = new Date(now.getFullYear() + 1, bd.month - 1, 1);
    var days = Math.ceil((start - now) / 864e5);
    var months = Math.round(days / 30.44);
    return '<span class="acct-bday-chip">' + (days <= 45 ? days + (days === 1 ? ' day' : ' days') : months + ' months') + ' to go</span>';
  }

  function inviteLink(me) {
    var b = me.bonuses || {};
    return ACCOUNT_URL + '?ref=' + encodeURIComponent((b.referral && b.referral.code) || me.memberNumber);
  }

  // Birthday points and the invite link (panel 0080). Nothing until the
  // panel sends them.
  function bonusSection(me) {
    var b = me.bonuses;
    if (!b) return '';
    var bd = b.birthday || {}, rf = b.referral || {};
    var bdPts = num(bd.points || 50);
    var month = bd.month ? new Date(2000, bd.month - 1, 1).toLocaleDateString('en-US', { month: 'long' }) : '';
    var party = bd.thisMonth && bd.receivedThisYear;
    var bdText = party
      ? '<b>Happy birthday, ' + esc(firstName(me.fullName) || 'friend') + '!</b><span>We added <strong>' + bdPts + ' bonus points</strong> to your balance. Treat yourself.</span>'
      : bd.thisMonth
        ? '<b>Happy birthday month!</b><span>Your <strong>' + bdPts + ' birthday points</strong> arrive as soon as we’ve checked your ID.</span>'
        : '<b>Birthday points</b><span><strong>' + bdPts + ' points</strong> every year in your birthday month' +
          (bd.level ? ' as a ' + esc(bd.level) + ' member' : '') +
          (month ? ' — yours is ' + esc(month) : '') + '.' + (bd.eligible ? '' : ' They start once we’ve checked your ID.') +
          (bd.level && bd.level !== LEVELS[LEVELS.length - 1].name ? ' Higher levels get more.' : '') + '</span>';

    var friendPts = num(rf.friendPoints || 50), myPts = num(rf.points || 100);
    var min = rf.minCents ? ' of ' + money(rf.minCents) + ' or more' : '';
    var stats = rf.joined > 0
      ? '<p class="acct-invite-stats">' + ICON.users + '<span><b>' + num(rf.joined) + '</b> friend' + (rf.joined === 1 ? '' : 's') + ' joined · <b>' + num(rf.rewarded || 0) + '</b> bonus' + (rf.rewarded === 1 ? '' : 'es') + ' earned</span></p>'
      : '';
    var joinedWith = rf.referredBy
      ? '<p class="acct-invite-note">' + (rf.friendBonus
          ? 'You got ' + friendPts + ' points for joining with ' + esc(rf.referredBy) + '’s invite.'
          : 'You joined with ' + esc(rf.referredBy) + '’s invite — you both get points after your first purchase' + min + '.') + '</p>'
      : '';

    return '<section class="acct-bonuses acct-rise" style="--d:220ms" aria-label="Bonus points">' +
      '<div class="acct-bonus acct-bonus--birthday' + (bd.thisMonth ? ' is-now' : '') + '">' +
        '<span class="acct-bday-confetti" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>' +
        '<span class="acct-bday-art" aria-hidden="true">' + badgeShape('birthday') + '<i class="acct-sym">cake</i></span>' +
        '<div class="acct-bonus-text">' + bdText + bdCountdown(bd) + '</div>' +
      '</div>' +
      '<div class="acct-bonus acct-bonus--invite">' +
        '<span class="acct-bonus-icon" aria-hidden="true">' + ICON.users + '</span>' +
        '<div class="acct-bonus-text"><b>Invite a friend</b><span>They get <strong>' + friendPts + ' points</strong> and you get <strong>' + myPts + '</strong> after their first purchase' + min + '.</span></div>' +
        '<div class="acct-invite">' +
          '<span class="acct-invite-link">' + ICON.link + '<input id="acctInviteLink" type="text" readonly value="' + esc(inviteLink(me)) + '" aria-label="Your invite link"></span>' +
          '<button type="button" class="acct-invite-btn" id="acctInviteCopy">Copy</button>' +
          '<button type="button" class="acct-invite-btn acct-invite-btn--share" id="acctInviteShare" hidden>' + ICON.share + 'Share</button>' +
        '</div>' +
        stats + joinedWith +
      '</div>' +
    '</section>';
  }

  function bindInvite() {
    var input = document.getElementById('acctInviteLink');
    if (!input) return;
    var copy = document.getElementById('acctInviteCopy');
    var share = document.getElementById('acctInviteShare');
    var timer = null;
    copy.addEventListener('click', function () {
      var done = function () {
        copy.textContent = 'Copied!';
        copy.classList.add('is-done');
        clearTimeout(timer);
        timer = setTimeout(function () { copy.textContent = 'Copy'; copy.classList.remove('is-done'); }, 2000);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(input.value).then(done, function () { input.select(); });
      } else {
        input.select();
        try { if (document.execCommand('copy')) done(); } catch (e) {}
      }
    });
    if (navigator.share) {
      share.hidden = false;
      share.addEventListener('click', function () {
        navigator.share({
          title: 'East Village Buyers Rewards',
          text: 'Join EVB Rewards with my link and get points after your first purchase.',
          url: input.value
        }).catch(function () {});
      });
    }
    input.addEventListener('focus', function () { input.select(); });
  }

  /* "Happening now": orders on their way and buy-backs still open. */
  function liveOrder(e) {
    var pickup = e.fulfillment === 'pickup';
    var text = e.status === 'shipped' ? 'On its way' + (e.tracking && e.tracking.carrier && CARRIER[e.tracking.carrier] ? ' with ' + CARRIER[e.tracking.carrier] : '')
      : e.status === 'ready_for_pickup' ? 'Ready for pickup at 39 Avenue A'
      : pickup ? 'Getting it ready for pickup' : 'Getting it ready to ship';
    var action = e.tracking && e.tracking.url
      ? '<a class="acct-live-btn" href="' + esc(e.tracking.url) + '" target="_blank" rel="noopener">Track</a>' : '';
    return '<div class="acct-live-row">' +
      '<span class="acct-live-icon' + (e.status === 'shipped' || e.status === 'ready_for_pickup' ? ' is-go' : '') + '" aria-hidden="true">' +
        (e.status === 'shipped' ? ICON.truck : e.status === 'ready_for_pickup' ? ICON.store : ICON.box) + '</span>' +
      '<div class="acct-live-main"><b>' + esc(text) + '</b><span>' + esc(itemsTitle(e)) + ' · ' + esc(e.reference) + '</span></div>' +
      action +
    '</div>';
  }
  function liveBuyback(e) {
    return '<div class="acct-live-row">' +
      '<span class="acct-live-icon is-hold" aria-hidden="true">' + ICON.clock + '</span>' +
      '<div class="acct-live-main"><b>Buy it back for ' + money(e.buyback.priceCents) + '</b><span>' + esc(itemsTitle(e)) + ' · until ' + esc(date(e.buyback.expiresAt)) + '</span></div>' +
      '<a class="acct-live-btn" href="' + esc(biz.phoneHref) + '">Call</a>' +
    '</div>';
  }

  function itemsTitle(e) {
    var items = (e.items || []).filter(function (i) { return e.kind !== 'trade' || i.side === 'out'; });
    if (!items.length) items = e.items || [];
    if (!items.length) return e.kind === 'visit' ? 'Points for your visit' : e.kind === 'bonus' ? e.reference : KIND[e.kind].label;
    return items[0].name + (items.length > 1 ? ' + ' + (items.length - 1) + ' more' : '');
  }

  /* ------------------------------------------------------------ history */

  function bindHistory(history, me) {
    var box = document.getElementById('acctHistory');
    var seg = host.querySelector('.acct-seg');
    var pill = seg.querySelector('.acct-seg-pill');
    var filter = 'all';
    var shown = PAGE;

    function movePill() {
      var on = seg.querySelector('[aria-selected="true"]');
      pill.style.width = on.offsetWidth + 'px';
      pill.style.transform = 'translateX(' + on.offsetLeft + 'px)';
    }

    function draw() {
      var list = history.filter(function (e) { return inFilter(e, filter); });
      if (!list.length) {
        box.innerHTML = history.length
          ? '<p class="acct-none">Nothing here yet.</p>'
          : '<div class="acct-empty"><p>Everything you buy from us, sell to us or order online shows up here. Use <b>' + esc(me.email) + '</b> online, and give your name or member number in the shop.</p><a class="evb-btn evb-btn--primary" href="/store/">Shop the store</a></div>';
        return;
      }
      box.innerHTML = '<ul class="acct-list">' + list.slice(0, shown).map(row).join('') + '</ul>' +
        (list.length > shown ? '<button type="button" class="acct-more" id="acctMore">Show more</button>' : '');
      var more = document.getElementById('acctMore');
      if (more) more.addEventListener('click', function () { shown += PAGE; draw(); });
    }

    seg.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-filter]');
      if (!b || b.getAttribute('aria-selected') === 'true') return;
      seg.querySelectorAll('[data-filter]').forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
      filter = b.dataset.filter;
      shown = PAGE;
      movePill();
      draw();
    });

    box.addEventListener('click', function (ev) {
      var head = ev.target.closest('.acct-row-head');
      if (!head) return;
      var li = head.parentNode;
      var open = li.classList.toggle('is-open');
      head.setAttribute('aria-expanded', String(open));
    });

    draw();
    requestAnimationFrame(movePill);
    window.addEventListener('resize', movePill);
  }

  function row(e, i) {
    var k = KIND[e.kind];
    var cancelled = e.kind === 'online' && e.status === 'cancelled';
    var amount, note;
    if (e.kind === 'sold') { amount = money(e.totalCents); note = 'Paid to you'; }
    else if (e.kind === 'trade') {
      amount = e.tradeCashDirection === 'even' ? 'Even' : money(e.totalCents);
      note = e.tradeCashDirection === 'we_pay' ? 'Paid to you' : e.tradeCashDirection === 'customer_pays' ? 'You paid' : 'Straight swap';
    } else if (e.kind === 'bonus') { amount = '+' + num(e.points) + ' pts'; note = 'Bonus'; }
    else { amount = money(e.totalCents); note = ''; }
    if (e.points > 0 && e.kind !== 'bonus') note = '+' + num(e.points) + ' pts';

    var chip = e.kind === 'online'
      ? '<span class="acct-chip acct-chip--' + esc(e.status) + '">' + esc(ONLINE_STATUS[e.status] || e.status) + '</span>' : '';
    if (activeBuyback(e)) chip = '<span class="acct-chip acct-chip--hold">Buy-back open</span>';

    return '<li class="acct-row' + (cancelled ? ' is-muted' : '') + '" style="--d:' + Math.min(i * 40, 320) + 'ms">' +
      '<button type="button" class="acct-row-head" aria-expanded="false">' +
        rowThumb(e) +
        '<span class="acct-row-main">' +
          '<b>' + esc(itemsTitle(e)) + '</b>' +
          '<span>' + esc(date(e.occurredAt)) + ' · ' + esc(k.label) + chip + '</span>' +
        '</span>' +
        '<span class="acct-row-amt"><b' + (cancelled ? ' class="is-struck"' : '') + '>' + esc(amount) + '</b>' +
          (note ? '<span' + (e.points > 0 ? ' class="is-pts"' : '') + '>' + esc(note) + '</span>' : '') + '</span>' +
        '<span class="acct-row-chev" aria-hidden="true"></span>' +
      '</button>' +
      '<div class="acct-row-body"><div class="acct-row-inner">' + detail(e) + '</div></div>' +
    '</li>';
  }

  function detail(e) {
    var out = '';

    if (e.kind === 'online') out += stepper(e);

    if (e.kind === 'trade') {
      var tin = e.items.filter(function (i) { return i.side === 'in'; });
      var tout = e.items.filter(function (i) { return i.side !== 'in'; });
      if (tin.length) out += '<p class="acct-d-label">You traded in</p>' + lines(tin);
      if (tout.length) out += '<p class="acct-d-label">You got</p>' + lines(tout);
    } else if (e.items && e.items.length) {
      out += '<p class="acct-d-label">' + (e.kind === 'sold' ? 'What you sold us' : 'What you bought') + '</p>' + lines(e.items);
    }

    var sums = [];
    if (e.kind === 'online') {
      sums.push(['Items', money(e.subtotalCents)]);
      if (e.discountCents) sums.push(['Discount', '−' + money(e.discountCents)]);
      sums.push([e.fulfillment === 'pickup' ? 'Pickup' : (e.shipService || 'Shipping'), e.shippingCents ? money(e.shippingCents) : 'Free']);
      sums.push(['Tax', money(e.taxCents)]);
      sums.push(['Total', money(e.totalCents), true]);
      if (e.refundedCents) sums.push(['Refunded', '−' + money(e.refundedCents)]);
    } else if (e.kind === 'store') {
      sums.push(['Subtotal', money(e.subtotalCents)]);
      if (e.taxCents) sums.push(['Tax', money(e.taxCents)]);
      sums.push(['Total', money(e.totalCents), true]);
    } else if (e.kind === 'sold') {
      sums.push(['We paid you', money(e.totalCents), true]);
    } else if (e.kind === 'visit') {
      sums.push([VISIT_LABEL[e.visitKind] || 'Your visit', money(e.totalCents), true]);
    } else if (e.kind === 'bonus') {
      sums.push(['Bonus points', '+' + num(e.points), true]);
    } else if (e.kind === 'trade') {
      sums.push(['Trade-in value', money(e.tradeInCents)]);
      sums.push([e.tradeCashDirection === 'we_pay' ? 'We paid you' : e.tradeCashDirection === 'customer_pays' ? 'You paid' : 'Difference',
        e.tradeCashDirection === 'even' ? 'Even' : money(e.totalCents), true]);
    }
    out += '<dl class="acct-sums">' + sums.map(function (s) {
      return '<div' + (s[2] ? ' class="is-total"' : '') + '><dt>' + esc(s[0]) + '</dt><dd>' + esc(s[1]) + '</dd></div>';
    }).join('') + '</dl>';

    if (e.buyback) {
      var b = e.buyback;
      var open = activeBuyback(e);
      out += '<p class="acct-d-note">' + (open
        ? 'You can buy this back for <b>' + money(b.priceCents) + '</b> until ' + esc(date(b.expiresAt)) + '. Call <a href="' + esc(biz.phoneHref) + '">' + esc(biz.phone) + '</a> or come in.'
        : b.status === 'completed' ? 'You bought this back.'
        : 'The buy-back offer on this ended ' + esc(date(b.expiresAt)) + '.') + '</p>';
    }

    var meta = [esc(e.reference)];
    if (e.points > 0) {
      meta.push('Earned ' + num(e.points) + ' points' + (e.boost > 0
        ? ', ' + num(e.boost) + ' of them for being ' + (levelName(e.boostLevel) || 'a member') : ''));
    }
    out += '<p class="acct-d-meta">' + meta.join(' · ') + '</p>';
    return out;
  }

  function lines(items) {
    return '<ul class="acct-lines">' + items.map(function (i) {
      var img = itemImg(i);
      return '<li><span class="acct-line-thumb' + (img ? '' : ' is-blank') + '">' + (img || ICON.box) + '</span>' +
        '<span class="acct-line-name">' + esc(i.name) + (i.quantity > 1 ? ' <small>×' + i.quantity + '</small>' : '') + '</span>' +
        '<span class="acct-line-amt">' + money(i.amountCents) + '</span></li>';
    }).join('') + '</ul>';
  }

  function stepper(e) {
    if (e.status === 'cancelled') return '<p class="acct-d-note">This order was cancelled.' + (e.refundedCents ? ' ' + money(e.refundedCents) + ' went back to your card.' : '') + '</p>';
    var pickup = e.fulfillment === 'pickup';
    var steps = pickup ? ['Ordered', 'Preparing', 'Ready', 'Picked up'] : ['Ordered', 'Preparing', 'Shipped', 'Delivered'];
    var at = {
      awaiting_details: 0, details_received: 0, preparing: 1,
      ready_for_pickup: 2, shipped: 2, picked_up: 3, delivered: 3
    }[e.status] || 0;
    var dates = [date(e.occurredAt), '', e.shippedAt ? date(e.shippedAt) : '', e.deliveredAt ? date(e.deliveredAt) : ''];
    var html = '<ol class="acct-steps-track" style="--at:' + at + '">' + steps.map(function (s, i) {
      return '<li class="' + (i <= at ? 'is-done' : '') + (i === at ? ' is-now' : '') + '"><span></span><b>' + s + '</b>' + (dates[i] && i <= at ? '<small>' + esc(dates[i]) + '</small>' : '') + '</li>';
    }).join('') + '</ol>';
    if (e.tracking && (e.tracking.number || e.tracking.url)) {
      html += '<div class="acct-track">' +
        '<span>' + esc(CARRIER[e.tracking.carrier] || 'Tracking') + (e.tracking.number ? ' · <code>' + esc(e.tracking.number) + '</code>' : '') + '</span>' +
        (e.tracking.url ? '<a href="' + esc(e.tracking.url) + '" target="_blank" rel="noopener">Track package</a>' : '') +
      '</div>';
    }
    return html;
  }

  /* Sections below the fold wait to rise in until they scroll into view,
     rather than playing on load where nobody sees them. onShow runs as each
     one appears (its numbers count up then). Nothing waits under reduced
     motion or without IntersectionObserver. */
  function revealOnScroll(root, onShow) {
    if (!('IntersectionObserver' in window)) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        io.unobserve(en.target);
        en.target.classList.remove('is-waiting');
        onShow(en.target);
      });
    }, { rootMargin: '0px 0px -6% 0px' });
    Array.prototype.forEach.call(root.querySelectorAll('.acct-rise'), function (el) {
      if (el.getBoundingClientRect().top < window.innerHeight) return;
      el.style.setProperty('--d', '0ms');
      el.classList.add('is-waiting');
      io.observe(el);
    });
  }

  /* Numbers ease up from zero the first time they show. */
  function countUp(els) {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    Array.prototype.forEach.call(els, function (el) {
      var target = Number(el.dataset.count) || 0;
      var isMoney = el.hasAttribute('data-money');
      if (reduce || target === 0) return;
      var start = null, dur = 1100;
      function frame(t) {
        if (start === null) start = t;
        var p = Math.min((t - start) / dur, 1);
        var v = Math.round(target * (1 - Math.pow(1 - p, 3)));
        el.textContent = isMoney ? money(v) : num(v);
        if (p < 1) requestAnimationFrame(frame);
      }
      el.textContent = isMoney ? money(0) : '0';
      setTimeout(function () { requestAnimationFrame(frame); }, 200);
    });
  }

  // A rejected ID gets a box at the top with a way to send a new one.
  function idNotice(me) {
    if (me.idStatus !== 'rejected') return '';
    return '<section class="acct-idnotice acct-rise">' +
      '<span class="acct-idnotice-icon" aria-hidden="true">' + ICON.idcard + '</span>' +
      '<div><b>Further Verification Required</b><span>' + esc(me.idNote ? me.idNote + '. ' : '') + 'Send a new photo so we can ' + (me.locked ? 'turn on your Rewards' : 'ship your orders') + ', or call us at ' + esc(biz.phone) + '.</span></div>' +
      '<button type="button" class="acct-small-btn" data-resend-id>Send a new photo</button>' +
    '</section>';
  }

  /* ------------------------------------------------------------ sign-up steps */

  // After the emailed code, a new member goes through: profile photo
  // (optional), name, date of birth, a photo of their ID (required), the
  // address read off it (online orders ship only there — panel migration
  // 0075), done. Each step saves on its own (panel migration 0073), so leaving
  // halfway resumes at the first step still missing. On phones it's full
  // screen. Each step has its own colour (.acct-ob--photo and so on).
  //
  // Photos are shrunk and re-encoded as JPEG in the browser before upload:
  // smaller files, and the phone's location data doesn't go with them.
  //
  // Checked by itself, and only for one thing (panel migrations 0082, 0084,
  // 0105): does the name on the ID match the name they signed up with? The
  // panel answers that when it reads the photo. No: a "Further Verification
  // Required" pop-up, and an email with more details. Yes: "Yes, that's my
  // address" asks member_confirm_id, which verifies the ID.

  var OB_STEPS = ['photo', 'name', 'birth', 'id', 'address', 'done'];
  // The progress bar's four: the address counts as the ID step.
  var OB_BAR = ['photo', 'name', 'birth', 'id'];
  var OB_LABELS = { photo: 'Photo', name: 'Name', birth: 'Birthday', id: 'ID' };
  var OB_SKIP_PHOTO = 'evb_ob_skip_photo';

  function obFirstStep(me) {
    if (!me.avatarPath && !ss(OB_SKIP_PHOTO) && !me.fullName) return 'photo';
    if (!me.fullName) return 'name';
    if (!me.dateOfBirth) return 'birth';
    if (!me.idStatus || me.idStatus === 'none') return 'id';
    // Sent the photo but left before saying whether the address is right.
    if (me.idStatus === 'submitted' && !me.onboarded) return 'address';
    return 'done';
  }

  function ageFrom(iso) {
    var d = new Date(iso + 'T12:00:00');
    if (isNaN(d)) return null;
    var now = new Date();
    var a = now.getFullYear() - d.getFullYear();
    if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) a--;
    return a;
  }

  function isoDaysAgo(years) {
    var d = new Date();
    d.setFullYear(d.getFullYear() - years);
    return d.toISOString().slice(0, 10);
  }

  // A photo from the camera or library → a JPEG no bigger than maxSide.
  function prepareImage(file, maxSide, quality) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type || 'image/')) return reject(new Error('That file isn’t a photo.'));
      if (file.size > 30 * 1024 * 1024) return reject(new Error('That photo is too big. Try another.'));
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        var w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        c.toBlob(function (blob) {
          if (blob) resolve(blob); else reject(new Error('Couldn’t read that photo. Try another.'));
        }, 'image/jpeg', quality);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Couldn’t read that photo. Try another.')); };
      img.src = url;
    });
  }

  function randomName() {
    var a = new Uint8Array(12);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  // Upload to '<user id>/<random>.jpg' in a private bucket; resolves the path.
  function uploadPhoto(bucket, blob) {
    return sb.auth.getSession().then(function (res) {
      var user = res.data && res.data.session && res.data.session.user;
      if (!user) throw new Error('Your sign-in expired. Please sign in again.');
      var path = user.id + '/' + randomName() + '.jpg';
      return sb.storage.from(bucket).upload(path, blob, { contentType: 'image/jpeg', upsert: false }).then(function (r) {
        if (r.error) throw r.error;
        return path;
      });
    });
  }

  function rpc(name, args) {
    return sb.rpc(name, args).then(function (r) { if (r.error) throw r.error; return r.data; });
  }

  // Has Gemini read the ID (the panel's /api/member-id/read)? Resolves
  // { address, nameMatch, message, verification } or rejects with a message to
  // show. verification is { required: true, emailed } when the name check
  // failed.
  function readId() {
    return panelPost('/api/member-id/read', null, 'Our ID reader is busy. Try again in a minute.')
      .catch(function (e) {
        if (e && (e.shown || /expired/.test(e.message || ''))) throw e;
        throw new Error('We couldn’t reach our ID reader. Check your connection and try again.');
      });
  }

  function needsMore(j) { return !!(j && j.verification && j.verification.required); }

  // How they hear more. emailed false = the panel couldn't send it, so don't
  // promise it.
  function moreDetails(me, emailed) {
    return emailed === false
      ? 'We couldn’t send you an email just now. Call us at <a href="' + esc(biz.phoneHref) + '">' + esc(biz.phone) + '</a> or write to <a href="mailto:' + esc(biz.email) + '">' + esc(biz.email) + '</a> for more details.'
      : 'You’ll receive an email with more details' + (me.email ? ' at <b>' + esc(me.email) + '</b>' : '') + '.';
  }

  // The "Further Verification Required" pop-up. A <dialog>, so it sits above
  // the full-screen steps and keeps the keyboard inside it.
  function verifyPopup(me, emailed, onOk, onRetake) {
    var old = document.getElementById('acctPop');
    if (old) old.remove();
    var d = document.createElement('dialog');
    d.id = 'acctPop';
    d.className = 'acct-pop';
    d.setAttribute('role', 'alertdialog');
    d.setAttribute('aria-labelledby', 'acctPopTitle');
    d.setAttribute('aria-describedby', 'acctPopText');
    d.innerHTML =
      '<span class="acct-pop-icon" aria-hidden="true">' + ICON.shieldAlert + '</span>' +
      '<h2 id="acctPopTitle">Further Verification Required</h2>' +
      '<div id="acctPopText">' +
        '<p>We couldn’t match the name on your ID to <b>' + esc(me.fullName || 'the name on your account') + '</b>.</p>' +
        '<p>' + moreDetails(me, emailed) + '</p>' +
      '</div>' +
      '<button type="button" class="evb-btn evb-btn--primary acct-btn" data-pop-ok autofocus>Got it</button>' +
      '<button type="button" class="acct-link acct-pop-alt" data-pop-retake>Send a new photo</button>';
    document.body.appendChild(d);
    var done = function (next) {
      return function () { d.close(); d.remove(); if (next) next(); };
    };
    d.querySelector('[data-pop-ok]').addEventListener('click', done(onOk));
    d.querySelector('[data-pop-retake]').addEventListener('click', done(onRetake));
    // Escape closes it; the step underneath offers the same two buttons.
    d.addEventListener('close', function () { d.remove(); });
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
    push('account_id_further_verification', {});
  }

  function panelPost(path, body, busyMessage) {
    return sb.auth.getSession().then(function (res) {
      var token = res.data && res.data.session && res.data.session.access_token;
      if (!token) throw new Error('Your sign-in expired. Please sign in again.');
      var headers = { Authorization: 'Bearer ' + token };
      if (body) headers['Content-Type'] = 'application/json';
      return fetch(PANEL + path, { method: 'POST', headers: headers, body: body ? JSON.stringify(body) : undefined }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw Object.assign(new Error(j.error || busyMessage), { shown: true });
          return j;
        });
      });
    });
  }

  // "Yes, that's my address" / "I've moved" → { verified } or, since panel
  // migration 0084, { rejected, note } with the reason the ID didn't pass.
  // { failed } when the check couldn't run, so the step stays up to retry
  // rather than finishing as if the ID were never sent.
  var CHECK_FAILED = 'We couldn’t check your ID just now. Try again.';
  function confirmId(moved) {
    if (!sb) return Promise.resolve({ verified: true });
    return rpc('member_confirm_id', { p_moved: !!moved }).catch(function () { return { failed: true }; });
  }

  // Keeps the answer for the done screen and the account page's ID box.
  function tookIdAnswer(state, j) {
    state.verified = !!(j && j.verified);
    state.rejectNote = j && j.rejected ? (j.note || '') : null;
    if (state.verified) state.me.idStatus = 'verified';
    if (state.rejectNote !== null) { state.me.idStatus = 'rejected'; state.me.idNote = state.rejectNote; }
  }

  function addressLines(a) {
    return esc([a.line1, a.line2].filter(Boolean).join(', ')) + '<br>' +
      esc([a.city, [a.state, a.postal].filter(Boolean).join(' ')].filter(Boolean).join(', '));
  }

  function startOnboarding(me, opts) {
    opts = opts || {};
    var state = { me: me, step: opts.step || obFirstStep(me), dir: 'next', only: !!opts.only, optIn: !!me.marketingOptIn, previewFail: !!opts.previewFail };
    document.documentElement.classList.add('acct-ob-open');
    obRender(state);
  }

  function endOnboarding() {
    document.documentElement.classList.remove('acct-ob-open');
  }

  // The coloured block at the top of a step: icon, where they are, the question.
  function obHead(icon, eyebrow, title, sub) {
    return '<header class="acct-ob-head">' +
        '<span class="acct-ob-headicon" aria-hidden="true">' + icon + '</span>' +
        '<div>' +
          (eyebrow ? '<p class="acct-ob-eyebrow">' + eyebrow + '</p>' : '') +
          '<h1 class="acct-ob-title">' + title + '</h1>' +
        '</div>' +
        (sub ? '<p class="acct-ob-sub">' + sub + '</p>' : '') +
      '</header>';
  }

  // The four steps by name. A finished one is a button back to it.
  function obStepper(at, canGo) {
    var icons = { photo: ICON.camera, name: ICON.user, birth: ICON.cake, id: ICON.idcard };
    return '<ol class="acct-ob-progress" aria-label="Step ' + (at + 1) + ' of 4">' + OB_BAR.map(function (s, i) {
      var inner = '<i aria-hidden="true">' + (i < at ? ICON.check : icons[s]) + '</i><small>' + OB_LABELS[s] + '</small>';
      return '<li class="acct-ob--' + s + (i < at ? ' is-done' : i === at ? ' is-now' : '') + '"' + (i === at ? ' aria-current="step"' : '') + '>' +
        (i < at && canGo ? '<button type="button" data-step="' + s + '" aria-label="Back to ' + OB_LABELS[s] + '">' + inner + '</button>' : '<span>' + inner + '</span>') +
      '</li>';
    }).join('') + '</ol>';
  }

  function obRender(state) {
    var step = state.step;
    // Checking the address is part of the ID step.
    var at = OB_BAR.indexOf(step === 'address' ? 'id' : step);
    var count = 'Step ' + (at + 1) + ' of 4';
    var rd = state.read || { status: 'loading' };
    var me = state.me;
    var tone = step === 'address' ? 'id' : step;
    var body = '';

    if (step === 'photo') {
      body =
        obHead(ICON.camera, state.only ? 'Your profile' : count + ' · Optional', 'Add a profile photo', 'Helps us know you at the counter.') +
        '<div class="acct-ob-avatar" id="obAvatar">' + ICON.user + '</div>' +
        '<div class="acct-ob-pickers">' +
          '<label class="acct-ob-pick">' + ICON.camera + '<span>Take a selfie</span><input type="file" accept="image/*" capture="user" data-pick></label>' +
          '<label class="acct-ob-pick">' + ICON.image + '<span>Choose a photo</span><input type="file" accept="image/*" data-pick></label>' +
        '</div>';
    } else if (step === 'name') {
      body =
        obHead(ICON.user, state.only ? 'About you' : count, 'What’s your name?', 'Type it exactly as your ID shows it. We check that the two match.') +
        '<label class="acct-label" for="obName">Full name</label>' +
        '<input class="acct-input acct-ob-input" id="obName" autocomplete="name" autocapitalize="words" maxlength="120" placeholder="First and last name" value="' + esc(me.fullName || '') + '">';
    } else if (step === 'birth') {
      body =
        obHead(ICON.cake, count, 'When’s your birthday?', 'For your birthday bonus points.') +
        '<label class="acct-label" for="obBirth">Date of birth</label>' +
        '<input class="acct-input acct-ob-input" id="obBirth" type="date" autocomplete="bday" min="' + isoDaysAgo(120) + '" max="' + isoDaysAgo(13) + '" value="' + esc(me.dateOfBirth || '') + '">' +
        '<p class="acct-ob-age" id="obAge" aria-live="polite"></p>';
    } else if (step === 'id') {
      body =
        obHead(ICON.idcard, state.only ? 'Verify it’s you' : count + ' · Required', 'Take a photo of your ID', 'Driver’s license, state ID or passport.') +
        (state.idNote ? '<p class="acct-ob-warn">' + esc(state.idNote) + '</p>' : '') +
        '<div class="acct-ob-match">' +
          '<span>The name on your ID has to match</span>' +
          '<b>' + esc(me.fullName || '') + '</b>' +
          '<button type="button" class="acct-link" id="obFixName">Not the name on your ID? Change it</button>' +
        '</div>' +
        '<div class="acct-ob-idframe" id="obIdFrame">' +
          '<span class="acct-ob-corner acct-ob-corner--tl"></span><span class="acct-ob-corner acct-ob-corner--tr"></span>' +
          '<span class="acct-ob-corner acct-ob-corner--bl"></span><span class="acct-ob-corner acct-ob-corner--br"></span>' +
          '<span class="acct-ob-idhint">' + ICON.idcard + '<b>Fit the whole ID in the frame</b></span>' +
        '</div>' +
        '<ul class="acct-ob-tips"><li>All 4 corners</li><li>No glare</li><li>Easy to read</li></ul>' +
        '<div class="acct-ob-pickers">' +
          '<label class="acct-ob-pick acct-ob-pick--main">' + ICON.camera + '<span>Take a photo</span><input type="file" accept="image/*" capture="environment" data-pick></label>' +
          '<label class="acct-ob-pick">' + ICON.image + '<span>Upload a photo</span><input type="file" accept="image/*" data-pick></label>' +
        '</div>' +
        '<p class="acct-ob-private">' + ICON.key + 'Private. Only our managers can see it.</p>';
    } else if (step === 'address') {
      if (rd.status === 'failed') tone = 'alert';
      body =
        rd.status === 'loading'
          ? obHead(ICON.idcard, 'Checking your ID', 'Reading your ID…', 'A few seconds.') +
            '<div class="acct-ob-addr is-loading" aria-hidden="true"><span class="acct-spin"></span></div>'
          : rd.status === 'failed'
            ? obHead(ICON.shieldAlert, 'Your ID', 'Further Verification Required', moreDetails(me, rd.emailed))
          : rd.status === 'ok' && state.addrNo
            ? obHead(ICON.pin, 'Your address', 'Read wrong, or have you moved?', 'Misread? Retake the photo. Moved? Tap “I’ve moved”.') +
              '<div class="acct-ob-addr">' + ICON.pin + '<p>' + addressLines(rd.address) + '</p></div>' +
              '<p class="acct-ob-private">' + ICON.truck + 'Orders ship only to your ID address. To ship elsewhere, email <a href="mailto:' + esc(biz.email) + '">' + esc(biz.email) + '</a>.</p>'
          : rd.status === 'ok'
            ? obHead(ICON.pin, 'Last check', 'Is this your address?', 'Read from your ID. Orders ship only here.') +
              '<div class="acct-ob-addr">' + ICON.pin + '<p>' + addressLines(rd.address) + '</p></div>' +
              '<p class="acct-ob-private">' + ICON.truck + 'Moved? Tap “No, that’s not my address”.</p>'
            : obHead(ICON.idcard, 'Your ID', rd.status === 'error' ? 'We couldn’t check your ID' : 'We couldn’t read your address',
                esc(rd.message || 'Retake it flat, in good light, with the whole card showing.')) +
              '<p class="acct-ob-private">' + ICON.truck + 'You can carry on and pick up in the shop. Shipping needs your ID address.</p>';
    } else {
      var verified = state.verified || me.idStatus === 'verified';
      var held = !verified && me.idStatus === 'rejected';
      tone = held ? 'alert' : 'done';
      body =
        '<div class="acct-ob-done">' +
          (held
            ? '<span class="acct-ob-hold" aria-hidden="true">' + ICON.shieldAlert + '</span>'
            : '<span class="acct-ob-check" aria-hidden="true"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg></span>') +
          '<h1 class="acct-ob-title">' + (held ? 'Almost there' : 'You’re all set') + (me.fullName ? ', ' + esc(firstName(me.fullName)) : '') + '</h1>' +
          '<p class="acct-ob-sub">' + (verified
            ? 'Your ID checked out. Rewards are on.'
            : held
              ? '<b>Further verification required.</b> ' + (state.failed ? moreDetails(me, state.emailed) : 'Send a new photo from your account page.') + ' Rewards are on, and you can pick up orders in the shop.'
              : 'Rewards are on. Your ID is sent, but we haven’t finished checking it.') + '</p>' +
          '<label class="acct-check"><input type="checkbox" id="obOptIn"' + (state.optIn ? ' checked' : '') + '> Email me new arrivals and members-only deals.</label>' +
        '</div>';
    }

    var primary = step === 'photo' ? 'Continue' : step === 'id' ? 'Send my ID'
      : step === 'done' ? (ss(NEXT_KEY) ? 'Continue to checkout' : 'Go to my account')
      : step === 'address' ? (rd.status === 'ok' ? (state.addrNo ? 'Retake the photo' : 'Yes, that’s my address') : rd.status === 'loading' ? 'Reading…' : rd.status === 'error' ? 'Try again' : rd.status === 'failed' ? 'Got it' : 'Retake the photo')
      : 'Continue';
    var alt = step === 'address' && rd.status !== 'loading'
      ? (rd.status === 'failed' ? 'Send a new photo' : rd.status === 'error' ? 'Finish later' : rd.status !== 'ok' ? 'Continue without shipping' : state.addrNo ? 'I’ve moved' : 'No, that’s not my address')
      : '';
    var canBack = !state.only && at > 0 && step !== 'done';

    render(
      '<div class="acct-ob acct-ob--' + tone + '" role="dialog" aria-modal="true" aria-label="Set up your account">' +
        '<div class="acct-ob-top">' +
          (canBack ? '<button type="button" class="acct-ob-back" id="obBack" aria-label="Back">' + ICON.back + '</button>'
            : state.only ? '<button type="button" class="acct-ob-back" id="obClose" aria-label="Close">' + ICON.close + '</button>'
            : '<span class="acct-ob-back-space"></span>') +
          (step !== 'done' && !state.only ? obStepper(at, true) : '<span></span>') +
          '<span class="acct-ob-back-space"></span>' +
        '</div>' +
        '<form class="acct-ob-body acct-ob-in-' + state.dir + '" id="obForm" novalidate>' +
          body +
          '<p class="acct-error" id="obErr" role="alert"></p>' +
          '<div class="acct-ob-actions">' +
            '<button class="evb-btn evb-btn--primary acct-btn acct-btn--go" type="submit" id="obNext">' + primary + '</button>' +
            (step === 'photo' && !state.only ? '<button type="button" class="acct-link acct-ob-skip" id="obSkip">Skip for now</button>' : '') +
            (alt ? '<button type="button" class="acct-link acct-ob-skip" id="obAlt">' + alt + '</button>' : '') +
          '</div>' +
        '</form>' +
      '</div>'
    );

    var form = document.getElementById('obForm');
    var err = document.getElementById('obErr');
    var next = document.getElementById('obNext');
    var picked = null;

    function go(step, dir) { state.step = step; state.dir = dir || 'next'; obRender(state); }
    function after() {
      if (state.only) { endOnboarding(); return sb ? loadMe() : closed() ? renderLocked(me, { preview: true }) : renderDash(me, { preview: true }); }
      go(OB_STEPS[OB_STEPS.indexOf(state.step) + 1]);
    }
    function fail(e) {
      setBusy(next, false, primary);
      err.textContent = /Enter your|real date|didn.t upload|ID\.|too big|isn.t a photo|read that photo|expired|can.t be changed/i.test((e && e.message) || '')
        ? e.message : friendly(e);
    }

    function retake() { state.read = null; state.addrNo = false; go('id', 'back'); }
    // Done with the "Further Verification Required" answer: on with sign-up.
    function carryOn() { state.verified = false; after(); }
    // member_confirm_id's answer, once it ran.
    function confirmed(j) {
      // The name changed since the photo was read: check it again.
      if (!j.verified && !j.rejected && (j.problems || []).indexOf('unchecked') >= 0) { state.read = null; state.addrNo = false; return obRender(state); }
      tookIdAnswer(state, j);
      state.addrNo = false;
      if (state.verified) push('account_id_auto_verified', {});
      if (!j.rejected) return after();
      // Turned down here rather than by the ID read: no email went with it.
      state.failed = true; state.emailed = false;
      state.read = { status: 'failed', emailed: false };
      obRender(state);
      verifyPopup(me, false, carryOn, retake);
    }

    var back = document.getElementById('obBack');
    if (back) back.addEventListener('click', function () {
      state.read = null; state.addrNo = false;
      go(step === 'address' ? 'id' : OB_STEPS[at - 1], 'back');
    });
    Array.prototype.forEach.call(host.querySelectorAll('[data-step]'), function (b) {
      b.addEventListener('click', function () { state.read = null; state.addrNo = false; go(b.dataset.step, 'back'); });
    });
    var altBtn = document.getElementById('obAlt');

    if (step === 'address') {
      if (rd.status === 'loading') next.disabled = true;
      if (!state.read) {
        state.read = rd;
        var sample = { address: { line1: '39 Avenue A', line2: 'Apt 4B', city: 'New York', state: 'NY', postal: '10009' } };
        if (state.previewFail) sample.verification = { required: true, emailed: true };
        state.previewFail = false;
        (!sb ? Promise.resolve(sample) : readId()).then(function (j) {
          if (needsMore(j)) {
            state.failed = true; state.emailed = j.verification.emailed;
            me.idStatus = 'rejected';
            state.read = { status: 'failed', emailed: j.verification.emailed };
            return;
          }
          state.read = j.address ? { status: 'ok', address: j.address } : { status: 'unreadable', message: j.message };
          if (j.address) push('account_id_address_read', {});
        }, function (e) {
          state.read = { status: 'error', message: e.message };
        }).then(function () {
          if (state.step !== 'address' || !form.isConnected) return;
          obRender(state);
          if (state.read.status === 'failed') verifyPopup(me, state.read.emailed, carryOn, retake);
        });
      }
      if (altBtn) altBtn.addEventListener('click', function () {
        if (rd.status === 'failed') return retake();
        if (rd.status === 'error') return carryOn();
        // The name passed; only the address didn't read.
        if (rd.status === 'unreadable') {
          setBusy(altBtn, true, 'One moment…');
          return confirmId(false).then(function (j) {
            if (j.failed) { setBusy(altBtn, false, alt); err.textContent = CHECK_FAILED; return; }
            confirmed(j);
          });
        }
        if (!state.addrNo) { state.addrNo = true; return obRender(state); }
        // "I've moved": the ID still counts (0084).
        setBusy(altBtn, true, 'One moment…');
        confirmId(true).then(function (j) {
          if (j.failed) { setBusy(altBtn, false, 'I’ve moved'); err.textContent = CHECK_FAILED; return; }
          confirmed(j);
        });
      });
    }
    var close = document.getElementById('obClose');
    if (close) close.addEventListener('click', function () {
      endOnboarding();
      if (!sb) return closed() ? renderLocked(me, { preview: true }) : renderDash(me, { preview: true });
      loadMe();
    });

    // Photo pickers: preview straight away, upload on Continue.
    Array.prototype.forEach.call(form.querySelectorAll('[data-pick]'), function (input) {
      input.addEventListener('change', function () {
        var file = input.files && input.files[0];
        input.value = '';
        if (!file) return;
        err.textContent = '';
        var max = step === 'photo' ? 640 : 2000;
        prepareImage(file, max, step === 'photo' ? 0.85 : 0.9).then(function (blob) {
          picked = blob;
          var url = URL.createObjectURL(blob);
          if (step === 'photo') {
            var box = document.getElementById('obAvatar');
            box.innerHTML = '<img src="' + url + '" alt="Your profile photo">';
            box.classList.add('is-set');
          } else {
            var frame = document.getElementById('obIdFrame');
            frame.classList.add('is-set');
            frame.querySelector('.acct-ob-idhint').outerHTML = '<img class="acct-ob-idimg" src="' + url + '" alt="Your ID">';
            form.querySelector('.acct-ob-pick--main span').textContent = 'Retake';
          }
        }, function (e) { err.textContent = e.message; });
      });
    });

    if (step === 'birth') {
      var birth = document.getElementById('obBirth');
      var ageOut = document.getElementById('obAge');
      var showAge = function () {
        var a = birth.value ? ageFrom(birth.value) : null;
        ageOut.textContent = a !== null && a >= 0 && a < 130 ? 'You’re ' + a + '.' : '';
      };
      birth.addEventListener('input', showAge);
      showAge();
    }

    // From the ID step: fix the name, then come back through the steps.
    var fixName = document.getElementById('obFixName');
    if (fixName) fixName.addEventListener('click', function () { state.only = false; go('name', 'back'); });

    var skip = document.getElementById('obSkip');
    if (skip) skip.addEventListener('click', function () { ss(OB_SKIP_PHOTO, '1'); go('name'); });

    var focusEl = form.querySelector('.acct-ob-input');
    if (focusEl && window.matchMedia('(min-width: 700px)').matches) focusEl.focus();

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      err.textContent = '';

      if (step === 'photo') {
        if (!picked) { if (me.avatarPath) return after(); err.textContent = 'Take or choose a photo, or skip for now.'; return; }
        if (!sb) return after();
        setBusy(next, true, 'Uploading…');
        return uploadPhoto('member-avatars', picked)
          .then(function (path) { return rpc('member_set_avatar', { p_path: path }).then(function () { me.avatarPath = path; }); })
          .then(after, fail);
      }
      if (step === 'name') {
        var name = document.getElementById('obName').value.trim();
        if (!/\S+\s+\S+/.test(name)) { err.textContent = 'Enter your first and last name.'; return; }
        if (!sb) { me.fullName = name; return after(); }
        setBusy(next, true, 'Saving…');
        return rpc('member_set_name', { p_full_name: name }).catch(function (e) {
          // Before panel migration 0073 there's no member_set_name: save the
          // name the older way, keeping their phone and email choice.
          if (!/Could not find the function|does not exist/i.test((e && e.message) || '')) throw e;
          return rpc('member_update_profile', { p_full_name: name, p_phone: me.phone || null, p_marketing_opt_in: !!me.marketingOptIn });
        }).then(function () { me.fullName = name; after(); }, fail);
      }
      if (step === 'birth') {
        var v = document.getElementById('obBirth').value;
        var a = v ? ageFrom(v) : null;
        if (a === null || a < 13 || a > 120) { err.textContent = 'Enter your real date of birth.'; return; }
        if (!sb) { me.dateOfBirth = v; return after(); }
        setBusy(next, true, 'Saving…');
        return rpc('member_set_birth_date', { p_date_of_birth: v }).then(function () { me.dateOfBirth = v; after(); }, fail);
      }
      if (step === 'id') {
        if (!picked) { err.textContent = 'Take or upload a photo of your ID first.'; return; }
        state.read = null;
        if (!sb) { me.idStatus = 'submitted'; state.idNote = ''; return go('address'); }
        setBusy(next, true, 'Sending…');
        return uploadPhoto('member-ids', picked)
          .then(function (path) { return rpc('member_submit_id', { p_path: path }); })
          .then(function () { me.idStatus = 'submitted'; state.idNote = ''; push('account_id_sent', {}); go('address'); }, fail);
      }
      if (step === 'address') {
        if (rd.status === 'loading') return;
        if (rd.status === 'failed') return carryOn();
        if (rd.status === 'ok' && !state.addrNo) {
          // The name already passed; this verifies them (panel migration 0084).
          setBusy(next, true, 'One moment…');
          return confirmId(false).then(function (j) {
            if (j.failed) { setBusy(next, false, primary); err.textContent = CHECK_FAILED; return; }
            confirmed(j);
          });
        }
        if (rd.status === 'error') { state.read = null; return obRender(state); }
        return retake();
      }
      // done
      var optIn = document.getElementById('obOptIn').checked;
      if (!sb) { endOnboarding(); me.onboarded = true; return closed() ? renderLocked(me, { preview: true }) : renderDash(me, { preview: true }); }
      setBusy(next, true, 'One moment…');
      rpc('member_finish_onboarding', { p_marketing_opt_in: optIn }).then(function () {
        ss(OB_SKIP_PHOTO, null);
        push('account_onboarded', {});
        endOnboarding();
        loadMe();
      }, function (e) {
        // No ID photo on file (panel migration 0105): back to that step.
        if (/Add a photo of your ID/i.test((e && e.message) || '')) {
          state.idNote = 'Add a photo of your ID to finish.';
          return go('id', 'back');
        }
        fail(e);
      });
    });
  }

  // The member's photo in the dashboard header, through a short-lived link
  // (the bucket is private).
  function fillAvatar(me) {
    var box = host.querySelector('[data-avatar]');
    if (!box || !me.avatarPath || !sb) return;
    sb.storage.from('member-avatars').createSignedUrl(me.avatarPath, 3600).then(function (r) {
      if (r.data && r.data.signedUrl) box.innerHTML = '<img src="' + esc(r.data.signedUrl) + '" alt="">';
    });
  }

  /* ------------------------------------------------------------ locked */

  // An account made before EVB Rewards opens to them (panel migration 0072):
  // member_me sends back only their profile, so this is all there is to show
  // — who they are, that they're in, what's coming, and their details.
  function renderLocked(me, opts) {
    opts = opts || {};
    render(
      '<div class="acct-dash">' +
        (opts.preview ? '<span class="acct-preview-tag acct-rise">Preview · sample data</span>' : '') +

        '<header class="acct-dash-head acct-rise">' +
          '<h1 class="acct-hi"><span class="acct-hi-avatar" data-avatar aria-hidden="true">' + esc((firstName(me.fullName) || '?').charAt(0)) + '</span>' +
            '<span>Hi, ' + esc(firstName(me.fullName) || 'there') + '</span></h1>' +
          '<button type="button" class="acct-textbtn" id="acctSignOut">Sign out</button>' +
        '</header>' +

        idNotice(me) +
        '<section class="acct-locked acct-rise" style="--d:60ms">' +
          '<span class="acct-locked-icon" aria-hidden="true">' + ICON.clock + '</span>' +
          '<div>' +
            '<h2 class="acct-locked-title">You’re in. Rewards opens soon.</h2>' +
            '<p class="acct-locked-text">Your account is all set. Points, your full history with us and your rewards switch on soon — we’ll email <b>' + esc(me.email) + '</b> the moment they do.</p>' +
          '</div>' +
        '</section>' +

        qrCard(me, 100) +

        '<section class="acct-section acct-rise" style="--d:120ms">' +
          '<h2 class="acct-section-title">What’s coming</h2>' +
          '<ol class="acct-steps">' +
            '<li><b>Points</b><span>1 point for every $1 you spend with us, online or in the shop.</span></li>' +
            '<li><b>Prizes</b><span>' + prizeLadder() + '.</span></li>' +
            '<li><b>Your history</b><span>Everything you’ve bought, sold us and ordered online, in one place.</span></li>' +
            '<li><b>Levels</b><span>' + upperLevels().names + ' members earn ' + upperLevels().mults +
              ' points, with bigger birthday bonuses.</span></li>' +
          '</ol>' +
        '</section>' +

        '<p class="acct-foot-note">Questions? Call <a href="' + esc(biz.phoneHref) + '">' + esc(biz.phone) + '</a> or email <a href="mailto:' + esc(biz.email) + '">' + esc(biz.email) + '</a>.</p>' +
      '</div>'
    );

    document.getElementById('acctSignOut').addEventListener('click', function () {
      if (!sb) return renderEmail();
      sb.auth.signOut().then(function () { forgetMember(); renderEmail(); }, function () { forgetMember(); renderEmail(); });
    });
    bindIdNotice(me);
    fillQr(me);
    fillAvatar(me);
  }

  /* ------------------------------------------------------------ member QR */

  // The member's QR code (panel migration 0075): a link to their visit page
  // in the panel. Staff scan it when they buy or sell in the shop and give
  // points on the visit's total. The member number isn't a secret — staff
  // check the photo and name it opens — so the QR is drawn here, in the page.
  function qrUrl(me) { return PANEL + '/members/visit/' + encodeURIComponent(me.memberNumber); }

  function qrCard(me, delay) {
    if (!me.memberNumber) return '';
    return '<section class="acct-qr acct-rise" style="--d:' + delay + 'ms" aria-label="Your member QR code">' +
      '<div class="acct-qr-code" data-qr role="img" aria-label="QR code for member ' + esc(me.memberNumber) + '"></div>' +
      '<div class="acct-qr-text">' +
        '<span class="acct-qr-label">Your member code</span>' +
        '<b>Show this when you buy or sell in the shop</b>' +
        '<span>We scan it at the counter and add points for the whole visit, 1 for every $1.' +
          (me.locked ? ' They start adding up now.' : '') + '</span>' +
        '<span class="acct-qr-num">' + esc(me.memberNumber) + '</span>' +
      '</div>' +
    '</section>';
  }

  function fillQr(me) {
    var box = host.querySelector('[data-qr]');
    if (!box) return;
    if (typeof window.qrcode !== 'function') { box.classList.add('is-missing'); box.textContent = me.memberNumber; return; }
    try {
      var qr = window.qrcode(0, 'M');
      qr.addData(qrUrl(me));
      qr.make();
      box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch (e) {
      box.classList.add('is-missing');
      box.textContent = me.memberNumber;
    }
  }

  function bindIdNotice(me) {
    var b = host.querySelector('[data-resend-id]');
    if (b) b.addEventListener('click', function () { startOnboarding(me, { step: 'id', only: true }); });
  }

  /* ------------------------------------------------------------ data */

  function renderLoading() {
    render('<div class="evb-skel acct-skel" aria-label="Loading your account"></div>');
  }

  function renderProblem(text) {
    render(
      '<div class="acct-hero" style="grid-template-columns:1fr;max-width:520px">' +
        '<div class="acct-card acct-fade">' +
          '<h2 class="acct-card-title">We couldn’t load your account</h2>' +
          '<p class="acct-card-sub">' + esc(text) + '</p>' +
          '<button class="evb-btn evb-btn--primary acct-btn" id="acctRetry" type="button">Try again</button>' +
          '<div class="acct-links"><button type="button" class="acct-link" id="acctOut">Sign out</button></div>' +
        '</div>' +
      '</div>'
    );
    document.getElementById('acctRetry').addEventListener('click', function () { if (sb) loadMe(); else location.reload(); });
    document.getElementById('acctOut').addEventListener('click', function () {
      if (!sb) return location.reload();
      sb.auth.signOut().then(function () { forgetMember(); renderEmail(); }, function () { forgetMember(); renderEmail(); });
    });
  }

  // The store bar's Sign in shows the member's initial (site-nav.js).
  function rememberMember(me) {
    var name = String((me && (me.fullName || me.email)) || '').trim();
    try { localStorage.setItem('evb_member_initial', name ? name.charAt(0).toUpperCase() : ''); } catch (e) {}
    if (window.evbRefreshAccountButton) window.evbRefreshAccountButton();
  }
  function forgetMember() {
    try { localStorage.removeItem('evb_member_initial'); } catch (e) {}
    if (window.evbRefreshAccountButton) window.evbRefreshAccountButton();
  }

  function loadMe() {
    renderLoading();
    sb.rpc('member_me').then(function (res) {
      if (res.error) {
        var m = res.error.message || '';
        if (/JWT|not signed in|Confirm your email/i.test(m) || res.error.code === '28000' || res.status === 401) {
          sb.auth.signOut().then(function () { forgetMember(); renderEmail(); }, function () { forgetMember(); renderEmail(); });
          return;
        }
        if (/Could not find the function|does not exist/i.test(m)) {
          return renderProblem('Accounts are still being set up. Please check back soon.');
        }
        return renderProblem(friendly(res.error));
      }
      var me = res.data;
      rememberMember(me);
      // Sent here from checkout: back there once they're set up.
      var next = ss(NEXT_KEY);
      if (next && me.onboarded !== false && me.fullName) {
        ss(NEXT_KEY, null);
        return location.replace(next);
      }
      // onboarded is false only once panel migration 0073 is live; before that
      // it's missing and the sign-up steps have nothing to save to.
      if (me.onboarded === false) startOnboarding(me);
      else if (!me.fullName) startOnboarding(me, { step: 'name', only: true });
      else if (me.locked) { renderLocked(me); checkSentId(me); }
      else withBonuses(me).then(function (m) { renderDash(m); checkSentId(m); });
    }, function (e) { renderProblem(friendly(e)); });
  }

  // Sign-up finished while the ID reader was busy: check it now, once a visit.
  var checkedSentId = false;
  function checkSentId(me) {
    if (checkedSentId || !me.onboarded || me.idStatus !== 'submitted') return;
    checkedSentId = true;
    readId().then(function (j) {
      if (!needsMore(j)) return;
      verifyPopup(me, j.verification.emailed, loadMe, function () {
        me.idStatus = 'rejected';
        startOnboarding(me, { step: 'id', only: true });
      });
    }, function () {});
  }

  // Birthday and invite points (panel 0080). A friend's invite is linked
  // first, then any bonus that's due lands before the page shows the
  // balance. A panel without 0080 shows the page without them.
  function withBonuses(me) {
    var ref = null;
    try { ref = localStorage.getItem(REF_KEY); } catch (e) {}
    var linked = ref
      ? sb.rpc('member_set_referrer', { p_code: ref }).then(function (r) {
          // Kept only when the function isn't there yet, to try next time.
          if (!r.error || !/Could not find the function|does not exist/i.test(r.error.message || '')) {
            try { localStorage.removeItem(REF_KEY); localStorage.removeItem(REF_KEY + '_info'); } catch (e) {}
          }
        }, function () {})
      : Promise.resolve();
    return linked.then(function () { return sb.rpc('member_bonuses'); }).then(function (r) {
      if (r.error || !r.data) return me;
      if (!(r.data.awarded > 0)) { me.bonuses = r.data; return me; }
      return sb.rpc('member_me').then(function (again) {
        var fresh = again.error || !again.data ? me : again.data;
        fresh.bonuses = r.data;
        return fresh;
      });
    }).catch(function () { return me; });
  }

  /* ------------------------------------------------------------ preview */

  function daysAgo(n) { return new Date(Date.now() - n * 864e5).toISOString(); }

  var SAMPLE = {
    memberNumber: 'M1024', email: 'pat@example.com', fullName: 'Pat Rivera', phone: '917-555-0100',
    marketingOptIn: true, joinedAt: '2026-06-02T15:00:00Z',
    dateOfBirth: '1994-05-17', idStatus: 'submitted', onboarded: true, avatarPath: null,
    balance: 410, lifetimePoints: 1765, lifetimeSpendCents: 176580, purchaseCount: 4,
    pointsExpireAt: daysAgo(-55), expiredPoints: 0,
    rules: { pointsPerDollar: 1, rewardPoints: 250, rewardCents: 1500, lookbackDays: 30, freeShippingPoints: 250, expireDays: EXPIRE_DAYS, dailyCapCents: 2000, prizes: PRIZES },
    level: { code: 'gold', name: 'Gold', minPoints: 1500, multiplier: 1.5, birthdayPoints: 200 },
    boostPoints: 385,
    purchases: [],
    boosts: [{ source: 'online', reference: 'EVB-261019-7QX2', points: 225, level: 'gold', multiplier: 1.5, occurredAt: daysAgo(3) }],
    activity: [
      { kind: 'visit', visitKind: 'sold', visitCents: 32000, points: 320, boostPoints: 160, boostLevel: 'gold', createdAt: daysAgo(5) },
      { kind: 'redeem', points: -200, creditCents: 1000, prize: 'off_10', createdAt: daysAgo(63) }
    ],
    bonuses: {
      awarded: 0,
      birthday: { points: 200, level: 'Gold', month: 5, thisMonth: false, eligible: false, receivedThisYear: false, receivedEver: false },
      referral: { code: 'M1024', points: 100, friendPoints: 50, minCents: 2500, max: 10, joined: 2, rewarded: 1, referredBy: null, friendBonus: false, canLink: true },
      history: [{ bonus: 'referral', points: 100, createdAt: daysAgo(12) }]
    },
    history: [
      { kind: 'online', reference: 'EVB-261019-7QX2', occurredAt: daysAgo(3), status: 'shipped', fulfillment: 'ship', shipService: 'Express shipping',
        items: [{ name: 'Air Jordan 1 High “Chicago”', quantity: 1, amountCents: 45000, imageUrl: '' }],
        subtotalCents: 45000, shippingCents: 3500, taxCents: 3994, discountCents: 0, refundedCents: 0, totalCents: 52494,
        tracking: { carrier: 'ups', number: '1Z999AA10123456784', url: 'https://www.ups.com/track?tracknum=1Z999AA10123456784' },
        shippedAt: daysAgo(1), deliveredAt: null, points: 450 },
      { kind: 'sold', reference: '#T4930', occurredAt: daysAgo(9),
        items: [{ name: 'Rolex Datejust 36', quantity: 1, amountCents: 520000, category: 'watch', side: 'in' }],
        subtotalCents: 0, taxCents: 0, totalCents: 520000,
        buyback: { priceCents: 580000, expiresAt: daysAgo(-6), status: 'offered' }, points: 0 },
      { kind: 'store', reference: '#T4911', occurredAt: daysAgo(24),
        items: [{ name: '14k Cuban link chain, 22 in', quantity: 1, amountCents: 98000, side: 'out' }],
        subtotalCents: 98000, taxCents: 8698, totalCents: 106698, points: 980 },
      { kind: 'trade', reference: '#T4875', occurredAt: daysAgo(41),
        items: [
          { name: 'Supreme box logo hoodie', quantity: 1, amountCents: 30000, side: 'in' },
          { name: 'Chrome Hearts cross tee', quantity: 1, amountCents: 45000, side: 'out' }
        ],
        tradeInCents: 30000, tradeCashDirection: 'customer_pays', subtotalCents: 15000, taxCents: 0, totalCents: 15000, points: 150 },
      { kind: 'online', reference: 'EVB-260819-K2MB', occurredAt: daysAgo(63), status: 'delivered', fulfillment: 'ship', shipService: 'Standard shipping',
        items: [{ name: 'Bape Milo plush', quantity: 1, amountCents: 8500 }, { name: 'Sterling silver ring', quantity: 1, amountCents: 10000 }],
        subtotalCents: 18500, shippingCents: 1500, taxCents: 1642, discountCents: 1850, refundedCents: 0, totalCents: 19792,
        tracking: { carrier: 'usps', number: '9400111899223344556677', url: 'https://tools.usps.com/go/TrackConfirmAction?tLabels=9400111899223344556677' },
        shippedAt: daysAgo(61), deliveredAt: daysAgo(58), points: 0 },
      { kind: 'sold', reference: '#T4790', occurredAt: daysAgo(140),
        items: [{ name: 'Gold rope chain, 14k, 18.2 g', quantity: 1, amountCents: 61000 }, { name: 'Broken 10k ring', quantity: 2, amountCents: 18000 }],
        subtotalCents: 0, taxCents: 0, totalCents: 79000, points: 0 }
    ]
  };

  function previewAfterCode() {
    var me = JSON.parse(JSON.stringify(SAMPLE));
    me.fullName = ''; me.avatarPath = null; me.dateOfBirth = null; me.idStatus = 'none'; me.onboarded = false;
    startOnboarding(me);
  }
  function previewAfterProfile(name) {
    var me = JSON.parse(JSON.stringify(SAMPLE));
    if (closed()) { me.fullName = name; return renderLocked(me, { preview: true }); }
    me.fullName = name; me.balance = 0; me.history = []; me.boosts = []; me.boostPoints = 0;
    renderDash(me, { preview: true });
  }

  function startPreview(mode) {
    if (mode === 'code') return renderCode('pat@example.com');
    if (mode === 'welcome') return previewAfterCode();
    if (mode === 'empty') return previewAfterProfile('Pat Rivera');
    if (mode === 'signin') return renderEmail();
    if (mode === 'invite') {
      inviteInfo = { preview: true, code: 'M1001', firstName: 'Ana', points: 100, friendPoints: 50, minCents: 2500 };
      return renderEmail();
    }
    if (mode === 'locked') return renderLocked(SAMPLE, { preview: true });
    if (mode === 'signup') return previewAfterCode();
    if (mode === 'address') { var ad = JSON.parse(JSON.stringify(SAMPLE)); return startOnboarding(ad, { step: 'address' }); }
    if (mode === 'failed') { var fl = JSON.parse(JSON.stringify(SAMPLE)); fl.onboarded = false; return startOnboarding(fl, { step: 'address', previewFail: true }); }
    if (mode === 'birthday') {
      var bday = JSON.parse(JSON.stringify(SAMPLE));
      bday.bonuses.birthday = { points: 200, level: 'Gold', month: new Date().getMonth() + 1, thisMonth: true, eligible: true, receivedThisYear: true, receivedEver: true };
      bday.bonuses.history.unshift({ bonus: 'birthday', points: 200, createdAt: daysAgo(0) });
      return renderDash(bday, { preview: true });
    }
    // Partway up the prizes: two ready, one next, one locked.
    if (mode === 'climb') { var cl = JSON.parse(JSON.stringify(SAMPLE)); cl.balance = 240; return renderDash(cl, { preview: true }); }
    if (mode === 'rejected') { var r = JSON.parse(JSON.stringify(SAMPLE)); r.idStatus = 'rejected'; r.idNote = 'The name doesn’t match your account'; return (closed() ? renderLocked : renderDash)(r, { preview: true }); }
    renderDash(SAMPLE, { preview: true });
  }

  /* ------------------------------------------------------------ start */

  // Only our own store pages, never somewhere else.
  var nextParam = /[?&]next=([^&#]+)/.exec(location.search);
  if (nextParam) {
    var nextPath = decodeURIComponent(nextParam[1]);
    if (/^\/store\/[A-Za-z0-9/_-]*$/.test(nextPath)) ss(NEXT_KEY, nextPath);
    history.replaceState(null, '', location.pathname + location.search.replace(/[?&]next=[^&#]+/, '').replace(/^&/, '?') + location.hash);
  }

  // An invite link (?ref=M1024) waits here until the friend has signed in.
  var refParam = /[?&]ref=(M\d{1,9})(?=&|#|$)/i.exec(location.search);
  if (refParam) {
    try { localStorage.setItem(REF_KEY, refParam[1].toUpperCase()); } catch (e) {}
    history.replaceState(null, '', location.pathname + location.search.replace(/[?&]ref=[^&#]+/, '').replace(/^&/, '?') + location.hash);
  }
  try { inviteInfo = JSON.parse(localStorage.getItem(REF_KEY + '_info') || 'null'); } catch (e) {}

  var preview = /[?&]preview(=([a-z]+))?/.exec(location.search);
  if (preview) return startPreview(preview[2] || 'dash');

  if (!window.supabase || !cfg.supabaseUrl || !cfg.supabaseAnonKey) {
    return renderProblem('Accounts are temporarily unavailable. Please try again in a few minutes.');
  }

  sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'evb-account' }
  });

  loadInvite();

  // A sign-in link that failed comes back as #error=…&error_description=…
  var linkError = /[#&]error_description=([^&]+)/.exec(location.hash);
  if (linkError) history.replaceState(null, '', location.pathname + location.search);

  sb.auth.getSession().then(function (res) {
    if (res.data && res.data.session) {
      ss(PENDING_KEY, null);
      if (/access_token=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
      return loadMe();
    }
    if (linkError) {
      ss(PENDING_KEY, null);
      return renderEmail('', 'That sign-in link has expired or was already used. Enter your email for a new code.');
    }
    var pending = parsePending();
    if (pending) return renderCode(pending.email);
    var handoff = ss(HANDOFF_KEY);
    ss(HANDOFF_KEY, null);
    renderEmail(handoff && validEmail(handoff) ? handoff : '');
  }, function () { renderEmail(); });
})();
