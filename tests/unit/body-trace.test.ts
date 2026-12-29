import { expect, it } from 'vitest';
import { defaultCamera } from '../../src/core/camera';
import { convertVector } from '../../src/core/frames';
import { CELLS, STORE, direction, finestLevel, nodeAt, texelM } from '../../src/core/cube';
import { choose } from '../../src/kinds/planet/land/choose';
import type { GroundView } from '../../src/kinds/planet/land/ask';
import { bounds, type Page } from '../../src/kinds/planet/land/page';
import { TOP_M } from '../../src/kinds/planet/land/relief';
import { LandStore } from '../../src/kinds/planet/land/store';
import { FADE } from '../../src/kinds/planet/land/table';
import type { PageJob } from '../../src/kinds/planet/land/worker';
import type { V3 } from '../../src/core/sunlight';
import { systemFrames, twoSuns } from '../../src/engine/body/scene';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/makers/galaxy/milky-way';
import { flightFrames } from '../../src/universe/scene-frames';
import { cross, place, sphere, unit } from '../body/poses';
import { DrawnGround, LIMITS, NUMBERS, named } from '../body/trace-twin';

const dice = (seed: number) => () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
/** A graphics card that keeps nothing. */
const card = () => {
  Object.assign(globalThis, { GPUTextureUsage: { TEXTURE_BINDING: 4, COPY_DST: 2 }, GPUBufferUsage: { STORAGE: 128, COPY_DST: 8 } });
  const none = () => {};
  return { createTexture: ({ size: [width, height, depthOrArrayLayers] }: { size: number[] }) => ({ width, height, depthOrArrayLayers, destroy: none }), createBuffer: ({ size }: { size: number }) => ({ size, destroy: none }), createSampler: none,
    createCommandEncoder: () => ({ copyTextureToTexture: none, finish: none }), queue: { writeTexture: none, writeBuffer: none, submit: none } } as unknown as GPUDevice;
};
/** Hills of every width from 500 km to 2 m, waves in space and so the same from every face; a level holds those its texels can show. m */
const r = dice(21), WAVES = Array.from({ length: 19 }, (_, k) => { const wide = 5e5 / 2 ** k, a = 2 * Math.PI / wide, n = unit([r() - .5, r() - .5, r() - .5]); return { wide, k: n.map(x => x * a) as V3, high: Math.min(900, .035 * wide), at: 6.283 * r() }; });
const hills = (d: V3, R: number, texel: number) => { let h = 0; for (const w of WAVES) if (w.wide >= 3 * texel) h += w.high * Math.sin((d[0] * w.k[0] + d[1] * w.k[1] + d[2] * w.k[2]) * R + w.at); return h; };

/** Makes pages of these hills, `low` times as high on a plain of `plain` m, and keeps them by name. */
const made = (R: number, pages: Map<string, Page>, low = 1, plain = 0) => ({ face, level, i, j }: PageJob): Page => {
  const texel = texelM(R, level), n = STORE * STORE, h = new Float64Array(n), at = (x: number, y: number) => h[(y + 1) * STORE + x + 1]!;
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) h[y * STORE + x] = plain + low * hills(direction(face, nodeAt(level, i * CELLS + x - 1), nodeAt(level, j * CELLS + y - 1)), R, texel);
  const p: Page = { height: new Float32Array(2 * n), share: new Uint8Array(4 * n), state: new Uint8Array(4 * n), cover: new Uint8Array(4 * n), horizon: new Int8Array(0), ...bounds(R, face, level, i, j, at), names: [0, 1, 2, 3, 4], rest: new Float32Array(8) };
  for (let q = 0; q < n; q++) p.height[2 * q] = h[q]! - p.midM;
  pages.set(named({ ball: 0, face, level, i, j }), p);
  return p;
};

