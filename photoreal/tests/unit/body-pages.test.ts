import { expect, it } from 'vitest';
import { TEXEL_PX, fitted, type GroundView } from '../../src/photometric/body/land/ask';
import { choose } from '../../src/photometric/body/land/choose';
import { CELLS, DEEPEST, STORE, direction, faceOf, finestLevel, texelM } from '../../src/photometric/body/land/cube';
import { cross, unit } from '../../src/photometric/body/land/noise';
import { makePage } from '../../src/photometric/body/land/page';
import { groundHeight, world } from '../../src/photometric/body/land/relief';
import { cellsOf } from '../../src/photometric/body/land/store';
import { ENTRIES, FADE, PROBES, PageTable, hashName, nameWord, type PageName } from '../../src/photometric/body/land/table';
import type { V3 } from '../../src/photometric/body/light';
import landWgsl from '../../src/shaders/photometric/body/land.wgsl?raw';
import tableTs from '../../src/photometric/body/land/table.ts?raw';

const MARS = 3389.5, dice = (seed: number) => () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
const up = (n: PageName): PageName => ({ ...n, level: n.level - 1, i: n.i >> 1, j: n.j >> 1 }), text = (n: PageName) => Object.values(n).join('/');
/** The table finds all that is here and nothing else, and every page's coarser one is here. */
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
  for (let n = 0; n < 60000; n++) {
    if (n % 40 === 0) { picture++; t.now += 0.05; t.tend(picture, 144); }
    // Down from a face towards a random place, as a camera asks.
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
  // Two pictures on, all but one unread: the longest unread leaves, and never one with finer pages.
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
    if (t.find({ ball: 0, face: 0, level: 1, i: 0, j: 0 }) !== s) break;
    // Wanted in bursts; else the store wants every slot back.
    if (r() < 0.5 && n % 60 < 30) t.want(s, picture); else t.tend(picture, 64);
    const now = t.shown(s); step = Math.max(step, Math.abs(now - last)); last = now; if (n > 60) low = Math.min(low, now);
  }
  expect(step).toBeLessThan(1.02 * dt / FADE); expect(low).toBeLessThan(0.1);
  const again = t.take({ ball: 0, face: 0, level: 1, i: 1, j: 0 }, ++picture);
  expect(t.shown(again)).toBe(0); t.settle(); expect(t.shown(again)).toBe(1);
});

/** Eye over `at` at `hKm`, looking `below` radians under the level. */
function eye(at: V3, radiusKm: number, hKm: number, below: number, fovDeg = 60, w = 3024, h = 1890): GroundView {
  const n = unit(at), east = unit(cross(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], n)), c = Math.cos(below), s = Math.sin(below), back = n.map((x, k) => x * s - east[k]! * c) as V3;
  const right = unit(cross(n, back)), down = unit(cross(back, right)).map(x => -x) as V3;
  return { eye: n.map(x => x * (radiusKm + hKm)) as V3, axes: [right, down, back], focalPx: h / 2 / Math.tan(fovDeg * Math.PI / 360), widthPx: w, heightPx: h };
}
const flat = (n: number) => ({ low: new Float32Array(n).fill(-0.001), high: new Float32Array(n).fill(0.001) });
/** As the store does it: ask, take all, ask again, with the width of texels that fits. */
function settled(t: PageTable, ball: number, R: number, v: GroundView, picture: { n: number }, finest?: number) {
  const heights = flat(t.capacity), room = t.capacity - Math.ceil(0.04 * t.capacity);
  let px = TEXEL_PX, asked: ReturnType<typeof choose> = [];
  for (let k = 0; k < 60; k++) {
    picture.n++; t.now += 1;
    asked = choose(t, heights, ball, R, v, px, room, finest);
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
  const t = new PageTable(3600), picture = { n: 0 }, rows: string[] = [], at: V3 = [0.31, -0.52, 0.79];
  for (const [what, ball, R, h, below, fov] of [['orbit', 0, MARS, 400, 0.6, 60], ['whole globe', 0, MARS, 9000, 1.57, 60], ['10 km', 0, MARS, 10, 0.25, 60], ['1 km', 0, MARS, 1, 0.1, 60], ['10 m', 0, MARS, 0.01, 0.1, 60],
    ['2 m, down', 0, MARS, 0.002, 1.2, 60], ['1 cm', 0, MARS, 1e-5, 0.1, 60], ['moon, 2 m', 1, 1737.4, 0.002, 0.1, 60], ['telescope from orbit', 0, MARS, 400, 1.4, 0.5]] as const) {
    const v = eye(at, R, h, below, fov), { asked, px } = settled(t, ball, R, v, picture), deepest = Math.max(...asked.map(a => a.name.level));
    sound(t);
    // All of it is here, with room to spare.
    expect(asked.every(a => t.find(a.name) >= 0)).toBe(true); expect(asked.length).toBeLessThanOrEqual(3456);
    const dense = 2 * (4 ** (deepest + 1) - 1) * 64;
    rows.push(`${what}: ${asked.length} pages, deepest level ${deepest} (texel ${(texelM(R * 1e3, deepest)).toPrecision(2)} m), texels ${px.toFixed(2)} px; heads in a full table ${(dense / 1e9).toPrecision(2)} GB`);
  }
  console.log(rows.join('\n')); expect(t.faults.refused).toBe(0);
  for (const finest of [9, 12, 20, DEEPEST]) { const u = new PageTable(3600), s = settled(u, 0, MARS, eye(at, MARS, 1e-5, 0.1), { n: 0 }, finest); console.log('capped at level', finest, 'pages', s.asked.length, 'texels', s.px.toFixed(2)); }
});

