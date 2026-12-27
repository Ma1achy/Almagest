import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, type CameraState } from '../../src/core/camera';
import { EDGE, FAR_SKY, FarSky, floorTiles, levelOf, nameOf, partsOf, roomFor, SLOT, TILE, tileMap, tileObs, tilesInView, wanted } from '../../src/engine/volume/far-sky';
import { faceAxes, placeOf } from '../../src/engine/volume/sky-face';
import { sunPose } from '../../src/makers/galaxy/milky-way';
import { resolveShaderImports } from '../../src/engine/shader-imports';
import { DustVolume } from '../../src/engine/volume/dust-volume';
import { defaultParams } from '../../src/makers/galaxy/procedural';
import { renderGrid } from '../../src/makers/galaxy/scene/units';
import type { ObsState } from '../../src/makers/galaxy/types';
import { LIGHT } from '../../src/engine/volume/closure';

const g = globalThis as Record<string, unknown>;
beforeAll(() => { g.GPUBufferUsage ??= { UNIFORM: 64, COPY_DST: 8, COPY_SRC: 4, STORAGE: 128 }; g.GPUTextureUsage ??= { STORAGE_BINDING: 8, TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1 }; });
const camera = { zoom: 1, paDeg: 0, inclDeg: 0, azDeg: 0, panGal: [0, 0, 0], ...sunPose(0, 0, 40), width: 1512, height: 860 } as unknown as CameraState;
const moved = (by: number): CameraState => ({ ...structuredClone(camera), flyPos: [camera.flyPos![0] + by, camera.flyPos![1], camera.flyPos![2]] });
const unit = (d: readonly number[]) => { const n = Math.hypot(...d); return d.map(x => x / n); };
let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const anywhere = () => unit([random() - .5, random() - .5, random() - .5]);
/** fs_ray of far-sky.wgsl. */
const rayOf = (face: number, u: number, v: number) => { const m = faceAxes(face), a = 2 * u - 1, b = 2 * v - 1; return [0, 1, 2].map(k => m[k]! * a + m[3 + k]! * b - m[6 + k]!); };

