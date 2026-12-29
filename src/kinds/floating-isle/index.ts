/**
 * Floating land: pieces of rock that a strong magnetic field holds up (src/makers/ground/isles, the maker of cloud/alien-lands). An imagined thing, off unless a world or a scene asks for it.
 * A large piece is cut into boxes, each with a skin of its own, so that only what is near is made fine. Here: rock, its beds, and turf on its upper side.
 */
import { facesOf } from '../../engine/solid/bodies';
import { kind, type Made, type Quat } from '../../engine/kind';
import { islesOver, ISLE_CELL } from '../../engine/isles-over';
import { substance } from '../../engine/matter/substances';
import type { Mist } from '../../engine/surface/mist';
import { packNormal } from '../../engine/surface/ball';
import { hash4 } from '../../makers/land/noise';
import { type V3, mix, noise, sat, smooth } from '../../makers/flora/kit';
import { fallsOf, puffsOf } from '../../makers/ground/isles/growth';
import { bedOf, body, frameOf, type Body, type Isle } from '../../makers/ground/isles/isles';
import { net } from '../../makers/ground/isles/net';
import wgsl from './isle.wgsl?raw';

/** One box of a piece: its low corner on the piece's own axes and its side, m; `mid`: its middle on the place's axes, from which its corners are counted. */
export interface Box { isle: Isle; lo: V3; sideM: number; mid: V3; reachM: number; /** Falls and cloud of the whole piece, from `mid`: one box of each piece has them. */ mists?: readonly Mist[] }
/** Cells along a side of a box at each level, and words a corner. */
const FINE = [8, 20, 48, 100] as const, WORDS = 5;
/** Pieces smaller than this are one box, m. */
const WHOLE = 45;
const solids = new Map<string, Body>();
function solid(i: Isle): Body { const key = JSON.stringify(i); let b = solids.get(key); if (!b) { if (solids.size > 64) solids.clear(); solids.set(key, b = body(i)); } return b; }

export function boxesOf(isle: Isle): Box[] {
  const B = solid(isle), wide = B.hi[0] - B.lo[0], tall = B.hi[2] - B.lo[2], sideM = isle.R < WHOLE ? Math.max(wide, tall) : wide / 4, to = frameOf(isle).to, out: Box[] = [];
  for (let k = 0; k < Math.ceil(tall / sideM - 1e-9); k++) for (let j = 0; j < Math.round(wide / sideM) || !j; j++) for (let i = 0; i < Math.round(wide / sideM) || !i; i++) {
    const lo: V3 = [B.lo[0] + i * sideM, B.lo[1] + j * sideM, B.lo[2] + k * sideM], mid = to(lo.map(x => x + sideM / 2) as V3), box: Box = { isle, lo, sideM, mid, reachM: Math.sqrt(3) * (0.5 + 2 / FINE[0]) * sideM };
    if (isle.R < WHOLE || skin(box, FINE[0]).nt) out.push(box);
  }
  return out;
}
/** Two cells over the box on its low sides: `net` closes no cell at its first row, and boxes of two levels side by side leave no crack. */
function skin(b: Box, n: number) { const B = solid(b.isle), c = b.sideM / n, lo = b.lo.map(x => x - 2 * c) as V3, hi = b.lo.map(x => x + b.sideM + c) as V3; return net(B.f, { lo, hi, cell: c, steep: 1.5, rough: B.rough, mat: 0 }); }

