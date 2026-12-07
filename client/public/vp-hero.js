/* VeloPrene hero: "the same moulding cycle, completed sooner".
 *
 * A precision cycle dial on deep navy. Both rings run the same four phases
 * (fill, pack, cool, eject) in the same order: the outer white ring is today's
 * cycle, the inner cyan ring is the same cycle with VeloPrene, which closes its
 * loop sooner. Every completed loop drops one moulded part into its tray, so the
 * cyan tray fills faster. The timing is illustrative only (the canvas says so)
 * and no number or percentage is ever drawn.
 *
 * Plain canvas 2D, no media:
 *   - sized from the canvas's own CSS box (ResizeObserver), devicePixelRatio capped at 2;
 *   - everything that does not move (grid, bezel, tracks, labels, trays) is drawn once
 *     into an offscreen layer, so a frame is one drawImage, a few arcs and some sprites;
 *   - the scene is a pure function of time, so pausing and resuming never jumps;
 *   - 30 fps on phones and weak devices; pauses off-screen and in hidden tabs;
 *   - prefers-reduced-motion draws one still frame.
 */
(function () {
    'use strict';
    var d = document, w = window;
    var canvas = d.getElementById('vp-hero');
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var mql = w.matchMedia ? w.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var reduce = !!(mql && mql.matches);

    var TAU = Math.PI * 2, TOP = -Math.PI / 2;
    var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
    var ease = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
    var rgba = function (rgb, a) { return 'rgba(' + rgb + ',' + a + ')'; };
    var WHITE = '255,255,255', CYAN = '73,198,229', RED = '#E31B23';
    var FONT = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

    // Illustrative timing (seconds of animation, not to scale, not a claim). Both loops
    // restart together every LOOP seconds, so the story repeats without a seam.
    var P_TODAY = 4, P_VP = 3.2, LOOP = 32, SLOTS = 10, DROP = 0.55, GLOW_T = 0.6;
    var STILL = 21;                                   // the reduced-motion frame: both trays part-filled
    // phase split of one cycle (fractions of the loop): the same for both rings
    var PH = [['FILL', 0, 0.12], ['PACK', 0.12, 0.28], ['COOL', 0.28, 0.82], ['EJECT', 0.82, 1]];

    // ── geometry (CSS px) ──
    var W = 0, H = 0, dpr = 1, wide = false;
    var cx = 0, cy = 0, R = 0, rA = 0, rB = 0, lw = 4, fs = 12, gap = 0.03;
    var tx0 = 0, tx1 = 0, pitch = 0, pw = 0, ph = 0, rowA = 0, rowB = 0, capY = 0, capX = 0;
    var layer = d.createElement('canvas'), sprA = null, sprB = null, glowA = null, glowB = null;

    function geometry() {
        fs = clamp(Math.min(W, H) * 0.03, 10, 13);
        gap = 0.035;
        var rowH;
        // landscape: dial left, trays right
        wide = W / H > 1.3;
        if (wide) {
            R = Math.min(H * 0.31, W * 0.17);
            cx = Math.max(R * 1.4 + fs * 2 + W * 0.02, W * 0.28);
            cy = H * 0.5;
            tx0 = cx + R * 1.4 + fs * 4.5;
            tx1 = W - Math.max(16, W * 0.05);
            if (tx1 - tx0 < 190) wide = false;     // not enough room beside the dial: stack instead
        }
        if (wide) {
            pitch = (tx1 - tx0) / SLOTS;
            pw = clamp(pitch * 0.74, 10, 28); ph = pw * 0.62;
            rowH = fs * 2.2 + ph * 1.5;
            rowA = cy - rowH * 0.55 + fs * 0.6;
            rowB = cy + rowH * 0.55 + fs * 0.6;
            capX = tx1; capY = rowB + ph * 0.5 + fs * 2.4;
        } else {
            var tw = Math.min(W * 0.84, 520);
            tx0 = (W - tw) / 2; tx1 = tx0 + tw;
            pitch = tw / SLOTS;
            pw = clamp(pitch * 0.66, 9, 26); ph = pw * 0.62;
            rowH = fs * 2.2 + ph * 1.5;
            var fixed = fs * 2.2 + rowH * 2 + fs * 3.2;          // label room above/below the dial, two rows, caption
            R = Math.max(28, Math.min(W * 0.3, (H * 0.94 - fixed) / 2.64));
            var total = R * 2.64 + fixed;
            var y0 = Math.max(4, (H - total) / 2);
            cy = y0 + fs * 1.1 + R * 1.32;
            cx = W / 2;
            rowA = cy + R * 1.32 + fs * 1.1 + fs * 1.6 + ph * 0.5;
            rowB = rowA + rowH;
            capX = tx1; capY = rowB + ph * 0.5 + fs * 2;
        }
        rA = R; rB = R * 0.78;
        lw = clamp(R * 0.055, 3, 9);
    }

    // ── sprites (device px, drawn at CSS size) ──
    function glowSprite(rgb) {
        var c = d.createElement('canvas'); c.width = c.height = 64;
        var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); // centred: no stray ring
        gr.addColorStop(0, rgba(rgb, 0.55)); gr.addColorStop(0.4, rgba(rgb, 0.18)); gr.addColorStop(1, rgba(rgb, 0));
        g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
        return c;
    }
    function rrect(g, x, y, ww, hh, r) {
        g.beginPath();
        g.moveTo(x + r, y); g.arcTo(x + ww, y, x + ww, y + hh, r); g.arcTo(x + ww, y + hh, x, y + hh, r);
        g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + ww, y, r); g.closePath();
    }
    // a generic moulded part: plate, bore and a rib (decorative, no real geometry)
    function partSprite(rgb) {
        var m = 3, c = d.createElement('canvas');
        c.width = Math.ceil((pw + m * 2) * dpr); c.height = Math.ceil((ph + m * 2) * dpr);
        var g = c.getContext('2d');
        g.scale(dpr, dpr);
        g.lineWidth = 1.2; g.strokeStyle = rgba(rgb, 0.95); g.fillStyle = rgba(rgb, 0.16);
        rrect(g, m, m, pw, ph, ph * 0.24); g.fill(); g.stroke();
        g.beginPath(); g.arc(m + pw * 0.3, m + ph * 0.5, ph * 0.19, 0, TAU); g.stroke();
        g.lineWidth = 1;
        g.beginPath(); g.moveTo(m + pw * 0.56, m + ph * 0.36); g.lineTo(m + pw * 0.82, m + ph * 0.36);
        g.moveTo(m + pw * 0.56, m + ph * 0.64); g.lineTo(m + pw * 0.82, m + ph * 0.64); g.stroke();
        return c;
    }

    function setFont(g, weight, size, track) {
        g.font = weight + ' ' + size + 'px ' + FONT;
        if ('letterSpacing' in g) g.letterSpacing = track ? (size * track).toFixed(2) + 'px' : '0px';
    }

    // segmented ring track or progress (p = 0..1 of the loop)
    function segs(g, r, p, alphaDone, alphaNow, rgb) {
        for (var i = 0; i < PH.length; i++) {
            var s = PH[i][1], e = PH[i][2];
            if (p <= s) break;
            var e2 = Math.min(p, e);
            var a0 = TOP + s * TAU + gap * 0.5, a1 = TOP + e2 * TAU - (e2 >= e ? gap * 0.5 : 0);
            if (a1 <= a0) continue;
            g.strokeStyle = rgba(rgb, e2 >= e ? alphaDone : alphaNow);
            g.beginPath(); g.arc(cx, cy, r, a0, a1); g.stroke();
        }
    }

    // ── the still layer ──
    function buildLayer() {
        layer.width = canvas.width; layer.height = canvas.height;
        var g = layer.getContext('2d');
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, W, H);

        // blueprint grid, faded out from the dial with a centred mask
        var step = Math.max(18, R * 0.25), ox = cx % step, oy = cy % step, i;
        g.strokeStyle = rgba(WHITE, 0.05); g.lineWidth = 1;
        g.beginPath();
        for (i = ox; i < W; i += step) { g.moveTo(Math.round(i) + 0.5, 0); g.lineTo(Math.round(i) + 0.5, H); }
        for (i = oy; i < H; i += step) { g.moveTo(0, Math.round(i) + 0.5); g.lineTo(W, Math.round(i) + 0.5); }
        g.stroke();
        var reach = Math.max(R * 2.4, wide ? W - cx : H - cy + R * 0.4);
        var mask = g.createRadialGradient(cx, cy, 0, cx, cy, reach);
        mask.addColorStop(0, 'rgba(0,0,0,1)'); mask.addColorStop(0.55, 'rgba(0,0,0,0.6)'); mask.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalCompositeOperation = 'destination-in';
        g.fillStyle = mask; g.fillRect(0, 0, W, H);
        g.globalCompositeOperation = 'source-over';

        // a soft cyan light behind the dial (centred radial: safe)
        var glow = g.createRadialGradient(cx, cy, 0, cx, cy, R * 1.7);
        glow.addColorStop(0, rgba(CYAN, 0.10)); glow.addColorStop(0.6, rgba(CYAN, 0.035)); glow.addColorStop(1, rgba(CYAN, 0));
        g.fillStyle = glow; g.beginPath(); g.arc(cx, cy, R * 1.7, 0, TAU); g.fill();

        // bezel: fine ticks, a longer one every 30 degrees
        g.lineCap = 'butt';
        for (i = 0; i < 120; i++) {
            var a = TOP + i * TAU / 120, major = i % 10 === 0, c = Math.cos(a), s = Math.sin(a);
            var r0 = R * 1.075, r1 = R * (major ? 1.135 : 1.1);
            g.strokeStyle = rgba(WHITE, major ? 0.34 : 0.16); g.lineWidth = major ? 1.2 : 1;
            g.beginPath(); g.moveTo(cx + c * r0, cy + s * r0); g.lineTo(cx + c * r1, cy + s * r1); g.stroke();
        }
        // phase boundaries cross both rings: the same phases, the same order
        g.strokeStyle = rgba(WHITE, 0.26); g.lineWidth = 1;
        for (i = 0; i < PH.length; i++) {
            var b = TOP + PH[i][1] * TAU, bc = Math.cos(b), bs = Math.sin(b);
            var q0 = rB - lw * 1.4, q1 = rA + lw * 1.4;
            g.beginPath(); g.moveTo(cx + bc * q0, cy + bs * q0); g.lineTo(cx + bc * q1, cy + bs * q1); g.stroke();
        }
        // tracks
        g.lineWidth = lw;
        segs(g, rA, 1, 0.1, 0.1, WHITE);
        segs(g, rB, 1, 0.13, 0.13, CYAN);
        // inner reference circle and hub
        g.setLineDash([2, 5]); g.lineWidth = 1; g.strokeStyle = rgba(WHITE, 0.14);
        g.beginPath(); g.arc(cx, cy, R * 0.56, 0, TAU); g.stroke();
        g.setLineDash([]);
        var hub = Math.max(4, R * 0.06);
        g.strokeStyle = rgba(WHITE, 0.4);
        g.beginPath(); g.arc(cx, cy, hub, 0, TAU); g.stroke();
        g.beginPath();
        g.moveTo(cx - hub * 2.4, cy); g.lineTo(cx - hub * 1.4, cy); g.moveTo(cx + hub * 1.4, cy); g.lineTo(cx + hub * 2.4, cy);
        g.moveTo(cx, cy - hub * 2.4); g.lineTo(cx, cy - hub * 1.4); g.moveTo(cx, cy + hub * 1.4); g.lineTo(cx, cy + hub * 2.4);
        g.stroke();
        // cycle start index (the one touch of ASN red)
        var iy = cy - R * 1.16, is = Math.max(3.5, R * 0.035);
        g.fillStyle = RED;
        g.beginPath(); g.moveTo(cx - is, iy - is * 1.3); g.lineTo(cx + is, iy - is * 1.3); g.lineTo(cx, iy); g.closePath(); g.fill();

        // phase labels, upright, just outside the bezel
        setFont(g, 600, fs, 0.14);
        g.fillStyle = rgba(WHITE, 0.72); g.textBaseline = 'middle';
        for (i = 0; i < PH.length; i++) {
            var m = TOP + (PH[i][1] + PH[i][2]) * 0.5 * TAU, mc = Math.cos(m), ms = Math.sin(m), lr = R * 1.2 + fs * 0.4;
            g.textAlign = mc > 0.3 ? 'left' : mc < -0.3 ? 'right' : 'center';
            g.fillText(PH[i][0], cx + mc * lr, cy + ms * (lr + fs * 0.3));
        }

        // trays: label, slot ticks and a base line
        trayStatic(g, rowA, 'Today', WHITE, 0.78);
        trayStatic(g, rowB, 'With VeloPrene', CYAN, 1);
        setFont(g, 500, Math.max(9.5, fs * 0.82), 0.12);
        g.fillStyle = rgba(WHITE, 0.55); g.textAlign = 'right'; g.textBaseline = 'alphabetic';
        g.fillText('ILLUSTRATION, NOT TO SCALE', capX, capY);
    }
    function trayStatic(g, y, label, rgb, a) {
        var base = y + ph * 0.5 + 4;
        setFont(g, 600, fs * 1.05, 0.02);
        g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = rgba(rgb, a);
        g.fillText(label, tx0, y - ph * 0.5 - fs * 0.7);
        g.strokeStyle = rgba(rgb, 0.22); g.lineWidth = 1;
        g.beginPath(); g.moveTo(tx0, base + 0.5); g.lineTo(tx1, base + 0.5);
        for (var k = 0; k <= SLOTS; k++) { var x = Math.round(tx0 + k * pitch) + 0.5; g.moveTo(x, base); g.lineTo(x, base + 4); }
        g.stroke();
    }

    // ── one frame (t in seconds) ──
    function ring(r, rgb, P, tau, first, fade, rowY, spr, glowSpr) {
        var n = Math.floor(tau / P), p = (tau - n * P) / P;
        var since = n > 0 ? tau - n * P : (first ? 1e9 : tau);
        ctx.lineWidth = lw; ctx.lineCap = 'butt';
        if (since < GLOW_T) {                               // the loop just closed: it glows, then clears
            var k = 1 - since / GLOW_T;
            segs(ctx, r, 1, 0.6 * k * k, 0.6 * k * k, rgb);
        }
        segs(ctx, r, p, 0.5, 0.95, rgb);
        var a = TOP + p * TAU, hx = cx + Math.cos(a) * r, hy = cy + Math.sin(a) * r, gs = lw * 4;
        ctx.globalAlpha = 1;
        ctx.drawImage(glowSpr, hx - gs, hy - gs, gs * 2, gs * 2);
        ctx.fillStyle = rgb === WHITE ? '#ffffff' : 'rgb(' + rgb + ')';
        ctx.beginPath(); ctx.arc(hx, hy, lw * 0.75, 0, TAU); ctx.fill();
        if (since < GLOW_T * 1.4) {                          // eject pulse at the cycle start index
            var u = since / (GLOW_T * 1.4);
            ctx.strokeStyle = rgba(rgb, 0.7 * (1 - u)); ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.arc(cx, cy - r, lw * (0.8 + 2.6 * u), 0, TAU); ctx.stroke();
        }
        // the tray: one part per completed loop, dropped in
        var count = Math.min(n, SLOTS), sw = spr.width / dpr, sh = spr.height / dpr;
        for (var j = 0; j < count; j++) {
            var v = ease((tau - (j + 1) * P) / DROP);
            if (v <= 0) continue;
            ctx.globalAlpha = v * fade;
            ctx.drawImage(spr, tx0 + (j + 0.5) * pitch - sw / 2, rowY - sh / 2 - (1 - v) * ph * 0.9, sw, sh);
        }
        ctx.globalAlpha = 1;
    }
    function draw(t) {
        if (!W) return;
        var tau = t % LOOP, first = t < LOOP;
        var fade = 1 - ease((tau - (LOOP - 1.8)) / 1.2);   // trays clear just before both loops restart together
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(layer, 0, 0);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ring(rA, WHITE, P_TODAY, tau, first, fade, rowA, sprA, glowA);
        ring(rB, CYAN, P_VP, tau, first, fade, rowB, sprB, glowB);
    }

    // ── sizing ──
    function layout() {
        var cw = canvas.clientWidth, ch = canvas.clientHeight;
        if (cw < 2 || ch < 2) return false;
        var nd = Math.min(w.devicePixelRatio || 1, 2);
        if (cw === W && ch === H && nd === dpr && sprA) return true;
        W = cw; H = ch; dpr = nd;
        canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
        geometry();
        sprA = partSprite(WHITE); sprB = partSprite(CYAN);
        buildLayer();
        return true;
    }

    // ── run loop ──
    var running = false, visible = true, raf = 0, last = 0, t = 0.6, minDt = 0; // start a beat in: the heads already part
    function pickRate() {
        var weak = (navigator.hardwareConcurrency || 8) <= 4;
        minDt = (w.innerWidth < 760 || weak) ? 33 : 0;   // 30 fps on phones and weak devices
    }
    function tick(now) {
        raf = 0;
        if (!running) return;
        var dt = last ? now - last : 16;
        if (minDt && last && dt < minDt - 4) { raf = w.requestAnimationFrame(tick); return; }
        last = now;
        t += Math.min(dt, 100) / 1000;                   // a long stall never skips the story
        draw(t);
        raf = w.requestAnimationFrame(tick);             // exactly one pending frame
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

    glowA = glowSprite(WHITE); glowB = glowSprite(CYAN);
    pickRate();
    if (layout()) still();
    canvas.classList.add('is-ready');

    if ('ResizeObserver' in w) {
        new ResizeObserver(function () { refit(); }).observe(canvas);
    } else {
        var rt;
        w.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(refit, 150); }, { passive: true });
    }
    // labels are drawn with Inter once it arrives (the page loads it without blocking)
    if (d.fonts) {
        var relabel = function () { if (W) { buildLayer(); if (!running) still(); } };
        if (d.fonts.ready) d.fonts.ready.then(relabel);
        if (d.fonts.addEventListener) d.fonts.addEventListener('loadingdone', relabel);
    }
    if ('IntersectionObserver' in w) {
        new IntersectionObserver(function (en) { visible = en[en.length - 1].isIntersecting; sync(); }, { threshold: 0 }).observe(canvas);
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
