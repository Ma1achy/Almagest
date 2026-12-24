import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, type CameraState } from '../../src/core/camera';
import { EDGE, faceAxes, FAR_SKY, FarSky, floorTiles, levelOf, nameOf, partsOf, placeOf, SLOT, TILE, tileMap, tileObs, tilesInView, wanted } from '../../src/photometric/volume/far-sky';
import { sunPose } from '../../src/photometric/milky-way';
import { resolveShaderImports } from '../../src/photometric/renderer';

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
  it('covers all directions with the floor', () => {
    expect(floorTiles.length).toBe(24); expect(new Set(floorTiles).size).toBe(24);
    for (const t of floorTiles) { const p = partsOf(t); expect(nameOf(p.level, p.face, p.x, p.y)).toBe(t); expect(p.face).toBeLessThan(6); expect(Math.max(p.x, p.y)).toBeLessThan(2); }
  });
  it('writes a table in which the shader finds every tile within its search', () => {
    const src = readFileSync(new URL('../../src/shaders/photometric/far-sky.wgsl', import.meta.url), 'utf8'), word = (n: string) => Number(new RegExp(`const ${n}: \\w+ = ([\\d.]+)`).exec(src)![1]);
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
    const dev = { createTexture: texture, createBuffer: (d: GPUBufferDescriptor) => ({ size: d.size, destroy() { } }), createBindGroup: () => ({}), queue: { writeBuffer() { } } };
    const host = { halton: () => .5, light: () => log.push('light'), regions: { grid: () => ({ texture: texture({ size: [1, 1, 1] } as unknown as GPUTextureDescriptor), tile: 1 }), group: () => ({}), fill() { } } };
    const thing = { createView: () => ({}) }, sky = new FarSky(dev as never, host as never, { starMap: thing, starLayers: thing } as never, {} as never, { getBindGroupLayout: () => ({}) } as never, { ...FAR_SKY, on: true, ...options });
    sky.bind(thing as never, {} as never, [{}, {}, {}] as never);
    const enc = { beginComputePass: (d: GPUComputePassDescriptor) => { log.push(d.label!); return pass; }, copyTextureToTexture: (a: { texture: { label: string } }, _b: object, n: number[]) => log.push(`copy ${a.texture.label} ${n}`) };
    return { sky, log, frame: (c = camera, key = 'k', version = 'v', settled = true, by?: object) => { log.length = 0; return sky.frame(enc as never, c, new Float32Array(80), key, version, settled, {} as never, by as never); } };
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
  it('takes the slot used longest ago when it is full', () => {
    const w = world(); let c = camera;
    for (let turn = 0; turn < 8; turn++) { const [x, y, z, s] = c.flyQuat!, a = .35; c = { ...c, flyQuat: [x * Math.cos(a) + z * Math.sin(a), y * Math.cos(a) + s * Math.sin(a), z * Math.cos(a) - x * Math.sin(a), s * Math.cos(a) - y * Math.sin(a)] }; let n = 0; while ((!w.frame(c) || w.sky.pending) && n++ < 200); expect(w.frame(c)).toBe(true); }
  });
});

describe('the far sky switched off', () => {
  it('is off, and its shader stands alone', () => {
    expect(FAR_SKY.on).toBe(false);
    const read = (f: string) => readFileSync(new URL(`../../src/shaders/photometric/${f}`, import.meta.url), 'utf8');
    for (const f of ['dust-volume-march.wgsl', 'dust-closure.wgsl', 'dust-closure-march.wgsl', 'dust-closure-read.wgsl', 'volume/vt-sample.wgsl']) expect(read(f)).not.toMatch(/\bfs_|far-sky/);
    expect(resolveShaderImports(read('far-sky-read.wgsl'))).toContain('fn fs_read(');
  });
});
