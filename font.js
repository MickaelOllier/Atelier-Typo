/* Paramètres utilisateur -> glyphes prêts à dessiner (contours + chasses + crénage). */
(function (root) {
  'use strict';

  const DEFAULTS = {
    xh: 510, cap: 700, asc: 750, desc: 230, ov: 12,
    stem: 84, hratio: 86, capstem: 108, contrast: 1.3, slant: 0, ital: false, aperture: 55, wdth: 100, opsz: 14,
    tension: 58, chamfer: 50,
    round: 0, cut: 'perp', cutAngle: 30, soft: 0, trap: 0,
    serifLen: 55, serifH: 30, bracket: 30, dotShape: 100, dotSize: 108,
    jitter: 0, waist: 0, stemVar: 0, axisShift: 0, rough: 0, variants: 1, seed: 1,
    lsb: 60, rsbRound: 55, space: 240, tracking: 0, leading: 1.25, kern: 100,
    smallCaps: false, scHeight: 7, caseOn: false, figures: 'lnum', tnum: false,
    accW: 82, accGapLC: 60, accGapUC: 35, accFlat: 75, ced: 180,
    apexRound: 0, apexW: 80, taper: 15, diagComp: 5, xcross: 4, ball: 0, bevel: 0, nib: 0, serifAmt: 0, angular: 0, cutAmt: 1, monoAmt: 0,
    upm: 1000, ascender: 920, descender: 280, family: 'Atelier'
  };

  /* Styles progressifs : chaque curseur (0 à 1) tire les réglages vers une cible */
  const STYLES = {
    serif: { serifAmt: 1, contrast: 3, nib: 12, xh: 455, hratio: 82, lsb: 48, serifLen: 62, serifH: 32, bracket: 30, bevel: 15, ball: 120, aperture: 60 },
    round: { round: 100, soft: 14, tension: 63, stem: 100, contrast: 1.1, apexRound: 100, dotShape: 100 },
    angular: { angular: 1, chamfer: 45, cut: 'h', trap: 45, dotShape: 0, ov: 0, stem: 96, round: 0, apexRound: 0 },
    geometric: { tension: 55, contrast: 1.05, aperture: 35, xh: 470, asc: 790, hratio: 92, wdth: 108, apexW: 0 },
    squircle: { tension: 76, aperture: 40, xh: 545, stem: 90, dotShape: 35 },
    humanist: { serifAmt: 1, contrast: 2.4, nib: 28, bracket: 55, serifH: 24, serifLen: 45, aperture: 70, xh: 470, bevel: 18, taper: 22, cut: 'd' },
    didone: { serifAmt: 1, contrast: 8, stem: 108, bracket: 0, serifH: 10, serifLen: 60, hratio: 80, aperture: 20, ball: 130, apexW: 0, cut: 'v' },
    slab: { serifAmt: 1, contrast: 1.1, stem: 100, serifH: 78, bracket: 0, serifLen: 65, hratio: 90 },
    organic: { jitter: 14, waist: -8, stemVar: 14, axisShift: 28, rough: 4, variants: 3, round: 60, nib: 8 },
    mono: { monoAmt: 1, stem: 80, aperture: 65 }
  };

  function compose(amounts, manual) {
    const p = Object.assign({}, DEFAULTS);
    for (const [name, target] of Object.entries(STYLES)) {
      const a = (amounts && amounts[name]) || 0;
      if (!a) continue;
      for (const [key, value] of Object.entries(target)) {
        if (typeof value === 'number') p[key] += (value - p[key]) * a;
        else { p[key] = value; p.cutAmt = a; }
      }
    }
    Object.assign(p, manual);
    if (manual && 'cut' in manual) p.cutAmt = 1;
    p.variants = Math.round(p.variants);
    return p;
  }

  const KERN = {};
  const pair = (L, R, v) => { for (const a of L) for (const b of R) KERN[a + b] = v; };
  pair('A', 'VWY', -70); pair('A', 'T', -80); pair('VWY', 'A', -70); pair('T', 'A', -80);
  pair('T', 'aceoqsuàâéèêëôùûœ', -85); pair('T', 'rvwxyzm', -60);
  pair('V', 'aeoéèêôœ', -55); pair('W', 'aeoéèêôœ', -40); pair('Y', 'aeoqéèêôœ', -75); pair('Y', 'u', -55);
  pair('L', 'TVWY', -90); pair('L', '’\'"”', -100); pair('P', '.,', -110); pair('P', 'A', -60); pair('P', 'aeo', -25);
  pair('TVWY', '.,', -75); pair('F', '.,', -90); pair('F', 'A', -55); pair('r', '.,', -60); pair('AKLX', 'OCGQ', -20); pair('OD', 'AVWXY', -30);
  pair('fr', 'aeo', -12); pair('vwy', '.,', -55); pair('K', 'oeay', -30);

  /* Valeurs effectives, taille optique comprise */
  function derive(p) {
    const small = Math.max(0, (14 - p.opsz) / 8), big = Math.max(0, (p.opsz - 14) / 130);
    const V = p.stem;
    const contrast = 1 + (p.contrast - 1) * (1 - 0.45 * small) * (1 + 0.5 * big);
    const thin = Math.max(6, V / contrast);
    const T = Math.min(V * p.hratio / 100, thin) * (1 + 0.1 * small);
    return {
      V, T,
      Di: Math.max(6, Math.min(V * 0.96 * (1 - p.diagComp / 100), thin * 1.04)),
      X: p.xh * (1 + 0.05 * small - 0.02 * big),
      wf: p.wdth / 100 * (1 + 0.05 * small - 0.03 * big),
      spacing: 1 + 0.35 * small - 0.3 * big
    };
  }

  function contexts(p, flags) {
    const d = derive(p);
    const upper = flags.cap;
    const V = flags.sc ? d.V : upper ? d.V * p.capstem / 100 : d.V;
    const ratio = V / d.V;
    const H = flags.sc ? d.X * (1 + p.scHeight / 100) : p.cap;
    return { d, V, ratio, H };
  }

  function make(paper, p, ch, variant, opts) {
    const isSmall = p.smallCaps && ch !== ch.toUpperCase() && ch.toUpperCase().length === 1;
    const drawn = isSmall ? ch.toUpperCase() : ch;
    const upper = drawn !== drawn.toLowerCase() && !isSmall;
    const { d, V, ratio, H } = contexts(p, { cap: upper, sc: isSmall });
    const isLower = drawn !== drawn.toUpperCase();
    const hasRandom = p.stemVar || p.axisShift || p.rough;
    const seed = p.seed * 997 + drawn.codePointAt(0) * 31 + (hasRandom ? variant : 0);
    const rand = root.Engine.rng(seed);
    // ellipse de la plume : grand axe = fût, petit axe = délié
    const ang = p.nib * Math.PI / 180, na = V / 2, nb = Math.min(na, Math.max(3, d.T * ratio / 2));
    const wide = 2 * Math.hypot(na * Math.cos(ang), nb * Math.sin(ang));
    const T = 2 * Math.hypot(na * Math.sin(ang), nb * Math.cos(ang));
    const slantDeg = p.slant + (p.ital ? 11 : 0);
    const ctx = {
      H, X: d.X, A: p.asc, D: p.desc, ov: p.ov * (isLower ? 0.85 : 1), V: wide, T, Di: d.Di * ratio,
      wf: d.wf * (isSmall ? 0.92 : 1), extra: (V - 84) * 0.55, zone: isLower ? d.X : H,
      single: p.ital, caseOn: p.caseOn, onum: p.figures === 'onum' && !opts.lining,
      dotSize: V * p.dotSize / 100 * (V > 130 ? 0.9 : 1.04), dotGap: Math.max(45, (p.asc - d.X) * 0.28),
      accW: p.accW / 100, accGapLC: p.accGapLC, accGapUC: p.accGapUC, accFlat: p.accFlat / 100, ced: p.ced,
      apexRound: p.apexRound / 100, apexW: p.apexW / 100, taper: p.taper / 100, xcross: p.xcross / 50,
      diagW: null,
      axis: () => p.axisShift ? (rand() - 0.5) * 2 * p.axisShift : 0
    };
    const pen = { a: na, b: nb, ang, V: wide, H: T, D: ctx.Di };
    ctx.diagW = (thin, dx, dy) => root.Engine.lineWidth([(thin ? 1 : -1) * Math.abs(dx), Math.abs(dy)], { w: thin ? 'thin' : 'thick' }, pen);
    const glyph = root.Glyphs.build(drawn, ctx);
    if (!glyph) return null;
    const P = {
      k: p.tension / 100, chamfer: p.chamfer / 100, angular: p.angular, cutAmt: p.cutAmt,
      keep: 1 - p.aperture / 100 * 0.82,
      round: p.round / 100, cut: p.cut, cutAngle: p.cutAngle,
      serif: p.serifAmt > 0.01 ? { amt: p.serifAmt, len: p.serifLen * p.serifAmt * (isLower ? 0.85 : 1), h: Math.min(p.serifH, 140), br: p.bracket * p.serifAmt, bevel: isLower ? p.bevel * p.serifAmt : 0 } : null,
      ball: p.ball / 100 * (p.ball < 60 ? 0 : 1),
      waist: p.waist, stemVar: p.stemVar / 100, soft: p.soft, trap: p.trap, rough: p.rough,
      dot: p.dotShape / 100
    };
    const { contours, offsets, skeleton } = root.Engine.assemble(paper, glyph, pen, P, seed);

    // boîte d'encre, puis approches
    let minX = Infinity, maxX = -Infinity;
    for (const c of contours) for (const s of c) { minX = Math.min(minX, s.p[0]); maxX = Math.max(maxX, s.p[0]); }
    const punct = !/[\p{L}\p{N}]/u.test(drawn);
    const base = p.lsb * d.spacing * (isLower ? 0.85 : 1) * Math.max(0.5, 1 - (V - 84) / 500);
    const side = t => base * (punct ? 0.75 : t === 'r' ? p.rsbRound / 100 : t === 'd' ? 0.2 : 1);
    const serifPad = p.serifLen * p.serifAmt * 0.85;
    // le dessin nominal (hors empattements et débords) sert de référence
    const left = Math.min(0, minX), right = Math.max(glyph.w, maxX);
    let lsb = side(glyph.l) + 8 * p.serifAmt, rsb = side(glyph.r) + 8 * p.serifAmt;
    let ink = right - left, dx = lsb - left, adv = lsb + ink + rsb;

    const figure = /[0-9]/.test(drawn);
    const layers = [contours, offsets, skeleton];
    const each = fn => { for (const layer of layers) for (const c of layer) for (const s of c) for (const q of [s.p, s.hi, s.ho]) fn(q); };
    const mono = figure && p.tnum ? 1 : p.monoAmt;
    if (mono > 0) {
      const cell = (figure && p.tnum ? 570 : 600) * Math.max(0.6, d.wf) + (V - 84) * 0.55;
      const sx = 1 + (Math.min(1, (cell - 40) / ink) - 1) * mono;
      each(q => { q[0] = (q[0] - left) * sx + left; });
      const free = adv + (cell - adv) * mono;
      ink *= sx; dx = lsb - left + ((cell - ink) / 2 - lsb) * mono; adv = free;
    }
    const tan = Math.tan(slantDeg * Math.PI / 180);
    each(q => { q[0] += dx + q[1] * tan; });
    return { contours, offsets, skeleton, adv, drawn, small: isSmall };
  }

  const emptyTweak = () => ({ adv: 0, lsb: 0, dy: 0, sx: 100, kern: 0 });

  function pathData(contours, ox, oy, sx = 1, flip = -1) {
    const f = q => `${+(ox + q[0] * sx).toFixed(1)} ${+(oy + q[1] * flip).toFixed(1)}`;
    let d = '';
    for (const c of contours) {
      d += 'M' + f(c[0].p);
      for (let i = 0; i < c.length - (c.open ? 1 : 0); i++) {
        const a = c[i], b = c[(i + 1) % c.length];
        const straight = Math.hypot(a.ho[0] - a.p[0], a.ho[1] - a.p[1]) < 0.05 && Math.hypot(b.hi[0] - b.p[0], b.hi[1] - b.p[1]) < 0.05;
        d += straight ? 'L' + f(b.p) : 'C' + f(a.ho) + ' ' + f(b.hi) + ' ' + f(b.p);
      }
      if (!c.open) d += 'Z';
    }
    return d;
  }

  root.Font = { STYLES, compose, DEFAULTS, KERN, make, derive, pathData, emptyTweak };
})(typeof window !== 'undefined' ? window : globalThis);
