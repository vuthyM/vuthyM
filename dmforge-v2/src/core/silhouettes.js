/* A drawn silhouette for each creature type, shown in the monster library when a monster has no picture of its own.
   Drawn for DM Forge (not copied from anywhere) on a 100 x 100 grid, and given to the public domain (CC0), so they can be reused freely.
   Each one has the shape itself (f), what is cut out of it, such as eyes (x), and anything solid drawn back on top (p); the colour comes from the page. */

const c = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const e = (x, y, rx, ry, rot = 0) => { const a = rot * Math.PI / 180, dx = rx * Math.cos(a), dy = rx * Math.sin(a); return `M${x - dx} ${y - dy}a${rx} ${ry} ${rot} 1 0 ${2 * dx} ${2 * dy}a${rx} ${ry} ${rot} 1 0 ${-2 * dx} ${-2 * dy}z`; };

export const SILHOUETTES = {
  aberration: {   // a floating eye with writhing tendrils
    f: ['M50 14C28 14 14 30 14 46c0 12 8 22 18 26-8 4-14 10-14 20 8-4 14-6 20-4 0 4 2 8 6 10 2-6 6-8 10-8s8 2 10 8c4-2 6-6 6-10 6-2 12 0 20 4 0-10-6-16-14-20 10-4 18-14 18-26 0-16-14-32-36-32z'],
    x: [c(50, 46, 15)], p: [c(50, 46, 7)],
  },
  beast: {        // a paw print
    f: [e(28, 40, 8, 11, -20), e(42, 26, 8, 12, -6), e(58, 26, 8, 12, 6), e(72, 40, 8, 11, 20),
      'M50 46c-12 0-24 12-24 24 0 8 6 12 13 12 5 0 7-2 11-2s6 2 11 2c7 0 13-4 13-12 0-12-12-24-24-24z'],
  },
  celestial: {    // a haloed figure with wings
    f: [e(50, 9, 14, 6), 'M50 24c-6 0-10 4-10 9 0 3 1 5 2 7-6 3-8 10-8 18v22h32V58c0-8-2-15-8-18 1-2 2-4 2-7 0-5-4-9-10-9z',
      'M36 46C24 34 12 32 4 36c2 14 10 26 26 32zM64 46c12-12 24-14 32-10-2 14-10 26-26 32z'],
    x: [e(50, 9, 8, 3)],
  },
  construct: {    // a cog
    f: ['M44 8h12l2 10c3 1 6 3 9 5l9-5 8 8-5 9c2 3 4 6 5 9l10 2v12l-10 2c-1 3-3 6-5 9l5 9-8 8-9-5c-3 2-6 4-9 5l-2 10H44l-2-10c-3-1-6-3-9-5l-9 5-8-8 5-9c-2-3-4-6-5-9L6 56V44l10-2c1-3 3-6 5-9l-5-9 8-8 9 5c3-2 6-4 9-5z'],
    x: [c(50, 50, 16)],
  },
  dragon: {       // a horned dragon's head, face on
    f: ['M18 10c6 8 10 14 18 18 2-2 5-3 8-3l6 0c3 0 6 1 8 3 8-4 12-10 18-18 2 10-1 22-8 30 4 4 8 10 8 16 0 6-4 10-8 12l-4 10c-2 6-8 10-14 10s-12-4-14-10l-4-10c-4-2-8-6-8-12 0-6 4-12 8-16C19 32 16 20 18 10z'],
    x: [e(36, 46, 6, 3.4, 22), e(64, 46, 6, 3.4, -22), c(43, 74, 2.4), c(57, 74, 2.4)],
  },
  elemental: {    // a flame
    f: ['M50 4c4 14 20 26 26 44 5 14 0 36-26 48C24 84 19 62 24 48c3-8 8-12 10-20 6 6 6 14 4 20 6-4 10-14 8-24-1-8 2-14 4-20z'],
    x: ['M50 62c-5 6-10 10-10 18 0 6 4 10 10 10s10-4 10-10c0-8-5-12-10-18z'],
  },
  fey: {          // a winged sprite
    f: ['M50 38C38 20 18 10 6 18c-2 14 8 28 26 34-12 4-18 12-14 22 12 2 24-4 30-14z',
      'M50 38c12-18 32-28 44-20 2 14-8 28-26 34 12 4 18 12 14 22-12 2-24-4-30-14z', c(50, 24, 9), 'M44 36h12l3 38c0 6-3 12-9 12s-9-6-9-12z'],
  },
  fiend: {        // a horned, fanged face
    f: ['M12 8c14 2 24 10 28 20 7-2 13-2 20 0 4-10 14-18 28-20-2 14-8 24-16 30 6 6 10 14 10 22 0 18-12 32-32 32S18 78 18 60c0-8 4-16 10-22C20 32 14 22 12 8z'],
    x: [e(36, 54, 7, 3.4, 24), e(64, 54, 7, 3.4, -24), 'M36 74l4 10 5-10zM64 74l-4 10-5-10z'],
  },
  giant: {        // a huge figure with a club
    f: [c(44, 20, 12), 'M26 38c-6 4-10 12-10 24v30h13V74h6v18h8V74h6v18h13V62c0-8-2-14-6-18l6-14 6 3-10 24 9 4 15-34c2-4 2-9-2-12-4-2-9 0-12 4L58 42c-3-2-6-4-8-4-5 2-8 2-12 0-4 0-8 0-12 0z'],
  },
  humanoid: {     // a hooded figure
    f: ['M50 8c-14 0-24 10-24 24 0 8 2 14 6 18-8 4-14 12-14 22v18h64V72c0-10-6-18-14-22 4-4 6-10 6-18 0-14-10-24-24-24z'],
    x: ['M50 24c-8 0-14 4-14 12s6 14 14 14 14-6 14-14-6-12-14-12z'],
  },
  monstrosity: {  // claw marks
    f: ['M16 6c14 16 22 34 24 54 2 14 0 26-6 36-2-14-8-26-16-36C14 40 12 22 16 6z',
      'M44 4c14 18 20 38 20 60 0 12-2 22-6 32-2-14-6-26-14-38C38 44 38 22 44 4z',
      'M74 8c10 16 14 34 12 52-1 12-4 24-10 36-1-14-4-24-10-34C60 44 64 26 74 8z'],
  },
  ooze: {         // a dripping blob
    f: ['M50 10c10 0 16 8 18 18 12 2 22 12 22 26 0 8-4 14-10 18v6c0 6-4 10-8 10s-8-4-8-10v-6H36v10c0 6-4 10-8 10s-8-4-8-10V74c-6-4-8-10-8-18 0-16 12-26 24-28 2-10 8-18 14-18z'],
    x: [c(38, 52, 6), c(60, 46, 4), c(64, 60, 3)],
  },
  plant: {        // a leafy sprout
    f: ['M46 96V52C32 52 18 42 14 22c20 0 32 8 34 22V30C48 16 58 8 78 6c2 22-8 36-28 40v50z', 'M52 62c14 0 26 6 32 20-16 4-28-2-32-12z'],
  },
  undead: {       // a skull
    f: ['M50 6C28 6 14 22 14 42c0 12 6 20 14 26v16c0 4 4 8 8 8h28c4 0 8-4 8-8V68c8-6 14-14 14-26C86 22 72 6 50 6z'],
    x: [e(36, 46, 8, 10), e(64, 46, 8, 10), 'M50 56l-6 12h12z', 'M38 78v8h4v-8zM48 78v8h4v-8zM58 78v8h4v-8z'],
  },
};

/* the first word of a creature's type ("Humanoid (goblinoid)" -> humanoid), or a stand-in when it is one we have not drawn */
export function typeOf(t) {
  const k = String(t || '').toLowerCase().match(/[a-z]+/);
  return k && SILHOUETTES[k[0]] ? k[0] : 'monstrosity';
}
/* the path strings to draw: { f, x, p } with x and p possibly empty */
export function silhouetteParts(t) { const s = SILHOUETTES[typeOf(t)]; return { f: s.f.join(''), x: (s.x || []).join(''), p: (s.p || []).join('') }; }
/* the whole picture as SVG markup (the cut-outs are a mask, so it works on any background) */
export function silhouetteSvg(t, id = 'sil') {
  const { f, x, p } = silhouetteParts(t);
  return '<svg viewBox="0 0 100 100" aria-hidden="true">' + (x ? '<mask id="' + id + '"><rect width="100" height="100" fill="#fff"/><path d="' + x + '" fill="#000"/></mask>' : '') +
    '<path fill="currentColor" d="' + f + '"' + (x ? ' mask="url(#' + id + ')"' : '') + '/>' + (p ? '<path fill="currentColor" d="' + p + '"/>' : '') + '</svg>';
}