describe('the far sky: directions and tiles', () => {
  it('finds the place of a direction, and the direction of a place', () => {
    for (let i = 0; i < 2000; i++) { const d = anywhere(), p = placeOf(d); unit(rayOf(p.face, p.u, p.v)).forEach((x, k) => expect(x).toBeCloseTo(d[k]!, 12)); }
    for (let f = 0; f < 6; f++) { const m = faceAxes(f), x = m.slice(0, 3), y = m.slice(3, 6); expect([x[1]! * y[2]! - x[2]! * y[1]!, x[2]! * y[0]! - x[0]! * y[2]!, x[0]! * y[1]! - x[1]! * y[0]!].map(v => v + 0)).toEqual(m.slice(6).map(v => v + 0)); }
  });
  it('marches each texel of a tile along the direction the reader looks it up by', () => {
    for (let i = 0; i < 200; i++) {
      const level = 1 + Math.floor(random() * 8), n = 2 ** level, face = Math.floor(random() * 6), x = Math.floor(random() * n), y = Math.floor(random() * n), h = [Math.floor(random() * SLOT), Math.floor(random() * SLOT)];
      const { obs, camera: c } = tileObs(new Float32Array(80), camera, nameOf(level, face, x, y));
      cameraRotationMatrix(c).forEach((r, k) => expect(r).toBeCloseTo(faceAxes(face)[k]!, 12));
      expect(cameraEye(c)).toEqual(cameraEye(camera)); expect(obs[24]).toBe(2 * SLOT); expect(Math.abs(obs[26]!)).toBe(0);
      const a = (2 * h[0]! + 1 - obs[3]!) / obs[49]!, b = (2 * h[1]! + 1 - obs[7]!) / obs[49]!; // cl_ray
      const d = [0, 1, 2].map(k => obs[k]! * a + obs[4 + k]! * b - obs[8 + k]!), across = TILE * n;
      rayOf(face, (TILE * x - EDGE + h[0]! + .5) / across, (TILE * y - EDGE + h[1]! + .5) / across).forEach((v, k) => expect(d[k]).toBeCloseTo(v, 5));
    }
  });
  it('lists every tile the frame looks at', () => {
    const r = cameraRotationMatrix(camera), f = cameraFocalPx(camera), level = levelOf(camera), { seen, round } = tilesInView(camera, level), all = new Set([...seen, ...round]);
    for (let i = 0; i < 20000; i++) {
      const x = (random() - .5) * camera.width / f, y = (random() - .5) * camera.height / f, p = placeOf([0, 1, 2].map(k => r[k]! * x + r[3 + k]! * y - r[6 + k]!)), n = 2 ** level;
      expect(all.has(nameOf(level, p.face, Math.min(n - 1, Math.floor(p.u * n)), Math.min(n - 1, Math.floor(p.v * n))))).toBe(true);
    }
    expect(seen.length + floorTiles.length).toBeLessThan(FAR_SKY.slots / 2);
    expect(round.some(t => seen.includes(t))).toBe(false);
  });
  it('has room for all that a small picture may ask for, and for a large one all that is allowed', () => {
    for (const [width, height] of [[400, 250], [250, 400], [480, 300], [560, 350], [640, 400]] as const) for (let k = 0; k < 60; k++) {
      const q = [0, 1, 2, 3].map(() => random() - .5), c = { ...camera, width, height, flyQuat: unit(q), fovYDeg: 8 * 2 ** (random() * 3.9), sensorShortMm: undefined, focalLength_mm: undefined } as unknown as CameraState, level = levelOf(c);
      const all = new Set([level, ...level - 2 > 1 ? [level - 2] : []].flatMap(l => { const v = tilesInView(c, l); return [...v.seen, ...v.round]; }).concat(floorTiles));
      expect(all.size + 64, `${width} x ${height}, level ${level}`).toBeLessThanOrEqual(roomFor(width * height, 1e9));
    }
    expect(roomFor(720 * 450, FAR_SKY.slots)).toBe(FAR_SKY.slots); expect(roomFor(400 * 250, FAR_SKY.slots)).toBeLessThan(FAR_SKY.slots);
  }, 60_000);
  it('covers all directions with the floor', () => {
    expect(floorTiles.length).toBe(24); expect(new Set(floorTiles).size).toBe(24);
    for (const t of floorTiles) { const p = partsOf(t); expect(nameOf(p.level, p.face, p.x, p.y)).toBe(t); expect(p.face).toBeLessThan(6); expect(Math.max(p.x, p.y)).toBeLessThan(2); }
  });
  it('writes a table in which the shader finds every tile within its search', () => {
    const src = readFileSync(new URL('../../src/engine/volume/shaders/far-sky.wgsl', import.meta.url), 'utf8'), word = (n: string) => Number(new RegExp(`const ${n}: \\w+ = ([\\d.]+)`).exec(src)![1]);
    expect([word('FS_TILE'), word('FS_EDGE'), word('FS_ACROSS')]).toEqual([TILE, EDGE, 16]);
    const size = word('FS_MAP'), probe = word('FS_PROBE'), level = 12;
    for (let run = 0; run < 50; run++) {
      const x0 = Math.floor(random() * 4000), y0 = Math.floor(random() * 4000), names = [...floorTiles, ...Array.from({ length: 232 }, (_, i) => nameOf(level - run % 6, run % 6, (x0 >> run % 6) + i % 16, (y0 >> run % 6) + (i >> 4)))];
      const m = tileMap(new Map(names.map((n, i) => [n, i]))); expect(m.length).toBe(2 * size);
      names.forEach((name, slot) => { let h = (Math.imul(name, 0x9e3779b1) >>> 16) % size, i = 0; while (m[2 * h] !== name && i < probe) { h = (h + 1) % size; i++; } expect(i).toBeLessThan(probe); expect(m[2 * h + 1]).toBe(slot); });
    }
  });
});

