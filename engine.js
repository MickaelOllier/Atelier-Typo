/* Moteur : squelette + plume -> contours de Bézier fusionnés. Coordonnées en unités/cadratin, y vers le haut. */
(function (root) {
  'use strict';
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const mul = (a, s) => [a[0] * s, a[1] * s];
  const len = a => Math.hypot(a[0], a[1]);
  const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
  const rot = a => [-a[1], a[0]];
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  // Un segment = [p0, c1, c2, p1]
  const line = (a, b) => [a, lerp(a, b, 1 / 3), lerp(a, b, 2 / 3), b];
  function split(s, t) {
    const [p0, p1, p2, p3] = s;
    const a = lerp(p0, p1, t), b = lerp(p1, p2, t), c = lerp(p2, p3, t);
    const d = lerp(a, b, t), e = lerp(b, c, t), m = lerp(d, e, t);
    return [[p0, a, d, m], [m, e, c, p3]];
  }
  const reverse = segs => segs.slice().reverse().map(s => [s[3], s[2], s[1], s[0]]);

  /* morphing continu : courbe (q = 0) -> trois pans droits (q = 1) */
  function facet(bez, m1, m2, q) {
    const [a, rest] = split(bez, 1 / 3), [b, c] = split(rest, 0.5);
    const flat = [line(bez[0], m1), line(m1, m2), line(m2, bez[3])];
    return [a, b, c].map((s, i) => s.map((p, j) => lerp(p, flat[i][j], q)));
  }

  function rng(seed) {
    let s = (seed * 2654435761) >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }

  /* La plume est une ellipse (demi-axes a et b, angle ang) promenée le long du squelette.
     support(pen, n) = point de l'ellipse le plus loin dans la direction n : c'est le décalage du bord. */
  function support(pen, n) {
    const c = Math.cos(pen.ang), s = Math.sin(pen.ang);
    const nu = n[0] * c + n[1] * s, nv = -n[0] * s + n[1] * c;
    const l = Math.hypot(pen.a * nu, pen.b * nv) || 1;
    const x = pen.a * pen.a * nu / l, y = pen.b * pen.b * nv / l;
    return [x * c - y * s, x * s + y * c];
  }

  /* Les traits « montants » sont plus fins tant que la plume reste proche de l'horizontale */
  function penFor(st, pen) {
    if (st.w !== 'thin' && st.w !== 'h') return pen;
    const k = Math.max(0, 1 - Math.abs(pen.ang) / (25 * Math.PI / 180));
    const a = pen.a + ((st.w === 'h' ? pen.H : pen.D) / 2 - pen.a) * k;
    return { a, b: Math.min(pen.b, a), ang: pen.ang, V: pen.V, H: pen.H, D: pen.D };
  }

  const clampF = f => Math.max(0.4, Math.min(1.6, f));
  function lineFactor(dir, st, pen) {
    if (Math.abs(dir[0]) < 0.12 && st.vw) return clampF(st.vw / pen.V);
    if (Math.abs(dir[1]) < 0.12 && st.hw) return clampF(st.hw / pen.H);
    return 1;
  }
  /* Épaisseur d'un trait droit selon sa direction */
  function lineWidth(dir, st, pen) {
    const n = rot(norm(dir)), o = support(penFor(st, pen), n);
    return 2 * Math.abs(n[0] * o[0] + n[1] * o[1]) * lineFactor(norm(dir), st, pen);
  }

  const bezPoint = (s, t) => split(s, t)[0][3];
  const bezTangent = (s, t) => { const [x, y] = split(s, t); const d = sub(y[1], x[2]); return norm(len(d) > 1e-6 ? d : sub(s[3], s[0])); };
  /* Bézier de P0 à P3, tangentes imposées, passant par Q en son milieu */
  function fit(P0, P3, d0, d1, Q) {
    const rhs = mul(sub(Q, lerp(P0, P3, 0.5)), 8 / 3), back = mul(d1, -1), den = cross(d0, back);
    const chord = len(sub(P3, P0));
    let l0 = chord / 3, l1 = chord / 3;
    if (Math.abs(den) > 0.05) { l0 = cross(rhs, back) / den; l1 = cross(d0, rhs) / den; }
    const max = chord * 1.2;
    l0 = Math.max(0, Math.min(max, l0)); l1 = Math.max(0, Math.min(max, l1));
    return [P0, add(P0, mul(d0, l0)), add(P3, mul(d1, -l1)), P3];
  }

  /* Décalage d'un squelette en deux bords (gauche / droite du sens de tracé) */
  function sides(st, basePen, P) {
    const n = st.n, N = n.length, closed = !!st.closed;
    const segCount = closed ? N : N - 1;
    const at = i => n[(i + N) % N];
    const isCurve = i => { const a = at(i)[2], b = at(i + 1)[2]; return (a === 'h' && b === 'v') || (a === 'v' && b === 'h'); };
    const pen = penFor(st, basePen), k = st.scale || 1;
    const tilted = Math.abs(pen.ang) > 0.1 && pen.a > pen.b * 1.15 && !(P.angular > 0);
    const shift = (p, dir, side, f) => add(p, mul(support(pen, rot(dir)), side * f * k));
    const nodeDir = i => {
      const type = at(i)[2], prev = closed || i > 0 ? at(i - 1) : at(i), next = closed || i < N - 1 ? at(i + 1) : at(i);
      return type === 'h' ? [Math.sign(next[0] - prev[0]) || 1, 0] : [0, Math.sign(next[1] - prev[1]) || 1];
    };
    const factor = i => {
      const q = at(i), type = q[2], nominal = type === 'h' ? basePen.H : basePen.V;
      const w = q[3] || (type === 'h' ? st.hw : st.vw);
      return w ? clampF(w / nominal) : 1;
    };
    const nodeOff = (i, side) => {
      const p = [at(i)[0], at(i)[1]], type = at(i)[2];
      if (type === 'h' || type === 'v') return shift(p, nodeDir(i), side, factor(i));
      const hasPrev = closed || i > 0, hasNext = closed || i < N - 1;
      const lines = [];
      if (hasPrev) { const q = at(i - 1), d = norm(sub(p, [q[0], q[1]])); lines.push([d, shift(p, d, side, lineFactor(d, st, basePen))]); }
      if (hasNext) { const q = at(i + 1), d = norm(sub([q[0], q[1]], p)); lines.push([d, shift(p, d, side, lineFactor(d, st, basePen))]); }
      if (lines.length === 1) return lines[0][1];
      const [[d1, q1], [d2, q2]] = lines, c = cross(d1, d2);
      if (Math.abs(c) < 0.05) return lerp(q1, q2, 0.5);
      return add(q1, mul(d1, cross(sub(q2, q1), d2) / c));
    };
    const build = side => {
      const out = [];
      for (let i = 0; i < segCount; i++) {
        const a = nodeOff(i, side), b = nodeOff(i + 1, side);
        if (isCurve(i)) {
          const p0 = [at(i)[0], at(i)[1]], p1 = [at(i + 1)[0], at(i + 1)[1]];
          const corner = at(i)[2] === 'v' ? [p0[0], p1[1]] : [p1[0], p0[1]];
          const mid = [p0, lerp(p0, corner, P.k), lerp(p1, corner, P.k), p1];
          const f0 = factor(i), f1 = factor(i + 1), d0 = bezTangent(mid, 0), d1 = bezTangent(mid, 1);
          const on = t => shift(bezPoint(mid, t), bezTangent(mid, t), side, f0 + (f1 - f0) * t);
          let segs;
          if (tilted) {
            const m = on(0.5), dm = bezTangent(mid, 0.5);
            segs = [fit(a, m, d0, dm, on(0.25)), fit(m, b, dm, d1, on(0.75))];
          } else segs = [fit(a, b, d0, d1, on(0.5))];
          if (P.angular > 0) {
            const C = at(i)[2] === 'v' ? [a[0], b[1]] : [b[0], a[1]];
            segs = facet(segs[0], lerp(a, C, P.chamfer), lerp(b, C, P.chamfer), P.angular);
          }
          out.push({ i, segs });
        } else {
          const s = line(a, b);
          const d = norm(sub(b, a));
          if (P.waist && N === 2 && !closed && Math.abs(d[1]) > 0.97 && len(sub(b, a)) > 300) {
            const q = mul(rot(d), -side * P.waist * 4 / 3);
            s[1] = add(s[1], q); s[2] = add(s[2], q);
          }
          // raccord courbe → oblique : l'oblique prend son propre décalage, relié au nœud par un biseau
          const segs = [s];
          if (tilted && Math.abs(d[0]) > 0.12 && Math.abs(d[1]) > 0.12) {
            const own = j => shift([at(j)[0], at(j)[1]], d, side, lineFactor(d, st, basePen));
            const joint = j => (at(j)[2] === 'h' || at(j)[2] === 'v') && (closed || (j > 0 && j < N - 1));
            const from = joint(i) ? own(i) : a, to = joint(i + 1) ? own(i + 1) : b;
            segs.length = 0;
            if (from !== a) segs.push(line(a, from));
            segs.push(line(from, to));
            if (to !== b) segs.push(line(to, b));
          }
          out.push({ i, segs });
        }
      }
      return out;
    };
    return [build(1), build(-1), segCount];
  }

  /* Raccourcit un arc terminal selon l'ouverture */
  function trim(list, atStart, keep) {
    const part = atStart ? list[0] : list[list.length - 1];
    if (part.segs.length === 1) {
      const [a, b] = split(part.segs[0], atStart ? 1 - keep : keep);
      part.segs = [atStart ? b : a];
    } else {
      const total = part.segs.length;
      let t = (atStart ? 1 - keep : keep) * total, idx = Math.min(total - 1, Math.floor(t));
      const [a, b] = split(part.segs[idx], t - idx);
      part.segs = atStart ? [b, ...part.segs.slice(idx + 1)] : [...part.segs.slice(0, idx), a];
    }
  }

  const tangentOut = s => { // direction sortante à la fin d'un segment
    for (let j = 2; j >= 0; j--) { const d = sub(s[3], s[j]); if (len(d) > 0.01) return norm(d); }
    return [0, 1];
  };

  /* Terminaison : L et R sont les listes de segments qui arrivent au bout */
  function cap(L, R, type, P) {
    const sl = L[L.length - 1], sr = R[R.length - 1];
    const uL = tangentOut(sl), uR = tangentOut(sr), u = norm(add(uL, uR));
    let a = sl[3], b = sr[3];
    {
      const c = lerp(a, b, 0.5), width = len(sub(a, b));
      let d = null;
      if (type === 'n') d = rot(u);
      else if (type === 'f') d = [1, 0];
      else if (type === 'v') d = [0, 1];
      else if (type === 'o') {
        if (P.cut === 'h') d = [1, 0];
        else if (P.cut === 'v') d = [0, 1];
        else if (P.cut === 'd') { const g = P.cutAngle * Math.PI / 180; d = [Math.cos(g), Math.sin(g) * (u[0] * u[1] < 0 ? 1 : -1)]; }
      }
      if (d && Math.abs(cross(u, d)) > 0.3) {
        const move = (seg, p, t) => {
          let s = cross(sub(c, p), d) / cross(t, d);
          s = Math.max(-width * 1.6, Math.min(width * 1.6, s)) * (type === 'o' ? P.cutAmt : 1);
          const q = mul(t, s);
          seg[3] = add(seg[3], q); seg[2] = add(seg[2], q);
          return seg[3];
        };
        a = move(sl, a, uL); b = move(sr, b, uR);
      }
      const span = len(sub(b, a));
      const r = type === 'n' ? 0 : Math.min(P.round * span / 2, len(sub(sl[3], sl[0])) * 0.6, len(sub(sr[3], sr[0])) * 0.6);
      if (r > 1) {
        const x = norm(sub(b, a));
        const a0 = add(a, mul(uL, -r)), b0 = add(b, mul(uR, -r));
        sl[2] = add(sl[2], mul(uL, -r)); sl[3] = a0;
        sr[2] = add(sr[2], mul(uR, -r)); sr[3] = b0;
        const a1 = add(a, mul(x, r)), b1 = add(b, mul(x, -r)), K = 0.56;
        const segs = [[a0, lerp(a0, a, K), lerp(a1, a, K), a1]];
        if (len(sub(b1, a1)) > 0.5) segs.push(line(a1, b1));
        segs.push([b1, lerp(b1, b, K), lerp(b0, b, K), b0]);
        return segs;
      }
    }
    return [line(a, b)];
  }

  /* Trait -> liste de contours fermés (chaque contour = liste de segments) */
  function strokeContours(st, pen, P) {
    if (st.closed) {
      const xs = st.n.map(p => p[0]), ys = st.n.map(p => p[1]);
      st.mid = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    }
    const [l, r] = sides(st, pen, P);
    if (st.closed) return [r.flatMap(x => x.segs), reverse(l.flatMap(x => x.segs))];
    const ap = st.ap || [];
    if (ap[0]) { trim(l, true, P.keep); trim(r, true, P.keep); }
    if (ap[1]) { trim(l, false, P.keep); trim(r, false, P.keep); }
    const clone = s => s.map(p => [p[0], p[1]]);
    const left = l.flatMap(x => x.segs).map(clone), right = r.flatMap(x => x.segs).map(clone);
    const ends = st.e || ['f', 'f'];
    const endCap = cap(left, right, ends[1], P);
    const backRight = reverse(right), leftRev = reverse(left);
    const startCap = cap(backRight, leftRev, ends[0], P);
    left[0] = reverse([leftRev[leftRev.length - 1]])[0];
    return [[...left, ...endCap, ...backRight, ...startCap]];
  }

  /* ---- Formes annexes ---- */
  function serifContours(st, end, pen, P) {
    const n = st.n, i = end ? n.length - 1 : 0, j = end ? i - 1 : 1;
    const p = n[i], q = n[j], type = (st.e || ['f', 'f'])[end];
    if (!P.serif || st.closed || !q) return [];
    const d = norm([q[0] - p[0], q[1] - p[1]]); // vers l'intérieur du trait
    const sh = P.serif.h, L = P.serif.len, br = P.serif.br;
    if (type === 'f' && Math.abs(d[1]) > 0.35) {
      const dir = Math.sign(d[1]), w = lineWidth(d, st, pen) / Math.abs(d[1]);
      const slope = d[0] / Math.abs(d[1]);
      const side = st.ser && st.ser[end];
      if (side === 'n') return [];
      const lx = side === 'r' ? 0 : L, rx = side === 'l' ? 0 : L;
      const x0 = p[0] - w / 2, x1 = p[0] + w / 2, y = p[1], y1 = y + dir * sh, y2 = y + dir * (sh + br);
      const top = slope * (sh + br);
      // largeur perdue (ou gagnée) par un fût renflé à la hauteur du raccord
      const run = len([q[0] - p[0], q[1] - p[1]]), u = Math.min(0.5, (sh + br) / run);
      const bend = P.waist && n.length === 2 && Math.abs(d[1]) > 0.97 && run > 300 ? P.waist * 4 * u * (1 - u) : 0;
      const yL = side === 'l' && dir < 0 ? y - P.serif.bevel : y;
      const pts = [];
      if (yL !== y) pts.push(line([x0 - lx, yL], [x0, y]), line([x0, y], [x1 + rx, y]));
      else pts.push(line([x0 - lx, y], [x1 + rx, y]));
      pts.push(line([x1 + rx, y], [x1 + rx, rx ? y1 : y]));
      const A = [x1 + rx, rx ? y1 : y], B = [x1 + top - bend, y2], C = [x1 + slope * sh, y1];
      pts.push(rx && br ? [A, lerp(A, C, 0.6), lerp(B, C, 0.6), B] : line(A, B));
      const D = [x0 + top + bend, y2], E = [x0 - lx, lx ? yL + dir * sh : y], F = [x0 + slope * sh, y1];
      pts.push(line(B, D));
      pts.push(lx && br ? [D, lerp(D, F, 0.4), lerp(E, F, 0.4), E] : line(D, E));
      pts.push(line(E, [x0 - lx, yL]));
      return [pts];
    }
    if (type === 'v' && Math.abs(d[0]) > 0.9 && !st.noser) {
      // bec vertical au bout des bras (E, F, T, Z)
      const dir = Math.sign(d[0]), w = st.hw || pen.H;
      const vd = p[1] > st.zone / 2 ? -1 : 1;
      const x = p[0], xi = x + dir * Math.max(sh, pen.H * 0.7) * P.serif.amt, y0 = p[1] - vd * w / 2, y1 = p[1] + vd * (w / 2 + L * 0.9);
      const xb = xi + dir * br, yb = p[1] + vd * w / 2;
      const C = [xi, yb], A = [xi, y1], B = [xb, yb];
      return [[line([x, y0], [x, y1]), line([x, y1], A), br ? [A, lerp(A, C, 0.6), lerp(B, C, 0.6), B] : line(A, B), line(B, [xb, y0]), line([xb, y0], [x, y0])]];
    }
    return [];
  }

  /* Terminaison en goutte, posée au bout d'un trait ouvert */
  function ballContour(st, end, pen, P) {
    if (!P.ball || !st.ball || !st.ball[end]) return null;
    const [l, r] = sides(st, pen, P), ap = st.ap || [];
    if (ap[end]) { trim(l, !end, P.keep); trim(r, !end, P.keep); }
    const pick = list => { const segs = list.flatMap(x => x.segs); return end ? segs[segs.length - 1] : reverse(segs)[reverse(segs).length - 1]; };
    const sl = pick(l), sr = pick(r);
    const a = sl[3], b = sr[3], u = norm(add(tangentOut(sl), tangentOut(sr))), c = lerp(a, b, 0.5);
    const d = P.ball * pen.V, mid = st.n.reduce((s, p) => add(s, [p[0], p[1]]), [0, 0]).map(v => v / st.n.length);
    let side = rot(u);
    if ((mid[0] - c[0]) * side[0] + (mid[1] - c[1]) * side[1] < 0) side = mul(side, -1);
    const o = add(add(c, mul(u, -d * 0.24)), mul(side, Math.max(0, d * 0.42 - len(sub(a, b)) / 2)));
    return dotContour(o[0], o[1], d, d, { dot: 1, angular: P.angular });
  }

  function dotContour(cx, cy, w, h, P) {
    const rx = w / 2, ry = h / 2;
    const pts = [[cx + rx, cy], [cx, cy + ry], [cx - rx, cy], [cx, cy - ry]];
    // du carré (dot = 0) au cercle (dot = 1)
    const corners = [[cx + rx, cy + ry], [cx - rx, cy + ry], [cx - rx, cy - ry], [cx + rx, cy - ry]];
    const t = 1 - (1 - 0.5523) * P.dot;
    return pts.flatMap((a, i) => {
      const b = pts[(i + 1) % 4], C = corners[i], bez = [a, lerp(a, C, t), lerp(b, C, t), b];
      return P.angular > 0 ? facet(bez, lerp(a, C, 0.55), lerp(b, C, 0.55), P.angular) : [bez];
    });
  }

  /* ---- paper.js ---- */
  function toPath(paper, segs) {
    const path = new paper.Path({ insert: false });
    const n = segs.length;
    for (let i = 0; i < n; i++) {
      const s = segs[i], prev = segs[(i + n - 1) % n];
      path.add(new paper.Segment(
        new paper.Point(s[0][0], s[0][1]),
        new paper.Point(prev[2][0] - prev[3][0], prev[2][1] - prev[3][1]),
        new paper.Point(s[1][0] - s[0][0], s[1][1] - s[0][1])));
    }
    path.closed = true;
    return path;
  }
  const childrenOf = item => (item.className === 'CompoundPath' ? item.children.slice() : [item]).filter(p => p.segments && p.segments.length > 1 && Math.abs(p.area) > 4);
  const orient = item => { if (item.reorient) item.reorient(false, true); else item.clockwise = true; return item; };

  /* Angles rentrants : adoucissement et pièges à encre */
  function treatCorners(paper, shape, soft, trap, pen) {
    const adds = [], cuts = [];
    for (const path of childrenOf(shape)) {
      for (const seg of path.segments) {
        const cin = seg.location && seg.previous ? seg.previous.curve : null, cout = seg.curve;
        if (!cin || !cout || cin.length < 3 || cout.length < 3) continue;
        const a = cin.getTangentAtTime(0.999), b = cout.getTangentAtTime(0.001);
        if (!a || !b) continue;
        const turn = Math.atan2(cross([a.x, a.y], [b.x, b.y]), a.x * b.x + a.y * b.y) * 180 / Math.PI;
        if (turn > -25) continue;
        const v = [seg.point.x, seg.point.y];
        const back = d => { const p = cin.getPointAt(Math.max(0, cin.length - d)); return [p.x, p.y]; };
        const fwd = d => { const p = cout.getPointAt(Math.min(cout.length, d)); return [p.x, p.y]; };
        const white = norm(add(mul([a.x, a.y], -1), [b.x, b.y]));
        if (trap > 0 && turn < -95) {
          const depth = Math.min(trap, pen.V * 0.75), m = Math.min(depth * 0.7 + 6, cin.length * 0.8, cout.length * 0.8);
          const A = back(m), B = fwd(m), tip = add(v, mul(white, -depth)), out = add(v, mul(white, 8));
          cuts.push([line(A, tip), line(tip, B), line(B, out), line(out, A)]);
        } else if (soft > 0) {
          const half = (180 + turn) / 2 * Math.PI / 180;
          const m = Math.min(soft / Math.max(0.25, Math.tan(half)), cin.length * 0.45, cout.length * 0.45);
          const A = back(m), B = fwd(m), inner = add(v, mul(white, -1.5));
          adds.push([[A, lerp(A, v, 0.6), lerp(B, v, 0.6), B], line(B, inner), line(inner, A)]);
        }
      }
    }
    for (const c of adds) shape = shape.unite(orient(toPath(paper, c)), { insert: false });
    for (const c of cuts) shape = shape.subtract(orient(toPath(paper, c)), { insert: false });
    return shape;
  }

  function roughen(paper, shape, amp, rand) {
    const out = [];
    for (const path of childrenOf(shape)) {
      const L = path.length, count = Math.max(8, Math.round(L / 42)), pts = [];
      for (let i = 0; i < count; i++) {
        const off = L * i / count, p = path.getPointAt(off), n = path.getNormalAt(off);
        const d = (rand() - 0.5) * 2 * amp;
        pts.push(p.add(n.multiply(d)));
      }
      const np = new paper.Path({ segments: pts, closed: true, insert: false });
      np.smooth({ type: 'catmull-rom', factor: 0.5 });
      out.push(np);
    }
    return new paper.CompoundPath({ children: out, insert: false });
  }

  /* Contours finaux : [[{p,hi,ho}]] */
  function assemble(paper, glyph, pen, P, seed) {
    const rand = rng(seed + 7);
    const contours = [], groups = [];
    for (const st of glyph.strokes) {
      if (P.stemVar && !st.closed) st.scale = 1 + (rand() - 0.5) * 2 * P.stemVar;
      groups.push(strokeContours(st, pen, P));
      if (!st.closed) for (const end of [0, 1]) { const c = ballContour(st, end, pen, P); if (c) groups.push([c]); }
      if (!st.closed && !st.noser) for (const end of [0, 1]) for (const c of serifContours(st, end, pen, P)) groups.push([c]);
    }
    for (const d of glyph.dots || []) groups.push([dotContour(d[0], d[1], d[2], d[3], P)]);
    for (const poly of glyph.polys || []) groups.push([poly]);

    const points = segs => segs.map(s => ({ p: s[0].slice(), ho: s[1].slice(), c2: s[2].slice(), end: s[3].slice() }));
    const toContour = (segs, open) => {
      const c = points(segs).map((s, i, all) => ({ p: s.p, ho: s.ho, hi: (all[i - 1] || (open ? null : all[all.length - 1]) || { c2: s.p }).c2.slice() }));
      if (open) { const last = segs[segs.length - 1]; c.push({ p: last[3].slice(), hi: last[2].slice(), ho: last[3].slice() }); c.open = true; }
      return c;
    };
    const offsets = groups.flat().map(segs => toContour(segs, false));
    const skeleton = glyph.strokes.map(st => {
      const [l, r] = sides(st, pen, P), a = l.flatMap(x => x.segs), b = r.flatMap(x => x.segs);
      return toContour(a.map((s, i) => s.map((q, j) => lerp(q, b[i][j], 0.5))), !st.closed);
    });

    let shape = null;
    for (const g of groups) {
      let item;
      if (g.length === 1) {
        item = toPath(paper, g[0]);
        // une plume inclinée peut faire se croiser les deux bords : on garde tout ce qui est balayé
        if (item.getCrossings().length) item = orient(item.resolveCrossings());
        else item.clockwise = true;
      }
      else {
        const [o, i] = g.map(c => toPath(paper, c));
        o.clockwise = true; i.clockwise = false;
        item = new paper.CompoundPath({ children: [o, i], insert: false });
      }
      if (!shape) { shape = item; continue; }
      const u = shape.unite(item, { insert: false });
      shape = u;
    }
    if (!shape) return { contours, offsets, skeleton };
    if (groups.length === 1 && shape.className === 'Path') shape = shape.unite(shape.clone({ insert: false }), { insert: false });
    for (const c of glyph.cuts || []) shape = shape.subtract(orient(toPath(paper, c)), { insert: false });
    shape = orient(shape);
    if (P.soft > 0 || P.trap > 0) shape = orient(treatCorners(paper, shape, P.soft, P.trap, pen));
    if (P.rough > 0) shape = orient(roughen(paper, shape, P.rough, rand));
    for (const path of childrenOf(shape)) {
      // éclats blancs laissés par les bords qui se croisent : trop petits pour être une contre-forme
      if (!path.clockwise && Math.abs(path.area) < 900) continue;
      contours.push(path.segments.map(s => ({
        p: [s.point.x, s.point.y],
        hi: [s.point.x + s.handleIn.x, s.point.y + s.handleIn.y],
        ho: [s.point.x + s.handleOut.x, s.point.y + s.handleOut.y]
      })));
    }
    return { contours, offsets, skeleton };
  }

  root.Engine = { assemble, rng, line, lerp, lineWidth };
})(typeof window !== 'undefined' ? window : globalThis);
