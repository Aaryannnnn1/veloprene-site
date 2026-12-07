/* VeloPrene F1G (veloprene.com) interactions v2. Plain ES2017; every block is guarded. */
(function () {
  'use strict';

  var d = document;
  var html = d.documentElement;
  var EMAIL = 'info@asntechnologies.sg';
  var WA = '+65 9661 7496';
  var DASH = '\u2013';
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function $(s, c) { return (c || d).querySelector(s); }
  function $$(s, c) { return [].slice.call((c || d).querySelectorAll(s)); }

  html.classList.remove('no-js');
  html.classList.add('js');

  var header = $('#site-header');

  /* 1. Mobile nav */
  var toggle = $('#nav-toggle');
  var nav = $('#site-nav');
  var behindNav = [$('#main'), $('.site-footer'), $('.wa-float')];
  function setNav(open, returnFocus) {
    if (!toggle) return;
    html.classList.toggle('nav-open', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    // The open panel covers the page: keep focus and the reading cursor inside the menu.
    behindNav.forEach(function (el) { if (el) el.inert = open; });
    if (!open && returnFocus) toggle.focus();
  }
  function navOpen() { return html.classList.contains('nav-open'); }
  if (toggle) {
    toggle.addEventListener('click', function () { setNav(!navOpen()); });
    d.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && navOpen()) setNav(false, true);
    });
    d.addEventListener('click', function (e) {
      if (navOpen() && header && !header.contains(e.target) && !(nav && nav.contains(e.target))) setNav(false);
    });
    var rz = 0;
    window.addEventListener('resize', function () {
      clearTimeout(rz);
      rz = setTimeout(function () {
        if (navOpen() && (!toggle.getClientRects().length || getComputedStyle(toggle).display === 'none')) setNav(false);
      }, 120);
    });
  }

  /* 2. Header state on scroll */
  var ticking = false;
  function onScroll() {
    ticking = false;
    var y = window.pageYOffset || html.scrollTop || 0;
    if (header) header.classList.toggle('is-scrolled', y > 8);
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });
  onScroll();

  /* 3. Reveal on scroll. html.vp-io stands the CSS failsafe down so each block rises as it
     scrolls in. On a slow load, if this script runs after the failsafe may already have
     fired, the failsafe is left on: content that is showing is never hidden again. */
  var reveals = $$('.reveal');
  function showAll() { reveals.forEach(function (el) { el.classList.add('is-in'); }); }
  if (reveals.length) {
    if (reduce || !('IntersectionObserver' in window)) { showAll(); html.classList.add('vp-io'); }
    else {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -4% 0px' });
      reveals.forEach(function (el) { io.observe(el); });
      if (!(window.performance && performance.now) || performance.now() < 1500) html.classList.add('vp-io');
    }
    window.addEventListener('beforeprint', showAll);
  }

  /* Floating WhatsApp button steps aside where the page already offers a contact:
     the hero (while it fills more than half the screen), the calculator, the trial
     section, the closing call to action and the footer. */
  var waFloat = $('#wa-float') || $('.wa-float');
  if (waFloat && 'IntersectionObserver' in window) {
    var awayState = {};
    var steps = [];
    for (var i = 0; i <= 20; i++) steps.push(i / 20);
    var waIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var id = en.target.id || en.target.className;
        awayState[id] = id === 'top'
          ? en.isIntersecting && en.intersectionRect.height > (window.innerHeight || html.clientHeight) * 0.5
          : en.isIntersecting;
      });
      waFloat.classList.toggle('is-away', Object.keys(awayState).some(function (k) { return awayState[k]; }));
    }, { threshold: steps });
    ['#top', '#value', '#trial', '.cta-band', '.site-footer'].forEach(function (sel) { var el = $(sel); if (el) waIO.observe(el); });
  }

  /* 4. Calculator */
  var calc = $('#calc');
  var nf0 = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
  var nf1 = new Intl.NumberFormat('en', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  var last = null; // last valid inputs + results
  function num(id) {
    var el = $('#' + id);
    if (!el) return NaN;
    var v = String(el.value).trim().replace(/\s/g, '').replace(',', '.');
    return v === '' ? NaN : Number(v);
  }
  function put(id, text) {
    var el = $('#' + id);
    if (!el) return;
    el.textContent = text === DASH ? text : (el.getAttribute('data-prefix') || '') + text + (el.getAttribute('data-suffix') || '');
    el.style.setProperty('--n', el.textContent.length);   // lets CSS fit a long figure to its cell
  }
  function calcMsg() {
    var m = $('#calc-msg');
    if (m || !calc) return m;
    m = d.createElement('p');
    m.id = 'calc-msg';
    m.className = 'calc__msg';
    m.hidden = true;
    var out = $('#out-pct');
    var host = (out && out.closest && out.closest('[aria-live]')) || calc;
    if (!host.hasAttribute('aria-live')) m.setAttribute('role', 'status');
    host.appendChild(m);
    return m;
  }
  function flag(id, bad) {
    var el = $('#' + id);
    if (!el) return;
    if (bad) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
  }
  function compute() {
    if (!calc) return;
    var c = num('calc-cycle'), k = num('calc-cavities'), h = num('calc-hours'), s = num('calc-saved'), r = num('calc-rate');
    var bad = {}, msg = '';
    function fail(id, text) { bad[id] = true; if (!msg) msg = text; }
    if (!(c > 0) || !isFinite(c)) fail('calc-cycle', 'Enter your current cycle time in seconds (more than 0).');
    if (!(k >= 1) || Math.floor(k) !== k) fail('calc-cavities', 'Cavities must be a whole number, 1 or more.');
    if (!(h > 0) || !isFinite(h)) fail('calc-hours', 'Enter machine hours per year (more than 0).');
    else if (h > 8760) fail('calc-hours', 'A year has at most 8,760 machine hours. Enter a smaller number.');
    if (!(s > 0) || !isFinite(s)) fail('calc-saved', 'Enter the seconds you would take off the cycle (more than 0).');
    else if (c > 0 && s >= c) fail('calc-saved', 'Seconds taken off must be less than the current cycle.');
    if (!(r > 0) || !isFinite(r)) fail('calc-rate', 'Enter your cost per machine hour (more than 0).');
    ['calc-cycle', 'calc-cavities', 'calc-hours', 'calc-saved', 'calc-rate'].forEach(function (id) { flag(id, bad[id]); });
    var m = calcMsg();
    if (msg) {
      last = null;
      ['out-pct', 'out-parts', 'out-hours', 'out-value'].forEach(function (id) { put(id, DASH); });
      if (m) { m.textContent = msg; m.hidden = false; }
      calc.classList.add('is-invalid');
      return;
    }
    var newCycle = c - s;
    var pct = s / c * 100;
    var extraParts = h * k * (3600 / newCycle - 3600 / c);
    var hoursFreed = h * s / c;
    var value = hoursFreed * r;
    last = { cycle: c, cavities: k, hours: h, saved: s, rate: r, pct: pct, extraParts: extraParts, hoursFreed: hoursFreed, value: value };
    put('out-pct', nf1.format(pct));
    put('out-parts', nf0.format(extraParts));
    put('out-hours', hoursFreed < 10 ? nf1.format(hoursFreed) : nf0.format(hoursFreed));
    put('out-value', nf0.format(value));
    if (m) { m.textContent = ''; m.hidden = true; }
    calc.classList.remove('is-invalid');
  }
  /* One spoken summary, built from the visible labels, once typing pauses
     (a live region on the results would read all four on every keystroke). */
  var say = $('#calc-say'), sayT = 0;
  function speak() {
    if (!say) return;
    clearTimeout(sayT);
    sayT = setTimeout(function () {
      say.textContent = last ? $$('.calc__stats > div').map(function (row) {
        var dt = $('dt', row), dd = $('dd', row);
        return dt && dd ? dt.textContent.replace(/\s+/g, ' ').trim() + ': ' + dd.textContent + '.' : '';
      }).join(' ') : '';
    }, 700);
  }
  function onCalc() { compute(); speak(); }
  if (calc) {
    calc.addEventListener('input', onCalc);
    calc.addEventListener('change', onCalc);
    calc.addEventListener('submit', function (e) { e.preventDefault(); onCalc(); });
    compute();
  }

  /* 8. In-page scrolling: CSS scroll-margin-top if set, else header height */
  function scrollToEl(el, focusEl) {
    if (!el) return;
    var behavior = reduce ? 'auto' : 'smooth';
    var smt = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
    if (smt > 0 && el.scrollIntoView) {
      try { el.scrollIntoView({ behavior: behavior, block: 'start' }); } catch (_e) { el.scrollIntoView(true); }
    } else {
      var off = header ? header.offsetHeight + (el.tagName === 'SECTION' ? 0 : 12) : 0;
      var top = el.getBoundingClientRect().top + (window.pageYOffset || 0) - off;
      try { window.scrollTo({ top: Math.max(0, top), behavior: behavior }); } catch (_e) { window.scrollTo(0, top); }
    }
    var f = focusEl || el;
    if (f) {
      if (!focusEl && !f.hasAttribute('tabindex')) f.setAttribute('tabindex', '-1');
      try { f.focus({ preventScroll: true }); } catch (_e) {}
    }
  }
  d.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!a) return;
    var id = a.getAttribute('href').slice(1);
    if (nav && nav.contains(a)) setNav(false);
    if (!id) return;
    var target = d.getElementById(id);
    if (!target) return;
    e.preventDefault();
    if (id === 'top') { try { window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); } catch (_e) { window.scrollTo(0, 0); } }
    else scrollToEl(target);
    if (history.pushState) history.pushState(null, '', '#' + id); else location.hash = id;
  });

  /* 5. Calculator -> trial form */
  var trial = $('#trial-form');
  function field(name) { return trial ? trial.querySelector('[name="' + name + '"]') : null; }
  function firstEmpty() {
    if (!trial) return null;
    var els = $$('input, select, textarea', trial).filter(function (el) {
      return !el.disabled && !/^(hidden|submit|button|reset|checkbox|radio)$/.test(el.type) && !String(el.value).trim();
    });
    return els[0] || $('input, select, textarea', trial);
  }
  var toTrial = $('#calc-to-trial');
  if (toTrial) {
    toTrial.addEventListener('click', function (e) {
      e.preventDefault();
      compute();
      if (last) {
        var cy = field('cycle');
        if (cy) cy.value = String(last.cycle);
        var ms = field('message');
        if (ms) {
          var line = 'Calculator what-if: ' + last.cycle + ' s cycle, ' + last.cavities + (last.cavities === 1 ? ' cavity, ' : ' cavities, ') +
            nf0.format(last.hours) + ' machine hours a year, ' + last.saved + ' s off the cycle (my what-if, not a result).';
          var keep = String(ms.value).split(/\r?\n/).filter(function (l) { return l.indexOf('Calculator what-if:') !== 0; }).join('\n').replace(/\s+$/, '');
          ms.value = keep ? keep + '\n' + line : line;
        }
      }
      var sec = trial || $('#trial');
      scrollToEl(sec, firstEmpty());
      if (last) setNote('We added your calculator numbers to this request.', 'is-ok');
    });
  }

  /* 6. Trial request -> mailto */
  var note = $('#trial-note');
  var LABELS = { name: 'Name', company: 'Company', email: 'Email', country: 'Country', resin: 'Resin', part: 'Part', cycle: 'Current cycle (s)', message: 'Message' };
  function setNote(text, cls) {
    if (!note) return;
    note.classList.remove('is-ok', 'is-error');
    if (cls) note.classList.add(cls);
    note.textContent = text;
    note.hidden = false;
  }
  if (trial) {
    // Script validates and explains (in #trial-note); without script the browser validates.
    trial.noValidate = true;
    trial.addEventListener('submit', function (e) {
      e.preventDefault();
      if (trial.checkValidity && !trial.checkValidity()) {
        if (trial.reportValidity) trial.reportValidity();
        setNote('Please complete the highlighted fields.', 'is-error');
        return;
      }
      var seen = {}, lines = [], msgText = '';
      function add(name, el) {
        if (seen[name]) return;
        seen[name] = true;
        var v = String(el.value || '').trim();
        if (name === 'message') { msgText = v; return; }
        var label = LABELS[name] || (name.charAt(0).toUpperCase() + name.slice(1));
        lines.push(label + ': ' + (v || '-'));
      }
      Object.keys(LABELS).forEach(function (n) { var el = field(n); if (el) add(n, el); });
      $$('input[name], select[name], textarea[name]', trial).forEach(function (el) {
        if (!/^(hidden|submit|button|reset)$/.test(el.type) && !(/^(checkbox|radio)$/.test(el.type) && !el.checked)) add(el.name, el);
      });
      var company = (field('company') && field('company').value.trim()) || '';
      var subject = 'VeloPrene F1G trial request' + (company ? ' \u2013 ' + company : '');
      function body(msg) {
        return ('Hello ASN Technologies,\n\nI would like to request a VeloPrene F1G trial.\n\n' + lines.join('\n') +
          '\n\nMessage:\n' + (msg || '-') + '\n\nSent from veloprene.com').replace(/\r?\n/g, '\r\n');
      }
      var base = 'mailto:' + EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=';
      var url = base + encodeURIComponent(body(msgText));
      if (url.length > 1900 && msgText) {
        var cut = msgText;
        while (cut.length > 40 && (base + encodeURIComponent(body(cut + ' [...]'))).length > 1900) cut = cut.slice(0, Math.floor(cut.length * 0.85));
        url = base + encodeURIComponent(body(cut + ' [...]'));
      }
      try { trial.dispatchEvent(new CustomEvent('vp:mailto', { detail: { url: url } })); } catch (_e) {}
      window.location.href = url;
      setNote('Your email app should open with the request ready to send. If nothing opens, write to ' + EMAIL + ' or WhatsApp ' + WA + '.', 'is-ok');
    });
  }

  /* 7. Year */
  var yr = String(new Date().getFullYear());
  $$('[data-year]').forEach(function (el) { el.textContent = yr; });
})();
