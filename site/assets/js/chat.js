/* CadreBench chat assistant (index.html loads this; replies come from /api/chat, netlify/functions/chat/chat.mjs).
   - Opens by itself once per visit, silently, after the page has been on screen for 5 seconds (time in a background
     tab doesn't count, and it stays shut while the visitor is filling in a form or has the booking or talent pool
     window open): the chat panel on a computer, a greeting bubble on a phone (an open chat covers the whole screen
     there).
   - Replies stream in from /api/chat, which only knows what the site says. When the visitor wants the team to get in
     touch, a short contact form opens inside the chat; sending it posts their details and the conversation to the
     Netlify form "chat-lead" (declared in index.html), which emails the team. With a booking link in data-booking on
     <body>, the Calendly calendar can open inside the chat too.
   - The conversation lives in sessionStorage: it lasts while the tab is open. No cookies, and nothing is kept on the
     server unless the visitor sends the contact form.
   - Everything is drawn inside a shadow root, so the site's styles and the chat's never touch each other.
   - Crawlers and headless browsers don't get the chat; add ?chat=test to an address to see it in a headless browser. */
(function () {
  if (window.__cbChat) return;
  window.__cbChat = true;
  var forced = /[?&]chat=test\b/.test(location.search);
  if (!forced && /bot|crawl|spider|slurp|headless|lighthouse|preview/i.test(navigator.userAgent)) return;

  var BOOKING = document.body.getAttribute('data-booking') || '';   // the same link the site's "Book a call" uses
  var GREETING = "Hi, I'm CadreBench's AI assistant. Ask me how fractional technology and security leadership could work for your business.";   // as in prompt.mjs
  var BUBBLE = "Hi, I'm CadreBench's AI assistant. Any questions about fractional leadership?";
  var QUICK = ['What does CadreBench do?', 'How does an engagement work?', "I'm a leader. How do I join?", BOOKING ? 'Book a call' : 'Talk to the team'];
  var CALENDAR_LINE = 'Pick a time that suits you.';
  var BOOKED = "You're booked in. Calendly will email you the details. Anything else I can help with?";
  var CONTACT_LINE = 'Leave your details and the team will get back to you by email.';
  var FAILED = "Sorry, I can't answer right now. You can leave your details for the team, or email info@cadrebench.com.";
  var KEY = 'cadrebench_chat';
  var AUTO_OPEN_MS = 5000;   // how long the page must be on screen before the chat opens by itself
  // Netlify only takes form posts on the live site and its Netlify addresses; anywhere else the form says so
  var LIVE = /(^|\.)cadrebench\.com$|\.netlify\.app$/.test(location.hostname);
  var phone = window.matchMedia('(max-width: 640px)');

  /* ---- state, kept for the visit ---- */
  var st = null;
  try { st = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) {}
  if (!st || !Array.isArray(st.msgs)) st = { msgs: [], auto: false, open: false };
  function save() {
    st.msgs = st.msgs.slice(-80);
    try { sessionStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {}
  }

  /* ---- drawing ---- */
  var ICON = {
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12z"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>'
  };
  var MARK = '<img src="/assets/img/mark.png" alt="" width="86" height="72">';

  var FONT = "'Schibsted Grotesk',system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
  var EASE = 'cubic-bezier(.22,.7,.2,1)';
  var INK = '#14161A', MUTED = '#625D59', ORANGE = '#FF6B45', BLUSH = '#FFF5EE', LINE = 'rgba(20,22,26,.1)';
  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box}',
    '.w{font:400 15px/1.5 ' + FONT + ';color:' + INK + ';-webkit-font-smoothing:antialiased;-webkit-tap-highlight-color:transparent;--lh:54px}',   /* --lh: height of the corner button */
    'button,input,textarea{font:inherit;color:inherit}',
    ':focus-visible{outline:3px solid rgba(255,107,69,.55);outline-offset:2px}',

    /* the corner button: a white capsule with the CadreBench mark */
    '.launch{position:fixed;right:20px;bottom:20px;z-index:2147483000;height:var(--lh);display:flex;align-items:center;gap:10px;padding:0 20px 0 8px;border-radius:999px;cursor:pointer;',
    '  background:#fff;border:1px solid ' + LINE + ';box-shadow:0 18px 40px -14px rgba(140,45,10,.45),0 4px 14px rgba(20,22,26,.1);transition:transform .25s ' + EASE + '}',
    '.launch:hover{transform:translateY(-2px)}',
    '.ball{flex:none;width:38px;height:38px;border-radius:50%;background:' + BLUSH + ';display:grid;place-items:center}',
    '.ball img{width:22px;height:auto;display:block}.ball svg{display:none;width:22px;height:22px;color:' + INK + '}',
    '.open .ball img{display:none}.open .ball svg{display:block}',
    '.lbl{font:600 15px/1 ' + FONT + ';white-space:nowrap}',
    '.l-close,.open .l-ask{display:none}.open .l-close{display:inline}',

    /* the chat */
    '.panel{position:fixed;right:20px;bottom:calc(34px + var(--lh));z-index:2147483000;width:380px;max-height:min(600px,calc(100vh - var(--lh) - 66px));display:flex;flex-direction:column;',
    '  background:#fff;border:1px solid rgba(20,22,26,.08);border-radius:22px;overflow:hidden;box-shadow:0 50px 90px -45px rgba(140,45,10,.5),0 14px 34px -20px rgba(20,22,26,.25);',
    '  opacity:0;visibility:hidden;transform:translateY(12px);transition:opacity .22s ease,transform .3s ' + EASE + ',visibility 0s linear .3s,width .25s ease,height .25s ease}',
    '.open .panel{opacity:1;visibility:visible;transform:none;transition:opacity .22s ease,transform .3s ' + EASE + ',width .25s ease,height .25s ease}',
    '.panel.wide{width:440px;height:min(760px,calc(100vh - var(--lh) - 110px));max-height:none}',
    '.panel.tall{max-height:min(760px,calc(100vh - var(--lh) - 110px))}',   /* room for the contact form, clear of the 64px menu bar */
    '.hd{display:flex;align-items:center;gap:11px;padding:14px 12px 13px 16px;border-bottom:1px solid ' + LINE + '}',
    '.av{flex:none;width:36px;height:36px;border-radius:50%;background:' + BLUSH + ';display:grid;place-items:center}.av img{width:21px;height:auto;display:block}',
    '.who{flex:1;min-width:0}.who b{display:block;font:700 15.5px/1.2 ' + FONT + '}.who span{display:block;font-size:12.5px;line-height:1.3;color:' + MUTED + '}',
    '.x{flex:none;width:36px;height:36px;border-radius:50%;border:0;background:transparent;display:grid;place-items:center;cursor:pointer;transition:background .15s}',
    '.x:hover{background:' + BLUSH + '}.x svg{width:20px;height:20px}',
    /* messages */
    '.log{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:16px 14px 10px;display:flex;flex-direction:column;gap:10px}',
    '.log>*{flex:none}',   /* the chat scrolls; its messages, the form and the calendar keep their full height */
    '.m{max-width:86%;padding:10px 13px;border-radius:16px;font-size:14.5px;line-height:1.5;overflow-wrap:anywhere}',
    '.m.a{align-self:flex-start;background:' + BLUSH + ';border:1px solid rgba(255,107,69,.12);border-bottom-left-radius:5px}',
    '.m.u{align-self:flex-end;background:' + INK + ';color:#fff;border-bottom-right-radius:5px;white-space:pre-wrap}',
    '.m p{margin:0}.m p+p,.m p+ul,.m ul+p{margin-top:.55em}.m ul{margin:0;padding-left:1.15em}.m li+li{margin-top:.2em}',
    '.m a{color:#B93D1A;font-weight:500;text-decoration:underline;text-decoration-color:rgba(185,61,26,.4);text-underline-offset:2px}.m a:hover{text-decoration-color:#B93D1A}',
    '.m strong{font-weight:600}',
    '.dots{display:inline-flex;gap:4px;align-items:center;height:21px}.dots i{width:6px;height:6px;border-radius:50%;background:' + MUTED + ';animation:b 1.2s infinite ease-in-out}',
    '.dots i:nth-child(2){animation-delay:.15s}.dots i:nth-child(3){animation-delay:.3s}',
    '@keyframes b{0%,60%,100%{transform:none;opacity:.45}30%{transform:translateY(-3px);opacity:1}}',
    /* suggested questions */
    '.quick{display:flex;flex-direction:column;align-items:flex-start;gap:7px;margin-top:2px}',
    '.q{border:1px solid rgba(20,22,26,.14);background:#fff;border-radius:999px;padding:8px 15px;font:500 14px/1.3 ' + FONT + ';cursor:pointer;text-align:left;transition:border-color .15s,background .15s}',
    '.q:hover{border-color:' + ORANGE + ';background:' + BLUSH + '}',
    /* the contact form */
    '.lead{align-self:stretch;border:1px solid ' + LINE + ';border-radius:16px;padding:14px;display:grid;gap:10px;background:#fff}',
    '.lead label{display:grid;gap:4px;font-size:13px;font-weight:500;color:' + MUTED + '}',
    '.lead input,.lead textarea{width:100%;border:1px solid rgba(20,22,26,.16);border-radius:10px;padding:9px 11px;font-size:15px;background:#fff;outline:none;transition:border-color .15s,box-shadow .15s}',
    '.lead textarea{resize:vertical;min-height:70px;max-height:180px}',
    '.lead input:focus,.lead textarea:focus{border-color:' + ORANGE + ';box-shadow:0 0 0 3px rgba(255,107,69,.18)}',
    '.lead .go{height:44px;border:0;border-radius:999px;background:' + INK + ';color:#fff;font-weight:600;cursor:pointer}',
    '.lead .go:disabled{opacity:.55;cursor:default}',
    '.lead .note,.lead .err{margin:0;font-size:12px;line-height:1.4;color:' + MUTED + '}.lead .err{color:#B93D1A}',
    '.lead .hp{position:absolute;left:-9999px}',
    /* the booking calendar */
    '.cal{align-self:stretch;border:1px solid ' + LINE + ';border-radius:16px;overflow:hidden;background:#fff;position:relative;min-height:120px}',
    '.cal iframe{display:block;width:100%;height:660px;border:0}',
    '.cal .ld{position:absolute;inset:0;display:grid;place-items:center;font-size:13.5px;color:' + MUTED + ';pointer-events:none}',
    '.cal.ready .ld{display:none}',
    /* writing a message */
    '.compose{display:flex;align-items:flex-end;gap:8px;padding:10px 12px 6px;border-top:1px solid ' + LINE + '}',
    '.compose textarea{flex:1;resize:none;border:1px solid rgba(20,22,26,.16);border-radius:14px;padding:10px 13px;font:400 15px/1.4 ' + FONT + ';background:#fff;',
    '  min-height:42px;max-height:120px;outline:none;transition:border-color .15s,box-shadow .15s}',
    '.compose textarea::placeholder{color:#8A8580}',
    '.compose textarea:focus{border-color:' + ORANGE + ';box-shadow:0 0 0 3px rgba(255,107,69,.18)}',
    '.send{flex:none;width:42px;height:42px;border-radius:50%;border:0;background:' + INK + ';color:#fff;display:grid;place-items:center;cursor:pointer;transition:background .15s}',
    '.send:hover{background:#2A2D33}.send:disabled{background:rgba(20,22,26,.3);cursor:default}.send svg{width:20px;height:20px}',
    '.fine{margin:0;padding:3px 14px 10px;font-size:11.5px;line-height:1.4;color:' + MUTED + ';text-align:center}',
    /* the greeting bubble on phones */
    '.bubble{position:fixed;right:16px;bottom:calc(26px + var(--lh));z-index:2147483000;max-width:min(290px,calc(100vw - 32px));padding:12px 40px 12px 14px;',
    '  background:#fff;border:1px solid ' + LINE + ';border-radius:18px 18px 5px 18px;box-shadow:0 16px 40px -10px rgba(140,45,10,.35),0 2px 8px rgba(20,22,26,.08);',
    '  font-size:14.5px;line-height:1.45;cursor:pointer;display:none}',
    '.bubble.show{display:block;animation:pop .32s ' + EASE + '}',
    '.bubble .x{position:absolute;top:5px;right:5px;width:30px;height:30px}.bubble .x svg{width:16px;height:16px}',
    '@keyframes pop{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
    '@media (max-width:640px){',
    '  .w{--lh:50px}',
    '  .launch{right:16px;bottom:16px;padding-right:17px}.ball{width:36px;height:36px}',
    '  .open .launch{display:none}',
    '  .panel,.panel.wide{inset:0;width:100%;height:100%;height:100dvh;max-height:none;border-radius:0;border:0;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}',
    '  .m{font-size:15px}',
    '  .compose textarea,.lead input,.lead textarea{font-size:16px}',   /* 16px stops iPhones zooming in on the box */
    '}',
    '@media (prefers-reduced-motion:reduce){*,.panel,.open .panel{transition:none!important;animation:none!important}}'
  ].join('\n');

  var host = document.createElement('div');
  host.id = 'cadrebench-chat';
  host.setAttribute('data-nosnippet', '');
  var root = host.attachShadow({ mode: 'open' });
  root.innerHTML = '<style>' + CSS + '</style>' +
    '<div class="w">' +
    '<div class="bubble" role="button" tabindex="0" aria-label="Open the chat"><span class="bt"></span>' +
    '<button class="x bx" type="button" aria-label="Dismiss">' + ICON.close + '</button></div>' +
    '<section class="panel" role="dialog" aria-label="Chat with CadreBench">' +
    '<div class="hd"><span class="av">' + MARK + '</span><div class="who"><b>CadreBench</b><span>AI assistant</span></div>' +
    '<button class="x close" type="button" aria-label="Close the chat">' + ICON.close + '</button></div>' +
    '<div class="log" aria-live="polite"></div>' +
    '<form class="compose"><textarea rows="1" maxlength="1200" placeholder="Ask a question" aria-label="Your message" enterkeyhint="send"></textarea>' +
    '<button class="send" type="submit" aria-label="Send">' + ICON.send + '</button></form>' +
    '<p class="fine">AI assistant. Answers are based on cadrebench.com.</p>' +
    '</section>' +
    '<button class="launch" type="button" aria-label="Chat with CadreBench" aria-expanded="false">' +
    '<span class="ball">' + MARK + ICON.down + '</span><span class="lbl"><span class="l-ask">Ask CadreBench</span><span class="l-close">Close</span></span></button>' +
    '</div>';
  var $ = function (s) { return root.querySelector(s); };
  var w = $('.w'), panel = $('.panel'), log = $('.log'), compose = $('.compose'), input = $('.compose textarea'), sendBtn = $('.send');
  var launch = $('.launch'), bubble = $('.bubble');
  $('.bt').textContent = BUBBLE;

  /* ---- message text: paragraphs, "- " lists, **bold**, and links to cadrebench.com, Calendly and our email only ---- */
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function link(url, label) {
    if (!/^https:\/\/(www\.)?(cadrebench\.com|calendly\.com)(\/|#|$)/.test(url)) return esc(label === url ? url : label + ' (' + url + ')');
    var own = /^https:\/\/(www\.)?cadrebench\.com/.test(url);
    var href = own ? (url.replace(/^https:\/\/(www\.)?cadrebench\.com/, '') || '/') : url;   // stays on this site, test addresses included
    if (own && href.charAt(0) === '#') href = '/' + href;
    return '<a href="' + esc(href) + '"' + (own ? ' data-own' : ' target="_blank" rel="noopener"') + '>' + esc(label) + '</a>';
  }
  function inline(s) {
    var re = /\[([^\]\n]{1,100})\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"])|([A-Za-z0-9._%+-]+@cadrebench\.com)|\*\*([^*\n]{1,160})\*\*/g;
    var out = '', last = 0, m;
    while ((m = re.exec(s))) {
      out += esc(s.slice(last, m.index));
      last = re.lastIndex;
      if (m[1]) out += link(m[2], m[1]);
      else if (m[3]) out += link(m[3], m[3].replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''));
      else if (m[4]) out += '<a href="mailto:' + esc(m[4]) + '">' + esc(m[4]) + '</a>';
      else out += '<strong>' + esc(m[5]) + '</strong>';
    }
    return out + esc(s.slice(last));
  }
  function format(t) {
    // the assistant is told not to use dashes as punctuation; any that slip through become commas (ranges stay)
    t = String(t || '').replace(/\r/g, '').replace(/\s+[—–]\s+/g, ', ').replace(/—/g, ', ');
    var html = '';
    t.split(/\n{2,}/).forEach(function (block) {
      var para = [], list = [];
      function p() { if (para.length) { html += '<p>' + para.map(inline).join('<br>') + '</p>'; para = []; } }
      function l() { if (list.length) { html += '<ul>' + list.map(function (x) { return '<li>' + inline(x) + '</li>'; }).join('') + '</ul>'; list = []; } }
      block.split('\n').forEach(function (line) {
        var m = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
        if (m) { p(); list.push(m[1]); }
        else if (line.trim()) { l(); para.push(line.trim()); }
      });
      p(); l();
    });
    return html;
  }

  function scrollDown() { log.scrollTop = log.scrollHeight; }
  function bubbleEl(who, html) {
    var el = document.createElement('div');
    el.className = 'm ' + who;
    if (html != null) el.innerHTML = html;
    log.appendChild(el);
    return el;
  }
  function addUser(t) { var el = bubbleEl('u'); el.textContent = t; return el; }
  function addBot(t) { return bubbleEl('a', format(t)); }
  function typing() { return bubbleEl('a', '<span class="dots" aria-label="Writing"><i></i><i></i><i></i></span>'); }
  // keep a newly shown form or calendar's opening line at the top of the chat (scrolling the chat itself, not the page)
  function alignTo(el) { log.scrollTop += el.getBoundingClientRect().top - log.getBoundingClientRect().top - 8; }

  /* ---- the contact form inside the chat ---- */
  function transcript() {
    return st.msgs.filter(function (m) { return m.t; }).map(function (m) {
      return (m.r === 'u' ? 'Visitor: ' : 'Assistant: ') + m.t.replace(/\*\*/g, '');
    }).join('\n\n').slice(-8000);
  }
  function contactForm(pre, live) {
    var line = addBot(CONTACT_LINE);
    if (!live) return;   // an earlier form in the conversation: just the line
    var old = log.querySelector('.lead');
    if (old) old.remove();
    var f = document.createElement('form');
    f.className = 'lead';
    f.noValidate = true;
    f.innerHTML =
      '<label>Name<input name="name" autocomplete="name" required maxlength="120"></label>' +
      '<label>Email<input name="email" type="email" autocomplete="email" required maxlength="200"></label>' +
      '<label>Company (optional)<input name="company" autocomplete="organization" maxlength="160"></label>' +
      '<label>Anything the team should know? (optional)<textarea name="message" maxlength="2000"></textarea></label>' +
      '<p class="hp"><label>Leave this empty<input name="company-website" tabindex="-1" autocomplete="off"></label></p>' +
      '<button class="go" type="submit">Send to the team</button>' +
      '<p class="note">This conversation is sent along with your details.</p>' +
      '<p class="err" hidden>That didn\'t go through. Please try again, or email info@cadrebench.com.</p>';
    if (pre && pre.name) f.elements.name.value = pre.name;
    if (pre && pre.email) f.elements.email.value = pre.email;
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = f.elements.name.value.trim(), mail = f.elements.email.value.trim();
      if (!name) { f.elements.name.focus(); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { f.elements.email.focus(); return; }
      var go = f.querySelector('.go'), err = f.querySelector('.err');
      var done = function (preview) {
        f.remove();
        var thanks = 'Thanks, ' + name.split(' ')[0] + '. The team has your details and will get back to you at ' + mail + '.';
        if (preview) thanks += '\n\n(Preview only: nothing was sent from this copy of the site.)';
        st.msgs.push({ r: 'a', t: thanks, s: 1 });
        save();
        addBot(thanks);
        scrollDown();
      };
      if (!LIVE) return done(true);
      go.disabled = true; go.textContent = 'Sending...'; err.hidden = true;
      var body = new URLSearchParams({
        'form-name': 'chat-lead', name: name, email: mail,
        company: f.elements.company.value.trim(), message: f.elements.message.value.trim(),
        'company-website': f.elements['company-website'].value,
        page: location.pathname + location.hash, transcript: transcript()
      });
      fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() })
        .then(function (r) { if (!r.ok) throw new Error(r.status); done(false); })
        .catch(function () { go.disabled = false; go.textContent = 'Send to the team'; err.hidden = false; });
    });
    log.appendChild(f);
    panel.classList.add('tall');
    setTimeout(function () { alignTo(line); }, 280);   // after the panel has grown
  }

  /* ---- the booking calendar inside the chat (only with a booking link) ---- */
  var frame = null;
  function calendar(pre, live) {
    var line = addBot(CALENDAR_LINE);
    if (!live || !BOOKING) return;   // an earlier calendar in the conversation: just the line
    if (frame && frame.parentNode) frame.parentNode.parentNode.removeChild(frame.parentNode);
    var q = ['embed_domain=' + encodeURIComponent(location.hostname), 'embed_type=Inline', 'hide_gdpr_banner=1',
      'primary_color=ff6b45', 'text_color=14161a', 'utm_source=cadrebench.com', 'utm_medium=chat'];
    if (pre && pre.name) q.push('name=' + encodeURIComponent(pre.name));
    if (pre && pre.email) q.push('email=' + encodeURIComponent(pre.email));
    var box = document.createElement('div');
    box.className = 'cal';
    box.innerHTML = '<div class="ld">Loading the calendar...</div>';
    frame = document.createElement('iframe');
    frame.title = 'Book a call with CadreBench';
    frame.src = BOOKING + (BOOKING.indexOf('?') > -1 ? '&' : '?') + q.join('&');
    frame.addEventListener('load', function () { box.classList.add('ready'); alignTo(line); });
    box.appendChild(frame);
    log.appendChild(box);
    panel.classList.add('wide');
    setTimeout(function () { alignTo(line); }, 280);   // after the panel has grown
  }

  function quickReplies() {
    var box = document.createElement('div');
    box.className = 'quick';
    QUICK.forEach(function (label, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'q'; b.textContent = label;
      b.addEventListener('click', function () {
        touched = true;
        if (i === QUICK.length - 1) reachTeam(label); else ask(label);
      });
      box.appendChild(b);
    });
    log.appendChild(box);
  }

  function render() {
    log.innerHTML = '';
    frame = null;
    addBot(GREETING);
    var lastCal = -1, lastForm = -1, booked = false, sent = false;
    st.msgs.forEach(function (m, i) {
      if (m.b) lastCal = i; if (m.c) lastForm = i;
      if (m.k) booked = true; if (m.s) sent = true;
    });
    st.msgs.forEach(function (m, i) {
      if (m.r === 'u') addUser(m.t);
      else {
        if (m.t) addBot(m.t);
        if (m.b) calendar(m.pre, i === lastCal && !booked);
        if (m.c) contactForm(m.pre, i === lastForm && !sent);
      }
    });
    if (!st.msgs.some(function (m) { return m.r === 'u'; })) quickReplies();
    scrollDown();
  }

  /* ---- talking to /api/chat ---- */
  var busy = false;
  function setBusy(on) { busy = on; sendBtn.disabled = on; }
  function dropQuick() { var q = log.querySelector('.quick'); if (q) q.remove(); }

  function ask(text) {
    text = String(text || '').trim().slice(0, 1200);
    if (!text || busy) return;
    dropQuick();
    st.msgs.push({ r: 'u', t: text, p: location.pathname });
    save();
    addUser(text);
    setBusy(true);
    var el = typing(), reply = '', show = null, failed = false;
    scrollDown();
    fetch('/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: st.msgs, cal: BOOKING ? 1 : 0 })
    }).then(function (r) {
      if (!r.ok || !r.body) throw new Error('HTTP ' + r.status);
      var reader = r.body.getReader(), dec = new TextDecoder(), buf = '';
      function line(s) {
        if (!s.trim()) return;
        var e; try { e = JSON.parse(s); } catch (x) { return; }
        if (e.t === 'd') { reply += e.v; el.innerHTML = format(reply); scrollDown(); }
        else if (e.t === 'contact' || e.t === 'book') show = { kind: e.t, pre: { name: e.name || '', email: e.email || '' } };
        else if (e.t === 'error') failed = true;
      }
      function pump() {
        return reader.read().then(function (x) {
          if (x.done) { buf += dec.decode(); line(buf); return; }
          buf += dec.decode(x.value, { stream: true });
          var parts = buf.split('\n'); buf = parts.pop();
          parts.forEach(line);
          return pump();
        });
      }
      return pump();
    }).then(function () {
      if (failed || (!reply && !show)) throw new Error('no reply');
      if (!reply) el.remove();
      if (show && show.kind === 'book' && !BOOKING) show.kind = 'contact';
      var m = { r: 'a', t: reply };
      if (show) { m[show.kind === 'book' ? 'b' : 'c'] = 1; m.pre = show.pre; }
      st.msgs.push(m);
      save();
      if (show) (show.kind === 'book' ? calendar : contactForm)(show.pre, true);
    }).catch(function () {
      el.innerHTML = format(reply ? reply + '\n\n' + FAILED : FAILED);
      var b = document.createElement('div');
      b.className = 'quick';
      b.innerHTML = '<button type="button" class="q">Talk to the team</button>';
      b.firstChild.addEventListener('click', function () { b.remove(); reachTeam('Talk to the team', true); });
      log.appendChild(b);
    }).then(function () { setBusy(false); if (!show) scrollDown(); });
  }

  // the last suggestion: straight to the calendar or the contact form, no question to the assistant
  function reachTeam(label, formOnly) {
    dropQuick();
    var cal = BOOKING && !formOnly;
    st.msgs.push({ r: 'u', t: label, p: location.pathname });
    var m = { r: 'a', t: '' };
    m[cal ? 'b' : 'c'] = 1;
    st.msgs.push(m);
    save();
    addUser(label);
    (cal ? calendar : contactForm)(null, true);
  }

  function booked() {
    if (!frame || frame.getAttribute('data-booked')) return;   // once per calendar
    frame.setAttribute('data-booked', '1');
    st.msgs.push({ r: 'a', t: BOOKED, k: 1 });
    save();
    addBot(BOOKED);
    scrollDown();
  }
  window.addEventListener('message', function (e) {
    if (e.origin !== 'https://calendly.com' || !e.data || typeof e.data.event !== 'string' || !frame) return;
    if (e.data.event === 'calendly.page_height') {
      var h = parseInt(e.data.payload && e.data.payload.height, 10);
      if (h) frame.style.height = Math.min(Math.max(h, 480), 1100) + 'px';
    } else if (e.data.event === 'calendly.event_scheduled') booked();
  });

  /* ---- opening and closing ---- */
  var touched = false;   // the visitor has done something with the chat, so it never opens by itself after that
  function lockPage(on) { document.body.style.overflow = on ? 'hidden' : ''; }
  function open(focus) {
    st.open = true; save();
    w.classList.add('open');
    bubble.classList.remove('show');
    launch.setAttribute('aria-expanded', 'true');
    launch.setAttribute('aria-label', 'Close the chat');
    if (phone.matches) { lockPage(true); panel.setAttribute('aria-modal', 'true'); }
    scrollDown();
    if (focus && !phone.matches) setTimeout(function () { input.focus({ preventScroll: true }); }, 60);   // on a phone the keyboard would cover the greeting
  }
  function close() {
    st.open = false; save();
    var inside = root.activeElement;
    w.classList.remove('open');
    launch.setAttribute('aria-expanded', 'false');
    launch.setAttribute('aria-label', 'Chat with CadreBench');
    panel.removeAttribute('aria-modal');
    lockPage(false);
    if (inside) launch.focus({ preventScroll: true });
  }

  launch.addEventListener('click', function () {
    touched = true;
    if (w.classList.contains('open')) close(); else open(true);
  });
  $('.close').addEventListener('click', function () { touched = true; close(); });
  bubble.addEventListener('click', function (e) {
    touched = true;
    if (e.target.closest('.bx')) { bubble.classList.remove('show'); return; }
    open(true);
  });
  bubble.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bubble.click(); } });
  root.addEventListener('keydown', function (e) { if (e.key === 'Escape' && w.classList.contains('open')) close(); });
  panel.addEventListener('pointerdown', function () { touched = true; });
  // links to a part of this page: close the chat so it's in view; the talent pool and booking links open their windows
  log.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-own]');
    if (!a) return;
    var hash = (a.getAttribute('href').match(/#[\w-]+$/) || [''])[0];
    if (location.pathname !== '/' && a.getAttribute('href').charAt(1) !== '#') return;   // another page: let it load
    var trigger = hash === '#join' ? document.querySelector('[data-join]') : hash === '#book' ? document.querySelector('[data-book]') : null;
    close();
    if (trigger) { e.preventDefault(); trigger.click(); }
  });

  compose.addEventListener('submit', function (e) { e.preventDefault(); var t = input.value; input.value = ''; grow(); ask(t); });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); compose.requestSubmit ? compose.requestSubmit() : compose.dispatchEvent(new Event('submit')); }
  });
  function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight + 2, 120) + 'px'; }
  input.addEventListener('input', function () { touched = true; grow(); });

  /* ---- out of the way while the phone menu is open ---- */
  function menu() { host.style.display = document.documentElement.classList.contains('lock') ? 'none' : ''; }
  if (window.MutationObserver) new MutationObserver(menu).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

  /* ---- opening by itself, once per visit ---- */
  function autoOpen() {
    var shown = 0, since = document.visibilityState === 'visible' ? Date.now() : 0, filling = false;
    // a visitor filling in a form (the talent pool form) isn't interrupted
    document.addEventListener('focusin', function (e) {
      var el = e.target;
      if (el !== host && el.closest && el.closest('input,textarea,select,[contenteditable]')) filling = true;
    });
    function tally() { if (since) { var now = Date.now(); shown += now - since; since = now; } }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') since = Date.now();
      else { tally(); since = 0; }   // time in a background tab doesn't count
    });
    var timer = setInterval(function () {
      if (st.auto || touched || filling || w.classList.contains('open')) return clearInterval(timer);
      tally();
      if (shown < AUTO_OPEN_MS || document.querySelector('dialog[open]') || document.documentElement.classList.contains('lock')) return;
      clearInterval(timer);
      st.auto = true; save();
      if (phone.matches) bubble.classList.add('show'); else open(false);
    }, 250);
  }

  /* ---- start ---- */
  function start() {
    document.body.appendChild(host);
    render();
    menu();
    if (st.open && !phone.matches) open(false);   // it was open before a reload: keep the conversation in view
    else if (st.open) { st.open = false; save(); }
    if (!st.auto) autoOpen();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