it('never lacks a coarser page while it falls from orbit to the ground', () => {
  const t = new PageTable(3600), heights = flat(3600), at: V3 = [0.31, -0.52, 0.79], R = MARS;
  for (let face = 0; face < 6; face++) t.take({ ball: 0, face, level: 0, i: 0, j: 0 }, 0, true);
  let most = 0, behind = 0;
  // 60 s from 1,000 km to 1 cm at 60 pictures a second; eight pages a picture, a tenth of a second after they are asked for.
  const under: PageName[][] = [];
  for (let n = 1; n <= 3600; n++) {
    const h = 1000 * 10 ** (-8 * n / 3600), asked = choose(t, heights, 0, R, eye(at, R, h, 0.4), 1.5, 3456);
    for (const a of asked) if (a.slot >= 0) t.want(a.slot, n);
    under.push(asked.filter(a => a.slot < 0).map(a => a.name).slice(0, 8));
    for (const name of under[n - 7] ?? []) t.take(name, n);
    t.now += 1 / 60; t.tend(n, 144);
    behind = Math.max(behind, asked.filter(a => a.slot < 0).length); most = Math.max(most, t.used);
    if (n % 600 === 0) sound(t);
  }
  console.log('fall: most held', most, 'most missing at once', behind, 'taken before they had gone', t.faults.taken);
  expect(t.faults.taken).toBe(0);
});

/** face_spot and page_spot of land.wgsl in single precision, to the node on the face: whole page and rest. */
function inSingle(cells: Float32Array, n: V3, off: V3, level: number) {
  const f = Math.fround, words = new Int32Array(cells.buffer), p = n.map((x, k) => f(f(x) + off[k]!)), m = p.map(Math.abs), a = m[0]! >= m[1]! && m[0]! >= m[2]! ? 0 : m[1]! >= m[2]! ? 1 : 2, b = (a + 1) % 3, c = (a + 2) % 3, way = p[a]! < 0 ? -1 : 1;
  const o = cells.subarray(4 * a, 4 * a + 4), at = 12 + 4 * (3 * level + a), near = o[3] === way, out: number[] = [];
  [b, c].forEach((q, k) => {
    if (near) {
      const du = f(f(off[q]! - f(f(o[k]! * way) * off[a]!)) / m[a]!), g = f(cells[at + 2 + k]! + f(du * 2 ** (level - 1))), w = Math.floor(g);
      out.push(words[at + k]! + w, f(g - w));
    } else { const g = f(f(f(f(p[q]! / m[a]!) + 1) * 0.5) * 2 ** level); out.push(Math.floor(g), f(g - Math.floor(g))); }
  });
  return { face: 2 * a + Number(way < 0), i: out[0]! + out[1]!, j: out[2]! + out[3]!, near };
}

