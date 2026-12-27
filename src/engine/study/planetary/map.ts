/** Planetary nebulae whole, as tools/planetary/pn.cpp draws them: with globules, jets, dust and the wind outside the grid, which the galaxy's own maps leave out. */
import { drawNebula, fbm, rnd, rotate, surface as shellSurface, unit, type Nebula } from '../../../makers/galaxy/physics/planetary/shape';
import { haLum } from '../../../makers/galaxy/physics/planetary/population';
import measured from './map.json';
import type { ChannelSpec, StudyBuild, V3 } from '../types';

export interface Knot { dir: V3; r: number; size: number; peak: number; tail: number }
/** pn.cpp's draw() where makers/galaxy/physics/planetary/shape.ts drawNebula stops. */
export interface WholeNebula { N: Nebula; dust: number; knots: Knot[]; jet: V3; jetBend: number; jetLight: number; star: number; view: V3; up: V3 }
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unitOf = (a: V3): V3 => [...unit(a)], turned = (p: V3, k: V3, t: number): V3 => [...rotate(p, k, t)];
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const randDir = (s: number, k: number): V3 => { const z = 2 * rnd(s, k) - 1, f = 2 * Math.PI * rnd(s, k + 1), r = Math.sqrt(Math.max(0, 1 - z * z)); return [r * Math.cos(f), r * Math.sin(f), z]; };

