import { takeTurn, turnFree } from '../../src/photometric/gpu/turns';
import { expect, it } from 'vitest';
import { TEXEL_PX, fitted, type GroundView } from '../../src/photometric/body/land/ask';
import { choose } from '../../src/photometric/body/land/choose';
import { CELLS, DEEPEST, STORE, direction, faceOf, finestLevel, texelM } from '../../src/photometric/body/land/cube';
import { cross, unit } from '../../src/photometric/body/land/noise';
import { makePage, type Page } from '../../src/photometric/body/land/page';
import { groundHeight, world } from '../../src/photometric/body/land/relief';
import { LandStore, cellsOf, LandsRows } from '../../src/photometric/body/land/store';
import { systemFrames, twoSuns } from '../../src/photometric/body/scene';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/photometric/milky-way';
import { flightFrames } from '../../src/photometric/scene/frames';
import { defaultCamera } from '../../src/core/camera';
import { place, sphere } from '../body/poses';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { ENTRIES, FADE, PROBES, PageTable, hashName, nameWord, type PageName } from '../../src/photometric/body/land/table';
import type { V3 } from '../../src/photometric/body/light';
import landWgsl from '../../src/shaders/photometric/body/land.wgsl?raw';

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
  for (let n = 0; n < 20000; n++) {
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
    // Wanted for a while, then the store wants every slot back, and before it is gone it is wanted again.
    if (n < 60 || n % 60 >= 24 && r() < 0.9) t.want(s, picture); else t.tend(picture, 64);
    const now = t.shown(s); step = Math.max(step, Math.abs(now - last)); last = now; if (n > 60) low = Math.min(low, now);
  }
  expect(step).toBeLessThan(1.02 * dt / FADE); expect(low).toBeLessThan(0.6); expect(t.find({ ball: 0, face: 0, level: 1, i: 0, j: 0 })).toBe(s);
  const again = t.take({ ball: 0, face: 0, level: 1, i: 1, j: 0 }, ++picture);
  expect(t.shown(again)).toBeCloseTo(0, 9); t.settle(); expect(t.shown(again)).toBe(1);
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
  const t = new PageTable(3600), picture = { n: 0 }, rows: string[] = [], at: V3 = [0.31, -0.52, 0.79];
  for (const [what, ball, R, h, below, fov] of [['orbit', 0, MARS, 400, 0.6, 60], ['whole globe', 0, MARS, 9000, 1.57, 60], ['10 km', 0, MARS, 10, 0.25, 60], ['1 km', 0, MARS, 1, 0.1, 60], ['10 m', 0, MARS, 0.01, 0.1, 60],
    ['2 m, down', 0, MARS, 0.002, 1.2, 60], ['1 cm', 0, MARS, 1e-5, 0.1, 60], ['moon, 2 m', 1, 1737.4, 0.002, 0.1, 60], ['telescope from orbit', 0, MARS, 400, 1.4, 0.5]] as const) {
    const v = eye(at, R, h, below, fov), { asked, px } = settled(t, ball, R, v, picture), deepest = Math.max(...asked.map(a => a.name.level));
    sound(t);
    // All of it is here, with room to spare.
    expect(asked.every(a => t.find(a.name) >= 0)).toBe(true); expect(asked.length).toBeLessThanOrEqual(3312);
    const dense = 2 * (4 ** (deepest + 1) - 1) * 64;
    rows.push(`${what}: ${asked.length} pages, deepest level ${deepest} (texel ${(texelM(R * 1e3, deepest)).toPrecision(2)} m), texels ${px.toFixed(2)} px; heads in a full table ${(dense / 1e9).toPrecision(2)} GB`);
  }
  console.log(rows.join('\n')); expect(t.faults.refused).toBe(0);
  for (const finest of [9, 12, 20, DEEPEST]) { const u = new PageTable(3600), s = settled(u, 0, MARS, eye(at, MARS, 1e-5, 0.1), { n: 0 }, finest); console.log('capped at level', finest, 'pages', s.asked.length, 'texels', s.px.toFixed(2)); }
});