const LIGHT: V3 = [0.215, 0.185, 0.155], DARK: V3 = [0.125, 0.112, 0.102], TURF: V3 = [0.070, 0.092, 0.034], EARTH: V3 = [0.075, 0.056, 0.040];
/** Colour at a place of the piece, `cell` m between points: its beds as the solid has them, streaks where water runs down, turf where soil lies. */
export function colourAt(i: Isle, B: Body, p: V3, up: number, cell: number): V3 {
  const [x, y, z] = p, s = i.seed, L = bedOf(i), wz = z + 0.05 * x + 0.5 * L * noise(x / (6 * L), y / (6 * L), z / (6 * L), s + 21), b = wz / L + 0.7 * noise(0.3, 0.2, wz / (2.4 * L), s + 22), bi = Math.floor(b), f = b - bi, lip = Math.min(f, 1 - f), fine = smooth(0.7, 0.25, cell / L);
  const bed = mix(0.5, hash4(bi, 0, 5, s) / 4294967296, fine), old = sat(0.5 + 0.7 * noise(x / (0.4 * i.R), y / (0.4 * i.R), z / (0.4 * i.R), s + 61)), streak = smooth(0.1, 0.6, noise(x / 3.5, y / 3.5, z / 45, s + 62)) * smooth(3, 1, cell) * smooth(0.6, 0.2, Math.abs(up));
  const tone = (0.8 + 0.4 * old) * (1 - 0.35 * fine * smooth(0.1, 0, lip)) * (1 - 0.3 * streak), e = Math.hypot(x, y) / B.rim(Math.atan2(y, x)), deep = B.top(x, y) - z;
  // Soil lies on what is level and near the old surface; a torn edge shows its earth.
  const soil = smooth(0.35, 0.7, up) * smooth(0.12 * i.R + 4, 0.04 * i.R + 1, deep), turf = soil * smooth(1.0, 0.93, e), ledge = 0.5 * smooth(0.45, 0.85, up) * smooth(-0.2, 0.4, noise(x / 11, y / 11, z / 11, s + 63)), green = Math.max(turf, ledge), t = 0.85 + 0.3 * sat(0.5 + noise(x / 17, y / 17, 1, s + 64));
  return [0, 1, 2].map(c => mix(mix(mix(DARK[c]!, LIGHT[c]!, bed) * tone, EARTH[c]!, 0.7 * soil), TURF[c]! * t, green)) as V3;
}
export function mesh(b: Box, n: number): Made {
  // A thin piece can slip between wide cells, and a box that rock only grazes between fine ones: then the nearest form that has any.
  let M = skin(b, n), cells = n;
  for (const q of [...FINE].sort((p, q) => Math.abs(Math.log(p / n)) - Math.abs(Math.log(q / n)))) if (!M.nt) M = skin(b, cells = q);
  const B = solid(b.isle), fr = frameOf(b.isle), words = new Uint32Array(M.nv * WORDS), f = new Float32Array(words.buffer), c = b.sideM / cells, byte = (x: number) => Math.round(255 * Math.min(Math.max(x, 0), 1));
  const m = fr.m, on = (v: V3): V3 => [m[0]! * v[0] + m[1]! * v[1] + m[2]! * v[2], m[4]! * v[0] + m[5]! * v[1] + m[6]! * v[2], m[8]! * v[0] + m[9]! * v[1] + m[10]! * v[2]];
  for (let i = 0; i < M.nv; i++) {
    const p = M.at(i), q: V3 = [M.q.a[3 * i]!, M.q.a[3 * i + 1]!, M.q.a[3 * i + 2]!], at = fr.to(p), w = on(q), sent = colourAt(b.isle, B, p, w[2], c), o = i * WORDS;
    for (let k = 0; k < 3; k++) f[o + k] = at[k]! - b.mid[k]!;
    words[o + 3] = packNormal(w); words[o + 4] = (byte(Math.sqrt(sent[0])) | byte(Math.sqrt(sent[1])) << 8 | byte(Math.sqrt(sent[2])) << 16) >>> 0;
  }
  return { index: Uint32Array.from(M.f.get()), words };
}
/** What a skin depends on. The same object for the same box, so that it is made once. */
const bares = new WeakMap<Box, Box>(), bare = (b: Box): Box => { if (!b.mists) return b; let o = bares.get(b); if (!o) { const { mists: _, ...rest } = b; void _; bares.set(b, o = rest); } return o; };
/** The boxes of a piece with its falls and its cloud on the first. */
export const dressed = (boxes: Box[], mists: readonly Mist[]): Box[] => boxes.map((b, k) => k || !mists.length ? b : { ...b, mists: mists.map(m => ({ ...m, at: m.at.map((x, c) => x - b.mid[c]!) as V3 })) });
/** Raised when the maker or the colours change: made boxes are kept between visits by it. */
const MAKER = 'isles-1', job = (n: number, estimateMs: number) => ({ estimateMs, keep: `${MAKER}|${n}`, of: bare, run: (b: Box) => mesh(b, n) });
export function item(n: number, place: { frame: string; offset: [number, number, number]; turn: Quat }, b: Box) { return { n, place, data: b }; }

export const floatingIsle = kind({
  id: 'floating-isle',
  under: ['body'],
  wanted: s => s.spheres.some(x => x.land?.floats) ? {} : null,
  place: {
    layers: [ISLE_CELL],
    *items(ctx, cell) {
      const over = islesOver(ctx, cell);
      if (!over) return;
      let n = 0;
      // The largest have cloud about them, as in the scene of `holm`.
      for (const [k, i] of over.isles.entries()) for (const b of dressed(boxesOf(i), [...fallsOf(over.world, i, over.wind), ...i.R > 90 && k < 8 ? puffsOf(i, 3, over.wind, 0.8) : []])) yield item(n++, { frame: cell.frame, offset: over.put(b.mid), turn: over.turn }, b);
    },
  },
  reachM: i => i.data.reachM,
  mist: b => b.mists ?? [],
  levels: [
    // A lump in the box, until the first skin is made and from very far.
    { error: (b: Box) => ({ lengthM: b.sideM, light: 0.2 }), corners: 60, bytes: () => 0 },
    ...FINE.map((n, i) => ({ error: (b: Box) => ({ lengthM: 0.3 * b.sideM / n, light: 0.01 }), needs: { job: `skin${i}` }, bytes: () => 5 * n * n * (4 * WORDS + 24) })),
  ],
  row: { fixed: { side: 'f32' } },
  fixed: (b: Box) => ({ side: b.sideM }),
  solid: { estimateMs: 350, keep: MAKER, of: bare, faces: (b: Box) => facesOf(mesh(b, FINE[2]), WORDS) },
  jobs: Object.fromEntries(FINE.map((n, i) => [`skin${i}`, job(n, [10, 60, 350, 1600][i]!)])),
  gpu: { wgsl: `const ISLE_COLOURS = vec4u(${[1, 2, 3].map(k => `${substance(`maker colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);\n${wgsl}` },
});