/** A camera `heightM` over the ground at `up`, with all its pages. `ray`: `below` radians under the level, `turn` to the side. */
function look(up: V3, heightM: number, layers: number, fading = false, low = 1, plain = 0) {
  const scene = twoSuns(), k = MILKY_WAY_KPC_PER_UNIT, frames = flightFrames(k, systemFrames(scene)), W = sphere(scene, 'world'), R = W.radiusM, pages = new Map<string, Page>();
  const make = made(R, pages, low, plain);
  const ground = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/world`)!.ground, n = unit(up), out = unit(convertVector(n, ground, scene.frame) as V3), stands = R + plain + low * hills(n, R, 0) + heightM;
  const east = unit(cross(Math.abs(out[2]) < .9 ? [0, 0, 1] : [1, 0, 0], out)), eyeM = W.position.map((x, q) => x + out[q]! * stands) as V3, dip = Math.sqrt(2 * Math.max(heightM, 1) / R);
  const cam = Object.assign(defaultCamera(1512, 945), place(scene, k, eyeM, east.map((x, q) => x * Math.cos(dip) - out[q]! * Math.sin(dip)) as V3, out, 60));
  const store = new LandStore(card(), [W], () => {}, { layers, make });
  for (let turn = 0; turn < 4; turn++) store.update(scene, cam, frames, Infinity);
  if (fading) { const q = dice(5); for (const s of store.table.slots()) if (store.table.nameOf(s).level > 2 && q() < .5) store.table.since[s] = store.table.now - FADE * q(); }
  const focal = 945 / 2 / Math.tan(Math.PI / 6), drawn = new DrawnGround(store, pages, R / 1e3, TOP_M / 1e3, 1 / focal, store.made.texelPx, store.made.deepest), eye = n.map(x => x * stands / 1e3) as V3;
  const side = unit(convertVector(east, scene.frame, ground) as V3), ahead = cross(n, side);
  const ray = (below: number, turn: number) => unit(side.map((x, m) => (x * Math.cos(turn) + ahead[m]! * Math.sin(turn)) * Math.cos(dip + below) - n[m]! * Math.sin(dip + below)) as V3);
  return { drawn, eye, ray, pages: pages.size, texelPx: store.made.texelPx, store, pixel: 1 / focal };
}
const TURNS = [-.42, -.2, .01, .17, .4];

const CASES: [string, V3, number, boolean][] = [['on a corner of the cube', [1, 1, 1], 2, false], ['at 3 km, pages coming in', [1, .2, 1], 3000, true], ['in orbit over an edge of the cube', [1, 1, .3], 4e5, false]];
it.each(CASES)('never sees through the ground: %s', (what, up, height, fading) => {
  const s = look(up, height, 1, fading), rays: V3[] = [];
  // Most of them close about the level.
  for (const turn of TURNS) for (let q = 0; q < 16; q++) rays.push(s.ray(q < 12 ? -.04 + .07 * q / 12 : .03 + .35 * (q - 12) / 3, turn));
  // Ground at least 3 px deep: covered in full, and by itself, not by what lies beyond it. And no ground where the fine march passes 3 px clear.
  let solid = 0, sky = 0, behind = 0, none = 0;
  for (const d of rays) {
    const t = s.drawn.truth(s.eye, d), h = s.drawn.hit(s.eye, d);
    if (t.at < Infinity) { solid++; if (h.cover < .99) sky++; else if (h.far > t.out) behind++; } else if (t.gap > 3 && h.cover > .01) none++;
  }
  console.log(`${what}: ${s.pages} pages, texels ${s.texelPx.toFixed(1)} px, ${rays.length} rays, ${solid} on ground: sky ${sky}, ground behind ${behind}, ground that is not there ${none}`);
  s.store.destroy();
  expect(solid).toBeGreaterThan(40); expect([sky, behind, none]).toEqual([0, 0, 0]);
}, 100000);

it('has steps enough for the rays that graze the ground up to the skyline', () => {
  // Standing on a plain with low hills: the rays within a few pixels of the skyline, where one that gives up lets the sky through as a broken bright line.
  const s = look([.31, -.52, .79], 2, 4, false, .1), today = { ...LIMITS };
  const count = (steps: number, even: number) => {
    Object.assign(LIMITS, { steps, even }); let spent = 0, bare = 0, sum = 0, n = 0, most = 0;
    for (const [d, solid] of rays) { const h = s.drawn.hit(s.eye, d); n++; sum += h.steps; most = Math.max(most, h.steps); spent += Number(h.steps >= steps); bare += Number(solid && h.cover < .5); }
    return { spent, bare, mean: sum / n, most };
  };
  const rays: [V3, boolean][] = [];
  for (let c = -15; c <= 15; c++) {
    const ray = (row: number) => s.ray(-row * s.pixel, c / 38); let top = 200;
    while (top > -200 && s.drawn.hit(s.eye, ray(top)).cover <= 0) top--;
    for (let row = top + 2; row >= top - 4; row--) { const d = ray(row); rays.push([d, s.drawn.truth(s.eye, d, .5, .35).at < Infinity]); }
  }
  const now = count(today.steps, today.even), before = count(160, 64); Object.assign(LIMITS, today);
  console.log(`${rays.length} rays, ${rays.filter(r => r[1]).length} on ground. Now: ${JSON.stringify(now)}; with 160 steps, growing after 64: ${JSON.stringify(before)}`);
  s.store.destroy();
  expect(now.spent).toBe(0); expect(now.bare).toBe(0); expect(now.mean).toBeLessThan(before.mean); expect(before.spent).toBeGreaterThan(0);
}, 200000);

it('does not leap through the ground at the feet when heights are 32 bits', () => {
  // Black strips after a landing: a ray that lands on a page's highest ground, a hair too high by rounding, went on to the page's far side.
  const s = look([.31, -.52, .79], 1.7, 4, false, .1, 6500), count = { past: 0, worst: 0, n: 0 };
  NUMBERS.single = true;
  try {
    for (let row = 0; row < 24; row++) for (let c = 0; c < 40; c++) {
      const d = s.ray(.18 + .35 * row / 23, -.5 + c / 39), at = s.drawn.truth(s.eye, d, 1).at, off = (s.drawn.hit(s.eye, d).far - at) / (at * s.pixel);
      count.n++; count.past += Number(off > 5); count.worst = Math.max(count.worst, off);
    }
  } finally { NUMBERS.single = false; s.store.destroy(); }
  console.log(`rays through the ground at the feet: ${JSON.stringify(count)}`);
  expect(count.past).toBe(0);
}, 200000);

/** From 400 km to 2 m at 60 pictures a second with four makers of `ms` a page, then at rest: the widest texels, how near the drawn ground comes to the eye, the largest change of width in a picture, and what goes on at rest. */
function descent(seconds: number, ms: number, rest: number, up: V3 = [.31, -.52, .79]) {
  const scene = twoSuns(), k = MILKY_WAY_KPC_PER_UNIT, frames = flightFrames(k, systemFrames(scene)), W = sphere(scene, 'world'), R = W.radiusM, pages = new Map<string, Page>(), make = made(R, pages), n = unit(up);
  let now = 0;
  const due: { at: number; run: () => void }[] = [], store = new LandStore(card(), [W], () => {}, { layers: 4, makers: 4, maker: () => {
    let free = 0;
    return { ask: (job, done) => { free = Math.max(free, now) + ms / 1e3; due.push({ at: free, run: () => done(make(job), ms) }); }, stop: () => {} };
  } });
  const ground = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/world`)!.ground, out = unit(convertVector(n, ground, scene.frame) as V3), east = unit(cross([0, 0, 1], out));
  const focal = 945 / 2 / Math.tan(Math.PI / 6), stands = R + hills(n, R, 0), cam = defaultCamera(1512, 945), seen = { widest: 0, clear: Infinity, step: 1, wider: 0, settled: 0 };
  let was = 0;
  for (let i = 0; i <= (seconds + rest) * 60; i++) {
    const h = 4e5 * (2 / 4e5) ** Math.min(i / 60 / seconds, 1), e = W.position.map((x, q) => x + out[q]! * (stands + h)) as V3;
    Object.assign(cam, defaultCamera(1512, 945), place(scene, k, e, east.map((x, q) => x * Math.cos(.3) - out[q]! * Math.sin(.3)) as V3, out, 60));
    now += 1 / 60;
    for (let q = 0; q < due.length;) if (due[q]!.at <= now) due.splice(q, 1)[0]!.run(); else q++;
    store.update(scene, cam, frames, i ? 1 / 60 : Infinity);
    const px = store.made.texelPx;
    if (was) seen.step = Math.max(seen.step, px / was, was / px);
    if (was && px !== was && i > seconds * 60 + 2) { seen.settled = i / 60 - seconds; if (px > was) seen.wider++; }
    was = px;
    if (i % 12 || store.row('world') === undefined || i > seconds * 60) continue;
    const drawn = new DrawnGround(store, pages, R / 1e3, TOP_M / 1e3, 1 / focal, px, store.made.deepest);
    seen.widest = Math.max(seen.widest, px); seen.clear = Math.min(seen.clear, (stands + h - R - 1e3 * drawn.drawn(n, h / 1e3).h) / h);
  }
  const end = { ...seen, texelPx: store.made.texelPx, read: store.made.read, ready: store.ready };
  store.destroy();
  return end;
}
it('keeps the shape of the ground on a fast descent, and never brings it up to the eye', () => {
  const d = descent(12, 110, 0);
  console.log(`texels at most ${d.widest.toFixed(0)} px, eye at ${d.clear.toFixed(2)} of its height over the drawn ground at least, width by at most ${d.step.toFixed(3)} a picture`);
  expect(d.widest).toBeLessThan(100); expect(d.clear).toBeGreaterThan(.9); expect(d.step).toBeLessThan(1.026);
}, 100000);
it('at rest comes to one width and stays there, as fine as fits, the same whichever way the eye came', () => {
  const ways = [descent(3, 4, 20), descent(8, 8, 20)];
  console.log(ways.map(d => `texels ${d.texelPx.toFixed(3)} px, ${d.read} pages read, ready ${d.ready}; last change ${d.settled.toFixed(1)} s after landing, wider again ${d.wider} times, by at most ${d.step.toFixed(3)} a picture`).join('\n'));
  for (const d of ways) { expect(d.ready).toBe(true); expect(d.texelPx).toBeLessThan(6); expect(d.step).toBeLessThan(1.026); expect(d.settled).toBeLessThan(12); }
  expect([ways[1]!.texelPx, ways[1]!.read]).toEqual([ways[0]!.texelPx, ways[0]!.read]);
}, 200000);

