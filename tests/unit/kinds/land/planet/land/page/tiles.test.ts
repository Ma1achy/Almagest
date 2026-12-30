import lattice from '../../../../../../../src/core/random/lattice.wgsl?raw';
import { translate } from '../../../../../../../tools/build/twin.mjs';
import { mulberry32 as dice } from '../../../../../../../src/core/random/mulberry';
import { expect, it } from 'vitest';
import { TEXEL_PX } from '../../../../../../../src/engine/run/level/texels';
import { fitted, type GroundView } from '../../../../../../../src/kinds/land/planet/land/ground/ask';
import { choose } from '../../../../../../../src/kinds/land/planet/land/ground/choose';
import { CELLS, DEEPEST, STORE, direction, texelM } from '../../../../../../../src/core/math/geometry/cube';
import { cross, unit } from '../../../../../../../src/makers/land/terrain/noise';
import { makePage } from '../../../../../../../src/kinds/land/planet/land/page/index';
import { groundHeight, world } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { ENTRIES, FADE, PROBES, PageTable, hashName, nameWord, type PageName } from '../../../../../../../src/kinds/land/planet/land/page/table';
import type { Vector3 } from '../../../../../../../src/core/physics/light/sunlight';
import landWgsl from './pages.wgsl?raw';

const MARS = 3389.5;
const up = (n: PageName): PageName => ({ ...n, level: n.level - 1, i: n.i >> 1, j: n.j >> 1 }), text = (n: PageName) => Object.values(n).join('/');
function sound(t: PageTable) {
  const slots = t.slots();
  expect(slots.length).toBe(t.used); expect(new Set(slots).size).toBe(slots.length);
  let far = 0;
  for (const s of slots) {
    const n = t.nameOf(s);
    if (t.find(n) !== s) throw Error(`lost: ${text(n)}`);
    if (n.level && t.find(up(n)) !== t.above(s)) throw Error(`without its coarser page: ${text(n)}`);
    const h = hashName(nameWord(n), n.i, n.j);
    let k = 0; while ((t.entries[h + k & ENTRIES - 1]! & 0xffff) - 1 !== s) k++;
    far = Math.max(far, k);
  }
  expect(far).toBeLessThan(PROBES);
  return far;
}

it('keeps every name findable and every page over its coarser one through long random use', () => {
  const t = new PageTable(3600), r = dice(5), here: PageName[] = [];
  for (let ball = 0; ball < 2; ball++) for (let face = 0; face < 6; face++) t.take({ ball, face, level: 0, i: 0, j: 0 }, 0);
  let picture = 1, refused = 0, longest = 0;
  for (let n = 0; n < 20000; n++) {
    if (n % 40 === 0) { picture++; t.now += 0.05; t.tend(picture, 144); }
    const ball = r() < 0.5 ? 0 : 1, face = Math.floor(r() * 6), level = 1 + Math.floor(r() * DEEPEST), i = Math.floor(r() * 2 ** level), j = Math.floor(r() * 2 ** level);
    for (let l = 1; l <= level; l++) if (t.take({ ball, face, level: l, i: Math.floor(i / 2 ** (level - l)), j: Math.floor(j / 2 ** (level - l)) }, picture) < 0) { refused++; break; }
    if (n % 10000 === 0) longest = Math.max(longest, sound(t));
  }
  longest = Math.max(longest, sound(t));
  console.log('longest search', longest, 'held', t.used, 'no room', refused, t.faults, here.length);
  expect(t.used).toBeGreaterThan(3000); expect(t.faults.refused).toBe(0);
  for (let ball = 0; ball < 2; ball++) for (let face = 0; face < 6; face++) expect(t.find({ ball, face, level: 0, i: 0, j: 0 })).toBeGreaterThanOrEqual(0);
  t.dropBall(0); sound(t);
  expect(t.slots().every(s => t.nameOf(s).ball === 1)).toBe(true);
});