describe('the far sky: what is marched, and when', () => {
  const eye = cameraEye(camera), view = tilesInView(camera, levelOf(camera));
  it('asks for what is missing in view first, then the most worn', () => {
    expect(wanted(new Map(), view, eye, 1).slice(0, view.seen.length)).toEqual(view.seen);
    const kept = new Map([...view.seen, ...view.round, ...floorTiles].map(n => [n, { eye, version: 1 }]));
    expect(wanted(kept, view, eye, 1)).toEqual([]);
    kept.set(view.seen[3]!, { eye: eye.map(x => x + 1e-5) as typeof eye, version: 1 }); kept.set(view.seen[5]!, { eye: eye.map(x => x + 1e-4) as typeof eye, version: 1 });
    expect(wanted(kept, view, eye, 1)).toEqual([view.seen[5], view.seen[3]]);
  });
  // A device that notes what is asked of it and draws nothing.
  function world(options = {}) {
    const log: string[] = [], pass = { setPipeline() { }, setBindGroup() { }, dispatchWorkgroups() { }, end() { log.push('end'); } };
    const texture = (d: GPUTextureDescriptor) => { const s = d.size as number[]; return { label: d.label, width: s[0], height: s[1], depthOrArrayLayers: s[2], createView: () => ({}), destroy() { } }; };
    const views: Uint32Array[] = [], maps: Uint32Array[] = [], dev = { createTexture: texture, createBuffer: (d: GPUBufferDescriptor) => ({ label: d.label, size: d.size, destroy() { } }), createBindGroup: () => ({}),
      queue: { writeBuffer(b: { label: string }, _at: number, x: Float32Array) { if (b.label === 'far sky view') views.push(new Uint32Array(x.buffer.slice(0))); if (b.label === 'far sky map') maps.push(new Uint32Array(x.buffer.slice(0))); } } };
    const host = { halton: () => .5, light: () => log.push('light'), regions: { grid: () => ({ texture: texture({ size: [1, 1, 1] } as unknown as GPUTextureDescriptor), tile: 1 }), group: () => ({}), fill() { } } };
    const thing = { createView: () => ({}) }, sky = new FarSky(dev as never, host as never, { starMap: thing, starLayers: thing } as never, {} as never, { getBindGroupLayout: () => ({}) } as never, { ...FAR_SKY, on: true, ...options });
    sky.bind(thing as never, {} as never, [{}, {}, {}] as never);
    const enc = { beginComputePass: (d: GPUComputePassDescriptor) => { log.push(d.label!); return pass; }, copyTextureToTexture: (a: { texture: { label: string } }, _b: object, n: number[]) => log.push(`copy ${a.texture.label} ${n}`) };
    return { sky, log, views, maps, frame: (c = camera, key = 'k', version = 'v', settled = true, by?: object, draws = true) => { log.length = 0; return sky.frame(enc as never, c, new Float32Array(80), key, version, settled, {} as never, by as never, draws); } };
  }
  it('marches a few tiles a frame, shows nothing before the view is whole, then stands still at no cost', () => {
    const w = world(); let n = 0, most = 0;
    for (; n < 200; n++) { const before = w.sky.stats.tiles, shown = w.frame(); most = Math.max(most, w.sky.stats.tiles - before); if (shown) break; }
    expect(most).toBe(FAR_SKY.tiles); expect(n).toBe(Math.ceil((view.seen.length + floorTiles.length) / FAR_SKY.tiles) - 1);
    while (w.sky.pending) expect(w.frame()).toBe(true);
    const tiles = w.sky.stats.tiles; expect(w.frame()).toBe(true); expect(w.log).toEqual([]); expect(w.sky.stats.tiles).toBe(tiles);
  });
  it('copies a tile to its slot only after it is marched whole, and keeps showing the others', () => {
    const w = world(); while (!w.frame() || w.sky.pending);
    expect(w.frame(moved(1e-5))).toBe(true); // 0.05 pc: worn, still shown
    const at = w.log.findIndex(x => x.startsWith('copy')); expect(at).toBeGreaterThan(w.log.lastIndexOf('closure march')); expect(w.log.indexOf('far sky read')).toBeGreaterThan(w.log.map(x => x.startsWith('copy')).lastIndexOf(true));
    expect(w.log.filter(x => x.startsWith('copy')).length).toBe(2 * FAR_SKY.tiles);
  });
  it('cuts the march into submissions that keep to the budget', () => {
    const w = world(), sent: number[] = []; w.frame(camera, 'k', 'v', true, { ms: (rays: number) => rays / 200, budget: 30, cut: (ms: number) => sent.push(ms) });
    expect(sent.length).toBeGreaterThan(8); expect(Math.max(...sent)).toBeLessThanOrEqual(30);
  });
  it('is not read after a jump, for other bands, or while the tree is not whole', () => {
    const w = world(); expect(w.frame(camera, 'k', 'v', false)).toBe(false); expect(w.sky.stats.tiles).toBe(0);
    while (!w.frame() || w.sky.pending);
    expect(w.frame(moved(.01))).toBe(false); while (!w.frame() || w.sky.pending); expect(w.frame(camera, 'other')).toBe(false);
  });
  it('makes tiles for directions asked for outside the view, within the same budget, and at their own level', () => {
    const w = world(); while (!w.frame() || w.sky.pending);
    const r = cameraRotationMatrix(camera), behind = [r[6]!, r[7]!, r[8]!], p = placeOf(behind), before = w.sky.stats.tiles;
    w.sky.ask('hole', [behind, behind.map((x, i) => x + .001 * r[i]!)], 1 / 2000); expect(w.frame()).toBe(true); // 2000 pixels a radian: 2^5 tiles a side
    expect(w.sky.stats.tiles - before).toBeGreaterThan(0); expect(w.sky.stats.tiles - before).toBeLessThanOrEqual(2);
    expect((w.sky as unknown as { tiles: Map<number, unknown> }).tiles.has(nameOf(5, p.face, Math.min(31, Math.floor(p.u * 32)), Math.min(31, Math.floor(p.v * 32))))).toBe(true);
    expect([...w.views.at(-1)!.slice(8, 11)]).toEqual([5, 1, 1]);
    const many = Array.from({ length: 3000 }, anywhere); w.sky.ask('hole', many, 1e-4); const n = w.sky.stats.tiles; w.frame(); expect(w.sky.stats.tiles - n).toBe(FAR_SKY.tiles);
    let k = 0; while (w.sky.pending && k++ < 200) expect(w.frame()).toBe(true); expect(k).toBeLessThan(40);
    w.sky.ask('hole', [], 1); w.frame(); expect(w.views.at(-1)![8]).toBe(levelOf(camera));
  });
  it('gives bent rays its table of tiles also when the view itself is marched, and one more picture after the last tile', () => {
    const w = world(), only = () => w.frame(camera, 'k', 'v', true, undefined, false); let last = 0; expect(only()).toBe(false);
    while (w.sky.pending) { last = w.sky.stats.tiles; expect(only()).toBe(false); }
    expect(w.sky.stats.tiles).toBe(last); expect(w.views.at(-1)![10]).toBe(1);
    const names = new Set(w.maps.at(-1)!.filter((_, i) => i % 2 === 0)); for (const t of [...view.seen, ...floorTiles]) expect(names.has(t)).toBe(true);
    const lists = w.maps.length; only(); expect(w.maps.length).toBe(lists); expect(w.log).toEqual([]);
  });
  it('tells readers by direction when there is nothing to read', () => {
    const w = world(); w.frame(); expect(w.views.at(-1)![10]).toBe(0); while (!w.frame() || w.sky.pending); expect(w.views.at(-1)![10]).toBe(1);
    w.sky.rest(); expect(w.views.at(-1)![10]).toBe(0); expect(w.frame()).toBe(true); expect(w.views.at(-1)![10]).toBe(1);
    expect(w.sky.reader().length).toBe(5);
  });
  it('gives light a steradian: the pixel of the march by the middle pixel\'s solid angle, through any lens', () => {
    const params = defaultParams(), observed = { distanceMpc: 12, redshiftZ: .003 } as ObsState, seen = [40, 8].map(fovYDeg => {
      const c = { ...camera, fovYDeg }, grid = renderGrid(params, c, observed), focal = cameraFocalPx(c), obs = new Float32Array(80); obs[29] = grid.sourceArea; obs[49] = focal;
      const w = world(), told: number[] = []; (w.sky as unknown as { dev: { queue: { writeBuffer: unknown } } }).dev.queue.writeBuffer = (b: { label: string }, _: number, x: Float32Array) => { if (b.label === 'far sky view') told.push(new Float32Array(x.buffer.slice(0))[7]!); };
      (w.sky as unknown as { tell: (o: Float32Array, whole: boolean, fine: number) => void }).tell(obs, true, 4);
      const omega = grid.solidAngleArcsec2 * (Math.PI / 648000) ** 2; expect(told[0]! * omega / (grid.sourceArea / LIGHT)).toBeCloseTo(1, 5); return told[0]!;
    });
    expect(seen[0]! / seen[1]!).toBeCloseTo(1, 5);
  });
  /** The view turned to the side by this many degrees. */
  const turned = (deg: number): CameraState => { const [x, y, z, s] = camera.flyQuat!, a = deg * Math.PI / 360, k = Math.sin(a), q = Math.cos(a); return { ...camera, flyQuat: [x * q - z * k, y * q + s * k, z * q + x * k, s * q - y * k] }; };
  it.each([[6, 40, 1, 0], [30, 40, 1, .76], [30, 40, 4, 0], [90, 40, 4, .3], [6, 60, 1, 0], [30, 60, 4, 0], [90, 60, 4, 1]])('turns at %d degrees a second with a lens of %d and %d tiles a frame without a march of the whole view, and is sharp again where it stops', (rate, fov, tiles, soft) => {
    const seen = (deg: number) => ({ ...turned(deg), fovYDeg: fov }) as CameraState, w = world({ tiles }); while (!w.frame(seen(0)) || w.sky.pending);
    let most = 0; for (let f = 1; f <= 240; f++) { const before = w.sky.stats.tiles; expect(w.frame(seen(rate * f / 60)), `frame ${f}`).toBe(true); expect(w.sky.stats.tiles - before).toBeLessThanOrEqual(tiles); most = Math.max(most, w.sky.stats.soft); }
    // Counted, not wished for: past what the tiles of a frame can bring, the view is read softer, up to all of it.
    expect(most).toBeLessThanOrEqual(soft);
    const end = seen(rate * 4); let sharp = 0; while (w.sky.pending) { expect(w.frame(end)).toBe(true); if (w.sky.stats.soft) sharp++; }
    expect(w.sky.stats.soft).toBe(0); const at = w.sky.stats.tiles; w.frame(end); expect(w.sky.stats.tiles).toBe(at);
  });
  it('passes over from the coarse tiles to the fine ones that come on a turn, and never at a first view', () => {
    const w = world({ tiles: 4 }), under: number[] = [], sky = w.sky as unknown as { tiles: Map<number, { came?: number }>; clock: number }; while (!w.frame() || w.sky.pending) expect([...sky.tiles.values()].every(t => t.came === undefined)).toBe(true);
    for (let f = 1; f <= 30; f++) w.frame(turned(f)); expect([...sky.tiles.values()].some(t => t.came !== undefined)).toBe(true);
    for (let f = 0; f < 200 && w.sky.pending; f++) { w.frame(turned(30)); under.push([...sky.tiles.values()].filter(t => t.came !== undefined).length); }
    expect(under.at(-1)).toBe(0); expect(w.sky.pending).toBe(false); w.frame(turned(30)); expect(w.log).toEqual([]);
  });
  it('marches after a cut to another direction: nothing soft is shown that would settle', () => {
    const w = world(); while (!w.frame() || w.sky.pending);
    expect(w.frame(turned(150))).toBe(false); let n = 0; while (!w.frame(turned(150)) && n++ < 200) expect(w.sky.stats.soft).toBe(0); expect(w.sky.stats.soft).toBe(0);
  });
  it('takes the slot used longest ago when it is full', () => {
    const w = world(); let c = camera;
    for (let turn = 0; turn < 8; turn++) { const [x, y, z, s] = c.flyQuat!, a = .35; c = { ...c, flyQuat: [x * Math.cos(a) + z * Math.sin(a), y * Math.cos(a) + s * Math.sin(a), z * Math.cos(a) - x * Math.sin(a), s * Math.cos(a) - y * Math.sin(a)] }; let n = 0; while ((!w.frame(c) || w.sky.pending) && n++ < 200); expect(w.frame(c)).toBe(true); }
  });
});

