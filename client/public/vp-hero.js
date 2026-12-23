/* VeloPrene hero: the same moulding cycle, completed sooner.
 *
 * Two rings run the same four phases (fill, pack, cool, eject) in the same order.
 * The outer ring is today's cycle; the inner ring, with VeloPrene, closes each lap
 * sooner. Only its cooling is shorter: filling, packing and ejection take the same
 * number of seconds on both rings. Both restart together every LOOP seconds. The timing is illustrative
 * (the canvas says so) and no number is drawn.
 *
 * Everything that does not move is drawn once into an offscreen layer, so a frame is
 * one drawImage and a few fills. The scene is a pure function of time, so pausing never
 * jumps. DPR is capped, phones run at 30 fps, the loop pauses off-screen and in hidden
 * tabs, and prefers-reduced-motion gets one still frame.
 */
(function () {
    'use strict';

    // Palette (r,g,b): ASN ice on navy, one small touch of ASN red.
    var WHITE = '255,255,255';
    var ICE = '201,213,242';
    var ICE_2 = '159,176,222';
    var RED = '227,27,35';
    var LEGEND_TEXT = 'rgba(220,228,248,0.78)';
    var FONT = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
    var CAPTION = 'ILLUSTRATION, NOT TO SCALE';

    // The two cycles. period is seconds of animation per lap (illustrative, not to scale);
    // phases are fractions of that ring's own lap. In seconds, all but COOL are equal.
    var TODAY = { label: 'Today', rgb: WHITE, alpha: 0.55, track: 0.07, scale: 1, period: 4,
        phases: [['FILL', 0, 0.12], ['PACK', 0.12, 0.28], ['COOL', 0.28, 0.82], ['EJECT', 0.82, 1]] };
    var VELO = { label: 'With VeloPrene', rgb: ICE, alpha: 1, track: 0.12, scale: 0.82, period: 3.2,
        phases: [['FILL', 0, 0.15], ['PACK', 0.15, 0.35], ['COOL', 0.35, 0.775], ['EJECT', 0.775, 1]] };
    var RINGS = [TODAY, VELO];

    var LOOP = 32;     // a common multiple of both periods: the two laps restart together
    var FADE = 0.6;    // a completed lap fades out over this many seconds
    var STILL = 2.6;   // the reduced-motion frame and the starting time: VeloPrene visibly ahead
    var MAX_DPR = 2;

    var TAU = Math.PI * 2, TOP = -Math.PI / 2;

    var d = document, w = window;
    var canvas = d.getElementById('vp-hero');
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var layer = d.createElement('canvas');

    var mql = w.matchMedia ? w.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var reduce = !!(mql && mql.matches);

    // Geometry in CSS px, set by geometry().
    var W = 0, H = 0, dpr = 1, built = false;
    var cx = 0, cy = 0, R = 0, lw = 2, gap = 4, fs = 12, legendY = 0, captionY = 0;

    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
    function rgba(rgb, a) { return 'rgba(' + rgb + ',' + a + ')'; }

    function setFont(g, weight, size, tracking) {
        g.font = weight + ' ' + size + 'px ' + FONT;
        if ('letterSpacing' in g) g.letterSpacing = (size * tracking).toFixed(2) + 'px';
    }

    // ── layout: dial centred, legend and caption below it ──
    function geometry() {
        fs = clamp(Math.min(W, H) * 0.021, 11, 13);
        var labelRoom = fs * 2.2;                    // ring edge to the outer edge of a phase label
        var below = fs * 5.6;                        // legend row and caption under the dial
        R = Math.max(40, Math.min(W * 0.38, W / 2 - fs * 6, (H - below) / 2 - labelRoom));
        cx = W / 2;
        cy = (H - below - 2 * labelRoom - 2 * R) / 2 + labelRoom + R;
        legendY = cy + R + labelRoom + fs * 2.2;
        captionY = legendY + fs * 2.2;
        lw = clamp(R * 0.016, 1.5, 3);
        gap = clamp(R * 0.035, 3, 7);
    }

    // ── paths (added to the current path; one fill paints their union once) ──
    function bandPath(g, r, a0, a1) {
        var ro = r + lw / 2, ri = r - lw / 2;
        g.moveTo(cx + Math.cos(a0) * ro, cy + Math.sin(a0) * ro);
        g.arc(cx, cy, ro, a0, a1);
        g.arc(cx, cy, ri, a1, a0, true);
        g.closePath();
    }
    // The phase segments of a ring from the cycle start up to p (0..1), with a gap between phases.
    function phasePath(g, r, p, phases) {
        var half = gap / r / 2;
        for (var i = 0; i < phases.length; i++) {
            var s = phases[i][1], e = phases[i][2];
            if (p <= s) break;
            var a0 = TOP + s * TAU + half;
            var a1 = p >= e ? TOP + e * TAU - half : TOP + p * TAU;
            if (a1 > a0) bandPath(g, r, a0, a1);
        }
    }
    function dotPath(g, x, y, r) {
        g.moveTo(x + r, y);
        g.arc(x, y, r, 0, TAU);
    }

    // ── the still layer ──
    function drawTracks(g) {
        RINGS.forEach(function (ring) {
            g.beginPath();
            phasePath(g, R * ring.scale, 1, ring.phases);
            g.fillStyle = rgba(ring.rgb, ring.track);
            g.fill();
        });
    }
    function drawStartTick(g) {
        var y = cy - R - lw / 2 - gap;
        g.strokeStyle = rgba(RED, 0.9);
        g.lineWidth = 1.25;
        g.beginPath(); g.moveTo(cx, y); g.lineTo(cx, y - fs * 0.7); g.stroke();
    }
    // Each label sits at its phase's mid-angle, pushed out until its box clears the ring by the same distance.
    function drawPhaseLabels(g) {
        var size = Math.max(10, fs * 0.82), clear = R + lw / 2 + fs * 0.9;
        setFont(g, 500, size, 0.12);
        g.fillStyle = rgba(ICE_2, 1);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        TODAY.phases.forEach(function (ph) {
            var a = TOP + (ph[1] + ph[2]) / 2 * TAU, c = Math.cos(a), s = Math.sin(a);
            var dist = clear + Math.abs(c) * g.measureText(ph[0]).width / 2 + Math.abs(s) * size / 2;
            g.fillText(ph[0], cx + c * dist, cy + s * dist);
        });
    }
    function drawLegend(g) {
        var sw = fs * 1.4, pad = fs * 0.6, sep = fs * 2;
        setFont(g, 500, fs, 0);
        var widths = RINGS.map(function (ring) { return sw + pad + g.measureText(ring.label).width; });
        var x = cx - (widths[0] + sep + widths[1]) / 2;
        g.textAlign = 'left';
        g.textBaseline = 'alphabetic';
        RINGS.forEach(function (ring, i) {
            g.fillStyle = rgba(ring.rgb, ring.alpha);
            g.fillRect(x, legendY - fs * 0.36 - lw / 2, sw, lw);
            g.fillStyle = LEGEND_TEXT;
            g.fillText(ring.label, x + sw + pad, legendY);
            x += widths[i] + sep;
        });
    }
    function drawCaption(g) {
        setFont(g, 500, Math.max(10, fs * 0.78), 0.1);
        g.fillStyle = rgba(ICE_2, 0.7);
        g.textAlign = 'center';
        g.textBaseline = 'alphabetic';
        g.fillText(CAPTION, cx, captionY);
    }
    function buildLayer() {
        layer.width = canvas.width; layer.height = canvas.height;
        var g = layer.getContext('2d');
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawTracks(g);
        drawStartTick(g);
        drawPhaseLabels(g);
        drawLegend(g);
        drawCaption(g);
    }

    // ── one frame (t in seconds) ──
    function drawRing(ring, tau, firstLoop) {
        var r = R * ring.scale;
        var laps = Math.floor(tau / ring.period), p = tau / ring.period - laps;
        // time since this ring last closed a lap (none yet on the very first lap)
        var since = laps > 0 ? tau - laps * ring.period : firstLoop ? Infinity : tau;
        if (since < FADE) {
            var k = 1 - since / FADE;
            ctx.beginPath();
            phasePath(ctx, r, 1, ring.phases);
            ctx.fillStyle = rgba(ring.rgb, ring.alpha * k * k);
            ctx.fill();
        }
        var a = TOP + p * TAU;
        ctx.beginPath();
        phasePath(ctx, r, p, ring.phases);
        dotPath(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r, lw);
        ctx.fillStyle = rgba(ring.rgb, ring.alpha);
        ctx.fill();
    }
    function draw(t) {
        if (!W) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(layer, 0, 0);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        RINGS.forEach(function (ring) { drawRing(ring, t % LOOP, t < LOOP); });
    }

    // ── sizing ──
    function layout() {
        var cw = canvas.clientWidth, ch = canvas.clientHeight;
        if (cw < 2 || ch < 2) return false;
        var nd = Math.min(w.devicePixelRatio || 1, MAX_DPR);
        if (built && cw === W && ch === H && nd === dpr) return true;
        W = cw; H = ch; dpr = nd;
        canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
        geometry();
        buildLayer();
        built = true;
        return true;
    }

    // ── run loop ──
    var running = false, visible = true, raf = 0, last = 0, t = STILL, minDt = 0;
    function pickRate() {
        var weak = (navigator.hardwareConcurrency || 8) <= 4;
        minDt = (w.innerWidth < 760 || weak) ? 33 : 14;   // 30 fps on phones and weak devices, 60-90 fps elsewhere
    }
    function tick(now) {
        raf = 0;
        if (!running) return;
        var dt = last ? now - last : 16;
        if (minDt && last && dt < minDt - 4) { raf = w.requestAnimationFrame(tick); return; }
        last = now;
        t += Math.min(dt, 100) / 1000;                   // a long stall never skips the story
        draw(t);
        raf = w.requestAnimationFrame(tick);
    }
    function start() {
        if (running || reduce || !W) return;
        running = true; last = 0;
        raf = w.requestAnimationFrame(tick);
    }
    function stop() {
        running = false; last = 0;
        if (raf) w.cancelAnimationFrame(raf);
        raf = 0;
    }
    function still() { draw(reduce ? STILL : t); }
    function sync() { if (visible && !d.hidden && !reduce) start(); else stop(); }
    function refit() {
        if (!layout()) return;
        pickRate();
        if (!running) still();
    }

    pickRate();
    if (layout()) still();
    canvas.classList.add('is-ready');

    if ('ResizeObserver' in w) {
        new ResizeObserver(refit).observe(canvas);
    } else {
        var rt;
        w.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(refit, 150); }, { passive: true });
    }
    // Labels are redrawn in Inter once it arrives (the page loads it without blocking).
    if (d.fonts) {
        var relabel = function () { if (W) { buildLayer(); if (!running) still(); } };
        if (d.fonts.ready) d.fonts.ready.then(relabel);
        if (d.fonts.addEventListener) d.fonts.addEventListener('loadingdone', relabel);
    }
    if ('IntersectionObserver' in w) {
        new IntersectionObserver(function (en) { visible = en[en.length - 1].isIntersecting; sync(); }).observe(canvas);
    }
    d.addEventListener('visibilitychange', sync);
    w.addEventListener('pagehide', stop);
    w.addEventListener('pageshow', sync);
    if (mql) {
        var onPref = function () { reduce = mql.matches; if (reduce) { stop(); still(); } else sync(); };
        if (mql.addEventListener) mql.addEventListener('change', onPref);
        else if (mql.addListener) mql.addListener(onPref);
    }
    sync();
})();