it('takes no page that the picture reads, and says so when nothing is left', () => {
  const t = new PageTable(12), name = (i: number): PageName => ({ ball: 0, face: 0, level: i < 4 ? 1 : 2, i: i < 4 ? i % 2 : i % 4, j: i < 4 ? i >> 1 : 0 });
  for (let face = 0; face < 6; face++) t.take({ ball: 0, face, level: 0, i: 0, j: 0 }, 1);
  for (let i = 0; i < 6; i++) expect(t.take(name(i), 1)).toBeGreaterThanOrEqual(0);
  expect(t.take({ ball: 0, face: 1, level: 1, i: 0, j: 0 }, 1)).toBe(-1);
  t.now += 1; t.want(t.find(name(5)), 2);
  expect(t.take({ ball: 0, face: 1, level: 1, i: 0, j: 0 }, 2)).toBeGreaterThanOrEqual(0);
  expect(t.find(name(4))).toBe(-1); expect(t.find(name(5))).toBeGreaterThanOrEqual(0); expect(t.find(name(0))).toBeGreaterThanOrEqual(0);
  expect(t.take({ ball: 0, face: 3, level: 2, i: 0, j: 0 }, 3)).toBe(-1);
});

it('brings pages in and out without a step, also when they turn back half way, and settles after a cut', () => {
  const t = new PageTable(64);
  for (let face = 0; face < 6; face++) t.take({ ball: 0, face, level: 0, i: 0, j: 0 }, 0);
  const s = t.take({ ball: 0, face: 0, level: 1, i: 0, j: 0 }, 1), dt = 1 / 120, r = dice(3);
  let last = t.shown(s), step = 0, picture = 1, low = 1;
  expect(last).toBe(0);
  for (let n = 0; n < 600; n++) {
    t.now += dt; picture++;
    if (n < 60 || n % 60 >= 24 && r() < 0.9) t.want(s, picture); else t.tend(picture, 64);
    const now = t.shown(s); step = Math.max(step, Math.abs(now - last)); last = now; if (n > 60) low = Math.min(low, now);
  }
  expect(step).toBeLessThan(1.02 * dt / FADE); expect(low).toBeLessThan(0.6); expect(t.find({ ball: 0, face: 0, level: 1, i: 0, j: 0 })).toBe(s);
  const again = t.take({ ball: 0, face: 0, level: 1, i: 1, j: 0 }, ++picture);
  expect(t.shown(again)).toBeCloseTo(0, 9); t.settle(); expect(t.shown(again)).toBe(1);
});

function eye(at: Vector3, radiusKm: number, hKm: number, below: number, fovDeg = 60, w = 3024, h = 1890): GroundView {
  const n = unit(at), east = unit(cross(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], n)), c = Math.cos(below), s = Math.sin(below), back = n.map((x, k) => x * s - east[k]! * c) as Vector3;
  const right = unit(cross(n, back)), down = unit(cross(back, right)).map(x => -x) as Vector3;
  return { eye: n.map(x => x * (radiusKm + hKm)) as Vector3, axes: [right, down, back], focalPx: h / 2 / Math.tan(fovDeg * Math.PI / 360), widthPx: w, heightPx: h };
}
const flat = (n: number) => ({ low: new Float32Array(n).fill(-0.001), high: new Float32Array(n).fill(0.001) });
function settled(t: PageTable, ball: number, R: number, v: GroundView, picture: { n: number }, finest?: number) {
  const heights = flat(t.capacity), room = Math.floor(0.7 * 0.92 * t.capacity);
  let px = TEXEL_PX, asked: ReturnType<typeof choose> = [];
  for (let k = 0; k < 60; k++) {
    picture.n++; t.now += 1;
    asked = choose(t, heights, ball, R, [v], px, t.capacity - 288, finest);
    for (const a of asked) if (a.slot >= 0) t.want(a.slot, picture.n);
    let came = 0;
    for (const a of asked) if (a.slot < 0 && t.take(a.name, picture.n) >= 0) came++;
    const next = fitted(px, asked.length, room);
    if (!came && Math.abs(next / px - 1) < 0.01) break;
    px = next;
  }
  t.tend(picture.n, 144);
  return { asked, px };
}