describe('the far sky switched off', () => {
  const read = (f: string) => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
  /** A volume of which every word that is asked for is noted. */
  const off = (more: object = {}) => {
    const asked: string[] = [], own: Record<string, unknown> = { farSky: { ...FAR_SKY }, bentRays: false, sky: null, ...more }, proto = DustVolume.prototype as unknown as Record<string, unknown>;
    const self: unknown = new Proxy(own, { get: (t, k) => { asked.push(String(k)); if (k in t) return t[k as string]; if (typeof k === 'string' && ['usesSky', 'dropSky'].includes(k)) return proto[k]; throw Error(`off, and yet it wants ${String(k)}`); }, set: (t, k, v) => { t[k as string] = v; return true; } });
    return { asked, own, call: (name: string, ...a: unknown[]) => (proto[name] as (...x: unknown[]) => unknown).apply(self, a) };
  };
  it('is off unless asked for', () => { expect(FAR_SKY.on).toBe(false); });
  it('touches no device, buffer, pass or pipeline, and lets the march go on', () => {
    const v = off(); expect(v.call('fromSky', {})).toBe(false); expect(new Set(v.asked)).toEqual(new Set(['farSky', 'bentRays', 'dropSky', 'sky'])); expect(v.call('usesSky')).toBe(false);
  });
  it('gives back its memory when it is switched off', () => {
    let gone = 0; const v = off({ sky: { destroy: () => gone++ } }); expect(v.call('fromSky', {})).toBe(false); expect(gone).toBe(1); expect(v.own.sky).toBe(null);
  });
  it('is not used for captures, stored flows, gas carried off a disc or a distant camera', () => {
    const on = { farSky: { ...FAR_SKY, on: true }, enabled: true, converge: false, drawsFlows: false, vt: {}, camera };
    expect(off(on).call('usesSky')).toBe(true);
    for (const no of [{ converge: true }, { drawsFlows: true }, { vt: { carries: true } }, { enabled: false }, { camera: null }, { camera: { ...camera, mode: 'orbit', flyPos: undefined, flyQuat: undefined, orbitDistance: 1e5 } }]) expect(off({ ...on, ...no }).call('usesSky')).toBe(false);
  });
  it('leaves every other shader without a word of it', () => {
    const own = ['engine/volume/shaders/far-sky.wgsl', 'engine/volume/shaders/far-sky-read.wgsl', 'engine/volume/shaders/far-sky-light.wgsl'];
    for (const f of readdirSync(new URL('../../src/', import.meta.url), { recursive: true, encoding: 'utf8' })) if (f.endsWith('.wgsl') && !own.includes(f)) expect(read(f), f).not.toMatch(/\bfs_(read|find|map|light|dist|eye|view)\b|far-sky/);
  });
  it('has readers that stand alone', () => {
    expect(resolveShaderImports(read('engine/volume/shaders/far-sky-read.wgsl'), 'engine/volume/shaders/far-sky-read.wgsl')).toContain('fn fs_read('); expect(resolveShaderImports(read('engine/volume/shaders/far-sky-light.wgsl'), 'engine/volume/shaders/far-sky-light.wgsl')).toContain('fn far_light(');
  });
});
