// The scene list: where training samples come from. A new subject is one new
// entry in GALAXIES (what to build) or PLACES (where to stand and look).
// Nothing here is a real galaxy, and the Milky Way preset and the benchmark
// scenes are never drawn.
import { add, look, through, basis, unit } from './geometry.mjs';

/** Seeded draws: r() in [0, 1), and helpers on it. */
export function draws(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const r = () => { h = (h + 0x6D2B79F5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = 0; i < 8; i++) r();
  r.in = (a, b) => a + (b - a) * r();
  r.log = (a, b) => a * (b / a) ** r();
  r.pick = a => a[Math.floor(r() * a.length)];
  return r;
}

const disc = r => ({ arms: r.pick([1, 2, 2, 3, 4, 5]), armStrength: r.in(.45, .95), pitchDeg: r.in(9, 34), armWidth: r.in(.2, .45), flocc: r.in(.05, .55), winding: r.pick([-1, 1]), vary: r.in(.2, 1),
  bulge: r.in(.03, .35), bulgeSize: r.in(.08, .3), sersicN: r.in(1, 3), thick: r.in(.06, .16), bar: 0, dust: r.in(.4, 1.1), knots: r.in(.3, 1), gasFraction: r.in(.06, .5),
  warpStrength: r() < .3 ? r.in(.1, .8) : 0, lopsidedM1: r() < .3 ? r.in(.1, .5) : 0, intrinsicLum1e6LsunR: r.log(6000, 60000) });
/** Parameters over the plain disc preset. Kept within the ranges of the app's own controls. */
export const GALAXIES = {
  spiral: disc,
  barred: r => ({ ...disc(r), bar: r.in(.4, .95), barLen: r.in(.4, .9), barAngleDeg: r.in(0, 180), bpPseudobulge: r() < .5 ? .7 : 0 }),
  flocculent: r => ({ ...disc(r), arms: r.pick([4, 5, 6]), flocc: r.in(.65, 1), armStrength: r.in(.3, .65) }),
  dusty: r => ({ ...disc(r), dust: r.in(1.15, 1.6), gasFraction: r.in(.3, .6) }),
  'dust-poor': r => ({ ...disc(r), dust: r.in(.04, .22), gasFraction: r.in(.02, .08), knots: r.in(.02, .25) }),
  lenticular: r => ({ ...disc(r), arms: 0, armStrength: 0, bulge: r.in(.35, .6), bulgeSize: r.in(.2, .45), sersicN: r.in(2, 4), dust: r.in(.1, .5), knots: r.in(0, .15), ring: r() < .5 ? .6 : 0, quenchRadius: r.in(0, 1.2) }),
  irregular: r => ({ ...disc(r), irregularMode: r.in(.35, .9), arms: 0, armStrength: 0, bulge: .02, lopsidedM1: r.in(.2, .6), thick: r.in(.12, .25), dust: r.in(.3, .9), gasFraction: r.in(.4, .7) }),
  dwarf: r => ({ ...disc(r), irregularMode: r.in(0, .5), bulge: .02, intrinsicLum1e6LsunR: r.log(80, 1500), dust: r.in(.1, .5), gasFraction: r.in(.5, .8), thick: r.in(.12, .28) }),
  merger: r => ({ ...disc(r), mergerActive: true, mTime: 10, mStage: r.in(-1, 4.5), mergerMassRatio: r.in(.2, 1), mPeri: r.in(.7, 2.2), mSpin1: r.in(0, 90), mSpin2: r.in(0, 175), mTilt: r.in(0, 80), mEcc: r.in(.86, 1.1), mFriction: r.in(.2, .65),
    mType1: 'spiral', mType2: r.pick(['spiral', 'spiral', 'lenticular']), mArms1: r.pick([1, 2, 3, 4]), mArms2: r.pick([1, 2, 3, 4]), mBar1: 0, mBar2: r.pick([0, 1]), mNode1Deg: r.in(-180, 180), mNode2Deg: r.in(-180, 180) }),
  group: r => ({ ...disc(r), placements: Array.from({ length: r.pick([2, 3]) }, (_, i, a) => ({ centre: [(i - .6) * r.in(.8, 1.3), r.in(-.5, .5), r.in(-.4, .4)], angleDeg: r.in(0, 360), scale: r.in(.25, .5) })) }),
};

const sphere = (az, lat) => [Math.cos(az) * Math.cos(lat), Math.sin(az) * Math.cos(lat), Math.sin(lat)];
const around = (r, c, d, lat = 1.2) => add(c.slice(0, 3), sphere(r.in(0, 2 * Math.PI), r.in(-lat, lat)), d);
/** Looking out from inside: mostly near the plane, often towards the centre. */
const along = (r, eye) => r() < .4 ? unit(add([-eye[0], -eye[1], -eye[2]], [r.in(-.3, .3), r.in(-.3, .3), r.in(-.1, .1)])) : sphere(r.in(0, 2 * Math.PI), r.in(-.35, .35));
const onDisc = (r, a, b, z) => { const q = r.in(a, b), f = r.in(0, 2 * Math.PI); return [q * Math.cos(f), q * Math.sin(f), z]; };
const from = (r, tilt, d) => { const eye = sphere(r.in(0, 2 * Math.PI), Math.PI / 2 - tilt * Math.PI / 180).map(x => x * d); return { eye, to: eye.map(x => -x), focal: 2900 * d / 5 * r.in(.7, 1.1) }; };
/**
 * Eye, direction and focal length (native pixels) for one view of a built
 * galaxy. `at` lists its star-forming hubs and compact H II complexes.
 * Null when the galaxy lacks the feature.
 */
export const PLACES = {
  'in the plane': { side: 'inside', distance: 'near', go: r => { const eye = onDisc(r, .3, 2, r.in(-.012, .012)); return { eye, to: along(r, eye) }; } },
  'in an arm': { side: 'inside', distance: 'near', go: (r, at) => { if (!at.hubs.length) return null; const h = r.pick(at.hubs), eye = [h[0] + r.in(-.04, .04), h[1] + r.in(-.04, .04), r.in(-.01, .01)]; return { eye, to: along(r, eye) }; } },
  'in a gap': { side: 'inside', distance: 'near', go: (r, at) => {
    const far = p => Math.min(9, ...at.hubs.map(h => Math.hypot(p[0] - h[0], p[1] - h[1])));
    const eye = Array.from({ length: 16 }, () => onDisc(r, .4, 1.8, r.in(-.02, .02))).sort((a, b) => far(b) - far(a))[0]; return { eye, to: along(r, eye) }; } },
  'near the bulge': { side: 'inside', distance: 'middle', go: r => { const eye = onDisc(r, .08, .4, r.in(-.08, .08)); return { eye, to: along(r, eye) }; } },
  'above the disc': { side: 'inside', distance: 'middle', go: r => { const eye = onDisc(r, .2, 1.6, r.pick([-1, 1]) * r.in(.06, .6)); return { eye, to: [r.in(-1, 1), r.in(-1, 1), -Math.sign(eye[2]) * r.in(.15, 1.2)] }; } },
  'approach': { side: 'between', distance: 'middle', go: r => { const eye = around(r, [0, 0, 0], r.in(2, 5)); return { eye, to: add(eye.map(x => -x), [r.in(-.5, .5), r.in(-.5, .5), r.in(-.1, .1)]) }; } },
  'face-on': { side: 'outside', distance: 'far', go: r => from(r, r.in(0, 25), r.log(6, 30)) },
  'inclined': { side: 'outside', distance: 'far', go: r => from(r, r.in(35, 75), r.log(6, 30)) },
  'edge-on': { side: 'outside', distance: 'far', go: r => from(r, r.in(85, 95), r.log(6, 30)) },
  'outside, close': { side: 'outside', distance: 'middle', go: r => { const o = from(r, r.in(20, 88), 5); o.eye = add(onDisc(r, .2, 1.3, 0), unit(o.eye), r.in(.8, 2)); return { eye: o.eye, to: o.to }; } },
  'nebula, close': { nebula: true, side: 'inside', distance: 'near', go: (r, at) => { if (!at.hii.length) return null; const h = r.pick(at.hii), eye = around(r, h, h[3] * r.in(4, 10)); return { eye, to: add(h.slice(0, 3), eye, -1), aim: true }; } },
  'nebula, within': { nebula: true, side: 'inside', distance: 'within', go: (r, at) => { if (!at.hii.length) return null; const h = r.pick(at.hii), eye = around(r, h, h[3] * r.in(.2, 1.2)); return { eye, to: along(r, eye) }; } },
  'nebula, middle': { nebula: true, side: 'inside', distance: 'middle', go: (r, at) => { if (!at.hii.length) return null; const h = r.pick(at.hii), eye = around(r, h, r.in(.1, .4), .5); return { eye, to: add(h.slice(0, 3), eye, -1), aim: true }; } },
  'nebula, in a whole galaxy': { nebula: true, side: 'outside', distance: 'far', go: (r, at) => { if (!at.hii.length) return null; const h = r.pick(at.hii), o = from(r, r.in(0, 80), r.log(6, 20)); return { ...o, to: add(h.slice(0, 3), o.eye, -1), aim: true }; } },
};

/** Real bands by range. `z` brings a line into a narrow filter. */
export const BANDS = {
  uv: [{ ids: ['galex.nuv', 'hst.wfc3.f275w', 'galex.fuv'] }, { ids: ['hst.wfc3.f336w', 'hst.wfc3.f275w', 'galex.nuv'] }],
  optical: [{ ids: ['sdss.i', 'sdss.r', 'sdss.g'] }, { ids: ['hst.acs.f814w', 'hst.acs.f606w', 'hst.acs.f435w'] }, { ids: ['decam.z', 'decam.r', 'decam.g'] }],
  line: [{ ids: ['hst.wfc3.f657n', 'jwst.nircam.f187n', 'jwst.nircam.f405n'], lines: 'Ha, Pa-a, Br-a' }, { ids: ['hst.wfc3.f657n', 'hst.wfc3.f555w', 'hst.wfc3.f438w'], lines: 'Ha' },
    { ids: ['hsc.nb515', 'sdss.r', 'sdss.g'], z: .0295, lines: '[O III]' }, { ids: ['hsc.nb718', 'sdss.r', 'sdss.g'], z: .0665, lines: '[S II]' }],
  nir: [{ ids: ['2mass.ks', '2mass.h', '2mass.j'] }, { ids: ['jwst.nircam.f277w', 'jwst.nircam.f200w', 'jwst.nircam.f115w'] }],
  mir: [{ ids: ['jwst.miri.f2100w', 'jwst.miri.f1130w', 'jwst.miri.f770w'] }, { ids: ['spitzer.mips.24', 'wise.w3', 'spitzer.irac.i4'] }],
  fir: [{ ids: ['herschel.spire.psw', 'herschel.pacs.red', 'herschel.pacs.blue'] }],
  mixed: [{ ids: ['jwst.nircam.f200w', 'hst.acs.f555w', 'galex.nuv'] }, { ids: ['herschel.pacs.blue', 'jwst.miri.f770w', 'sdss.r'] }, { ids: ['jwst.miri.f1130w', 'hst.wfc3.f657n', 'galex.fuv'] }],
};
/** Opacity per tau_V of one channel: none at all in 18%, else 0.005 to 10 evenly in the logarithm. */
export const opacity = r => r() < .18 ? 0 : +r.log(.005, 10).toPrecision(4);

/** Speeds of the near content in half-resolution texels a frame, and the shape of the speed in time. */
export const MOTION = {
  still: { speed: [0, 0] }, slow: { speed: [.02, .2] }, normal: { speed: [.3, 2] }, fast: { speed: [3, 12] },
  turning: { speed: [.2, 5], turn: true }, sideways: { speed: [.3, 5], side: true }, 'flying and turning': { speed: [.3, 3], turn: true, both: true },
  'speeding up': { speed: [.5, 5], shape: (i, n) => i / n }, stopping: { speed: [.5, 5], shape: (i, n, a) => i < n - a ? 1 : 0 }, reversing: { speed: [.3, 3], shape: (i, n, a) => i < n - a ? 1 : -1 },
};
/**
 * Camera path that ends at `eye` looking along `f`: T poses of position and
 * attitude. `depth` is the distance of the near content.
 */
export function path(r, kind, eye, f, focal, depth, T) {
  const m = MOTION[kind], v = m.speed[1] ? r.log(...m.speed) : 0, after = 3 + Math.floor(r() * 10), rows = basis(f);
  const step = m.turn && !m.both ? 0 : 2 * v * depth / focal, turn = m.turn ? 2 * v / focal : 0;
  const a = r.in(0, 2 * Math.PI), ahead = m.side ? 0 : r.in(-1, 1.6);
  const dir = unit([0, 1, 2].map(i => Math.cos(a) * rows[0][i] + Math.sin(a) * rows[1][i] - ahead * 1.5 * rows[2][i])), b = r.in(0, 2 * Math.PI);
  const s = [0]; for (let i = 1; i < T; i++) s.push(s.at(-1) + (m.shape ? m.shape(i, T, after) : 1));
  const poses = s.map(x => { const q = x - s.at(-1); return [...add(eye, dir, step * q), ...look(turn ? through(rows, Math.cos(b) * Math.tan(turn * q), Math.sin(b) * Math.tan(turn * q)) : f)]; });
  if (!poses.every(p => p.length === 7 && p.every(Number.isFinite))) throw Error('bad camera path');
  return { speed: v, poses };
}