it('reads no more pages when texels are wider, so the width at rest is one, from whichever side it is sought', () => {
  // The heights of real pages as well as of none: they decide what is seen.
  for (const [what, up, height] of [['standing', [.31, -.52, .79], 2], ['at 3 km over a corner of the cube', [1, 1, 1], 3000], ['in orbit over an edge', [1, 1, .3], 4e5]] as const) {
    const s = look([...up], height, 1), store = s.store as never as { heights: Parameters<typeof choose>[1]; table: Parameters<typeof choose>[0] }, n = unit([...up]), counts: number[] = [];
    const side = unit(cross([0, 0, 1], n)), back = n.map((x, i) => x * Math.sin(.2) - side[i]! * Math.cos(.2)) as V3, right = unit(cross(n, back)), view: GroundView = { eye: s.eye, axes: [right, unit(cross(back, right)).map(x => -x) as V3, back], focalPx: 818, widthPx: 1512, heightPx: 945 };
    for (let step = 0; step <= 40; step++) counts.push(choose(store.table, store.heights, 0, s.drawn.R, [view], 1.2 * 1.1 ** step, Infinity, finestLevel(s.drawn.R * 1e3)).length);
    console.log(`${what}: ${counts.filter((_, i) => i % 5 === 0).join(' ')} pages, from texels of 1.2 px to 54 px`);
    s.store.destroy();
    // choose() ends its list past four times the store, where the counts say nothing but that far too many are read: all of it is beyond the room.
    const most = 4 * store.table.capacity, room = .7 * .92 * store.table.capacity;
    expect(most).toBeGreaterThan(4 * room); counts.forEach((c, i) => { if (i && counts[i - 1]! < most) expect(c).toBeLessThanOrEqual(counts[i - 1]!); else expect(c > room || counts[i - 1]! >= most).toBe(true); });
    const under = counts.map(c => c <= room); expect(under.indexOf(true)).toBeGreaterThan(-1); expect(under.slice(under.indexOf(true)).every(Boolean)).toBe(true);
  }
}, 100000);

it('reuses the page already found at the requested level on a walk', () => {
  const { drawn, eye, ray, store } = look([.31, -.52, .79], 1.7, 4, false, .1);
  try {
    let hits = 0;
    for (let y = 0; y < 24; y++) for (let x = 0; x < 40; x++) {
      if (drawn.hit(eye, ray((y - 11.5) / 24, (x - 19.5) / 40)).cover > 0) hits++;
    }
    const { iterations, lookups, reads, reused } = drawn;
    console.log({ pages: store.table.used, deepest: drawn.levels, rays: 960, hits, iterations, lookups, reads, reused });
    expect(reused).toBeGreaterThan(hits);
    expect(reads).toBeGreaterThanOrEqual(reused);
    expect(iterations).toBeLessThanOrEqual(960 * LIMITS.steps);
  } finally { store.destroy(); }
}, 120000);
