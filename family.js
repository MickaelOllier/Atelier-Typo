/* Famille de police : graisses dérivées du dessin courant, noms OpenType et archive ZIP. */
(function (root) {
  'use strict';

  // fût de référence de chaque graisse, pour un Regular à 84
  const WEIGHTS = [[100, 'Thin', 22], [200, 'ExtraLight', 38], [300, 'Light', 60], [400, 'Regular', 84], [500, 'Medium', 104], [600, 'SemiBold', 126], [700, 'Bold', 148], [800, 'ExtraBold', 172], [900, 'Black', 196]];
  const DEFAULT_ON = [100, 200, 300, 400, 700, 900];
  const fresh = () => ({ on: Object.fromEntries(WEIGHTS.map(([w]) => [w, DEFAULT_ON.includes(w)])), stem: {}, italics: false });

  function load(data) {
    const f = fresh();
    if (!data) return f;
    for (const [w] of WEIGHTS) {
      if (data.on && typeof data.on[w] === 'boolean') f.on[w] = data.on[w];
      if (data.stem && isFinite(data.stem[w])) f.stem[w] = Math.max(8, Math.min(230, +data.stem[w]));
    }
    f.on[400] = true; f.italics = !!data.italics;
    return f;
  }

  const autoStem = (base, w) => Math.round(Math.max(8, Math.min(230, base.stem * WEIGHTS.find(x => x[0] === w)[2] / 84)));
  const stemOf = (base, fam, w) => w === 400 ? base.stem : fam.stem[w] ?? autoStem(base, w);

  /* Réglages d'un style : le Regular est le dessin courant. Sous lui, le contraste
     diminue avec la graisse pour que les déliés ne disparaissent pas. */
  function params(base, fam, w, italic) {
    const stem = stemOf(base, fam, w);
    const contrast = stem < base.stem ? 1 + (base.contrast - 1) * stem / base.stem : base.contrast;
    return Object.assign({}, base, { stem, contrast, ital: italic || base.ital });
  }

  // si le dessin est déjà italique, toute la famille l'est : pas de doublons
  function styles(fam, allItalic) {
    const list = WEIGHTS.filter(([w]) => fam.on[w]).map(([w, name]) => ({ w, name, italic: !!allItalic }));
    return fam.italics && !allItalic ? list.concat(list.map(s => Object.assign({}, s, { italic: true }))) : list;
  }

  /* Noms reconnus par les logiciels pour regrouper les styles sous une seule famille.
     Regular / Italic / Bold / Bold Italic partagent le nom de base ; les autres graisses
     gardent un nom propre, rattaché à la famille par les noms « préférés ». */
  function naming(family, w, italic) {
    const name = WEIGHTS.find(x => x[0] === w)[1], linked = w === 400 || w === 700;
    const style = w === 400 ? (italic ? 'Italic' : 'Regular') : name + (italic ? ' Italic' : '');
    return {
      familyName: linked ? family : family + ' ' + name,
      styleName: linked ? (w === 700 ? (italic ? 'Bold Italic' : 'Bold') : style) : (italic ? 'Italic' : 'Regular'),
      preferredFamily: family, preferredSubfamily: style,
      fullName: family + ' ' + style,
      postScriptName: (family.normalize('NFD').replace(/[^A-Za-z0-9]+/g, '') || 'Police') + '-' + style.replace(/ /g, ''),
      weightClass: w,
      fsSelection: (italic ? 1 : 0) | (w === 700 ? 32 : 0) || 64
    };
  }

  /* ZIP sans compression */
  const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc32 = bytes => { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let offset = 0, size = 0;
    const record = (bytes, fields) => {
      const v = new DataView(new ArrayBuffer(bytes));
      let at = 0;
      for (const [n, value] of fields) { n === 2 ? v.setUint16(at, value, true) : v.setUint32(at, value, true); at += n; }
      return new Uint8Array(v.buffer);
    };
    const d = new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, date = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
    for (const f of files) {
      const name = enc.encode(f.name), data = new Uint8Array(f.data), crc = crc32(data);
      const common = [[2, 20], [2, 0x800], [2, 0], [2, time], [2, date], [4, crc], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
      parts.push(record(30, [[4, 0x04034b50], ...common]), name, data);
      central.push(record(46, [[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), name);
      offset += 30 + name.length + data.length;
    }
    for (const c of central) size += c.length;
    const end = record(22, [[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]]);
    return new Blob([...parts, ...central, end], { type: 'application/zip' });
  }

  root.Family = { WEIGHTS, fresh, load, autoStem, stemOf, params, styles, naming, zip };
})(typeof window !== 'undefined' ? window : globalThis);