export function drawWhole(id: number): WholeNebula {
  const N = drawNebula(id), S = N.seed, u = (k: number) => rnd(S, k), lin = (k: number, a: number, b: number) => a + (b - a) * u(k), bi = N.kind === 'bipolar', axis = randDir(S, 10);
  const old = Math.min(1, Math.max(0, (N.radiusPc - 0.1) / 0.6)), m = N.shells.find(s => s.scale === 1 && s.rim > 0)!;
  const dust = bi ? lin(94, 1.2, 5) : lin(94, 0.1, 1.0);
  // Dense globules with tails: only once the front has had time to break up.
  const count = Math.trunc((0.12 + old) * 10 ** lin(101, 2.0, 4.1)), flat = lin(102, 0.5, 4), size = 0.0026 * 10 ** (0.45 * u(103)), tail = 0.04 * 10 ** (0.7 * u(104)), knots: Knot[] = [];
  for (let i = 0; i < count; i++) {
    const d = randDir(S, 30000 + 8 * i), cz = dot(d, axis), r = (k: number) => rnd(S, 30000 + k + 8 * i);
    if (r(2) > Math.exp(-flat * cz * cz) * sstep(-0.25, 0.35, fbm(d[0] * 2.2, d[1] * 2.2, d[2] * 2.2, S ^ 61, 3))) continue;
    knots.push({ dir: d, r: shellSurface(m, d) * (0.88 + 0.75 * r(3) ** 1.6), size: size * 10 ** (0.55 * r(4) * r(7)), peak: 0.3 + 1.4 * r(5) * r(5), tail: tail * (0.4 + 1.2 * r(6)) });
  }
  const jets = u(110) < 0.33, z = randDir(S, 151);
  const up = turned(unitOf(cross(z, Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), z, 2 * Math.PI * u(153));
  return { N, dust, knots, jet: jets ? unitOf(randDir(S, 111).map((x, i) => axis[i]! + 0.25 * x) as V3) : [0, 0, 1], jetBend: jets ? lin(113, -0.35, 0.35) : 0, jetLight: jets && u(114) < 0.5 ? lin(115, 0.5, 2) : 0,
    star: lin(150, 0.6, 1.4) * 10 ** (-0.9 * old), view: z, up };
}

/** The nebula's own rows (planetary-gas.wgsl). */
export function nebulaRows(W: WholeNebula, skin: number, star: number): Float32Array<ArrayBuffer> {
  const { N } = W, o = new Float32Array(4 * (16 + 20 * N.shells.length));
  o.set([N.warp, N.clump, N.threads, N.stretch, N.freq, N.fold, N.lump, N.ismPush, ...N.ism, 0, ...N.lop, 0, N.rays, N.ragged, N.slope, N.halo, N.ringAmp, N.ringStep, N.ringPhase, N.haloR,
    N.torus, N.torusR, N.torusW, N.shells.length, ...N.torusAxis, 0, N.q, N.uLow, N.nitrogen, W.dust, N.hot, N.rOut, N.qHe, N.qHe1, ...W.jet, W.jetBend, W.jetLight, N.ansae[0]?.r ?? 0, N.ansae[1]?.r ?? 0, 0, star, skin, 0, 0]);
  N.shells.forEach((s, i) => {
    const at = 4 * (16 + 20 * i);
    o.set([s.scale, s.a, s.b, s.twist, s.core, s.rim, s.rimH, s.body, s.thick, s.lean, s.fill, s.lobes.length, ...s.axis, 0], at);
    s.lobes.forEach((l, k) => { o.set([...l.axis, l.len, l.wide], at + 16 + 8 * k); });
  });
  return o;
}
/** What is laid on the grid beside the gas: globules wide enough to shade it, then the outer knots (pn.cpp fill()). */
export function gridKnots(W: WholeNebula, n: number): Float32Array<ArrayBuffer> {
  const own = W.knots.filter(k => k.size * n > 2.5).flatMap(k => [...k.dir, k.r, k.size, 3 * k.peak, 0.02, 0]);
  return Float32Array.from([...own, ...W.N.ansae.flatMap(k => [...k.dir, k.r, k.size, k.peak, 0, 1])]);
}

const LINES: ChannelSpec[] = [
  { name: 'He II', at: [[.4686, 1]], strength: 1 }, { name: '[O III]', at: [[.5007, .749], [.4959, .251]], strength: 1 },
  { name: 'Hydrogen', at: [[.6563, 2.85], [.4861, 1], [.4340, .47], [.5876, .15], [1.8751, .33], [1.2818, .16], [2.1655, .028]], strength: 1 },
  { name: '[N II]', at: [[.6583, .747], [.6548, .253]], strength: 1 }, { name: '[S II]', at: [[.6716, .5], [.6731, .5]], strength: 1 },
  // A hot star: energy as the cube of the frequency.
  { name: 'Star', at: Array.from({ length: 60 }, (_, i) => { const um = .1 * 25 ** ((i + .5) / 60); return [um, .05 * (.55 / um) ** 3] as [number, number]; }), strength: 1 },
];
export type PlanetarySeed = keyof typeof measured;
export const PLANETARY_SEEDS = Object.keys(measured) as PlanetarySeed[];
export function planetary(seed: PlanetarySeed): StudyBuild {
  const W = drawWhole(Number(seed)), M = measured[seed], pc = W.N.radiusPc / W.N.edge;
  // develop.py's star: 160 pixels of a picture 1000 wide at the level of bright gas.
  const star = 160 * (2 * M.half / 1000) ** 2 * M.level;
  return { kind: 'planetary', seed: W.N.seed, steps: 3, reach: W.N.haloR, pcPerUnit: pc, brightness: haLum(W.N.radiusPc, 0) / 2.85 / (M.hydrogen * pc * pc), own: nebulaRows(W, M.skin, star), channels: LINES,
    view: W.view, right: W.up, up: cross(W.view, W.up), half: M.half, nebula: W };
}

const CELLS = 64, WIDE = 1024;
/** Rows of 1024 places that a list may take. */
export const LIST_ROWS = 64;
/**
 * The globules by place on the sky, for an eye at `eye` (the shape's own unit, from its star) and pixels of `px` at the star: pn.cpp draws them over the
 * finished march at the picture's own scale, and so does planetary.wgsl.
 */
export function knotList(W: WholeNebula, eye: V3, px: number): Uint32Array<ArrayBuffer> {
  const out = new Uint32Array(4 * WIDE * LIST_ROWS), f = new Float32Array(out.buffer), all = W.knots;
  if (!all.length) return out;
  const ahead = unitOf(eye.map(x => -x) as V3), side = unitOf(cross(ahead, Math.abs(ahead[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), up = cross(side, ahead), far = Math.hypot(...eye);
  const spots = all.map(k => {
    const P = k.dir.map(x => x * k.r) as V3, w = unitOf(P.map((x, i) => x - eye[i]!) as V3), z = dot(P, w), n = P.map((x, i) => x - z * w[i]!) as V3, rp = Math.hypot(...n);
    const pix = px * Math.max(1e-3, Math.hypot(...P.map((x, i) => x - eye[i]!)) / far);
    return { P, x: dot(n, side), y: dot(n, up), room: 3 * Math.max(k.size, 0.55 * pix) * 1.05 + k.tail * rp / k.r };
  });
  const half = 1.01 * Math.max(...spots.map(s => Math.max(Math.abs(s.x), Math.abs(s.y)) + s.room)), cells: number[][] = Array.from({ length: CELLS * CELLS }, () => []), cell = (x: number) => Math.min(CELLS - 1, Math.max(0, Math.floor((x / half * 0.5 + 0.5) * CELLS)));
  spots.forEach((s, i) => { for (let y = cell(s.y - s.room); y <= cell(s.y + s.room); y++) for (let x = cell(s.x - s.room); x <= cell(s.x + s.room); x++) cells[y * CELLS + x]!.push(i); });
  const first = 8 + CELLS * CELLS, most = WIDE * LIST_ROWS - first - 2 * all.length; let at = 0;
  cells.forEach((c, i) => { const n = Math.min(c.length, most - at); out[4 * (8 + i)] = first + at; out[4 * (8 + i) + 1] = n; for (let k = 0; k < n; k++) out[4 * (first + at++)] = c[k]!; });
  const knots = first + at;
  spots.forEach((s, i) => { const k = all[i]!, o = 4 * (knots + 2 * i); f.set([...s.P, k.size, k.peak, k.tail], o); });
  out.set([all.length, CELLS, knots], 0); f[3] = half; f.set(side, 4); f.set(up, 8);
  return out;
}