/** A graphics card that keeps nothing. */
const card = () => {
  Object.assign(globalThis, { GPUTextureUsage: { TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1 }, GPUBufferUsage: { STORAGE: 128, COPY_DST: 8 } });
  const none = () => {};
  return { createTexture: ({ size: [width, height, depthOrArrayLayers] }: { size: number[] }) => ({ width, height, depthOrArrayLayers, destroy: none }), createBuffer: ({ size }: { size: number }) => ({ size, destroy: none }), createSampler: none, createCommandEncoder: () => ({ copyTextureToTexture: none, finish: none }),
    queue: { writeTexture: none, writeBuffer: none, submit: none } } as unknown as GPUDevice;
};
const nothing = STORE * STORE, plain: Page = { height: new Float32Array(2 * nothing), share: new Uint8Array(4 * nothing), state: new Uint8Array(4 * nothing), cover: new Uint8Array(4 * nothing), horizon: new Int8Array(0),
  midM: 0, lowM: -1, highM: 1, steepest: 0.1, names: [0, 1, 2, 3, 4], rest: new Float32Array(8) };

/** The real store on a descent, at 60 pictures a second, with makers that take `ms` a page: how much of the ground came late. */
function descent(seconds: number, makers: number, ms: number, layers: number, along = 0) {
  const scene = twoSuns(), k = MILKY_WAY_KPC_PER_UNIT, frames = flightFrames(k, systemFrames(scene)), W = sphere(scene, 'world'), n = unit([0.31, -0.52, 0.79]), east = unit(cross([0, 0, 1], n));
  let now = 0;
  const due: { at: number; run: () => void }[] = [], store = new LandStore(card(), [W], () => {}, { layers, makers, maker: () => {
    let free = 0;
    return { ask: (_, done) => { free = Math.max(free, now) + ms / 1e3; due.push({ at: free, run: () => done(plain, ms) }); }, stop: () => {} };
  } });
  const cam = defaultCamera(3024, 1890), top = 400e3, low = 2, steps = Math.round(seconds * 60);
  const at = (t: number) => {
    const h = top * (low / top) ** Math.min(t / seconds, 1), a = along * Math.min(t, seconds) / W.radiusM, u = n.map((x, i) => x * Math.cos(a) + east[i]! * Math.sin(a)) as V3, e = n.map((x, i) => east[i]! * Math.cos(a) - x * Math.sin(a)) as V3;
    Object.assign(cam, defaultCamera(3024, 1890), place(scene, k, u.map((x, i) => W.position[i]! + x * (W.radiusM + h)) as V3, e.map((x, i) => x * Math.cos(0.4) - u[i]! * Math.sin(0.4)) as V3, u, 60));
  };
  const tick = (dt: number) => { now += dt; for (let i = 0; i < due.length;) if (due[i]!.at <= now) due.splice(i, 1)[0]!.run(); else i++; store.update(scene, cam, frames, dt); };
  at(0); store.update(scene, cam, frames, Infinity);
  for (let i = 0; i < 6000 && (!store.ready || i < 5); i++) tick(1 / 60);
  expect(store.ready).toBe(true);
  const start = store.made.pages;
  let pictures = 0, late = 0, worst = 0, coarsest = 0, area = 0, widest = 0, cost = 0;
  for (let i = 1; i <= steps; i++) {
    at(i / 60);
    const t = performance.now(); tick(1 / 60); cost += performance.now() - t;
    const m = store.made;
    if (m.late) pictures++;
    late = Math.max(late, m.late); worst = Math.max(worst, m.late / m.read); area += m.late / m.read / steps; coarsest = Math.max(coarsest, m.coarser); widest = Math.max(widest, m.texelPx);
  }
  let after = 0; for (; after < 600 && store.made.late; after++) tick(1 / 60);
  const made = store.made.pages - start;
  sound(store.table);
  store.destroy();
  return { made, perSecond: made / seconds, pictures: pictures / steps, late, worst, area, coarsest, widest, after: after / 60, taken: store.table.faults.taken, ms: cost / steps };
}

