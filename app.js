/* Interface : panneaux de réglages, canevas en direct, retouches et exports. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const { DEFAULTS, STYLES, KERN, compose, make, pathData, emptyTweak } = window.Font;
  if (!window.paper) { $('stage').innerHTML = '<p class="warn">La bibliothèque vectorielle n’a pas pu être chargée. Vérifiez la connexion puis rechargez la page.</p>'; return; }
  paper.setup(new paper.Size(10, 10));

  const WGHT = [[100, 20], [400, 84], [700, 150], [900, 200]];
  const interp = (v, i, o) => {
    let j = 1; while (j < WGHT.length - 1 && v > WGHT[j][i]) j++;
    const a = WGHT[j - 1], b = WGHT[j];
    return a[o] + (v - a[i]) / (b[i] - a[i]) * (b[o] - a[o]);
  };

  /* ---- état : curseurs de style, réglages manuels, retouches ---- */
  const STORE = 'atelier-typo-v2';
  const fresh = () => ({ s: {}, o: {}, p: null, fam: window.Family.fresh(), text: 'Graphical', tweaks: {}, kerns: {}, size: 0, ink: '', dark: false,
    show: { offset: false, horizontals: true, verticals: false, nodes: false, outline: false, skeleton: false } });
  let state = fresh();
  const rebuildParams = () => { state.p = compose(state.s, state.o); };
  function load(data) {
    if (!data || typeof data !== 'object' || !data.s) return false;
    const n = fresh();
    for (const k in STYLES) if (isFinite(data.s[k])) n.s[k] = Math.max(0, Math.min(1, +data.s[k]));
    for (const k in DEFAULTS) if (data.o && typeof data.o[k] === typeof DEFAULTS[k]) n.o[k] = data.o[k];
    n.text = String(data.text ?? n.text); n.size = +data.size || 0; n.dark = !!data.dark;
    n.ink = /^#[0-9a-f]{6}$/i.test(data.ink) ? data.ink : '';
    for (const k in n.show) if (data.show && typeof data.show[k] === 'boolean') n.show[k] = data.show[k];
    for (const [ch, t] of Object.entries(data.tweaks || {})) { const w = emptyTweak(); for (const k in w) if (isFinite(t[k])) w[k] = +t[k]; n.tweaks[ch] = w; }
    for (const [pr, v] of Object.entries(data.kerns || {})) if (isFinite(v)) n.kerns[pr] = +v;
    n.fam = window.Family.load(data.fam);
    state = n;
    return true;
  }
  try { load(JSON.parse(localStorage.getItem(STORE))); } catch (e) { /* stockage indisponible */ }
  rebuildParams();
  let saveTimer;
  const persist = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(STORE, JSON.stringify(Object.assign({}, state, { p: null }))); } catch (e) { } }, 400); };

  /* ---- glyphes ---- */
  let cache = new Map();
  function glyph(ch, variant = 0) {
    const key = ch + '|' + variant;
    if (!cache.has(key)) {
      let g = null;
      try { g = make(paper, state.p, ch, variant, {}); } catch (e) { console.error('Glyphe', ch, e); }
      cache.set(key, g);
    }
    return cache.get(key);
  }
  const tweak = ch => state.tweaks[ch] || emptyTweak();
  const kernOf = (a, b) => (KERN[a + b] || 0) * state.p.kern / 100 * (1 - state.p.monoAmt) + (state.kerns[a + b] || 0);
  function tweaked(ch, variant) {
    const g = glyph(ch, variant);
    if (!g) return null;
    const t = tweak(ch), sx = t.sx / 100;
    if (!t.lsb && !t.dy && sx === 1 && !t.adv) return g;
    const f = q => [q[0] * sx + t.lsb, q[1] + t.dy];
    const move = layer => layer.map(c => Object.assign(c.map(s => ({ p: f(s.p), hi: f(s.hi), ho: f(s.ho) })), { open: c.open }));
    return { contours: move(g.contours), offsets: move(g.offsets), skeleton: move(g.skeleton), adv: g.adv * sx + t.lsb + t.adv, drawn: g.drawn };
  }

  const isSpace = ch => ch === ' ' || ch === '\u00a0' || ch === '\u202f';
  const spaceW = ch => { const p = state.p, w = p.space * (ch === '\u202f' ? 0.6 : 1); return w + (600 - w) * p.monoAmt + p.tracking; };

  /* mise en lignes, avec retour automatique à maxW unités */
  function layout(text, maxW) {
    const p = state.p, seen = {}, lines = [];
    let index = 0;
    for (const para of text.split('\n')) {
      let line = [], x = 0, lastSpace = -1, prev = null;
      for (const ch of [...para.normalize('NFC')]) {
        if (isSpace(ch)) { if (ch === ' ') lastSpace = line.length; line.push({ ch, x, adv: spaceW(ch), space: true }); x += spaceW(ch); prev = null; continue; }
        const n = seen[ch] = (seen[ch] || 0) + 1;
        const variant = (n - 1) % p.variants;
        const g = tweaked(ch, variant);
        const adv = g ? g.adv : 500;
        x += prev ? kernOf(prev.ch, ch) : 0;
        const rand = window.Engine.rng(Math.round(p.seed) * 131 + index++ * 17);
        const dy = p.jitter ? (rand() * 1.6 - 0.6) * p.jitter : 0;
        const item = { ch, x, adv, g, dy, variant };
        line.push(item); x += adv + p.tracking; prev = item;
        if (maxW && x > maxW && lastSpace >= 0) {
          const rest = line.splice(lastSpace + 1);
          line.pop();
          lines.push(line);
          const off = rest.length ? rest[0].x : x;
          rest.forEach(it => it.x -= off);
          line = rest; x -= off; lastSpace = -1;
        }
      }
      lines.push(line);
    }
    return lines;
  }
  const lineWidthOf = l => l.length ? Math.max(...l.map(i => i.x + i.adv)) : 0;
  const lineStep = () => (state.p.asc + state.p.desc) * state.p.leading + 40;

  /* ---- famille ---- */
  let famCache = new Map();
  /* calcule quelque chose avec les réglages d'un autre style, sans toucher au dessin courant */
  function withStyle(st, fn) {
    const keep = [state.p, cache];
    const q = window.Family.params(keep[0], state.fam, st.w, st.italic);
    const key = st.w + (st.italic ? 'i' : '') + ':' + q.stem;
    if (!famCache.has(key)) famCache.set(key, new Map());
    state.p = q; cache = famCache.get(key);
    try { return fn(); } finally { [state.p, cache] = keep; }
  }
  /* aperçu de la famille : une ligne par style retenu */
  function drawFamily() {
    const stage = $('stage'), cw = Math.max(200, stage.clientWidth), chh = Math.max(200, stage.clientHeight);
    const text = state.text.split('\n')[0] || 'Graphical';
    const rows = window.Family.styles(state.fam, state.p.ital).map(st => withStyle(st, () => {
      const line = layout(text, 0)[0];
      return { st, line, w: lineWidthOf(line) };
    }));
    const p = state.p, step = p.asc + p.desc + 90, label = 130;
    const widest = Math.max(1, ...rows.map(r => r.w));
    const auto = Math.max(24, Math.min(150, Math.floor(Math.min((cw - label - 60) / widest, (chh - 30) / (step * rows.length)) * 1000)));
    shownSize = state.size || auto;
    $('sizeval').textContent = shownSize + ' pt';
    const unit = shownSize / 1000, W = Math.max(cw / unit, widest + (label + 60) / unit), H = Math.max(chh / unit, step * rows.length + 40);
    const x0 = Math.max(label / unit, (W - widest) / 2), y0 = (H - step * rows.length) / 2 + p.asc + 45;
    let body = '';
    rows.forEach(({ st, line }, i) => {
      const base = y0 + i * step;
      body += `<text class="glabel" x="${8 / unit}" y="${base}" font-size="${11 / unit}">${st.name}${st.italic ? ' Italic' : ''}</text>`;
      for (const it of line) if (!it.space && it.g) body += `<path class="ink" d="${pathData(it.g.contours, x0 + it.x, base - it.dy)}"/>`;
    });
    stage.innerHTML = `<svg viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}" width="${Math.floor(W * unit)}" height="${Math.floor(H * unit)}" role="img" aria-label="Aperçu de la famille">${body}</svg>`;
  }
  function buildFamilyPanel() {
    const { WEIGHTS } = window.Family, box = $('fam-rows');
    for (const [w, name] of WEIGHTS) {
      const row = document.createElement('div'); row.className = 'famrow'; row.dataset.w = w;
      row.innerHTML = `<label><input type="checkbox" id="fam-on-${w}"${w === 400 ? ' disabled' : ''}> ${name} <i>${w}</i></label><output></output>` +
        (w === 400 ? '<p class="hint">Votre dessin actuel</p>' : `<input type="range" id="fam-stem-${w}" min="8" max="230" step="1" aria-label="Fût ${name}" title="Double-clic : graisse automatique">`);
      row.querySelector('input[type=checkbox]').addEventListener('change', e => { state.fam.on[w] = e.target.checked; refresh(false); });
      const range = row.querySelector('input[type=range]');
      if (range) {
        range.addEventListener('input', () => { state.fam.stem[w] = +range.value; refresh(false); });
        range.addEventListener('dblclick', () => { delete state.fam.stem[w]; refresh(false); });
      }
      box.appendChild(row);
    }
    $('fam-italics').addEventListener('change', e => { state.fam.italics = e.target.checked; refresh(false); });
    $('fam-export').addEventListener('click', exportFamily);
  }
  function syncFamily() {
    for (const row of $('fam-rows').children) {
      const w = +row.dataset.w, stem = window.Family.stemOf(state.p, state.fam, w);
      row.querySelector('input[type=checkbox]').checked = state.fam.on[w];
      row.querySelector('output').textContent = 'fût ' + Math.round(stem);
      const range = row.querySelector('input[type=range]');
      if (range) range.value = stem;
      row.classList.toggle('manual', w in state.fam.stem);
    }
    $('fam-italics').checked = state.fam.italics;
    const n = window.Family.styles(state.fam, state.p.ital).length;
    $('fam-export').textContent = `Exporter la famille (${n} OTF, ZIP)`;
  }
  let exporting = false;
  async function exportFamily() {
    if (exporting) return;
    if (!window.opentype) return toast('La bibliothèque OTF n’a pas été chargée. Rechargez la page.');
    exporting = true;
    try {
      const list = window.Family.styles(state.fam, state.p.ital), files = [], name = slug();
      for (const [i, st] of list.entries()) {
        toast(`Construction ${i + 1} / ${list.length} : ${st.name}${st.italic ? ' Italic' : ''}…`);
        await new Promise(r => setTimeout(r, 30));
        const meta = window.Family.naming(state.p.family || 'Atelier', st.w, st.italic);
        files.push({ name: meta.postScriptName + '.otf', data: withStyle(st, () => buildOTF(meta)) });
      }
      await save(name + '-famille.zip', window.Family.zip(files));
    } catch (e) { console.error(e); toast('Export de la famille impossible : ' + e.message); }
    exporting = false;
  }

  /* ---- canevas ---- */
  let selected = null, allGlyphs = false;
  const sheetText = () => window.Glyphs.REPERTOIRE.replace(/(.{13})/gu, '$1\n');
  let shownSize = 200;
  /* taille « auto » : le plus grand corps (200 pt au plus) qui tient dans le canevas */
  function fitSize(cw, chh) {
    const p = state.p, lines = layout(state.text, 0);
    const w = Math.max(1, ...lines.map(lineWidthOf));
    const h = p.asc + p.desc + 80 + lineStep() * (lines.length - 1);
    return Math.max(40, Math.min(200, Math.floor(Math.min((cw - 110) / w, (chh - 40) / h) * 1000)));
  }
  function draw() {
    if (panel === 'family') return drawFamily();
    const p = state.p, stage = $('stage'), show = state.show;
    const cw = Math.max(200, stage.clientWidth), chh = Math.max(200, stage.clientHeight);
    shownSize = state.size || fitSize(cw, chh);
    $('sizeval').textContent = shownSize + ' pt';
    const unit = (allGlyphs ? Math.min(shownSize, 80) : shownSize) / 1000;
    const margin = 36 / unit;
    const lines = layout(allGlyphs ? sheetText() : state.text, cw / unit - margin * 2);
    const step = lineStep(), top = Math.max(p.asc, p.cap) + 40, bottom = p.desc + 40;
    const block = top + bottom + step * (lines.length - 1);
    const W = Math.max(cw / unit, Math.max(...lines.map(lineWidthOf)) + margin * 2), H = Math.max(chh / unit, block + 60);
    const y0 = (H - block) / 2 + top;
    let grid = '', body = '', over = '';
    lines.forEach((line, li) => {
      const base = y0 + li * step, start = (W - lineWidthOf(line)) / 2;
      if (show.horizontals) for (const [y, cls, label] of [[0, 'base', 'base'], [p.xh, '', 'x'], [p.cap, '', 'cap'], [p.asc, '', 'asc'], [-p.desc, '', 'desc']])
        grid += `<line class="guide ${cls}" x1="0" x2="${W}" y1="${base - y}" y2="${base - y}"/>` + (li === 0 ? `<text class="glabel" x="${(label === 'cap' && (p.asc - p.cap) * unit < 12 ? 28 : 6) / unit}" y="${base - y - 3 / unit}" font-size="${10 / unit}">${label}</text>` : '');
      for (const it of line) {
        if (it.space) continue;
        const x = start + it.x, y = base - it.dy;
        const sel = selected && selected.ch === it.ch && selected.line === li && selected.x === it.x;
        if (show.verticals) for (const vx of [x, x + it.adv]) grid += `<line class="guide v" x1="${vx}" x2="${vx}" y1="${base - p.asc}" y2="${base + p.desc}"/>`;
        body += `<g class="gl${sel ? ' sel' : ''}" data-ch="${esc(it.ch)}" data-line="${li}" data-x="${it.x}"><rect x="${x}" y="${base - p.asc}" width="${Math.max(1, it.adv)}" height="${p.asc + p.desc}"/>`;
        if (!it.g) { body += `<path class="missing" d="M${x + 60} ${base}h${it.adv - 120}v${-p.cap}h${120 - it.adv}z"/></g>`; continue; }
        const outline = show.outline || show.nodes || show.skeleton || show.offset;
        body += `<path class="ink${show.outline ? ' outline' : outline ? ' faded' : ''}" d="${pathData(it.g.contours, x, y)}"/></g>`;
        if (show.offset) over += `<path class="offset" d="${pathData(it.g.offsets, x, y)}"/>`;
        if (show.skeleton) over += `<path class="skel" d="${pathData(it.g.skeleton, x, y)}"/>`;
        if (show.nodes) for (const c of it.g.contours) for (const s of c) {
          const P = q => [x + q[0], y - q[1]], a = P(s.p);
          for (const h of [s.hi, s.ho]) if (Math.hypot(h[0] - s.p[0], h[1] - s.p[1]) > 0.5) { const b = P(h); over += `<line class="handle" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/><circle class="hpt" cx="${b[0]}" cy="${b[1]}" r="${2 / unit}"/>`; }
          over += `<rect class="pt" x="${a[0] - 2.5 / unit}" y="${a[1] - 2.5 / unit}" width="${5 / unit}" height="${5 / unit}"/>`;
        }
      }
    });
    stage.innerHTML = `<svg viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}" width="${Math.floor(W * unit)}" height="${Math.floor(H * unit)}" role="img" aria-label="Texte composé avec votre typographie">${grid}${body}<g class="over">${over}</g></svg>`;
  }

  let queued = false;
  function refresh(rebuild) {
    if (rebuild) { rebuildParams(); cache = new Map(); }
    famCache = rebuild ? new Map() : famCache;
    persist();
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; draw(); inspector(); syncControls(); syncFamily(); });
  }

  /* ---- panneaux ---- */
  const R = (key, label, min, max, step = 1, unit = '') => ({ t: 'range', key, label, min, max, step, unit });
  const S = (key, label, options) => ({ t: 'select', key, label, options });
  const C = (key, label) => ({ t: 'check', key, label });
  const Y = (key, label, left, right) => ({ t: 'style', key, label, left, right });
  const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const ICONS = {
    style: 'M5 7h14M5 17h14M9 4v6M15 14v6', brush: 'M4 20l3-9 7-7 6 6-7 7-9 3zM4 20l6-6M10.5 12.5a1.5 1.5 0 103 0 1.5 1.5 0 00-3 0',
    metrics: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 16V8l4 5 4-5v8', curves: 'M5 20V9a3.5 3.5 0 017 0v6a3.5 3.5 0 007 0V4',
    optical: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11.5a.5.5 0 100 1 .5.5 0 000-1z', terminal: 'M4 4l16 16M4 10c6 0 9-2 11-6M7 20c0-4 1-7 4-9',
    apex: 'M4 19L11 4M4 19c6-1 10-3 16-4M12 12l4 4M16 12l-4 4', serif: 'M5 20h6M13 20h6M8 20V4M16 20V4M5 4h6M13 4h6', organic: 'M3 15c3-8 6 4 9-3s5-4 9-2'
  };
  const PANELS = {
    type: ['Type Design', [
      ['style', 'Style', [Y('serif', 'Empattements', 'Sans Serif', 'Serif'), Y('round', 'Rond doux', 'Net', 'Rond'), Y('angular', 'Anguleux', 'Courbe', 'Taillé'), Y('geometric', 'Géométrique', '', ''), Y('squircle', 'Squircle', '', ''), Y('humanist', 'Humaniste', '', ''), Y('didone', 'Didone', '', ''), Y('slab', 'Mécane', '', ''), Y('organic', 'Organique', 'Régulier', 'Main levée'), Y('mono', 'Chasse fixe', 'Proportionnel', 'Mono')]],
      ['brush', 'Brush Stroke', [{ t: 'pad' }, R('nib', 'Angle de la plume', -90, 90, 1, '°'), R('stem', 'Longueur de plume (fût)', 8, 220), R('contrast', 'Finesse 1 : n', 1, 30, 0.1), R('wght', 'Graisse (wght)', 100, 900, 10)]],
      ['metrics', 'Metrics', [R('xh', 'Hauteur d’x', 400, 600), R('cap', 'Hauteur de capitale', 620, 780), R('asc', 'Ascendantes', 660, 860), R('desc', 'Descendantes', 150, 320), R('wdth', 'Chasse (wdth)', 50, 200, 1, '%'), R('opsz', 'Taille optique', 6, 144, 1, 'pt'), R('slant', 'Inclinaison', -20, 20, 0.5, '°'), C('ital', 'Italique (a simple + 11°)')]],
      ['curves', 'Curves', [R('tension', 'Tension de Bézier', 30, 85, 1, '%'), R('angular', 'Courbe → pans coupés', 0, 1, 0.01), R('chamfer', 'Taille des pans', 15, 90, 1, '%'), R('aperture', 'Ouverture', 0, 100, 1, '%'), R('soft', 'Angles intérieurs adoucis', 0, 40), R('trap', 'Pièges à encre', 0, 80)]],
      ['optical', 'Compensation optique', [R('ov', 'Overshoot', 0, 30), R('hratio', 'Horizontales / fût', 60, 100, 1, '%'), R('capstem', 'Fût des capitales', 100, 118, 1, '%'), R('taper', 'Amincissement aux jonctions', 0, 40, 1, '%'), R('diagComp', 'Trait montant plus fin', 0, 15, 1, '%'), R('xcross', 'Croisement du X relevé', 0, 8, 1, '%')]],
      ['terminal', 'Terminal', [R('round', 'Arrondi des extrémités', 0, 100, 1, '%'), S('cut', 'Coupe', [['perp', 'Perpendiculaire'], ['h', 'Horizontale 0°'], ['v', 'Verticale 90°'], ['d', 'Diagonale']]), R('cutAngle', 'Angle diagonal', 10, 60, 1, '°'), R('ball', 'Goutte / fût', 0, 220, 5, '%'), R('dotShape', 'Points : carré → rond', 0, 100, 1, '%'), R('dotSize', 'Diamètre des points', 80, 150, 1, '%')]],
      ['apex', 'Apex', [R('apexW', 'Pointu → plat (largeur)', 0, 130, 1, '%'), R('apexRound', 'Arrondi', 0, 100, 1, '%')]],
      ['serif', 'Empattements', [R('serifAmt', 'Présence', 0, 1, 0.01), R('serifLen', 'Longueur', 10, 130), R('serifH', 'Épaisseur', 6, 120), R('bracket', 'Raccord (bracketing)', 0, 100), R('bevel', 'Biseau de tête', 0, 40)]],
      ['organic', 'Irrégularité', [R('jitter', 'Ligne de base mouvante', 0, 40), R('waist', 'Renflement / pincement', -15, 15), R('stemVar', 'Variation des épaisseurs', 0, 35, 1, '%'), R('axisShift', 'Asymétrie des rondes', 0, 45), R('rough', 'Rugosité', 0, 12), R('variants', 'Variantes par lettre (calt)', 1, 4), R('seed', 'Tirage aléatoire', 1, 99)]]
    ]],
    spacing: ['Espacement', [
      ['metrics', 'Approches', [R('lsb', 'Approche du H', 10, 140), R('rsbRound', 'Approche des rondes', 30, 90, 1, '%'), R('space', 'Espace mot', 150, 400), R('tracking', 'Interlettrage', -60, 200)]],
      ['serif', 'Mise en ligne', [R('leading', 'Interlignage', 0.9, 2, 0.05, '×'), R('kern', 'Crénage automatique', 0, 150, 1, '%')]]
    ]],
    signs: ['Casse et signes', [
      ['apex', 'Capitales', [C('smallCaps', 'Petites capitales'), R('scHeight', 'Au-dessus de l’x', 0, 15, 1, '%'), C('caseOn', 'Ponctuation pour capitales')]],
      ['terminal', 'Chiffres', [S('figures', 'Style', [['lnum', 'Alignés'], ['onum', 'Elzéviriens']]), C('tnum', 'Tabulaires')]],
      ['optical', 'Accents', [R('accW', 'Graisse des accents', 65, 100, 1, '%'), R('accGapLC', 'Distance sur minuscules', 30, 100), R('accGapUC', 'Distance sur capitales', 15, 70), R('accFlat', 'Hauteur sur capitales', 55, 100, 1, '%'), R('ced', 'Profondeur de la cédille', 120, 260)]]
    ]]
  };
  const TITLES = { export: 'Exporter', type: 'Type Design', glyph: 'Glyphe', spacing: 'Espacement', signs: 'Casse et signes', project: 'Projet', family: 'Famille' };

  const inputs = [], notes = [];
  let panel = 'type';
  const openCard = { type: 'Style', spacing: 'Approches', signs: 'Capitales' };
  const fmt = (v, c) => (c.step < 1 ? (+v).toFixed(c.step < 0.1 ? 2 : 1) : Math.round(v)) + (c.unit ? ' ' + c.unit : '');
  const getVal = key => key === 'wght' ? Math.round(interp(state.p.stem, 1, 0)) : state.p[key];
  function setVal(key, v) {
    if (key === 'wght') state.o.stem = Math.round(interp(v, 0, 1));
    else state.o[key] = v;
    refresh(true);
  }
  function release(key) { delete state.o[key === 'wght' ? 'stem' : key]; refresh(true); }

  /* un curseur de style reprend la main sur les réglages fins qu'il pilote */
  const takeBack = name => { for (const key of Object.keys(STYLES[name])) delete state.o[key]; };
  const OWN = ['family', 'upm'];
  const manualKeys = () => Object.keys(state.o).filter(k => !OWN.includes(k));
  function clearManual(keys) { for (const k of keys) delete state.o[k]; refresh(true); }
  function control(c) {
    const row = document.createElement('div'); row.className = 'ctl ' + c.t;
    const id = 'c-' + c.key;
    let el;
    if (c.t === 'pad') { row.innerHTML = '<svg id="pad" viewBox="-140 -105 280 210" role="img" aria-label="Plume : faites glisser les triangles"></svg><p class="hint">Blanc : tourner, et tirer pour aplatir la plume. Bleu : épaisseur.</p>'; wirePad(row.querySelector('svg')); return row; }
    if (c.t === 'style') {
      row.innerHTML = `<label for="s-${c.key}">${esc(c.label)}</label><output></output><input type="range" id="s-${c.key}" min="0" max="1" step="0.01">` + (c.left ? `<span class="ends"><i>${esc(c.left)}</i><i>${esc(c.right)}</i></span>` : '');
      el = row.querySelector('input');
      el.addEventListener('input', () => { takeBack(c.key); state.s[c.key] = +el.value; refresh(true); });
      el.addEventListener('dblclick', () => { takeBack(c.key); delete state.s[c.key]; refresh(true); });
    } else if (c.t === 'range') {
      row.innerHTML = `<label for="${id}">${esc(c.label)}</label><output></output><input type="range" id="${id}" min="${c.min}" max="${c.max}" step="${c.step}">`;
      el = row.querySelector('input');
      el.addEventListener('input', () => setVal(c.key, +el.value));
      el.addEventListener('dblclick', () => release(c.key));
      el.title = 'Double-clic : revenir à la valeur du style';
    } else if (c.t === 'select') {
      row.innerHTML = `<label for="${id}">${esc(c.label)}</label><select id="${id}">${c.options.map(o => `<option value="${o[0]}">${esc(o[1])}</option>`).join('')}</select>`;
      el = row.querySelector('select'); el.addEventListener('change', () => setVal(c.key, el.value));
    } else {
      row.innerHTML = `<label><input type="checkbox" id="${id}"> ${esc(c.label)}</label>`;
      el = row.querySelector('input'); el.addEventListener('change', () => setVal(c.key, el.checked));
    }
    inputs.push({ el, row, c });
    return row;
  }
  function buildPanels() {
    for (const [name, [, cards]] of Object.entries(PANELS)) {
      const box = $('p-' + name);
      for (const [icon, title, controls] of cards) {
        const card = document.createElement('section'); card.className = 'card';
        card.innerHTML = `<button type="button" class="cardhead" aria-expanded="${openCard[name] === title}">${svg(ICONS[icon])}<span>${esc(title)}</span></button><div class="cardbody"></div>`;
        const body = card.querySelector('.cardbody');
        body.hidden = openCard[name] !== title;
        controls.forEach(c => body.appendChild(control(c)));
        const keys = controls.flatMap(c => !c.key || c.t === 'style' ? [] : [c.key === 'wght' ? 'stem' : c.key]);
        const note = document.createElement('div'); note.className = 'manualnote';
        const all = title === 'Style';
        note.innerHTML = `<span></span><button type="button">${all ? 'Tout libérer' : 'Libérer'}</button>`;
        note.querySelector('button').addEventListener('click', () => clearManual(all ? manualKeys() : keys));
        notes.push({ note, keys: all ? null : keys });
        if (all) body.prepend(note); else body.appendChild(note);
        card.querySelector('button').addEventListener('click', () => {
          const open = body.hidden;
          for (const other of box.querySelectorAll('.card')) { other.querySelector('.cardbody').hidden = true; other.querySelector('.cardhead').setAttribute('aria-expanded', 'false'); }
          body.hidden = !open; card.querySelector('button').setAttribute('aria-expanded', open);
          if (open) { syncControls(); card.scrollIntoView({ block: 'nearest' }); }
        });
        box.appendChild(card);
      }
    }
  }
  function syncControls() {
    for (const { note, keys } of notes) {
      const n = manualKeys().filter(k => !keys || keys.includes(k)).length;
      note.hidden = !n;
      note.firstChild.textContent = n + (n > 1 ? ' réglages modifiés à la main' : ' réglage modifié à la main');
    }
    for (const { el, row, c } of inputs) {
      if (c.t === 'style') { const v = state.s[c.key] || 0; el.value = v; row.querySelector('output').textContent = Math.round(v * 100) + ' %'; continue; }
      const v = getVal(c.key);
      row.classList.toggle('manual', (c.key === 'wght' ? 'stem' : c.key) in state.o);
      if (c.t === 'check') el.checked = v;
      else { el.value = v; if (c.t === 'range') row.querySelector('output').textContent = fmt(v, c); }
    }
    drawPad();
  }
  function showPanel(name) {
    panel = panel === name && name !== 'glyph' ? null : name;
    $('panel').hidden = !panel;
    for (const b of document.querySelectorAll('#rail button')) b.setAttribute('aria-pressed', b.dataset.panel === panel);
    for (const d of document.querySelectorAll('.pbody')) d.hidden = d.id !== 'p-' + panel;
    if (panel) $('ptitle').textContent = TITLES[panel];
    refresh(false);
  }

  /* ---- le pad « Brush Stroke » ---- */
  const padShape = () => {
    const d = window.Font.derive(state.p), major = Math.max(4, state.p.stem * 0.32);
    return { a: state.p.nib * Math.PI / 180, major, minor: Math.max(1.2, major * Math.min(1, d.T / d.V)) };
  };
  function drawPad() {
    const pad = $('pad');
    if (!pad || pad.closest('.cardbody').hidden) return;
    const { a, major, minor } = padShape();
    const u = [Math.cos(a), -Math.sin(a)], n = [u[1], -u[0]];
    const tri = (cls, role, pos, dir) => {
      const t = [dir[1], -dir[0]], P = (f, s) => `${(pos[0] + dir[0] * f + t[0] * s).toFixed(1)},${(pos[1] + dir[1] * f + t[1] * s).toFixed(1)}`;
      return `<polygon class="${cls}" data-role="${role}" points="${P(14, 0)} ${P(0, 8)} ${P(0, -8)}"/>`;
    };
    pad.innerHTML = `<ellipse rx="${major}" ry="${minor}" transform="rotate(${-state.p.nib})"/>`
      + tri('h-axis', 'axis', [u[0] * (major + 4), u[1] * (major + 4)], u) + tri('h-axis', 'axis', [-u[0] * (major + 4), -u[1] * (major + 4)], [-u[0], -u[1]])
      + tri('h-width', 'width', [n[0] * (minor + 4), n[1] * (minor + 4)], n) + tri('h-width', 'width', [-n[0] * (minor + 4), -n[1] * (minor + 4)], [-n[0], -n[1]]);
  }
  function wirePad(pad) {
    let drag = null;
    const point = e => { const r = pad.getBoundingClientRect(), k = Math.max(280 / r.width, 210 / r.height); return [(e.clientX - r.left - r.width / 2) * k, (e.clientY - r.top - r.height / 2) * k]; };
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const angleOf = (x, y) => Math.atan2(-y, x) * 180 / Math.PI;
    const across = (x, y) => { const { a } = padShape(); return Math.abs(x * Math.sin(a) + y * Math.cos(a)); };
    // on mesure le déplacement depuis la prise en main : pas de saut au premier clic
    pad.addEventListener('pointerdown', e => {
      const role = e.target.dataset.role;
      if (!role) return;
      const [x, y] = point(e), { major, minor } = padShape();
      drag = { role, r: Math.hypot(x, y), deg: angleOf(x, y), nib: state.p.nib, d: across(x, y), major, minor };
      pad.setPointerCapture(e.pointerId); e.preventDefault();
    });
    // blanc : angle et grand axe ; bleu : petit axe. Chacun laisse l'autre axe tel quel.
    const apply = (major, minor) => {
      major = clamp(major, 4, 70); minor = clamp(minor, 1.2, 96);
      if (drag.role === 'width' && minor > major) major = minor;
      state.o.stem = Math.round(clamp(major / 0.32, 8, 220));
      state.o.contrast = Math.round(clamp(major / minor, 1, 30) * 10) / 10;
      state.o.hratio = 100;
    };
    pad.addEventListener('pointermove', e => {
      if (!drag) return;
      const [x, y] = point(e);
      if (drag.role === 'axis') {
        let turn = angleOf(x, y) - drag.deg;
        if (turn > 90) turn -= 180; else if (turn < -90) turn += 180;
        let nib = drag.nib + turn;
        if (nib > 90) nib -= 180; else if (nib < -90) nib += 180;
        state.o.nib = Math.round(nib);
        apply(drag.major + Math.hypot(x, y) - drag.r, drag.minor);
      } else apply(drag.major, drag.minor + across(x, y) - drag.d);
      refresh(true);
    });
    for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, () => drag = null);
  }

  /* ---- retouche d'un glyphe ---- */
  const TWEAKS = [['lsb', 'Approche gauche', -150, 200], ['adv', 'Approche droite', -150, 200], ['sx', 'Largeur', 60, 160], ['dy', 'Décalage vertical', -200, 200], ['kern', 'Crénage avec la suivante', -250, 250]];
  function inspector() {
    const box = $('p-glyph');
    box.classList.toggle('empty', !selected);
    if (!selected) return;
    $('insp-title').textContent = selected.ch + (selected.next ? '  →  ' + selected.next : '');
    const t = tweak(selected.ch);
    for (const [key] of TWEAKS) {
      const el = $('t-' + key);
      const v = key === 'kern' ? (selected.next ? state.kerns[selected.ch + selected.next] || 0 : 0) : t[key];
      el.disabled = key === 'kern' && !selected.next;
      el.value = v; $('o-' + key).textContent = Math.round(v) + (key === 'sx' ? ' %' : ' u');
    }
  }
  function buildInspector() {
    $('tweaks').innerHTML = TWEAKS.map(([k, l, a, b]) => `<div class="ctl range"><label for="t-${k}">${l}</label><output id="o-${k}"></output><input type="range" id="t-${k}" min="${a}" max="${b}" step="1"></div>`).join('');
    for (const [key] of TWEAKS) $('t-' + key).addEventListener('input', e => {
      if (!selected) return;
      const v = +e.target.value;
      if (key === 'kern') state.kerns[selected.ch + selected.next] = v;
      else (state.tweaks[selected.ch] = state.tweaks[selected.ch] || emptyTweak())[key] = v;
      refresh(false);
    });
    $('tw-reset').addEventListener('click', () => { if (!selected) return; delete state.tweaks[selected.ch]; if (selected.next) delete state.kerns[selected.ch + selected.next]; refresh(false); });
    $('all').addEventListener('click', () => { allGlyphs = !allGlyphs; selected = null; $('all').setAttribute('aria-pressed', allGlyphs); $('stage').scrollTop = 0; refresh(false); });
    $('stage').addEventListener('click', e => {
      const g = e.target.closest('.gl');
      if (!g) { if (selected) { selected = null; refresh(false); } return; }
      let next = g.nextElementSibling;
      while (next && !next.classList.contains('gl')) next = next.nextElementSibling;
      if (next && next.dataset.line !== g.dataset.line) next = null;
      const r = g.querySelector('rect'), nr = next && next.querySelector('rect');
      // la suivante compte seulement si elle n'est pas séparée par une espace
      const touching = nr && (+nr.getAttribute('x') - (+r.getAttribute('x') + +r.getAttribute('width'))) < state.p.space * 0.8 + state.p.tracking;
      selected = { ch: g.dataset.ch, line: +g.dataset.line, x: +g.dataset.x, next: touching ? next.dataset.ch : null };
      if (panel !== 'glyph') showPanel('glyph'); else refresh(false);
    });
  }

  /* ---- exports ---- */
  let toastTimer;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 4500); }
  const downloadsReady = window.claude && window.claude.use ? window.claude.use('downloads') : Promise.resolve(undefined);
  async function save(filename, data) {
    try {
      const dl = await downloadsReady;
      if (dl) { await dl.save({ filename, data }); toast(filename + ' enregistré'); return; }
      if (dl === null) { toast('Le téléchargement n’est pas disponible dans cette vue. Utilisez « Copier le SVG ».'); return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([data])); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) {
      toast(e && e.code === 'declined' ? 'Téléchargement annulé' : 'Export impossible : ' + (e && e.message || e));
    }
  }
  const slug = () => (state.p.family.normalize('NFD').replace(/[^A-Za-z0-9]+/g, '') || 'Police');
  const hex = ch => 'U' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');

  function textSVG(source) {
    const p = state.p, lines = layout(source, 0), step = lineStep(), top = Math.max(p.asc, p.cap + 260) + 30;
    const W = Math.ceil(Math.max(1, ...lines.map(lineWidthOf)) + 120), H = Math.ceil(top + step * (lines.length - 1) + p.desc + 90);
    let body = '';
    lines.forEach((line, li) => {
      body += `<g id="ligne-${li + 1}">`;
      line.forEach((it, i) => { if (it.g) body += `<path id="l${li + 1}-${i + 1}-${hex(it.ch)}" d="${pathData(it.g.contours, 60 + it.x, top + li * step - it.dy)}"/>`; });
      body += '</g>';
    });
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 ${W} ${H}" width="${W / 10}pt" height="${H / 10}pt" fill="#000000">${body}</svg>\n`;
  }

  /* planche : un groupe par glyphe, avec les repères dans un groupe séparé */
  function sheetSVG() {
    const p = state.p, cols = 10, cw = 1300, ch = p.asc + p.desc + 400, top = p.asc + 250;
    const list = [...window.Glyphs.REPERTOIRE], rows = Math.ceil(list.length / cols);
    let guides = '', body = '';
    for (let r = 0; r < rows; r++) for (const [y, color] of [[0, '#d0342c'], [p.xh, '#3a7bd5'], [p.cap, '#3a7bd5'], [p.asc, '#999999'], [-p.desc, '#999999']]) {
      const yy = r * ch + top - y; guides += `<line x1="0" y1="${yy}" x2="${cols * cw}" y2="${yy}" stroke="${color}" stroke-width="2"/>`;
    }
    list.forEach((c, i) => {
      const g = tweaked(c, 0); if (!g) return;
      const x = (i % cols) * cw + (cw - g.adv) / 2, y = Math.floor(i / cols) * ch + top;
      body += `<path id="${hex(c)}" d="${pathData(g.contours, x, y)}"/>`;
    });
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 ${cols * cw} ${rows * ch}" width="${cols * cw / 10}pt" height="${rows * ch / 10}pt"><g id="reperes">${guides}</g><g id="glyphes" fill="#000000">${body}</g></svg>\n`;
  }

  function buildOTF(meta) {
    const p = state.p, s = p.upm / 1000, r = v => Math.round(v * s);
    const toPath = contours => {
      const path = new opentype.Path();
      for (const c of contours) {
        path.moveTo(r(c[0].p[0]), r(c[0].p[1]));
        for (let i = 0; i < c.length; i++) {
          const a = c[i], b = c[(i + 1) % c.length];
          const straight = Math.hypot(a.ho[0] - a.p[0], a.ho[1] - a.p[1]) < 0.05 && Math.hypot(b.hi[0] - b.p[0], b.hi[1] - b.p[1]) < 0.05;
          if (straight) path.lineTo(r(b.p[0]), r(b.p[1])); else path.curveTo(r(a.ho[0]), r(a.ho[1]), r(b.hi[0]), r(b.hi[1]), r(b.p[0]), r(b.p[1]));
        }
        path.close();
      }
      return path;
    };
    const G = (name, unicode, adv, path) => new opentype.Glyph({ name, unicode, advanceWidth: Math.max(0, Math.round(adv * s)), path });
    const notdef = new opentype.Path();
    notdef.moveTo(r(60), 0); notdef.lineTo(r(440), 0); notdef.lineTo(r(440), r(p.cap)); notdef.lineTo(r(60), r(p.cap)); notdef.close();
    const glyphs = [new opentype.Glyph({ name: '.notdef', advanceWidth: r(500), path: notdef })];
    const sw = p.mono ? 600 : p.space;
    glyphs.push(G('space', 32, sw, new opentype.Path()), G('uni00A0', 160, sw, new opentype.Path()), G('uni202F', 0x202f, p.mono ? 600 : p.space * 0.6, new opentype.Path()));
    for (const ch of new Set(window.Glyphs.REPERTOIRE)) {
      const g = tweaked(ch, 0); if (!g) continue;
      glyphs.push(G('uni' + hex(ch).slice(1), ch.codePointAt(0), g.adv + p.tracking, toPath(g.contours)));
    }
    const font = new opentype.Font(Object.assign({ unitsPerEm: p.upm, ascender: r(p.ascender), descender: -r(p.descender), glyphs }, meta));
    font.names.preferredFamily = { en: meta.preferredFamily };
    font.names.preferredSubfamily = { en: meta.preferredSubfamily };
    return font.toArrayBuffer();
  }

  const WORDS = ['Graphical', 'Typographie', 'Hamburgefonts', 'Élégance', 'Bonjour', 'Atelier', 'Cœur à cœur', 'Vague', 'Quartz', 'Manifeste', 'Fjord', 'Éphémère', 'Kiosque', 'Wagon-lit', '« Ça va ? »', 'AVATAR 2027'];
  function applyTheme() {
    document.documentElement.dataset.theme = state.dark ? 'dark' : 'light';
    $('mode').setAttribute('aria-pressed', state.dark);
    const ink = state.ink || (state.dark ? '#f2f2f2' : '#000000');
    document.documentElement.style.setProperty('--glyph', ink);
    $('ink').value = ink; $('dot').style.background = ink;
  }
  function syncBar() {
    const t = $('text');
    t.value = state.text; t.rows = Math.min(4, state.text.split('\n').length);
    for (const b of document.querySelectorAll('[data-show]')) b.setAttribute('aria-pressed', state.show[b.dataset.show]);
    applyTheme();
  }
  function setText(v) { state.text = v; selected = null; allGlyphs = false; $('all').setAttribute('aria-pressed', 'false'); $('text').rows = Math.min(4, v.split('\n').length); refresh(false); }
  function wireToolbar() {
    for (const b of document.querySelectorAll('#rail button')) b.addEventListener('click', () => showPanel(b.dataset.panel));
    $('text').addEventListener('input', e => setText(e.target.value));
    $('random').addEventListener('click', () => { const list = WORDS.filter(w => w !== state.text); setText(list[Math.floor(Math.random() * list.length)]); $('text').value = state.text; });
    for (const b of document.querySelectorAll('[data-show]')) b.addEventListener('click', () => { state.show[b.dataset.show] = !state.show[b.dataset.show]; syncBar(); refresh(false); });
    $('mode').addEventListener('click', () => { state.dark = !state.dark; applyTheme(); refresh(false); });
    $('ink').addEventListener('input', e => { state.ink = e.target.value; applyTheme(); persist(); });
    const zoom = dir => { state.size = Math.max(40, Math.min(600, shownSize + dir * (shownSize + dir > 100 ? 20 : 10))); refresh(false); };
    $('minus').addEventListener('click', () => zoom(-1));
    $('plus').addEventListener('click', () => zoom(1));
    const fam = $('family'); fam.value = state.p.family;
    fam.addEventListener('input', () => { state.o.family = fam.value.slice(0, 40); rebuildParams(); persist(); });
    $('upm').addEventListener('change', e => { state.o.upm = +e.target.value; rebuildParams(); persist(); });
    $('upm').value = state.p.upm;
    $('ex-svg').addEventListener('click', () => save(slug() + '-texte.svg', textSVG(state.text)));
    $('ex-sheet').addEventListener('click', () => save(slug() + '-planche.svg', sheetSVG()));
    $('ex-otf').addEventListener('click', () => {
      toast('Construction de la police…');
      setTimeout(() => {
        if (!window.opentype) return toast('La bibliothèque OTF n’a pas été chargée. Rechargez la page.');
        try { const w = Math.max(1, Math.min(9, Math.round(interp(state.p.stem, 1, 0) / 100))) * 100;
          const meta = window.Family.naming(state.p.family || 'Atelier', w, state.p.ital);
          save(meta.postScriptName + '.otf', buildOTF(meta)); } catch (e) { console.error(e); toast('Export OTF impossible : ' + e.message); }
      }, 30);
    });
    $('ex-copy').addEventListener('click', async () => {
      const code = textSVG(state.text);
      try { await navigator.clipboard.writeText(code); toast('SVG copié : collez-le dans Illustrator (⌘V / Ctrl+V)'); }
      catch (e) { $('copybox').hidden = false; $('copyarea').value = code; $('copyarea').select(); }
    });
    $('copyclose').addEventListener('click', () => $('copybox').hidden = true);
    $('sizeval').addEventListener('click', () => { state.size = 0; refresh(false); });
    const restart = () => { selected = null; syncBar(); fam.value = state.p.family; $('upm').value = state.p.upm; refresh(true); };
    $('pj-save').addEventListener('click', () => save(slug() + '-projet.json', JSON.stringify(Object.assign({}, state, { p: null }), null, 1)));
    $('pj-open').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      try { if (!load(JSON.parse(await f.text()))) throw new Error(); rebuildParams(); restart(); toast('Projet ouvert'); }
      catch (err) { toast('Ce fichier n’est pas un projet Atelier.'); }
      e.target.value = '';
    });
    $('reset').addEventListener('click', () => { const keep = { text: state.text, size: state.size, dark: state.dark }; state = Object.assign(fresh(), keep); rebuildParams(); restart(); toast('Réglages réinitialisés'); });
    new ResizeObserver(() => refresh(false)).observe($('stage'));
  }

  buildPanels(); buildFamilyPanel(); buildInspector(); wireToolbar(); syncBar(); refresh(true);
})();