it('places a texel in single precision to a small part of itself wherever a picture shows it, down to the deepest level', () => {
  const r = dice(11), f = Math.fround, worst = new Map<number, number>(), focal = 1640, R = MARS;
  for (let n = 0; n < 40000; n++) {
    const N = unit([r() - 0.5, r() - 0.5, r() - 0.5] as V3), h = 10 ** (-5 + 8 * r()), cells = new Float32Array(12 + 12 * (DEEPEST + 1));
    cellsOf(N, cells);
    // A place seen from there, at a distance l; the shader has the eye's height, the ray and the way along it.
    const t = unit(cross(N, unit([r() - 0.5, r() - 0.5, r() - 0.5] as V3))), l = h * 10 ** (2.5 * r()), down = Math.min(1, h / l + l / (2 * R)), d = N.map((x, k) => -x * down + t[k]! * Math.sqrt(1 - down * down)) as V3;
    const v = f(l), way = d.map(f), at = N.map((x, k) => x * (R + f(h)) + way[k]! * v) as V3, z = Math.hypot(...at) - R;
    if (Math.abs(z) > 10) continue;
    const off = N.map((x, k) => f(f(f(f(x) * f(f(h) - f(z))) + f(way[k]! * v)) / f(R + f(z)))) as V3;
    const level = Math.min(DEEPEST, Math.max(0, Math.ceil(Math.log2(R / 32 / (0.6 * l / focal))))), got = inSingle(cells, N, off, level), want = faceOf(unit(at));
    if (got.face !== want.face) continue;   // on the edge between two faces, where both have the same nodes
    const err = CELLS * Math.max(Math.abs(got.i - (want.u + 1) * 2 ** level / 2), Math.abs(got.j - (want.v + 1) * 2 ** level / 2));
    worst.set(level, Math.max(worst.get(level) ?? 0, err));
  }
  console.log('error in texels by level', [...worst].sort((a, b) => a[0] - b[0]).map(([l, e]) => `${l}: ${e.toPrecision(2)}`).join('  '));
  expect(Math.max(...worst.values())).toBeLessThan(0.25);
  expect([finestLevel(MARS * 1e3), finestLevel(1.7374e6), finestLevel(2e7)]).toEqual([25, 24, 25]);
  expect(faceOf(direction(3, 0.2, -0.4)).face).toBe(3);
});

it('has the shader read the table as it is written', () => {
  const number = (name: string) => Number(new RegExp(`const ${name} = ([\\d.]+)u?;`).exec(landWgsl)![1]);
  expect([number('LAND_TABLE'), number('LAND_PROBES'), number('LAND_FADE')]).toEqual([ENTRIES, PROBES, FADE]);
  const hashes = (s: string) => s.match(/0x[0-9a-f]{8}/g)!.slice(0, 5);
  expect(hashes(landWgsl.slice(landWgsl.indexOf('fn find_page')))).toEqual(hashes(tableTs));
});

it('makes pages of every depth in like time, each the ground of its coarser one seen closer', () => {
  const w = world({ seed: 4, gravity: 3.71, oldestGyr: 3.85 }, 3.3895e6), u = 0.137, v = -0.271, rows: string[] = [], H = groundHeight(w, 25);
  const at = direction(0, u, v), page = (level: number) => { const i = Math.floor((u + 1) / 2 * 2 ** level), j = Math.floor((v + 1) / 2 * 2 ** level); return { i, j, p: makePage(w, 0, level, i, j) }; };
  let last: ReturnType<typeof page> | undefined, lastLevel = 0;
  for (const level of [11, 12, 17, 18, 24, 25]) {
    const t = performance.now(), one = page(level), ms = performance.now() - t, relief = one.p.highM - one.p.lowM, texel = texelM(3.3895e6, level);
    let off = 0;
    // The nodes both have.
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
}, 60000);