it('begins with one layer of pages and grows when a view reads more, with every page where it was', () => {
  const scene = twoSuns(), k = MILKY_WAY_KPC_PER_UNIT, frames = flightFrames(k, systemFrames(scene)), W = sphere(scene, 'world'), n = unit([0.31, -0.52, 0.79]), east = unit(cross([0, 0, 1], n));
  const look = (store: LandStore, w: number, h: number, up: number) => { const cam = defaultCamera(w, h); Object.assign(cam, place(scene, k, n.map((x, i) => W.position[i]! + x * (W.radiusM + up)) as V3, east.map((x, i) => x * Math.cos(0.4) - n[i]! * Math.sin(0.4)) as V3, n, 60)); store.update(scene, cam, frames, Infinity); };
  const store = new LandStore(card(), [W], () => {}, { make: () => plain }), layers = () => Object.values(store.tiles).map(t => t.depthOrArrayLayers), version = store.version;
  look(store, 400, 250, 4e5);
  expect(layers()).toEqual([1, 1, 1, 1]); expect(store.version).toBe(version);
  const was = store.table.slots().map(s => [s, store.table.nameOf(s)] as const);
  look(store, 3024, 1890, 4e5);
  expect(layers()[0]).toBeGreaterThan(1); expect(new Set(layers()).size).toBe(1); expect(store.version).toBeGreaterThan(version);
  expect(store.table.limit).toBe(900 * layers()[0]!); expect(store.table.used).toBeGreaterThanOrEqual(store.made.read); expect(store.table.used).toBeLessThanOrEqual(store.table.limit);
  for (const [s, name] of was) expect(store.table.find(name)).toBe(s);
  expect(store.table.faults).toEqual({ taken: 0, refused: 0 }); sound(store.table);
  console.log('400x250:', was.length, 'pages; 3024x1890:', store.made.read, 'pages in', layers()[0], 'layers');
});

it('waits with a new layer while another holds something twice, has its turn among many, and keeps nobody waiting', async () => {
  const scene = twoSuns(), k = MILKY_WAY_KPC_PER_UNIT, frames = flightFrames(k, systemFrames(scene)), W = sphere(scene, 'world'), n = unit([0.31, -0.52, 0.79]), east = unit(cross([0, 0, 1], n)), soon = () => new Promise(r => setTimeout(r, 0));
  const look = (store: LandStore, w: number, h: number) => { const cam = defaultCamera(w, h); Object.assign(cam, place(scene, k, n.map((x, i) => W.position[i]! + x * (W.radiusM + 4e5)) as V3, east.map((x, i) => x * Math.cos(0.4) - n[i]! * Math.sin(0.4)) as V3, n, 60)); store.update(scene, cam, frames, Infinity); };
  const device = card(); let asked = 0; const store = new LandStore(device, [W], () => { asked++; }, { make: () => plain }), layers = () => store.tiles.height.depthOrArrayLayers;
  look(store, 400, 250); expect(layers()).toBe(1);
  // Another maker with one part after the other, as the maps of cloud on a long flight: it asks again before anybody else can.
  let parts = 0, flying = true; const first = await takeTurn(device), maps = (async () => { first(); while (flying) { const give = await takeTurn(device); parts++; await soon(); give(); } })();
  look(store, 3024, 1890); expect(layers()).toBe(1); expect(store.ready).toBe(false); expect(turnFree(device)).toBe(false);
  let pictures = 0; while (layers() === 1 && pictures < 50) { await soon(); look(store, 3024, 1890); pictures++; } expect(layers()).toBeGreaterThan(1); expect(pictures).toBeLessThan(20); expect(asked).toBeGreaterThan(0);
  const then = parts; for (let i = 0; i < 20; i++) await soon(); expect(parts).toBeGreaterThan(then); flying = false; await maps; expect(turnFree(device)).toBe(true); sound(store.table); store.destroy();
  // It asked and then goes, or no picture comes any more: the turn goes back.
  for (const goes of [true, false]) { const give = await takeTurn(device), s = new LandStore(device, [W], () => {}, { make: () => plain }); look(s, 3024, 1890); if (goes) s.destroy(); give(); (await takeTurn(device))(); await soon(); expect(turnFree(device)).toBe(true); if (!goes) s.destroy(); }
});