it('holds what a picture reads at any depth in the same store, on a world and its moon', () => {
  const t = new PageTable(3600), picture = { n: 0 }, rows: string[] = [], at: Vector3 = [0.31, -0.52, 0.79];
  for (const [what, ball, R, h, below, fov] of [['orbit', 0, MARS, 400, 0.6, 60], ['whole globe', 0, MARS, 9000, 1.57, 60], ['10 km', 0, MARS, 10, 0.25, 60], ['1 km', 0, MARS, 1, 0.1, 60], ['10 m', 0, MARS, 0.01, 0.1, 60],
    ['2 m, down', 0, MARS, 0.002, 1.2, 60], ['1 cm', 0, MARS, 1e-5, 0.1, 60], ['moon, 2 m', 1, 1737.4, 0.002, 0.1, 60], ['telescope from orbit', 0, MARS, 400, 1.4, 0.5]] as const) {
    const v = eye(at, R, h, below, fov), { asked, px } = settled(t, ball, R, v, picture), deepest = Math.max(...asked.map(a => a.name.level));
    sound(t);
    expect(asked.every(a => t.find(a.name) >= 0)).toBe(true); expect(asked.length).toBeLessThanOrEqual(3312);
    const dense = 2 * (4 ** (deepest + 1) - 1) * 64;
    rows.push(`${what}: ${asked.length} pages, deepest level ${deepest} (texel ${(texelM(R * 1e3, deepest)).toPrecision(2)} m), texels ${px.toFixed(2)} px; heads in a full table ${(dense / 1e9).toPrecision(2)} GB`);
  }
  console.log(rows.join('\n')); expect(t.faults.refused).toBe(0);
  for (const finest of [9, 12, 20, DEEPEST]) { const u = new PageTable(3600), s = settled(u, 0, MARS, eye(at, MARS, 1e-5, 0.1), { n: 0 }, finest); console.log('capped at level', finest, 'pages', s.asked.length, 'texels', s.px.toFixed(2)); }
});

it('has the shader read the table as it is written', () => {
  const number = (name: string) => Number(new RegExp(`const ${name} = ([\\d.]+)u?;`).exec(landWgsl)![1]);
  expect([number('LAND_TABLE'), number('LAND_PROBES'), number('LAND_FADE')]).toEqual([ENTRIES, PROBES, FADE]);
  const call = /fn find_page\([^{}]+\{\s*let h = (.+?);/.exec(landWgsl)![1];
  const lines = translate(lattice + '\nfn lookup(name: u32, ij: vec2u) -> u32 { return ' + call + '; }', ['lookup']);
  const run = new Function(lines.replace('export ', '').replace(/: (?:readonly number\[\]|number)|!/g, '') + '\nreturn lookup;')() as (name: number, ij: readonly number[]) => number;
  const hash = (name: number, x: number, y: number) => run(name, [x, y]), r = dice(2);
  for (let n = 0; n < 1000; n++) { const a = [Math.floor(r() * 65536), Math.floor(r() * 2 ** 25), Math.floor(r() * 2 ** 25)] as const; expect(hash(...a)).toBe(hashName(...a)); }
});

it('makes pages of every depth in like time, each the ground of its coarser one seen closer', () => {
  const w = world({ seed: 4, gravity: 3.71, oldestGyr: 3.85 }, 3.3895e6), u = 0.137, v = -0.271, rows: string[] = [], H = groundHeight(w, 25);
  const at = direction(0, u, v), page = (level: number) => { const i = Math.floor((u + 1) / 2 * 2 ** level), j = Math.floor((v + 1) / 2 * 2 ** level); return { i, j, p: makePage(w, 0, level, i, j) }; };
  let last: ReturnType<typeof page> | undefined, lastLevel = 0;
  for (const level of [11, 12, 17, 18, 24, 25]) {
    const t = performance.now(), one = page(level), ms = performance.now() - t, relief = one.p.highM - one.p.lowM, texel = texelM(3.3895e6, level);
    let off = 0;
    if (last && lastLevel === level - 1) for (let y = 0; y <= CELLS; y += 2) for (let x = 0; x <= CELLS; x += 2) {
      const X = x / 2 + (one.i & 1) * CELLS / 2, Y = y / 2 + (one.j & 1) * CELLS / 2;
      off = Math.max(off, Math.abs(one.p.midM + one.p.height[2 * ((y + 1) * STORE + x + 1)]! - last.p.midM - last.p.height[2 * ((Y + 1) * STORE + X + 1)]!));
    }
    rows.push(`level ${level}: ${ms.toFixed(0)} ms, relief ${relief.toPrecision(2)} m over ${(CELLS * texel).toPrecision(2)} m, off its coarser page ${(off / texel).toPrecision(2)} texels`);
    if (off) expect(off / texel).toBeLessThan(1.5);
    expect(relief).toBeGreaterThan(0);
    last = one; lastLevel = level;
  }
  const t = performance.now(), h = H(at);
  console.log(rows.join('\n'), `\nheight under a camera at the deepest level: ${h.toFixed(3)} m in ${(performance.now() - t).toFixed(0)} ms`);
});
