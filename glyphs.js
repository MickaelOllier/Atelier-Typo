/* Squelettes des glyphes. x = 0 au bord gauche de l'encre ; les traits sont rentrés d'une demi-épaisseur. */
(function (root) {
  'use strict';

  /* c : {H (capitale), X (hauteur d'x), A, D, ov, V, T (horizontal), Di (délié), wf, extra, keep, dot, lc} */
  function kit(c) {
    const g = { strokes: [], dots: [], polys: [], cuts: [], w: 0, l: 's', r: 's' };
    const a = c.V / 2, b = c.T / 2, ov = c.ov;
    const W = n => Math.max(c.V * 1.6, n * c.wf + c.extra);
    const S = (n, o = {}) => { const s = Object.assign({ n, e: ['n', 'n'], zone: c.zone }, o); g.strokes.push(s); return s; };
    const stem = (x, y0, y1, o) => S([[x, y0, 'c'], [x, y1, 'c']], Object.assign({ e: ['f', 'f'] }, o));
    const bar = (y, x0, x1, o) => S([[x0, y, 'c'], [x1, y, 'c']], Object.assign({ e: ['n', 'v'] }, o));
    /* diagonale entre deux points du squelette ; par défaut coupée à plat */
    const diag = (x0, y0, x1, y1, thin, o) => S([[x0, y0, 'c'], [x1, y1, 'c']], Object.assign({ e: ['f', 'f'], w: thin ? 'thin' : 'thick' }, o));
    /* demi-largeur d'une coupe horizontale de diagonale */
    const half = (dx, dy, thin) => {
      const w = c.diagW(thin, dx, dy);
      let h = w / 2;
      for (let i = 0; i < 3; i++) h = w / 2 / Math.max(0.35, dy / Math.hypot(Math.max(1, Math.abs(dx) - h), dy));
      return h;
    };
    const oval = (x0, x1, y0, y1, o = {}) => {
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, sh = o.shift != null ? o.shift : c.axis();
      return S([[mx - sh, y0, 'h'], [x1, my, 'v', o.join === 'r' ? c.V * (1 - c.taper) : 0], [mx + sh, y1, 'h'], [x0, my, 'v', o.join === 'l' ? c.V * (1 - c.taper) : 0]], Object.assign({ closed: true }, o));
    };
    /* panse accrochée à un fût situé en xs */
    const bowl = (xs, xr, y0, y1, k = 0.55, o) => {
      const rx = Math.max(10, (xr - xs) * k), my = (y0 + y1) / 2;
      return S([[xs, y1, 'c'], [xr - rx, y1, 'h'], [xr, my, 'v'], [xr - rx, y0, 'h'], [xs, y0, 'c']], o);
    };
    const dot = (x, y, s = 1) => { const d = c.dotSize * s; g.dots.push([x, y, d, d]); return d; };
    return { g, a, b, ov, W, S, stem, bar, diag, half, oval, bowl, dot };
  }

  const DEF = {};
  const def = (ch, fn) => { DEF[ch] = fn; };

  /* ---------- formes partagées ---------- */
  function shapeC(k, c, h, width, x = 0) {
    const { a, b, ov, S } = k, x0 = x + a, x1 = x + width - a, mx = (x0 + x1) / 2;
    S([[x1, h / 2, 'v'], [mx, h + ov - b, 'h'], [x0, h / 2, 'v'], [mx, -ov + b, 'h'], [x1, h / 2, 'v']], { e: ['o', 'o'], ap: [1, 1], ball: [x === 0 && h === c.X, 0] });
  }
  function shapeS(k, c, h, width) {
    const { a, b, ov, S } = k, top = h + ov - b, bot = -ov + b, ym = h * 0.51, mx = width / 2;
    const yu = (top + ym) / 2, yl = (ym + bot) / 2, inset = width * 0.04;
    S([[width - a - inset, yu, 'v'], [mx, top, 'h'], [a + inset, yu, 'v'], [mx, ym, 'h', (c.V + c.T) / 2], [width - a, yl, 'v'], [mx, bot, 'h'], [a, yl, 'v']],
      { e: ['o', 'o'], ap: [1, 1] });
  }
  function shapeU(k, c, h, width, rstem) {
    const { a, b, ov, S, stem } = k, mx = width / 2, ry = Math.min(h * 0.45, width * 0.52);
    if (rstem) {
      S([[a, h, 'c'], [a, ry, 'v'], [mx, -ov + b, 'h'], [width - a, ry, 'v', c.V * (1 - c.taper)]], { e: ['f', 'n'] });
      stem(width - a, 0, h);
    } else S([[a, h, 'c'], [a, ry, 'v'], [mx, -ov + b, 'h'], [width - a, ry, 'v'], [width - a, h, 'c']], { e: ['f', 'f'] });
  }
  function shoulder(k, c, x0, x1, h, end) {
    const { b, ov, S } = k, mx = (x0 + x1) / 2, ry = Math.min(h * 0.42, (x1 - x0) * 0.62);
    const n = [[x0, h - ry - b, 'v', c.V * (1 - c.taper)], [mx, h + ov - b, 'h'], [x1, h - ry, 'v']];
    if (!end) n.push([x1, 0, 'c']);
    S(n, end ? { e: ['n', 'o'], ap: [0, 1], ball: [0, 1] } : { e: ['n', 'f'] });
  }
  /* découpe qui ramène un apex ou un vertex à la forme voulue */
  function trimTip(k, c, xl0, xl1, xr0, xr1, base, tip, W) {
    const L = root.Engine.line, sign = tip > base ? 1 : -1, far = 400;
    const poly = pts => k.g.cuts.push(pts.map((p, i) => L(p, pts[(i + 1) % pts.length])));
    const y0 = base + (tip - base) * 0.45, y1 = tip + sign * 3;
    const at = (x0, x1, y) => x0 + (x1 - x0) * (y - base) / (tip - base);
    for (const [x0, x1, dir] of [[xl0, xl1, -1], [xr0, xr1, 1]])
      poly([[at(x0, x1, y0), y0], [at(x0, x1, y1), y1], [at(x0, x1, y1) + dir * far, y1], [at(x0, x1, y0) + dir * far, y0]]);
    if (c.apexRound > 0.02) {
      const r = Math.max(14, W * 0.55) * c.apexRound;
      for (const [x0, x1, dir] of [[xl0, xl1, 1], [xr0, xr1, -1]]) {
        const P0 = [at(x0, x1, tip - sign * r), tip - sign * r], C = [x1, tip], P1 = [x1 + dir * Math.min(r, W / 2), tip];
        const out = [x1 - dir * 30, tip + sign * 4];
        k.g.cuts.push([[P0, root.Engine.lerp(P0, C, 0.6), root.Engine.lerp(P1, C, 0.6), P1], L(P1, out), L(out, P0)]);
      }
    }
  }
  const vee = (k, c, h, width, up) => { // V (ou A si up)
    const { diag, half } = k, m = width / 2;
    const hl = half(m, h, up), hr = half(m, h, !up), sharp = Math.max(c.apexRound, 1 - Math.min(1, c.apexW / 0.8)), end = up ? 0 : h;
    const tip = up ? h + c.ov * (0.3 + 0.6 * sharp) : -c.ov * (0.3 + 0.6 * sharp);
    const W = Math.max(2, c.V * (c.apexW + (1 - c.apexW) * c.apexRound));
    const tl = m - W / 2 + hl, tr = m + W / 2 - hr;
    diag(hl, end, tl, tip, up, { ser: [null, 'n'] });
    diag(width - hr, end, tr, tip, !up, { ser: [null, 'n'] });
    trimTip(k, c, 0, m - W / 2, width, m + W / 2, end, tip, W);
    return { hl, hr, m, tip, tl, tr };
  };

  /* ---------- capitales ---------- */
  const caps = {
    A(k, c) { const w = k.W(640), H = c.H, v = vee(k, c, H, w, true), y = H * 0.3, t = y / v.tip;
      k.bar(y, v.hl + (v.tl - v.hl) * t, w - v.hr - (w - v.hr - v.tr) * t, { e: ['n', 'n'] }); k.g.l = k.g.r = 'd'; return w; },
    B(k, c) { const { a, b, stem, bowl } = k, H = c.H, w = k.W(500), ym = H * 0.52; stem(a, 0, H);
      bowl(a, w - a - w * 0.06, ym, H - b); bowl(a, w - a, b, ym); k.g.r = 'r'; return w; },
    C(k, c) { const w = k.W(620); shapeC(k, c, c.H, w); k.g.l = k.g.r = 'r'; return w; },
    D(k, c) { const { a, b, stem, bowl } = k, H = c.H, w = k.W(600); stem(a, 0, H); bowl(a, w - a, b, H - b, 0.6); k.g.r = 'r'; return w; },
    E(k, c) { const { a, b, stem, bar } = k, H = c.H, w = k.W(470); stem(a, 0, H);
      bar(H - b, a, w * 0.97); bar(H * 0.52, a, w * 0.88); bar(b, a, w); return w; },
    F(k, c) { const { a, b, stem, bar } = k, H = c.H, w = k.W(450); stem(a, 0, H); bar(H - b, a, w); bar(H * 0.48, a, w * 0.9); return w; },
    G(k, c) { const { a, b, ov, S, bar, stem } = k, H = c.H, w = k.W(650), mx = w / 2;
      S([[w - a, H / 2, 'v'], [mx, H + ov - b, 'h'], [a, H / 2, 'v'], [mx, -ov + b, 'h'], [w - a, H * 0.4, 'v']], { e: ['o', 'n'], ap: [1, 0] });
      stem(w - a, 0, H * 0.45, { e: ['f', 'n'], ser: ['r'] }); bar(H * 0.45 - b, mx + 10, w - a, { e: ['v', 'n'], noser: true }); k.g.l = 'r'; return w; },
    H(k, c) { const { a, stem, bar } = k, H = c.H, w = k.W(590); stem(a, 0, H); stem(w - a, 0, H); bar(H * 0.52, a, w - a, { e: ['n', 'n'] }); return w; },
    I(k, c) { k.stem(k.a, 0, c.H); return c.V; },
    J(k, c) { const { a, b, ov, S } = k, H = c.H, w = k.W(380), r = Math.min(H * 0.32, w * 0.55);
      S([[w - a, H, 'c'], [w - a, r, 'v'], [w / 2, -ov + b, 'h'], [a, r, 'v']], { e: ['f', 'o'], ap: [0, 1] }); k.g.l = 'd'; return w; },
    K(k, c) { const { a, stem, diag, half } = k, H = c.H, w = k.W(560); stem(a, 0, H);
      diag(a, H * 0.34, w - half(w - a, H * 0.66, true), H, true, { e: ['n', 'f'] });
      const h2 = half(w * 0.6, H * 0.6); diag(w - h2, 0, w * 0.34, H * 0.57, false, { e: ['f', 'n'] }); k.g.r = 'd'; return w; },
    L(k, c) { const { a, b, stem, bar } = k, w = k.W(440); stem(a, 0, c.H); bar(b, a, w); k.g.r = 'd'; return w; },
    M(k, c) { const { a, stem, diag } = k, H = c.H, w = k.W(720), m = w / 2; stem(a, 0, H, { ser: [null, 'l'] }); stem(w - a, 0, H, { ser: [null, 'r'] });
      diag(a, H, m, H * 0.16, false, { e: ['f', 'f'], noser: true }); diag(w - a, H, m, H * 0.16, true, { noser: true }); return w; },
    N(k, c) { const { a, stem, diag } = k, H = c.H, w = k.W(610); stem(a, 0, H, { ser: [null, 'l'] }); stem(w - a, 0, H);
      diag(a, H, w - a, 0, false, { noser: true }); return w; },
    O(k, c) { const { a, b, ov, oval } = k, w = k.W(670); oval(a, w - a, -ov + b, c.H + ov - b); k.g.l = k.g.r = 'r'; return w; },
    P(k, c) { const { a, b, stem, bowl } = k, H = c.H, w = k.W(500); stem(a, 0, H); bowl(a, w - a, H * 0.45, H - b); k.g.r = 'r'; return w; },
    Q(k, c) { const w = caps.O(k, c); k.diag(w * 0.56, c.H * 0.22, w - k.half(w * 0.4, c.H * 0.35) * 0.6, -c.H * 0.1, false, { e: ['o', 'f'], noser: true }); return w; },
    R(k, c) { const { a, b, stem, bowl, diag, half } = k, H = c.H, w = k.W(540), y = H * 0.46; stem(a, 0, H); bowl(a, w - a - w * 0.04, y, H - b);
      diag(w * 0.5, y, w - half(w * 0.4, y), 0, false, { e: ['f', 'f'], ser: ['n', null] }); return w; },
    S(k, c) { const w = k.W(500); shapeS(k, c, c.H, w); k.g.l = k.g.r = 'r'; return w; },
    T(k, c) { const { b, stem, bar } = k, H = c.H, w = k.W(540); stem(w / 2, 0, H - b, { e: ['f', 'n'] }); bar(H - b, 0, w, { e: ['v', 'v'] }); k.g.l = k.g.r = 'd'; return w; },
    U(k, c) { const w = k.W(580); shapeU(k, c, c.H, w); return w; },
    V(k, c) { const w = k.W(620); vee(k, c, c.H, w); k.g.l = k.g.r = 'd'; return w; },
    W(k, c) { const { diag, half } = k, H = c.H, w = k.W(920), h = half(w / 4, H), ht = half(w / 4, H, true), x1 = w * 0.29, x3 = w * 0.71;
      diag(h, H, x1, -c.ov * 0.4, false); diag(x1, -c.ov * 0.4, w / 2, H * 0.92, true, { noser: true });
      diag(w / 2, H * 0.92, x3, -c.ov * 0.4, false, { noser: true }); diag(x3, -c.ov * 0.4, w - ht, H, true, { e: ['f', 'f'] }); k.g.l = k.g.r = 'd'; return w; },
    X(k, c) { const { diag, half } = k, H = c.H, w = k.W(580), h = half(w, H), t = half(w, H, true);
      const i = w * c.xcross; diag(h + i, H, w - h, 0, false); diag(t, 0, w - t - i, H, true); k.g.l = k.g.r = 'd'; return w; },
    Y(k, c) { const { diag, half, stem } = k, H = c.H, w = k.W(580), m = w / 2, h = half(m, H / 2), t = half(m, H / 2, true);
      diag(h, H, m, H * 0.44, false, { e: ['f', 'n'] }); diag(w - t, H, m, H * 0.44, true, { e: ['f', 'n'] }); stem(m, 0, H * 0.48, { e: ['f', 'n'] }); k.g.l = k.g.r = 'd'; return w; },
    Z(k, c) { const { b, bar, diag, half } = k, H = c.H, w = k.W(520), h = half(w, H);
      bar(H - b, w * 0.03, w - 4, { e: ['v', 'n'] }); bar(b, 4, w, { e: ['n', 'v'] }); diag(w - h, H, h, 0, false, { noser: true }); return w; }
  };

  /* ---------- bas-de-casse ---------- */
  const lower = {
    a(k, c) { const { a, b, ov, S, stem, oval } = k, X = c.X, w = k.W(430), x1 = w - a;
      if (c.single) { oval(a, x1, -ov + b, X + ov - b); stem(x1, 0, X); k.g.l = 'r'; return w; }
      const ry = X * 0.3, ybar = X * 0.57;
      S([[a + w * 0.05, X - ry, 'v'], [w / 2 + 6, X + ov - b, 'h'], [x1, X - ry, 'v'], [x1, 0, 'c']], { e: ['o', 'f'], ap: [1, 0], ser: [null, 'r'], ball: [1, 0] });
      S([[x1, ybar, 'c'], [w * 0.52, ybar, 'h'], [a, (ybar - ov) / 2, 'v'], [w * 0.47, -ov + b, 'h'], [x1, X * 0.25, 'v']], {});
      return w; },
    b(k, c) { const { a, b, ov, stem, oval } = k, w = k.W(480); stem(a, 0, c.A, { ser: ['l', 'l'] }); oval(a, w - a, -ov + b, c.X + ov - b, { join: 'l' }); k.g.r = 'r'; return w; },
    c(k, c) { const w = k.W(430); shapeC(k, c, c.X, w); k.g.l = k.g.r = 'r'; return w; },
    d(k, c) { const { a, b, ov, stem, oval } = k, w = k.W(480); oval(a, w - a, -ov + b, c.X + ov - b, { join: 'r' }); stem(w - a, 0, c.A, { ser: ['r', 'l'] }); k.g.l = 'r'; return w; },
    e(k, c) { const { a, b, ov, S, bar } = k, X = c.X, w = k.W(450), mx = w / 2, y = X * 0.52;
      S([[w - a, y, 'v'], [mx, X + ov - b, 'h'], [a, X / 2, 'v'], [mx, -ov + b, 'h'], [w - a, X * 0.42, 'v']], { e: ['n', 'o'], ap: [0, 1] });
      bar(y, a, w - 1, { e: ['n', 'n'] }); k.g.l = k.g.r = 'r'; return w; },
    f(k, c) { const { a, b, S, bar } = k, A = c.A, w = k.W(300), x = Math.max(a, w * 0.27), rx = w - x, ry = Math.min(rx * 1.1, A * 0.25);
      S([[x, 0, 'c'], [x, A - ry, 'v'], [x + rx * 0.75, A - b, 'h'], [x + rx + rx * 0.3, A - ry, 'v']], { e: ['f', 'o'], ap: [0, 1], ball: [0, 1] });
      bar(c.X - b, 0, w * 0.92, { e: ['v', 'v'], noser: true }); k.g.r = 'd'; return w; },
    g(k, c) { const { a, b, ov, S, oval } = k, w = k.W(470), x1 = w - a, ry = Math.min(c.D * 0.75, w * 0.4), D = -c.D;
      oval(a, x1, -ov + b, c.X + ov - b);
      S([[x1, c.X, 'c'], [x1, D + ry, 'v'], [w / 2, D + b, 'h'], [a + w * 0.04, D + ry, 'v']], { e: ['f', 'o'], ap: [0, 1], ser: ['r'], ball: [0, 1] }); k.g.l = 'r'; return w; },
    h(k, c) { const { a, stem } = k, w = k.W(460); stem(a, 0, c.A, { ser: ['b', 'l'] }); shoulder(k, c, a, w - a, c.X); return w; },
    i(k, c) { const { a, stem, dot } = k; stem(a, 0, c.X, { ser: ['b', 'l'] }); if (!c.nodot) dot(a, c.X + c.dotGap + c.dotSize / 2); return c.V; },
    j(k, c) { const { a, b, S, dot } = k, w = k.W(190), x = w - a, D = -c.D, ry = Math.min(c.D * 0.6, w * 0.6);
      S([[x, c.X, 'c'], [x, D + ry, 'v'], [x - w * 0.5, D + b, 'h'], [0, D + ry, 'v']], { e: ['f', 'o'], ap: [0, 1], ser: ['l'], ball: [0, 1] });
      if (!c.nodot) dot(x, c.X + c.dotGap + c.dotSize / 2); k.g.l = 'd'; return w; },
    k(k, c) { const { a, stem, diag, half } = k, X = c.X, w = k.W(440); stem(a, 0, c.A, { ser: ['b', 'l'] });
      diag(a, X * 0.3, w - half(w - a, X * 0.7, true), X, true, { e: ['n', 'f'] });
      diag(w - half(w * 0.6, X * 0.6), 0, w * 0.36, X * 0.55, false, { e: ['f', 'n'] }); k.g.r = 'd'; return w; },
    l(k, c) { k.stem(k.a, 0, c.A, { ser: ['b', 'l'] }); return c.V; },
    m(k, c) { const { a, stem } = k, w = k.W(720), m = w / 2; stem(a, 0, c.X, { ser: ['b', 'l'] }); shoulder(k, c, a, m, c.X); shoulder(k, c, m, w - a, c.X); return w; },
    n(k, c) { const { a, stem } = k, w = k.W(460); stem(a, 0, c.X, { ser: ['b', 'l'] }); shoulder(k, c, a, w - a, c.X); return w; },
    o(k, c) { const { a, b, ov, oval } = k, w = k.W(480); oval(a, w - a, -ov + b, c.X + ov - b); k.g.l = k.g.r = 'r'; return w; },
    p(k, c) { const { a, b, ov, stem, oval } = k, w = k.W(480); stem(a, -c.D, c.X, { ser: ['b', 'l'] }); oval(a, w - a, -ov + b, c.X + ov - b, { join: 'l' }); k.g.r = 'r'; return w; },
    q(k, c) { const { a, b, ov, stem, oval } = k, w = k.W(480); oval(a, w - a, -ov + b, c.X + ov - b, { join: 'r' }); stem(w - a, -c.D, c.X, { ser: ['b', 'r'] }); k.g.l = 'r'; return w; },
    r(k, c) { const { a, stem } = k, w = Math.max(k.W(320), c.V * 2.7); stem(a, 0, c.X, { ser: ['b', 'l'] }); shoulder(k, c, a, w - a + 8, c.X, true); k.g.r = 'd'; return w; },
    s(k, c) { const w = k.W(390); shapeS(k, c, c.X, w); k.g.l = k.g.r = 'r'; return w; },
    t(k, c) { const { a, b, ov, S, bar } = k, w = k.W(300), x = Math.max(a, w * 0.27), rx = w - x, ry = Math.min(rx, c.X * 0.35);
      S([[x, c.X + (c.A - c.X) * 0.6, 'c'], [x, ry, 'v'], [x + rx * 0.65, -ov + b, 'h'], [w + rx * 0.2, ry, 'v']], { e: ['f', 'o'], ap: [0, 1], noser: true });
      bar(c.X - b, 0, w * 0.93, { e: ['v', 'v'], noser: true }); k.g.r = 'd'; return w; },
    u(k, c) { const w = k.W(460); shapeU(k, c, c.X, w, true); return w; },
    v(k, c) { const w = k.W(460); vee(k, c, c.X, w); k.g.l = k.g.r = 'd'; return w; },
    w(k, c) { const { diag, half } = k, X = c.X, w = k.W(680), h = half(w / 4, X), t = half(w / 4, X, true), x1 = w * 0.29, x3 = w * 0.71;
      diag(h, X, x1, -c.ov * 0.4, false); diag(x1, -c.ov * 0.4, w / 2, X * 0.95, true, { noser: true });
      diag(w / 2, X * 0.95, x3, -c.ov * 0.4, false, { noser: true }); diag(x3, -c.ov * 0.4, w - t, X, true); k.g.l = k.g.r = 'd'; return w; },
    x(k, c) { const { diag, half } = k, X = c.X, w = k.W(440), h = half(w, X), t = half(w, X, true);
      const i = w * c.xcross; diag(h + i, X, w - h, 0, false); diag(t, 0, w - t - i, X, true); k.g.l = k.g.r = 'd'; return w; },
    y(k, c) { const { diag, half } = k, X = c.X, w = k.W(460), h = half(w / 2, X), t = half(w / 2, X, true), m = w / 2 + 8;
      diag(h, X, m, 0, false, { e: ['f', 'f'], noser: false }); diag(w - t, X, m - (w - t - m) * c.D / X, -c.D, true); k.g.l = k.g.r = 'd'; return w; },
    z(k, c) { const { b, bar, diag, half } = k, X = c.X, w = k.W(400), h = half(w, X);
      bar(X - b, w * 0.02, w - 4, { e: ['v', 'n'] }); bar(b, 4, w, { e: ['n', 'v'] }); diag(w - h, X, h, 0, false, { noser: true }); return w; }
  };
  for (const [ch, f] of Object.entries(caps)) def(ch, f);
  for (const [ch, f] of Object.entries(lower)) def(ch, f);

  /* ---------- chiffres : h = hauteur, y = décalage vertical ---------- */
  const figures = {
    0(k, c, h, w) { k.oval(k.a, w - k.a, -c.ov + k.b, h + c.ov - k.b); k.g.l = k.g.r = 'r'; },
    1(k, c, h, w) { const x = w * 0.62, L = root.Engine.line, t = Math.max(c.T, c.Di), x0 = x - c.V / 2;
      k.stem(x, 0, h, { ser: ['b', 'n'] });
      const pts = [[x, h], [x0, h], [w * 0.1, h * 0.79], [w * 0.1 + t * 0.35, h * 0.79 - t * 0.95], [x0 + 1, h - t * 1.35], [x, h - t * 1.35]];
      k.g.polys.push(pts.map((p, i) => L(p, pts[(i + 1) % pts.length]))); },
    2(k, c, h, w) { const { a, b, ov, S, bar } = k, ry = h * 0.27;
      S([[a + w * 0.03, h - ry, 'v'], [w / 2, h + ov - b, 'h'], [w - a, h - ry, 'v'], [k.half(w * 0.8, h - ry, true) + 4, 0, 'c']], { e: ['o', 'f'], ap: [1, 0], ser: [null, 'n'] });
      bar(b, 0, w, { e: ['n', 'v'] }); },
    3(k, c, h, w) { const { a, b, ov, S } = k, top = h + ov - b, ym = h * 0.52, bot = -ov + b, yu = (top + ym) / 2, yl = (ym + bot) / 2;
      S([[a + w * 0.04, yu, 'v'], [w * 0.48, top, 'h'], [w - a - w * 0.05, yu, 'v'], [w * 0.46, ym, 'h'], [w * 0.28, ym, 'c']], { e: ['o', 'n'], ap: [1, 0] });
      S([[w * 0.28, ym, 'c'], [w * 0.46, ym, 'h'], [w - a, yl, 'v'], [w * 0.48, bot, 'h'], [a, yl, 'v']], { e: ['n', 'o'], ap: [0, 1] }); },
    4(k, c, h, w) { const { b, stem, bar, diag } = k, x = w * 0.72, y = h * 0.27;
      stem(x, 0, h, { ser: ['b'] }); diag(x - k.a * 0.3, h, k.a * 0.7, y, true, { e: ['f', 'n'], noser: true }); bar(y, 0, w, { e: ['n', 'v'], noser: true }); },
    5(k, c, h, w) { const { a, b, ov, S, bar, diag } = k, y = h * 0.6;
      bar(h - b, a, w * 0.92); diag(a + w * 0.08, h, a + w * 0.01, y * 0.93, true, { e: ['f', 'n'], noser: true });
      S([[a + w * 0.01, y * 0.93, 'c'], [w * 0.5, y, 'h'], [w - a, y / 2, 'v'], [w * 0.47, -ov + b, 'h'], [a, y * 0.5, 'v']], { e: ['n', 'o'], ap: [0, 1] }); },
    6(k, c, h, w) { const { a, b, ov, S, oval } = k, yt = h * 0.6;
      oval(a, w - a, -ov + b, yt, { shift: 0 });
      S([[w - a - w * 0.04, h * 0.74, 'v'], [w * 0.57, h + ov - b, 'h'], [a, yt * 0.55, 'v'], [a, (yt - ov) / 2, 'c']], { e: ['o', 'n'], ap: [1, 0] }); k.g.l = k.g.r = 'r'; },
    7(k, c, h, w) { const { b, bar, diag, half } = k; bar(h - b, 0, w, { e: ['v', 'n'] }); diag(w - half(w * 0.7, h), h, w * 0.3, 0, false); },
    8(k, c, h, w) { const { a, b, ov, oval } = k, ym = h * 0.52; oval(a + w * 0.04, w - a - w * 0.04, ym, h + ov - b); oval(a, w - a, -ov + b, ym); k.g.l = k.g.r = 'r'; },
    9(k, c, h, w) { figures[6](k, c, h, w);
      const turn = p => [w - p[0], h - p[1], p[2], p[3]];
      for (const s of k.g.strokes) s.n = s.n.map(turn); }
  };
  const OSF = { 0: 'x', 1: 'x', 2: 'x', 3: 'd', 4: 'd', 5: 'd', 6: 'a', 7: 'd', 8: 'a', 9: 'd' };
  for (let d = 0; d <= 9; d++) def(String(d), (k, c) => {
    const w = k.W(d === 1 ? 330 : 500);
    let h = c.H, y = 0;
    if (c.onum) {
      if (OSF[d] === 'x') h = c.X;
      else if (OSF[d] === 'a') h = c.A;
      else { h = c.X + c.D * 0.85; y = -c.D * 0.85; }
    }
    figures[d](k, c, h, w);
    if (y) for (const s of k.g.strokes) s.n = s.n.map(p => [p[0], p[1] + y, p[2], p[3]]);
    return w;
  });

  /* ---------- ponctuation et symboles ---------- */
  const comma = (k, c, x, y) => { // goutte + queue ; y = centre du point
    const d = k.dot(x, y), r = d / 2, P = (px, py) => [px, py];
    const A = P(x + r, y), B = P(x - r * 0.55, y - d * 1.35), C = P(x - r * 0.75, y - d * 1.1), D = P(x + r * 0.05, y - r * 0.6);
    k.g.polys.push([[A, [x + r, y - d * 0.75], [x + r * 0.4, y - d * 1.15], B], root.Engine.line(B, C), [C, [x - r * 0.1, y - d * 0.85], [x + r * 0.15, y - r], D], root.Engine.line(D, A)]);
  };
  const mid = c => c.caseOn ? c.H / 2 : c.X / 2;
  const D2 = c => c.dotSize;

  def('.', (k, c) => { const d = D2(c); k.dot(d / 2, d / 2); return d; });
  def(',', (k, c) => { const d = D2(c); comma(k, c, d / 2, d / 2); return d; });
  def(':', (k, c) => { const d = D2(c); k.dot(d / 2, d / 2); k.dot(d / 2, (c.caseOn ? c.H : c.X) - d / 2 - (c.caseOn ? c.H * 0.14 : 0)); return d; });
  def(';', (k, c) => { const d = D2(c); comma(k, c, d / 2, d / 2); k.dot(d / 2, (c.caseOn ? c.H * 0.86 : c.X) - d / 2); return d; });
  def('…', (k, c) => { const d = D2(c); for (let i = 0; i < 3; i++) k.dot(d / 2 + i * d * 2.2, d / 2); return d * 5.4; });
  def('·', (k, c) => { const d = D2(c); k.dot(d / 2, mid(c)); return d; });
  def('!', (k, c) => { const d = D2(c); k.dot(d / 2, d / 2); k.g.polys.push(taper(d / 2, c.H, d * 1.6, c.V * 1.05, c.V * 0.55)); return Math.max(d, c.V * 1.05); });
  function taper(x, top, bot, wt, wb) {
    const L = root.Engine.line, A = [x - wt / 2, top], B = [x + wt / 2, top], C = [x + wb / 2, bot], D = [x - wb / 2, bot];
    return [L(A, B), L(B, C), L(C, D), L(D, A)];
  }
  def('?', (k, c) => { const { a, b, ov, S, dot } = k, H = c.H, w = k.W(400), d = D2(c), ry = H * 0.24;
    S([[a, H - ry, 'v'], [w / 2, H + ov - b, 'h'], [w - a, H - ry, 'v'], [w / 2, H * 0.44, 'h'], [w / 2 - 1, H * 0.42, 'c']], { e: ['o', 'n'], ap: [1, 0] });
    k.stem(w / 2, H * 0.24, H * 0.445, { e: ['f', 'n'], noser: true }); dot(w / 2, d / 2); return w; });
  const tick = (k, c, x, straight) => {
    const d = D2(c), y = c.A - d / 2;
    if (straight) k.g.polys.push(taper(x, c.A, c.A - d * 2.3, c.V * 0.95, c.V * 0.55)); else comma(k, c, x, y);
  };
  def("'", (k, c) => { tick(k, c, c.V / 2, true); return c.V; });
  def('"', (k, c) => { tick(k, c, c.V / 2, true); tick(k, c, c.V * 2.1, true); return c.V * 2.6; });
  def('’', (k, c) => { const d = D2(c); tick(k, c, d / 2); return d; });
  def('“', (k, c) => { const d = D2(c); tick(k, c, d / 2); tick(k, c, d * 1.8); // virgules retournées
    const y = c.A - d * 1.2; const flip = p => [2 * ((d * 2.3) / 2) - p[0], 2 * y - p[1]];
    k.g.dots = k.g.dots.map(q => { const p = flip([q[0], q[1]]); return [p[0], p[1], q[2], q[3]]; });
    k.g.polys = k.g.polys.map(P => P.map(s => s.map(flip))); return d * 2.3; });
  def('”', (k, c) => { const d = D2(c); tick(k, c, d / 2); tick(k, c, d * 1.8); return d * 2.3; });

  const chevrons = (dir) => (k, c) => {
    const h = c.X * 0.68, w = k.W(130), y = mid(c), o = { e: ['o', 'o'], hw: c.T * 0.8, noser: true, scale: 0.82 };
    const gap = w + c.V * 0.55;
    for (let i = 0; i < 2; i++) {
      const x = i * gap + c.V / 3, tip = dir < 0 ? x : x + w, end = dir < 0 ? x + w : x;
      k.diag(end, y + h / 2, tip, y, false, Object.assign({}, o, { e: ['o', 'n'] }));
      k.diag(tip, y, end, y - h / 2, true, Object.assign({}, o, { e: ['n', 'o'] }));
    }
    return w + gap + c.V * 0.66;
  };
  def('«', chevrons(-1)); def('»', chevrons(1));
  def('<', (k, c) => { const w = k.W(400), y = c.H * 0.45, h = c.H * 0.46; k.diag(w, y + h / 2, c.V / 2, y, true, { e: ['v', 'n'], noser: true }); k.diag(c.V / 2, y, w, y - h / 2, true, { e: ['n', 'v'], noser: true }); return w; });
  def('>', (k, c) => { const w = k.W(400), y = c.H * 0.45, h = c.H * 0.46; k.diag(0, y + h / 2, w - c.V / 2, y, true, { e: ['v', 'n'], noser: true }); k.diag(w - c.V / 2, y, 0, y - h / 2, true, { e: ['n', 'v'], noser: true }); return w; });

  const paren = dir => (k, c) => {
    const w = k.W(190), a = k.a * 0.9, y = mid(c) + (c.caseOn ? 0 : c.X * 0.12), hh = (c.A + c.D) / 2 * 0.98;
    const x0 = dir < 0 ? w - a : a, x1 = dir < 0 ? a : w - a;
    k.S([[x0, y + hh, 'h'], [x1, y, 'v'], [x0, y - hh, 'h']], { e: ['v', 'v'], vw: c.V * 0.92, hw: c.T * 0.7, noser: true });
    return w;
  };
  def('(', paren(-1)); def(')', paren(1));
  const bracket = dir => (k, c) => {
    const w = k.W(180), y = mid(c) + (c.caseOn ? 0 : c.X * 0.12), hh = (c.A + c.D) / 2 * 0.98, x = dir < 0 ? k.a : w - k.a, x2 = dir < 0 ? w : 0;
    k.stem(x, y - hh, y + hh, { e: ['f', 'f'], noser: true });
    for (const yy of [y + hh - k.b, y - hh + k.b]) k.bar(yy, x, x2, { noser: true });
    return w;
  };
  def('[', bracket(-1)); def(']', bracket(1));

  const flat = (width, yf, th) => (k, c) => { const w = k.W(width); k.bar(yf(c), 0, w, { e: ['v', 'v'], noser: true, hw: th ? c.T * th : 0 }); return w; };
  def('-', flat(260, mid)); def('–', flat(500, mid)); def('—', flat(880, mid)); def('_', flat(500, c => -c.D * 0.5));
  def('/', (k, c) => { const w = k.W(350), h = k.half(w, c.A); k.diag(h, -c.D * 0.4, w - h, c.A, true, { e: ['f', 'f'], noser: true, w: 'h' }); return w; });
  def('\\', (k, c) => { const w = k.W(350), h = k.half(w, c.A); k.diag(h, c.A, w - h, -c.D * 0.4, true, { noser: true, w: 'h' }); return w; });

  const math = c => ({ y: c.H * 0.45, o: { e: ['v', 'v'], noser: true } });
  def('+', (k, c) => { const w = k.W(460), m = math(c); k.bar(m.y, 0, w, m.o); k.stem(w / 2, m.y - w / 2, m.y + w / 2, { noser: true, vw: c.T }); return w; });
  def('−', (k, c) => { const w = k.W(460), m = math(c); k.bar(m.y, 0, w, m.o); return w; });
  def('=', (k, c) => { const w = k.W(460), m = math(c), g = c.T * 0.5 + c.H * 0.09; k.bar(m.y + g, 0, w, m.o); k.bar(m.y - g, 0, w, m.o); return w; });
  def('×', (k, c) => { const w = k.W(380), m = math(c), o = { e: ['o', 'o'], noser: true, w: 'h' };
    k.diag(0, m.y - w / 2, w, m.y + w / 2, true, o); k.diag(0, m.y + w / 2, w, m.y - w / 2, true, o); return w; });
  def('*', (k, c) => { const w = k.W(300), r = w / 2, y = c.H - r, o = { e: ['o', 'o'], noser: true, scale: 0.8 };
    for (let i = 0; i < 3; i++) { const g = Math.PI / 2 + i * Math.PI / 3; k.S([[r - Math.cos(g) * r, y - Math.sin(g) * r, 'c'], [r + Math.cos(g) * r, y + Math.sin(g) * r, 'c']], o); } return w; });
  def('°', (k, c) => { const r = c.H * 0.14, t = c.T * 0.75; k.oval(t / 2, r * 2 - t / 2, c.H - r * 2 + t / 2, c.H - t / 2, { shift: 0, hw: t, vw: t }); return r * 2; });
  def('#', (k, c) => { const w = k.W(520), H = c.H, o = { noser: true, w: 'h' };
    for (const x of [w * 0.2, w * 0.62]) k.diag(x, 0, x + w * 0.18, H, true, o);
    for (const y of [H * 0.32, H * 0.68]) k.bar(y, y < H / 2 ? 0 : w * 0.06, y < H / 2 ? w * 0.94 : w, { e: ['v', 'v'], noser: true }); return w; });
  def('%', (k, c) => { const w = k.W(720), H = c.H, r = w * 0.19, t = c.T * 0.8, v = c.V * 0.8, o = { shift: 0, hw: t, vw: v };
    k.oval(v / 2, 2 * r, H * 0.55, H - t / 2, o); k.oval(w - 2 * r, w - v / 2, t / 2, H * 0.45, o);
    k.diag(w * 0.22, 0, w * 0.78, H, true, { noser: true, w: 'h' }); return w; });
  def('&', (k, c) => { const { a, b, ov, S } = k, H = c.H, w = k.W(600), top = H + ov - b, bot = -ov + b;
    const ux = w * 0.38, ur = w * 0.21, uy = H * 0.77;
    S([[w - a * 0.6, H * 0.4, 'v'], [w * 0.4, bot, 'h'], [a, H * 0.24, 'v'], [ux, H * 0.54, 'h', c.T], [ux + ur, uy, 'v'], [ux, top, 'h'], [ux - ur, uy, 'v'], [w * 0.97, 0, 'c']], { e: ['o', 'f'], noser: true });
    return w; });
  def('@', (k, c) => { const { S } = k, H = c.H, w = k.W(820), t = c.T * 0.75, v = c.V * 0.7, cy = H * 0.4, ry = H * 0.55, mx = w / 2;
    k.oval(w * 0.3, w * 0.64, cy - ry * 0.45, cy + ry * 0.45, { shift: 0, hw: t, vw: v });
    S([[w * 0.64, cy + ry * 0.48, 'c'], [w * 0.64, cy - ry * 0.2, 'v'], [w * 0.76, cy - ry * 0.45, 'h'], [w - v / 2, cy, 'v'], [mx, cy + ry, 'h'], [v / 2, cy, 'v'], [mx, cy - ry, 'h'], [w * 0.78, cy - ry * 0.82, 'v']],
      { e: ['o', 'o'], hw: t, vw: v, noser: true }); return w; });
  def('$', (k, c) => { const w = k.W(480); shapeS(k, c, c.H, w); k.stem(w / 2, -c.H * 0.1, c.H * 1.1, { noser: true, scale: 0.6 }); k.g.l = k.g.r = 'r'; return w; });
  def('€', (k, c) => { const w = k.W(540), H = c.H, x = w * 0.1; shapeC(k, c, H, w - x, x);
    for (const y of [H * 0.6, H * 0.4]) k.bar(y, 0, w * 0.66, { e: ['v', 'v'], noser: true, hw: c.T * 0.8 }); return w; });
  def('£', (k, c) => { const { a, b, ov, S, bar } = k, H = c.H, w = k.W(480), x = w * 0.3, ry = H * 0.24;
    S([[w - a, H - ry, 'v'], [w * 0.62, H + ov - b, 'h'], [x, H - ry, 'v'], [x, b, 'c']], { e: ['o', 'n'], ap: [1, 0] });
    bar(b, a * 0.2, w, { e: ['v', 'v'] }); bar(H * 0.46, w * 0.08, w * 0.72, { e: ['v', 'v'], noser: true }); return w; });

  /* ---------- ligatures ---------- */
  function join(k, c, A, B, overlap) {
    const k1 = kit(c), k2 = kit(c), w1 = DEF[A](k1, c), w2 = DEF[B](k2, c), dx = w1 - overlap;
    k.g.strokes.push(...k1.g.strokes, ...k2.g.strokes.map(s => Object.assign(s, { n: s.n.map(p => [p[0] + dx, p[1], p[2], p[3]]) })));
    k.g.l = k1.g.l; k.g.r = k2.g.r; return dx + w2;
  }
  def('œ', (k, c) => join(k, c, 'o', 'e', c.V));
  def('æ', (k, c) => join(k, c, 'a', 'e', c.V));
  const eArms = (k, c, x, w) => { const H = c.H; k.stem(x, 0, H, { ser: [null, 'l'] });
    k.bar(H - k.b, x, w * 0.98); k.bar(H * 0.52, x, x + (w - x) * 0.86); k.bar(k.b, x, w); };
  def('Œ', (k, c) => { const { a, b, ov, S } = k, H = c.H, x = k.W(470), w = x + k.W(370);
    S([[x, H - b, 'c'], [x * 0.6, H + ov - b, 'h'], [a, H / 2, 'v'], [x * 0.6, -ov + b, 'h'], [x, b, 'c']], {});
    eArms(k, c, x, w); k.g.l = 'r'; return w; });
  def('Æ', (k, c) => { const H = c.H, x = k.W(440), w = x + k.W(360), h = k.half(x, H, true), y = H * 0.3;
    k.diag(h, 0, x - k.a * 0.3, H, true, { e: ['f', 'f'] });
    k.bar(y, h + (x - h) * y / H, x, { e: ['n', 'n'] });
    eArms(k, c, x, w); k.g.l = 'd'; return w; });

  /* ---------- diacritiques ---------- */
  const MARKS = { '\u0301': 'acute', '\u0300': 'grave', '\u0302': 'circ', '\u0308': 'trema', '\u0327': 'ced', '\u0303': 'tilde' };
  function addMark(k, c, type, w, top, isCap) {
    const L = root.Engine.line, cx = w / 2, sc = c.accW, V = Math.min(c.V, 130) * sc, gap = isCap ? c.accGapUC : c.accGapLC;
    const hh = c.X * 0.24 * (isCap ? c.accFlat : 1), y0 = top + gap, y1 = y0 + hh;
    const poly = pts => k.g.polys.push(pts.map((p, i) => L(p, pts[(i + 1) % pts.length])));
    const wide = c.X * 0.26 * c.wf;
    if (type === 'acute') poly([[cx - V * 0.45, y0], [cx + wide * 0.45 - V * 0.6, y1], [cx + wide * 0.45 + V * 0.6, y1], [cx + V * 0.3, y0]]);
    else if (type === 'grave') poly([[cx + V * 0.45, y0], [cx - wide * 0.45 + V * 0.6, y1], [cx - wide * 0.45 - V * 0.6, y1], [cx - V * 0.3, y0]]);
    else if (type === 'circ') poly([[cx - wide * 0.65 - V * 0.35, y0], [cx - V * 0.45, y1], [cx + V * 0.45, y1], [cx + wide * 0.65 + V * 0.35, y0], [cx + wide * 0.65 - V * 0.55, y0], [cx, y1 - hh * 0.45], [cx - wide * 0.65 + V * 0.55, y0]]);
    else if (type === 'trema') { const d = c.dotSize * 0.88; for (const s of [-1, 1]) k.g.dots.push([cx + s * Math.max(d * 0.95, wide * 0.55), y0 + d / 2, d, d]); }
    else if (type === 'tilde') k.S([[cx - wide, y0 + hh * 0.15, 'v'], [cx - wide * 0.45, y0 + hh * 0.75, 'h'], [cx + wide * 0.45, y0 + hh * 0.2, 'h'], [cx + wide, y0 + hh * 0.8, 'v']], { e: ['o', 'o'], hw: c.T * 0.85 * sc, vw: V * 0.8, noser: true });
    else if (type === 'ced') {
      const d = c.ced, t = c.T * 0.8 * sc + 6;
      poly([[cx - V * 0.25, 2], [cx + V * 0.35, 2], [cx + V * 0.05, -d * 0.4], [cx - V * 0.45, -d * 0.4]]);
      k.S([[cx - V * 0.3, -d * 0.38, 'c'], [cx + 4, -d * 0.38, 'h'], [cx + wide * 0.4, -d * 0.66, 'v'], [cx - 4, -d + t / 2, 'h'], [cx - wide * 0.45, -d + t / 2 + 4, 'c']], { e: ['n', 'o'], hw: t, vw: V * 0.85, noser: true });
    }
  }

  /* ch -> description du glyphe, ou null */
  function build(ch, c) {
    const dec = ch.normalize('NFD');
    let base = dec[0], marks = [...dec.slice(1)].map(m => MARKS[m]).filter(Boolean);
    if (ch === "'") base = "'";
    const fn = DEF[base] || DEF[ch];
    if (!fn) return null;
    const above = marks.filter(m => m !== 'ced');
    const lcase = base !== base.toUpperCase();
    const ctx = Object.assign({}, c, { nodot: above.length > 0 });
    const k = kit(ctx);
    let w = fn(k, ctx);
    if (marks.length) {
      const top = lcase ? c.X : c.H;
      for (const m of marks) addMark(k, ctx, m, base === 'a' && !c.single ? w * 1.02 : w, top, !lcase);
    }
    k.g.w = w;
    return k.g;
  }

  const REPERTOIRE = ('ABCDEFGHIJKLMNOPQRSTUVWXYZÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŒÆÑ' +
    'abcdefghijklmnopqrstuvwxyzàâäçéèêëîïôöùûüœæñ' +
    '0123456789.,:;!?…·\'"’“”«»()[]-–—_/\\+−×=<>*°#%&@$€£');

  root.Glyphs = { build, REPERTOIRE };
})(typeof window !== 'undefined' ? window : globalThis);