it('says how much of the ground comes late on a descent from orbit to 2 m', () => {
  for (const [seconds, makers, ms, layers, along] of [[60, 4, 50, 4, 0], [30, 4, 50, 4, 300], [30, 8, 8, 4, 0], [30, 4, 5, 1, 0]] as const) {
    const r = descent(seconds, makers, ms, layers, along), pc = (x: number) => `${(100 * x).toFixed(1)} %`;
    console.log(`${seconds} s${along ? `, ${along} m/s along` : ''}, ${makers} makers of ${ms} ms, ${layers} layers: ${r.made} pages (${r.perSecond.toFixed(0)} a second); pictures with late pages ${pc(r.pictures)}, at most ${r.late} pages (${pc(r.worst)} of those read), mean ${pc(r.area)}, `
      + `at worst ${r.coarsest} levels too coarse (texels ${(r.widest * 2 ** r.coarsest).toFixed(1)} px, not ${r.widest.toFixed(1)}); whole ${r.after.toFixed(1)} s after; taken early ${r.taken}; ${r.ms.toFixed(1)} ms a picture`);
  }
}, 400000);

/** A fall to 2 m that stops at once, with makers that take their time. What each picture at rest looks up, until all is there. */
function stop(along: number) {
  const scene = twoSuns(), k = MILKY_WAY_KPC_PER_UNIT, frames = flightFrames(k, systemFrames(scene)), W = sphere(scene, 'world'), n = unit([0.31, -0.52, 0.79]), east = unit(cross([0, 0, 1], n));
  let now = 0, looks = 0; const due: { at: number; run: () => void }[] = [], store = new LandStore(card(), [W], () => {}, { layers: 4, makers: 4, maker: () => { let free = 0; return { ask: (_, done) => { free = Math.max(free, now) + .01; due.push({ at: free, run: () => done(plain, 10) }); }, stop: () => {} }; } });
  const find = store.table.find.bind(store.table); store.table.find = (p: PageName) => { looks++; return find(p); };
  const cam = defaultCamera(1512, 945), at = (t: number) => { const h = 4e5 * (2 / 4e5) ** t, a = along * 10 * t / W.radiusM, u = n.map((x, i) => x * Math.cos(a) + east[i]! * Math.sin(a)) as V3, e = n.map((x, i) => east[i]! * Math.cos(a) - x * Math.sin(a)) as V3;
    Object.assign(cam, defaultCamera(1512, 945), place(scene, k, u.map((x, i) => W.position[i]! + x * (W.radiusM + h)) as V3, e.map((x, i) => x * Math.cos(.4) - u[i]! * Math.sin(.4)) as V3, u, 60)); };
  const tick = () => { now += 1 / 60; for (let i = 0; i < due.length;) if (due[i]!.at <= now) due.splice(i, 1)[0]!.run(); else i++; looks = 0; store.update(scene, cam, frames, 1 / 60); return looks; };
  at(0); store.update(scene, cam, frames, Infinity); for (let i = 0; i < 6000 && (!store.ready || i < 5); i++) tick();
  for (let i = 1; i <= 600; i++) { at(i / 600); tick(); }
  const rest: number[] = []; for (let i = 0; i < 6000 && (!store.ready || i < 5); i++) rest.push(tick());
  return { store, rest, W, cam, scene, frames };
}
it.each([0, 300])('where the eye comes to rest (%i m/s along) no picture looks up more than a few times what it reads, and the width ends as the narrowest that fits', along => {
  const { store, rest, W, scene, cam, frames } = stop(along), read = store.made.read; expect(store.ready).toBe(true);
  // Counted, not timed: 5 121 at most here, and 20 058 when each picture tried several widths to their end.
  expect(Math.max(...rest)).toBeLessThan(2 * store.table.capacity);
  // At rest nothing more is looked up.
  const own = store as unknown as { ask(v: unknown, s: number, r: boolean): void; heightsOf(g: unknown): Parameters<typeof choose>[1]; grounds: { row: number; before: GroundView }[] }, g = own.grounds[0]!, room = .7 * (store.table.capacity - Math.ceil(.08 * store.table.capacity));
  const count = (step: number) => choose(store.table, own.heightsOf(g), g.row, W.radiusM / 1e3, [g.before], TEXEL_PX * 1.1 ** step, Infinity, finestLevel(W.radiusM)).length;
  let step = 0; while (count(step) > room) step++;
  expect(store.made.texelPx).toBeCloseTo(TEXEL_PX * 1.1 ** step, 9); expect(read).toBe(count(step));
  // The same place after a cut, where all is counted at once.
  const cut = new LandStore(card(), [W], () => {}, { layers: 4, make: () => plain }); cut.update(scene, cam, frames, Infinity);
  expect(cut.made.texelPx).toBeCloseTo(store.made.texelPx, 9); expect(cut.made.read).toBe(read);
}, 60000);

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

