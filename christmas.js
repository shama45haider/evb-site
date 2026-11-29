(function () {
  var ORANGE = '#f97316', RED = '#c62828', GREEN = '#1b6e3c', GOLD = '#f9ab00', BLUE = '#1565c0';
  var flakePath = 'M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5';
  var colors = ['#5b9bd5', '#8ab8e0', '#a9cbe8', '#6aa8d8'];

  function svg(box, cls, body) {
    return '<svg class="' + cls + '" viewBox="' + box + '" aria-hidden="true" focusable="false">' + body + '</svg>';
  }
  var hat =
    '<path d="M6 34C8 16 22 4 38 8c9 3 13 10 15 19l-9-5c-1 5-1 9 1 13z" fill="' + RED + '"/>' +
    '<rect x="2" y="32" width="48" height="11" rx="5.5" fill="#fff" stroke="#d7dde3"/>' +
    '<circle class="xm-pom" cx="53" cy="29" r="7" fill="#fff" stroke="#d7dde3"/>';
  var santa =
    '<circle cx="32" cy="36" r="17" fill="#f2c29b"/>' +
    '<path d="M15 38c0 14 8 22 17 22s17-8 17-22c-5 6-10 4-17 4s-12 2-17-4z" fill="#fff"/>' +
    '<path d="M24 43c3-4 6-3 8 0 2-3 5-4 8 0-3 4-6 3-8 1-2 2-5 3-8-1z" fill="#e6ecf1"/>' +
    '<circle class="xm-eye" cx="26" cy="33" r="2" fill="#222"/><circle class="xm-eye" cx="38" cy="33" r="2" fill="#222"/>' +
    '<circle cx="32" cy="39" r="3" fill="#e8836b"/>' +
    '<path d="M14 28C16 12 28 4 40 7c8 2 12 8 13 15l-6-3c0 4 1 6 3 9z" fill="' + RED + '"/>' +
    '<rect x="12" y="24" width="40" height="8" rx="4" fill="#fff" stroke="#d7dde3"/>' +
    '<circle class="xm-pom" cx="53" cy="23" r="5" fill="#fff" stroke="#d7dde3"/>';
  var gift =
    '<rect x="10" y="28" width="44" height="30" rx="3" fill="' + RED + '"/>' +
    '<rect x="28" y="28" width="8" height="30" fill="' + GOLD + '"/>' +
    '<g class="xm-lid"><rect x="6" y="19" width="52" height="11" rx="3" fill="#e53935"/>' +
    '<rect x="28" y="19" width="8" height="11" fill="#fbbc04"/>' +
    '<path d="M32 19C24 4 10 10 18 18zM32 19C40 4 54 10 46 18z" fill="' + GOLD + '"/></g>';

  // The little decorations tucked into the empty edges of each section.
  var knacks = [
    // candy cane
    '<path d="M15 44V15a9 9 0 0 1 18 0v4" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round"/>' +
    '<path d="M15 44V15a9 9 0 0 1 18 0v4" fill="none" stroke="' + RED + '" stroke-width="8" stroke-dasharray="6 6"/>',
    // holly
    '<path d="M22 26C14 12 6 16 3 10c-2 9 3 10 1 15 7-1 10 7 18 1zM26 26C34 12 42 16 45 10c2 9-3 10-1 15-7-1-10 7-18 1z" fill="' + GREEN + '"/>' +
    '<circle cx="21" cy="28" r="4.5" fill="' + RED + '"/><circle cx="29" cy="27" r="4.5" fill="#e53935"/><circle cx="25" cy="34" r="4.5" fill="' + RED + '"/>',
    // stocking
    '<path d="M14 10h17v18c0 3 2 4 6 6 7 4 3 12-5 10l-12-5c-4-2-6-5-6-9z" fill="' + RED + '"/>' +
    '<rect x="11" y="4" width="23" height="9" rx="3" fill="#fff" stroke="#d7dde3"/><circle cx="22" cy="24" r="3" fill="' + GOLD + '"/>',
    // gingerbread man
    '<g fill="#b5713a"><circle cx="24" cy="12" r="9"/><path d="M18 19h12l12 5c4 3 1 8-3 7l-7-2 1 6 5 8c2 5-4 8-7 4l-7-9-7 9c-3 4-9 1-7-4l5-8 1-6-7 2c-4 1-7-4-3-7z"/></g>' +
    '<circle cx="21" cy="11" r="1.5" fill="#fff"/><circle cx="27" cy="11" r="1.5" fill="#fff"/><path d="M20 15q4 3 8 0" stroke="#fff" stroke-width="1.5" fill="none"/>' +
    '<circle cx="24" cy="25" r="2" fill="' + RED + '"/><circle cx="24" cy="31" r="2" fill="' + GREEN + '"/>',
    // bell
    '<path d="M24 8c10 0 12 9 12 18l5 9H7l5-9c0-9 2-18 12-18z" fill="' + GOLD + '"/><circle cx="24" cy="39" r="4" fill="#c88400"/>' +
    '<path d="M24 9C16-1 9 5 17 10zM24 9C32-1 39 5 31 10z" fill="' + RED + '"/>',
    // ornament
    '<path d="M24 2v8" stroke="#8a8f98" stroke-width="2"/><rect x="19" y="9" width="10" height="7" rx="2" fill="#8a8f98"/>' +
    '<circle cx="24" cy="30" r="15" fill="' + ORANGE + '"/><path d="M10 28q7 6 14 0t14 0" stroke="#fff" stroke-width="3" fill="none"/>',
    // mitten
    '<path d="M13 38V19c0-17 24-17 23 0l5 1c7 3 2 13-5 10v8z" fill="' + BLUE + '"/><rect x="11" y="36" width="28" height="9" rx="3" fill="#fff" stroke="#d7dde3"/>' +
    '<path d="M24 16v14M18 19l12 8M18 27l12-8" stroke="#fff" stroke-width="2" stroke-linecap="round"/>',
    // cocoa
    '<path class="xm-steam" d="M17 14q-5-5 0-10M27 14q-5-5 0-10" stroke="#a7b0ba" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
    '<path d="M35 24c12-2 12 14-1 13" stroke="' + RED + '" stroke-width="4" fill="none"/><path d="M9 19h28v18c0 11-28 11-28 0z" fill="' + RED + '"/>' +
    '<ellipse cx="23" cy="19" rx="14" ry="4" fill="#6d4c33"/><rect x="18" y="15" width="8" height="6" rx="2" fill="#fff"/>',
    // little tree
    '<rect x="20" y="37" width="8" height="9" fill="#6d4c33"/><path d="M24 6l12 15h-6l10 12H8l10-12h-6z" fill="' + GREEN + '"/>' +
    '<circle cx="21" cy="19" r="2.5" fill="' + GOLD + '"/><circle cx="29" cy="27" r="2.5" fill="' + RED + '"/><circle cx="17" cy="29" r="2.5" fill="#fff"/>',
    // present
    '<g transform="scale(.75)">' + gift + '</g>'
  ];

  function star(x, y, r, cls) {
    var p = [];
    for (var i = 0; i < 10; i++) {
      var a = Math.PI * i / 5 - Math.PI / 2, d = i % 2 ? r * 0.45 : r;
      p.push((x + Math.cos(a) * d).toFixed(1) + ',' + (y + Math.sin(a) * d).toFixed(1));
    }
    return '<polygon class="' + cls + '" points="' + p.join(' ') + '" fill="' + GOLD + '"/>';
  }
  var balls = [[100,70,'#fff'],[84,98,GOLD],[118,104,ORANGE],[70,132,RED],[102,138,'#fff'],[134,134,GOLD],[56,170,ORANGE],[90,176,GOLD],[124,172,RED],[150,168,'#fff']]
    .map(function (b, i) {
      return '<circle class="xm-twinkle" style="animation-delay:' + (i * 0.23).toFixed(2) + 's" cx="' + b[0] + '" cy="' + b[1] + '" r="6" fill="' + b[2] + '"/>';
    }).join('');
  var snowman =
    '<g transform="translate(250 112)">' +
      '<circle cx="30" cy="74" r="28" fill="#fff"/><circle cx="30" cy="35" r="19" fill="#fff"/>' +
      '<g class="xm-wave"><path d="M47 52l24-20M64 38l1-10M64 38l10 1" stroke="#6d4c33" stroke-width="3.5" stroke-linecap="round" fill="none"/></g>' +
      '<path d="M13 52L-6 62" stroke="#6d4c33" stroke-width="3.5" stroke-linecap="round"/>' +
      '<rect x="14" y="46" width="32" height="8" rx="4" fill="' + ORANGE + '"/><rect x="36" y="50" width="8" height="22" rx="3" fill="' + ORANGE + '"/>' +
      '<circle class="xm-eye" cx="23" cy="30" r="2.4" fill="#222"/><circle class="xm-eye" cx="37" cy="30" r="2.4" fill="#222"/>' +
      '<path d="M30 35l16 4-16 3z" fill="#ef6c00"/>' +
      '<circle cx="30" cy="66" r="2.6" fill="#222"/><circle cx="30" cy="78" r="2.6" fill="#222"/>' +
      '<rect x="12" y="15" width="36" height="5" rx="2" fill="#222"/><rect x="19" y="-4" width="22" height="20" rx="2" fill="#222"/><rect x="19" y="9" width="22" height="5" fill="' + RED + '"/>' +
    '</g>';
  function present(x, y, w, color, ribbon, delay) {
    return '<g class="xm-hop" style="animation-delay:' + delay + 's"><rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + (w * 0.8) + '" rx="3" fill="' + color + '"/>' +
      '<rect x="' + (x + w / 2 - 3) + '" y="' + y + '" width="6" height="' + (w * 0.8) + '" fill="' + ribbon + '"/>' +
      '<path d="M' + (x + w / 2) + ' ' + y + 'c-6-12-16-6-9 0zM' + (x + w / 2) + ' ' + y + 'c6-12 16-6 9 0z" fill="' + ribbon + '"/></g>';
  }
  var scene = svg('0 0 340 230', 'xm-scene',
    '<g class="xm-tree"><rect x="92" y="186" width="20" height="24" fill="#6d4c33"/>' +
      '<path d="M102 36L142 96H62z" fill="#2e8b57"/><path d="M102 70L156 144H48z" fill="#237a49"/><path d="M102 108L170 192H34z" fill="' + GREEN + '"/>' +
      balls + star(102, 30, 18, 'xm-star') +
    '</g>' + snowman +
    '<path d="M0 205c50-18 110 4 170-4s120-16 170 2v27H0z" fill="#fff"/>' +
    present(150, 178, 38, ORANGE, '#fff', 0) + present(192, 188, 28, RED, GOLD, 0.5) + present(22, 184, 32, BLUE, '#fff', 1));
  function deer(x, cls) {
    return '<g transform="translate(' + x + ' 0)"><g class="' + cls + '"><ellipse cx="22" cy="30" rx="15" ry="8" fill="#b5713a"/>' +
      '<path d="M33 27l8-12" stroke="#b5713a" stroke-width="6" stroke-linecap="round"/><circle cx="43" cy="14" r="6" fill="#b5713a"/>' +
      '<path d="M41 9l-5-8M39 5h-6M44 8l3-8M46 4h5" stroke="#e8c9a0" stroke-width="2" stroke-linecap="round" fill="none"/>' +
      '<circle cx="49" cy="15" r="2.4" fill="#ff3b30"/>' +
      '<path d="M13 35l-7 11M18 36l2 11M28 36l-3 11M33 34l9 10" stroke="#b5713a" stroke-width="3" stroke-linecap="round"/></g></g>';
  }
  var sleigh = svg('0 0 210 60', 'xm-sleigh',
    '<path d="M62 32C100 40 130 24 185 20" stroke="' + GOLD + '" stroke-width="2" fill="none"/>' +
    '<g transform="translate(8 -2) scale(.62)">' + santa + '</g>' +
    '<path d="M6 26c4 20 22 16 52 14l8-14c-14 8-30 4-34-4-4 8-16 10-26 4z" fill="#e53935"/>' +
    '<path d="M4 50h56c8 0 12-6 10-10M18 40v10M46 40v10" stroke="' + GOLD + '" stroke-width="3" stroke-linecap="round" fill="none"/>' +
    deer(92, 'xm-deer') + deer(146, 'xm-deer xm-deer2'));

  var css = `
.site-nav-logo.xm-logo{position:relative;display:inline-block;overflow:visible}
.xm-logo .xm-logo-hat{position:absolute;left:-17px;top:-15px;width:36px;height:29px;pointer-events:none;transform:rotate(-18deg);transform-origin:50% 90%;animation:xm-tip 3.2s ease-in-out infinite}
.xm-logo .xm-logo-gift{position:absolute;right:-46px;top:50%;margin-top:-23px;width:40px;height:40px;pointer-events:none;animation:xm-jump 2.4s ease-in-out infinite;transform-origin:50% 100%;overflow:visible}
.xm-lid{animation:xm-lid 2.4s ease-in-out infinite}
.site-nav-logo.xm-logo{margin-right:48px}
.site-topbar{background:repeating-linear-gradient(-45deg,#fff 0 10px,#c62828 10px 20px) bottom/100% 6px no-repeat,#b71c1c !important;padding-bottom:6px}
.site-topbar-pill,.site-topbar a.site-topbar-item:not(.site-topbar-item--hours){color:#b71c1c}
.site-nav-link--store,.hero-btn-text,.evb-mobile-cta a:first-child{background:linear-gradient(135deg,#e53935,#a91b1b) !important;border-color:#a91b1b !important}
.hero-btn-call{border:2px solid ${GREEN} !important}
.hero-section h1{color:${GREEN}}
.hero-section h1+ul li::marker,.hero-body li::marker{color:${RED}}
.hero-body li::before{background:${RED} !important}
.hero-section p.uppercase,.whats-new-title{color:${RED} !important}
.hero-card{border:2px solid ${GREEN} !important}
.hero-card:nth-child(even){border-color:${RED} !important}
.evb-ticker{background:#14523a !important;border-top:3px solid ${RED} !important;border-bottom:3px solid ${RED} !important}
.evb-ticker::before{background:linear-gradient(to right,#14523a 15%,transparent) !important}
.evb-ticker::after{background:linear-gradient(to left,#14523a 15%,transparent) !important}
.evb-ticker .evb-t-label{color:#ffd54f}
.evb-ticker .evb-t-cat{color:#fff}
.evb-ticker .evb-t-sep{color:#ff8a80}
.evb-cc-btn{background:linear-gradient(135deg,#e53935,#a91b1b) !important}
.evb-cc:nth-child(even) .evb-cc-btn{background:linear-gradient(135deg,#23864a,#14523a) !important}
.evb-cc-divider{background:${GREEN} !important}
.evb-cc:nth-child(even) .evb-cc-divider{background:${RED} !important}
h2 span[style*="#f97316"]{color:${RED} !important}
.site-btn-call,.site-mob-btn-call{background:linear-gradient(135deg,#23864a,#14523a) !important;border-color:#14523a !important}
.nk-btn-primary,.evb-mobile-cta-btn--primary,.xm-card .xm-btn.primary{background:linear-gradient(135deg,#e53935,#a91b1b) !important;border-color:#a91b1b !important}
.evb-faq-sidebar-cta{background:linear-gradient(135deg,#23864a,#14523a) !important;border-color:#14523a !important}
.wn-slide:nth-child(even) .nk-btn-primary{background:linear-gradient(135deg,#23864a,#14523a) !important;border-color:#14523a !important}
.evb-faq-navbtn--active{background:linear-gradient(135deg,#e53935,#a91b1b) !important;border-color:#a91b1b !important}
.evb-carousel-arrow,.carousel-btn{border-color:${GREEN} !important;color:${GREEN} !important}
.evbp-card .evbp-btn:not(.evbp-btn2){background:linear-gradient(135deg,#e53935,#a91b1b) !important;border-color:#a91b1b !important}
#evbSpin .evbmb-btn:not([disabled]){background:linear-gradient(135deg,#e53935,#a91b1b) !important;border-color:#a91b1b !important}
.evb-faq-section{background:#eef6f0 !important}
.gts{border-top:3px solid ${GREEN};border-bottom:3px solid ${RED}}
footer.evb-footer{background:#fdf3f2 !important;border-top:6px solid ${GREEN}}
.evb-footer .footer-heading,.evb-footer-heading,.evb-footer-contact-label{color:${RED} !important}
.xm-garland{position:relative;height:38px;background:#e9f3ec;pointer-events:none;overflow:hidden;display:flex;justify-content:space-around}
.xm-garland svg{width:18px;height:38px;flex:none;transform-origin:50% 0;animation:xm-swing 2.6s ease-in-out infinite}
.xm-surface{isolation:isolate}
.xm-surface-pos{position:relative}
.xm-flakes,.xm-knacks{position:absolute;inset:0;z-index:-1;pointer-events:none;overflow:hidden}
.xm-flake{position:absolute;top:-30px;width:18px;height:18px;animation:xm-fall linear infinite}
.xm-on-dark .xm-flake path{stroke:#fff}
.xm-knack{position:absolute;overflow:visible;animation:xm-wiggle 3s ease-in-out infinite}
.xm-steam{animation:xm-steam 1.8s ease-in-out infinite}
.xm-paused .xm-flake,.xm-paused+.xm-knacks .xm-knack{animation-play-state:paused}
.xm-section{background:linear-gradient(#0d3324,#14523a);font-family:Montserrat,sans-serif;padding:80px 16px 56px;position:relative;overflow:hidden}
.xm-card{max-width:980px;margin:0 auto;background:#fff;border-radius:28px;box-shadow:0 12px 32px rgba(0,0,0,.25);display:flex;align-items:center;gap:28px;padding:28px 36px;position:relative}
.xm-art{flex:0 0 340px;max-width:100%;background:#e3f0fb;border-radius:20px;overflow:hidden}
.xm-scene{display:block;width:100%;height:auto}
.xm-card .xm-eyebrow{color:${RED};font-weight:800;font-size:12px;letter-spacing:2.5px;text-transform:uppercase;margin:0 0 6px}
.xm-card h2{font-weight:900;text-transform:uppercase;letter-spacing:-.5px;font-size:34px;line-height:1.1;color:#111;margin:0 0 10px}
.xm-word{display:inline-block;white-space:nowrap}
.xm-card h2 .xm-ch{display:inline-block;animation:xm-letter 2.8s ease-in-out infinite}
.xm-card p{color:#4b5563;font-size:15px;line-height:1.55;margin:0 0 18px}
.xm-card .xm-btns{display:flex;gap:10px;flex-wrap:wrap}
.xm-card .xm-btn{display:inline-block;border-radius:50px;padding:12px 22px;font-weight:700;font-size:13px;text-decoration:none;text-transform:uppercase;letter-spacing:.3px}
.xm-card .xm-btn.primary{background:${ORANGE};color:#fff}
.xm-card .xm-btn.primary:hover{background:#ea580c}
.xm-card .xm-btn.ghost{background:#fff;color:#111;border:2px solid #111}
.xm-sleigh{position:absolute;top:10px;left:0;width:210px;height:60px;pointer-events:none;animation:xm-fly 11s linear infinite}
.xm-deer{animation:xm-gallop .6s ease-in-out infinite}
.xm-deer2{animation-delay:-.3s}
.xm-tree{transform-origin:102px 205px;animation:xm-sway 5s ease-in-out infinite}
.xm-twinkle{animation:xm-twinkle 1.4s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
.xm-star{animation:xm-spin 3s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
.xm-wave{transform-origin:47px 52px;animation:xm-wave 1.2s ease-in-out infinite}
.xm-hop{animation:xm-hop 1.8s ease-in-out infinite}
.xm-eye{animation:xm-blink 4s infinite;transform-box:fill-box;transform-origin:center}
.xm-pom{animation:xm-bob 1.6s ease-in-out infinite}
.evb-asst-root .evb-asst-toggle{background:linear-gradient(135deg,#f97316 0%,#e53935 55%,#a01818 100%) !important}
.evb-asst-root .xm-asst-santa{display:block;width:100%;height:100%}
.evb-asst-root .xm-asst-santa svg{width:100%;height:100%;display:block}
.evb-asst-root .evb-asst-toggle-icon .xm-asst-santa{animation:xm-tip 3s ease-in-out infinite;transform-origin:50% 90%}
.evb-asst-root .evb-asst-head{background:linear-gradient(180deg,#fdecea,#fff) !important;border-bottom:2px solid #f5c2c0}
.evb-asst-root .evb-asst-head-logo-icon{background:#fff !important;border:2px solid #ef9a9a;padding:2px}
.evb-asst-root .evb-asst-restore .xm-asst-santa{padding:2px}
.evbp-card::before{content:"";position:absolute;left:0;right:0;top:0;height:7px;z-index:9;pointer-events:none;background:repeating-linear-gradient(-45deg,${RED} 0 12px,#fff 12px 24px);background-size:200% 100%;animation:xm-stripe 6s linear infinite}
.evbp-card .evbp-badge{background:${RED};top:18px}
.evbp-card .evbp-x{top:16px}
.evbp-snow{position:absolute;inset:0;z-index:1;pointer-events:none;overflow:hidden}
.evbp-snow .xm-flake path{stroke:#fff}
.evbp-snow .xm-flake{filter:drop-shadow(0 0 1px rgba(0,0,0,.45))}
.evbp-hat{position:absolute;right:14px;bottom:10px;width:54px;height:54px;z-index:2;pointer-events:none;overflow:visible;animation:xm-jump 2.4s ease-in-out infinite;transform-origin:50% 100%}
@keyframes xm-fall{0%{transform:translate(0,0) rotate(0)}25%{transform:translate(5px,calc(var(--xm-fall,110vh) * .25)) rotate(90deg)}75%{transform:translate(-5px,calc(var(--xm-fall,110vh) * .75)) rotate(270deg)}100%{transform:translate(0,var(--xm-fall,110vh)) rotate(360deg)}}
@keyframes xm-wiggle{0%,100%{transform:translateY(0) rotate(-11deg)}50%{transform:translateY(-7px) rotate(11deg)}}
@keyframes xm-steam{0%,100%{opacity:.2;transform:translateY(2px)}50%{opacity:1;transform:translateY(-2px)}}
@keyframes xm-stripe{to{background-position:-170px 0}}
@keyframes xm-tip{0%,100%{transform:rotate(-20deg)}50%{transform:rotate(-6deg)}}
@keyframes xm-jump{0%,55%,100%{transform:translateY(0) rotate(0)}65%{transform:translateY(-8px) rotate(-8deg)}75%{transform:translateY(0) rotate(6deg)}85%{transform:translateY(-3px) rotate(0)}}
@keyframes xm-lid{0%,55%,90%,100%{transform:translateY(0)}70%{transform:translateY(-7px)}}
@keyframes xm-swing{0%,100%{transform:rotate(-12deg)}50%{transform:rotate(12deg)}}
@keyframes xm-fly{0%{transform:translate(-230px,6px)}25%{transform:translate(22vw,-4px)}50%{transform:translate(48vw,8px)}75%{transform:translate(74vw,-4px)}100%{transform:translate(calc(100vw + 30px),4px)}}
@keyframes xm-gallop{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@keyframes xm-sway{0%,100%{transform:rotate(-1.2deg)}50%{transform:rotate(1.2deg)}}
@keyframes xm-twinkle{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(.6);opacity:.55}}
@keyframes xm-spin{0%,100%{transform:rotate(0) scale(1)}50%{transform:rotate(36deg) scale(1.18)}}
@keyframes xm-wave{0%,100%{transform:rotate(-14deg)}50%{transform:rotate(14deg)}}
@keyframes xm-hop{0%,60%,100%{transform:translateY(0)}75%{transform:translateY(-10px)}}
@keyframes xm-blink{0%,92%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
@keyframes xm-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(3px)}}
@keyframes xm-letter{0%,40%,100%{transform:translateY(0);color:#111}10%{transform:translateY(-7px);color:${RED}}20%{transform:translateY(0);color:${GREEN}}}
@media (max-width:760px){.xm-card{flex-direction:column;text-align:center;padding:20px 18px}.xm-art{flex:none;width:100%}.xm-card h2{font-size:26px}.xm-card .xm-btns{justify-content:center}}
@media (min-width:641px) and (max-width:1060px){.site-nav-logo.xm-logo{margin-right:0}.xm-logo .xm-logo-gift{display:none}}
@media (max-width:640px){.site-nav-logo.xm-logo{margin-right:36px}.xm-logo .xm-logo-gift{width:30px;height:30px;right:-34px;margin-top:-16px}.xm-logo .xm-logo-hat{width:28px;height:23px;left:-6px;top:-11px}.xm-garland{height:30px}.xm-garland svg{width:13px;height:30px}}
@media (max-width:359px){.site-nav-logo.xm-logo{margin-right:0}.xm-logo .xm-logo-gift{display:none}}
@media (prefers-reduced-motion:reduce){.xm-flakes,.xm-sleigh,.evbp-snow{display:none}.xm-section *,.xm-knack,.xm-knack *,.xm-garland svg,.xm-logo svg,.xm-logo svg *,.evbp-card::before,.evbp-hat,.evbp-hat *,.evb-asst-root [class*="xm-"],.evb-asst-root [class*="xm-"] *{animation:none !important}}
`;
  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  document.querySelectorAll('.site-nav-logo').forEach(function (logo) {
    logo.classList.add('xm-logo');
    logo.insertAdjacentHTML('beforeend', svg('0 0 62 46', 'xm-logo-hat', hat) + svg('0 0 64 64', 'xm-logo-gift', gift));
  });

  var nav = document.querySelector('.site-nav');
  if (nav) {
    var garland = document.createElement('div');
    garland.className = 'xm-garland';
    garland.setAttribute('aria-hidden', 'true');
    var shades = [RED, GOLD, GREEN, ORANGE, BLUE];
    var count = Math.max(5, Math.min(18, Math.round(window.innerWidth / 80)));
    var html = '';
    for (var i = 0; i < count; i++) {
      var len = i % 2 ? 19 : 9;
      html += '<svg viewBox="0 0 18 38" style="animation-delay:-' + (i * 0.37).toFixed(2) + 's"><path d="M9 0v' + len + '" stroke="#8a8f98"/>' +
        '<rect x="6.5" y="' + (len - 1) + '" width="5" height="4" rx="1" fill="#8a8f98"/>' +
        '<circle cx="9" cy="' + (len + 10) + '" r="7.5" fill="' + shades[i % shades.length] + '"/>' +
        '<path d="M5 ' + (len + 8) + 'a5 5 0 0 1 4-3" stroke="#fff" stroke-width="1.4" fill="none" stroke-linecap="round" opacity=".7"/></svg>';
    }
    garland.innerHTML = html;
    nav.parentNode.insertBefore(garland, nav.nextSibling);
  }

  function themeAssistant(root) {
    if (root.dataset.xmThemed) return;
    root.dataset.xmThemed = '1';
    var icon = '<span class="xm-asst-santa">' + svg('0 0 64 64', '', santa) + '</span>';
    root.querySelectorAll('.evb-asst-toggle-icon, .evb-asst-head-logo-icon, .evb-asst-restore .evb-asst-icon-svg-wrap').forEach(function (el) {
      el.innerHTML = icon;
    });
    var small = root.querySelector('.evb-asst-toggle-label small');
    if (small) small.textContent = 'Merry Christmas';
  }

  // The panel's pop-ups (evb-popups.js): snow over the picture and a present in
  // the corner. The candy-cane edge and red badge come from the styles above.
  function themePopup(root) {
    if (root.dataset.xmThemed) return;
    root.dataset.xmThemed = '1';
    var media = root.querySelector('.evbp-media');
    if (!media) return;
    var snow = document.createElement('span');
    snow.className = 'evbp-snow';
    snow.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 14; i++) {
      var f = makeFlake(i, false);
      var duration = 6 + Math.random() * 6;
      f.style.left = ((i + Math.random() * 0.7) / 14 * 100).toFixed(1) + '%';
      f.style.setProperty('--xm-fall', '560px');
      f.style.animationDuration = duration.toFixed(1) + 's';
      f.style.animationDelay = (-Math.random() * duration).toFixed(1) + 's';
      snow.appendChild(f);
    }
    media.appendChild(snow);
    media.insertAdjacentHTML('beforeend', svg('0 0 64 64', 'evbp-hat', gift));
  }

  function themeLate() {
    var r = document.querySelector('.evb-asst-root');
    if (r) themeAssistant(r);
    document.querySelectorAll('.evbp').forEach(themePopup);
  }
  themeLate();
  new MutationObserver(themeLate).observe(document.body, { childList: true });

  // Snow and decorations sit inside each page section, behind its photos, text
  // and cards but in front of the section's own background, so they never cover content.
  var SKIP_TAGS = /^(SCRIPT|STYLE|LINK|NOSCRIPT|TEMPLATE|HEADER|NAV|SVG|IMG|PICTURE|VIDEO|IFRAME|CANVAS|DIALOG|BUTTON|A|FORM|INPUT|SELECT|TEXTAREA)$/;

  function isDark(el) {
    var m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
    if (!m || (m.length > 3 && +m[3] < 0.5)) return false;
    return 0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2] < 140;
  }

  // Knick-knacks spread down a section, each inside one of its empty lanes.
  function decorate(surface, lanes, h, small) {
    var box = surface.querySelector(':scope > .xm-knacks');
    if (!box) {
      box = document.createElement('div');
      box.className = 'xm-knacks';
      box.setAttribute('aria-hidden', 'true');
      surface.insertBefore(box, surface.querySelector(':scope > .xm-flakes').nextSibling);
    }
    box.innerHTML = '';
    var size = small ? 24 : 46;
    var wide = lanes.filter(function (l) { return l[1] - l[0] >= size + 6; });
    if (!wide.length) return;
    var want = Math.max(1, Math.min(small ? 5 : 14, Math.round(h / (small ? 220 : 150))));
    for (var i = 0; i < want; i++) {
      var lane = wide[i % wide.length];
      var s = size * (0.75 + Math.random() * 0.3);
      var x = lane[0] + 3 + Math.random() * Math.max(0, lane[1] - lane[0] - s - 6);
      var y = (i + 0.15 + Math.random() * 0.5) * (h - s) / want;
      box.insertAdjacentHTML('beforeend', svg('0 0 48 48', 'xm-knack', knacks[nextKnack++ % knacks.length]));
      var k = box.lastChild;
      k.style.cssText = 'left:' + x.toFixed(0) + 'px;top:' + y.toFixed(0) + 'px;width:' + s.toFixed(0) + 'px;height:' + s.toFixed(0) +
        'px;animation-delay:-' + (Math.random() * 3).toFixed(2) + 's';
    }
  }
  var nextKnack = 0;

  function isOpaque(el) {
    var cs = getComputedStyle(el);
    if (cs.backgroundImage && cs.backgroundImage !== 'none') return true;
    var m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/);
    if (!m) return false;
    var parts = m[1].split(',');
    return parts.length < 4 || parseFloat(parts[3]) > 0.5;
  }
  function isBlock(el) {
    if (SKIP_TAGS.test(el.tagName) || el.classList.contains('xm-flakes')) return false;
    var cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    if (cs.position === 'fixed' || cs.position === 'sticky' || cs.position === 'absolute') return false;
    return el.offsetHeight >= 160 && el.offsetWidth >= 200;
  }
  // A section that holds a fixed overlay (modal, drawer, scrim) is left alone,
  // because isolating it would trap that overlay under the sections after it.
  // Selectors come from the page's own stylesheets, including phone-only rules.
  var fixedSelectors = null;
  function collectFixedSelectors() {
    var out = [];
    function walk(rules) {
      for (var i = 0; i < rules.length; i++) {
        var r = rules[i];
        if (r.selectorText && r.style && r.style.position === 'fixed') out.push(r.selectorText);
        if (r.cssRules && r.cssRules.length) walk(r.cssRules);
      }
    }
    Array.prototype.forEach.call(document.styleSheets, function (sheet) {
      try { walk(sheet.cssRules); } catch (e) {}
    });
    return out;
  }
  function holdsOverlay(el) {
    if (el.querySelector('dialog,[role="dialog"],[aria-modal="true"],[style*="fixed"]')) return true;
    if (!fixedSelectors) fixedSelectors = collectFixedSelectors();
    for (var i = 0; i < fixedSelectors.length; i++) {
      try { if (el.querySelector(fixedSelectors[i])) return true; } catch (e) {}
    }
    return false;
  }
  function collectSurfaces(parent, depth, out) {
    Array.prototype.forEach.call(parent.children, function (el) {
      if (!isBlock(el)) return;
      if (isOpaque(el)) { out.push(el); return; }
      var hasOpaqueChild = depth < 2 && Array.prototype.some.call(el.children, function (c) { return isBlock(c) && isOpaque(c); });
      if (hasOpaqueChild) collectSurfaces(el, depth + 1, out);
      else out.push(el);
    });
    return out;
  }

  // Horizontal stretches of the section that no text, photo or control crosses
  // anywhere from top to bottom. Flakes only fall inside these, so they never
  // pass behind content, only through empty background.
  var MEDIA = { img: 1, picture: 1, video: 1, iframe: 1, canvas: 1, svg: 1, input: 1, select: 1, textarea: 1, button: 1 };
  function freeLanes(surface, small) {
    var sr = surface.getBoundingClientRect();
    var pad = small ? 4 : 8;
    var blocked = [];
    var all = surface.getElementsByTagName('*');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      var cls = el.getAttribute('class') || '';
      if (cls.indexOf('xm-fla') !== -1 || el.closest('.xm-knacks')) continue;
      var take = false;
      if (MEDIA[el.localName]) {
        var cs = getComputedStyle(el);
        take = cs.visibility !== 'hidden' && parseFloat(cs.opacity) >= 0.3;
      } else {
        for (var n = el.firstChild; n; n = n.nextSibling) {
          if (n.nodeType === 3 && /\S/.test(n.nodeValue)) { take = true; break; }
        }
      }
      if (!take) continue;
      var r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom < sr.top || r.top > sr.bottom) continue;
      blocked.push([r.left - sr.left - pad, r.right - sr.left + pad]);
    }
    blocked.sort(function (x, y) { return x[0] - y[0]; });
    var free = [], edge = 0;
    blocked.forEach(function (bl) {
      if (bl[0] > edge) free.push([edge, Math.min(bl[0], sr.width)]);
      edge = Math.max(edge, bl[1]);
    });
    if (edge < sr.width) free.push([edge, sr.width]);
    return free.filter(function (f) { return f[1] - f[0] >= 14; });
  }
  function makeFlake(i, small) {
    var flake = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    flake.setAttribute('viewBox', '0 0 24 24');
    flake.setAttribute('class', 'xm-flake');
    flake.setAttribute('data-speed', (22 + Math.random() * 24).toFixed(1));
    flake.setAttribute('data-size', ((small ? 6 : 7) + Math.random() * (small ? 5 : 7)).toFixed(1));
    flake.style.opacity = (0.35 + Math.random() * 0.3).toFixed(2);
    flake.innerHTML = '<path d="' + flakePath + '" fill="none" stroke="' + colors[i % colors.length] + '" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>';
    return flake;
  }
  // Sizes the flake count, lanes and fall distance to the section; runs again when it resizes.
  function fillLayer(layer, small) {
    var surface = layer.parentNode;
    var h = surface.offsetHeight, w = surface.offsetWidth;
    var fall = h + 40;
    var lastFall = parseFloat(layer.getAttribute('data-fall')) || 0;
    var lastW = parseFloat(layer.getAttribute('data-w')) || 0;
    if (lastFall && Math.abs(fall - lastFall) / lastFall < 0.1 && Math.abs(w - lastW) < 2) return;
    layer.setAttribute('data-fall', fall);
    layer.setAttribute('data-w', w);
    layer.style.setProperty('--xm-fall', fall + 'px');
    var lanes = freeLanes(surface, small);
    // Snow covers the whole background, behind the content; only the
    // decorations below keep to the empty lanes.
    var want = Math.max(4, Math.min(small ? 22 : 60, Math.round(h * w / (small ? 20000 : 26000))));
    decorate(surface, lanes, h, small);
    layer.style.display = want ? '' : 'none';
    while (layer.children.length < want) layer.appendChild(makeFlake(layer.children.length, small));
    while (layer.children.length > want) layer.removeChild(layer.lastChild);
    Array.prototype.forEach.call(layer.children, function (flake) {
      // Spread evenly across the width, with a little scatter.
      var i = Array.prototype.indexOf.call(layer.children, flake);
      flake.style.width = flake.style.height = flake.getAttribute('data-size') + 'px';
      flake.style.left = (((i * 0.618034) % 1) * (w - 24)).toFixed(1) + 'px';
      var duration = fall / parseFloat(flake.getAttribute('data-speed'));
      flake.style.animationDuration = duration.toFixed(1) + 's';
      if (!flake.style.animationDelay) flake.style.animationDelay = (-Math.random() * duration).toFixed(1) + 's';
    });
  }
  function addSnow(surface, small) {
    if (holdsOverlay(surface)) return null;
    if (getComputedStyle(surface).position === 'static') surface.classList.add('xm-surface-pos');
    surface.classList.add('xm-surface');
    var layer = document.createElement('div');
    layer.className = 'xm-flakes';
    layer.setAttribute('aria-hidden', 'true');
    if (isDark(surface)) layer.classList.add('xm-on-dark');
    surface.insertBefore(layer, surface.firstChild);
    fillLayer(layer, small);
    return layer;
  }

  // The account and buying pages stay plain below the header. Their sign-up and
  // payment steps open after the page loads, and a section given its own snow
  // layer would trap them underneath the sections that follow it.
  var PLAIN = /^\/(account|store\/(cart|checkout|order))(\/|$)/.test(location.pathname);
  function startSnow() {
    if (PLAIN) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var small = window.innerWidth < 640;
    var layers = [];
    collectSurfaces(document.body, 0, []).forEach(function (surface) {
      var layer = addSnow(surface, small);
      if (layer) layers.push(layer);
    });
    if ('ResizeObserver' in window) {
      var ro = new ResizeObserver(function (entries) {
        entries.forEach(function (e) {
          var layer = e.target.querySelector(':scope > .xm-flakes');
          if (layer) fillLayer(layer, small);
        });
      });
      layers.forEach(function (layer) { ro.observe(layer.parentNode); });
    }
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { e.target.classList.toggle('xm-paused', !e.isIntersecting); });
      }, { rootMargin: '200px 0px' });
      layers.forEach(function (layer) { io.observe(layer); });
    }
  }
  if (document.readyState === 'complete') setTimeout(startSnow, 0);
  else window.addEventListener('load', function () { setTimeout(startSnow, 0); });

  // Those pages also get no holiday card, and no floating "Merry Christmas"
  // chat button over their steps and totals.
  if (PLAIN) {
    style.textContent += '.evb-asst-root{display:none !important}';
    return;
  }

  var section = document.createElement('section');
  section.className = 'xm-section';
  var n = 0;
  var title = ['Merry', 'Christmas'].map(function (word) {
    return '<span class="xm-word" aria-hidden="true">' + word.split('').map(function (c) {
      return '<span class="xm-ch" style="animation-delay:' + (n++ * 0.09).toFixed(2) + 's">' + c + '</span>';
    }).join('') + '</span>';
  }).join(' ');
  section.innerHTML = sleigh +
    '<div class="xm-card">' +
      '<div class="xm-art">' + scene + '</div>' +
      '<div>' +
        '<p class="xm-eyebrow">Happy holidays from Avenue A</p>' +
        '<h2 aria-label="Merry Christmas">' + title + '</h2>' +
        '<p>Need extra cash for the holidays? Bring in your gold, diamonds, watches or sneakers and walk out paid today.</p>' +
        '<div class="xm-btns">' +
          '<a class="xm-btn primary" href="sms:+19176088939">Text photos for a quote</a>' +
          '<a class="xm-btn ghost" href="tel:+19176088939">Call now</a>' +
        '</div>' +
      '</div>' +
    '</div>';
  var footer = document.querySelector('footer');
  if (footer) footer.parentNode.insertBefore(section, footer);
  else document.body.appendChild(section);
})();