it('finds in the shader\'s own text the page and the place on it that the store means', () => {
  const t = new PageTable(3600), r = dice(8), h = 0.01, N = unit([0.31, -0.52, 0.79]), body = new Float32Array(388 + 21608);
  settled(t, 0, MARS, eye(N, MARS, h, 0.1), { n: 0 });
  const cut = (a: string, b: string) => { const i = landWgsl.indexOf(a); return landWgsl.slice(i, landWgsl.indexOf(b, i)); };
  const code = `const LAND_TABLE = 16384u;\nconst LAND_PROBES = 256u;\nconst LAND_CELLS = 64.0;\nvar<private> ground: u32;\n${cut('struct Soil', '@group(0) @binding(10)').replace('array<LandBody>', 'array<LandBody, 1>').replace('array<Head>', 'array<Head, 3600>')}${cut('struct FaceSpot', '// The share of a page')}
@group(1) @binding(0) var<storage, read> ask: array<vec4f>;
@group(1) @binding(1) var<storage, read_write> found: array<vec4f>;
@compute @workgroup_size(1) fn probe(@builtin(global_invocation_id) id: vec3u) {
  ground = 0u;
  let s = page_spot(face_spot(ask[id.x].xyz), u32(ask[id.x].w));
  found[id.x] = vec4f(f32(s.page), s.node, f32(s.level));
}`.replace('arrayLength(&pages.heads)', '3600u')
    // It has no records with a truth value in them.
    .replace('near: bool }', 'near: u32 }').replace('o.w == way)', 'select(0u, 1u, o.w == way))').replace('if (f.near)', 'if (f.near == 1u)')
    // The interpreter loses the low bits of large products: a weaker hash stands in here, and the real one has its own check below.
    .replace(/  var h = \(name[\s\S]*?h \^= h >> 15u;\n/, '  var h = name * 7u + ij.x * 13u + ij.y * 29u;\n');
  expect(code).toContain('ij.y * 29u');
  cellsOf(N, body.subarray(64, 388)); body.set([...N, h], 24); new Uint32Array(body.buffer)[22] = DEEPEST;
  // What all grounds share stands before the first of them.
  const SHARED = 4 * LandsRows.rows;
  const lands = new Float32Array(SHARED + body.length), pages = new Uint32Array(ENTRIES + 16 * 3600), ask: number[] = [], want: { slot: number; x: number; y: number }[] = [];
  let furthest = 0;
  new Uint32Array(lands.buffer)[1] = ENTRIES - 1; lands.set(body, SHARED);
  for (const s of t.slots()) {
    const n = t.nameOf(s), h = nameWord(n) * 7 + n.i * 13 + n.j * 29;
    let at = h % ENTRIES; while (pages[at]) at = (at + 1) % ENTRIES;
    pages[at] = (Math.floor(h / 65536) * 65536 + s + 1) >>> 0; furthest = Math.max(furthest, (at - h % ENTRIES + ENTRIES) % ENTRIES);
  }
  for (const s of t.slots()) pages.set(t.names.subarray(3 * s, 3 * s + 3), ENTRIES + 16 * s + 12);
  for (let n = 0; n < 300; n++) {
    // From a centimetre away to the far side.
    const e = unit(cross(N, unit([r() - 0.5, r() - 0.5, r() - 0.5]))), a = Math.min(3, 10 ** (-8.5 + 9 * r())), p = N.map((x, k) => x * Math.cos(a) + e[k]! * Math.sin(a)) as V3, off = N.map((x, k) => e[k]! * Math.sin(a) - x * 2 * Math.sin(a / 2) ** 2);
    let level = Math.floor(r() * (DEEPEST + 1));
    ask.push(...off, level);
    const f = faceOf(p), at = (l: number, u: number) => Math.min(2 ** l - 1, Math.floor((u + 1) / 2 * 2 ** l));
    while (t.find({ ball: 0, face: f.face, level, i: at(level, f.u), j: at(level, f.v) }) < 0) level--;
    want.push({ slot: t.find({ ball: 0, face: f.face, level, i: at(level, f.u), j: at(level, f.v) }), x: CELLS * ((f.u + 1) / 2 * 2 ** level - at(level, f.u)), y: CELLS * ((f.v + 1) / 2 * 2 ** level - at(level, f.v)) });
  }
  const found = new Float32Array(4 * want.length);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('probe', want.length, { 0: { 8: lands, 9: pages }, 1: { 0: new Float32Array(ask), 1: found } });
  let off = 0, other = 0;
  want.forEach((w, n) => { if (found[4 * n] !== w.slot) other++; else off = Math.max(off, Math.abs(found[4 * n + 1]! - w.x), Math.abs(found[4 * n + 2]! - w.y)); });
  console.log('shader text: other page', other, 'of', want.length, 'worst place', off.toPrecision(2), 'texels; pages of', new Set(want.map(w => t.nameOf(w.slot).level)).size, 'levels, longest search', furthest, JSON.stringify([...found.slice(0, 12)]), JSON.stringify(want.slice(0, 3)));
  // A place within its rounding of a page's edge may be read from the neighbour, which has the same nodes there.
  expect(other).toBeLessThan(4); expect(off).toBeLessThan(0.25);
}, 60000);

it('has the shader read the table as it is written', () => {
  const number = (name: string) => Number(new RegExp(`const ${name} = ([\\d.]+)u?;`).exec(landWgsl)![1]);
  expect([number('LAND_TABLE'), number('LAND_PROBES'), number('LAND_FADE')]).toEqual([ENTRIES, PROBES, FADE]);
  // The hash, from the shader's text: its lines are JavaScript once products keep their low 32 bits and shifts have no sign.
  const lines = /  var h = \(name[\s\S]*?h \^= h >> 15u;\n/.exec(landWgsl)![0].replace('ij.x', 'x').replace('ij.y', 'y').replace(/(\w+|\(h \^ \(h >> \d+u\)\)) \* (0x[0-9a-f]+u)/g, 'Math.imul($1, $2)').replace(/>>/g, '>>>').replace(/(\d|[a-f])u\b/g, '$1');
  const hash = new Function('name', 'x', 'y', `${lines} return h >>> 0;`) as (name: number, x: number, y: number) => number, r = dice(2);
  for (let n = 0; n < 1000; n++) { const a = [Math.floor(r() * 65536), Math.floor(r() * 2 ** 25), Math.floor(r() * 2 ** 25)] as const; expect(hash(...a)).toBe(hashName(...a)); }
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
