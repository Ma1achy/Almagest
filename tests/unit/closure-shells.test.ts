import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { CLOSURE_DEFAULTS } from '../../src/photometric/volume/closure';
import { ClosureShells, rowCosts, travelLimit, rowsTo, shellRadii, type ShellHost } from '../../src/photometric/volume/shells';
import { cameraFocalPx, cameraFrame, cameraRotationMatrix, mat3ToQuat, type CameraState } from '../../src/core/camera';
import { sunPose } from '../../src/photometric/milky-way';

const g = globalThis as Record<string, unknown>;
beforeAll(() => { g.GPUBufferUsage ??= { UNIFORM: 64, COPY_DST: 8, COPY_SRC: 4, STORAGE: 128 }; g.GPUTextureUsage ??= { STORAGE_BINDING: 8, TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1 }; });

// A device that keeps what is written to its buffers and draws nothing.
function world(opt = {}) {
  const pass = new Proxy({}, { get: () => () => undefined });
  const size = (d: GPUTextureDescriptor) => { const s = d.size as number[]; return { width: s[0], height: s[1], depthOrArrayLayers: s[2] ?? 1, createView: () => ({}), destroy() { } }; };
  const written = new Map<object, Float32Array>();
  const dev = {
    features: new Set<string>(),
    createBuffer: (d: { size: number }) => ({ size: d.size, destroy() { } }), createTexture: size, createSampler: () => ({}), createShaderModule: () => ({}), createBindGroup: () => ({}),
    createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
    queue: { writeBuffer: (b: object, at: number, x: Float32Array | ArrayBuffer) => { if (x instanceof ArrayBuffer) return; const f = written.get(b) ?? new Float32Array(1000); f.set(x, at / 4); written.set(b, f); } },
  };
  const marches: { rows: number; width: number }[] = [], tex = size({ size: [48, 30, 128] } as unknown as GPUTextureDescriptor), plane = { texture: tex, origin: [0, 0, 0], view: {} }, planes = [plane, plane, plane];
  const pipe = { getBindGroupLayout: () => ({}) }, host = { pipes: { pack: pipe, cover: pipe, read: pipe, tent: pipe, tile: pipe }, marchBg: () => ({}), light: () => undefined, regions: { grid: () => ({ texture: tex, tile: 32 }), group: () => ({}), fill: () => undefined },
    march: (_p: unknown, _b: unknown, _y: number, rows: number, width: number) => marches.push({ rows, width }),
    mean: planes, half: planes, depth: tex, frameCells: tex, frameObs: {}, cellTile: 32, jitter: () => [0, 0, 0] } as unknown as ShellHost;
  const s = new ClosureShells(dev as unknown as GPUDevice, 1512, 945, host, { ...CLOSURE_DEFAULTS, inside: true, near: 0.0635, maxTravel: 0.04, shells: 6, ...opt });
  const copied: number[] = [];
  const enc = { beginComputePass: () => pass, copyTextureToTexture() { }, copyBufferToTexture(_: unknown, to: { texture: { width: number; height: number }; origin: number[] }, n: number[]) {
    if (to.origin[0]! + n[0]! > to.texture.width || to.origin[1]! + n[1]! > to.texture.height) throw Error(`copy of ${n} at ${to.origin} leaves the texture`);
    copied.push(to.origin[2]!);
  } } as unknown as GPUCommandEncoder;
  return { s, enc, written, marches, copied };
}
const base = { zoom: 1, paDeg: 0, inclDeg: 0, azDeg: 0, panGal: [0, 0, 0], ...sunPose(0, 0, 40), width: 3024, height: 1890 } as unknown as CameraState;
const at = (y: number): CameraState => ({ ...structuredClone(base), flyPos: [base.flyPos![0], base.flyPos![1] + y, base.flyPos![2]] });

describe('depth shells inside a galaxy', () => {
  it('may copy a slice\'s edge rows back into every texture the march writes', () => {
    const src = readFileSync(new URL('../../src/photometric/dust-volume.ts', import.meta.url), 'utf8');
    const made = (what: RegExp) => { const m = what.exec(src); if (!m) throw Error(`not found: ${what}`); return m[1]!; };
    for (const usage of [made(/const make = \(\): Plane\[\] => \{[^}]*?usage: ([^}]*?)\}/), made(/this\.depth = this\.device!\.createTexture\(\{[^}]*?usage: ([^}]*?)\}/)]) {
      expect(usage).toContain('COPY_SRC'); expect(usage).toContain('COPY_DST');
    }
  });
  it('replaces a farther shell less often, and every nearer one with it', () => {
    const { s, enc } = world(), obs = new Float32Array(80), n = s.shells.map(() => 0);
    for (let i = 0; i < 700; i++) {
      const was = s.shells.map(x => x.front.camera); s.frame(enc, at(i * 0.000667), obs, 'k');
      if (i < 100) continue;
      const swapped = s.shells.map((x, j) => x.front.camera !== was[j]); swapped.forEach((x, j) => { if (x) { n[j]!++; if (j) expect(swapped[j - 1]).toBe(true); } });
    }
    n.forEach((x, j) => { if (j) expect(x).toBeLessThanOrEqual(n[j - 1]!); });
    expect(n[0]! / n[2]!).toBeGreaterThan(3); expect(600 / n[5]!).toBeGreaterThan(50);
  });

  // A copy aimed for full speed was still swapped in once the eye had slowed, and lay 39 % of its radius off at rest.
  it.each([[18.9, 0.042, 256], [90, 0.042, 256], [18.9, 0.07, 1024], [90, 0.07, 1024]])('comes to rest with every shell near its place, from %f pc a frame, maxTravel %f', (pc, maxTravel, shellLife) => {
    const m = cameraRotationMatrix(base);
    for (const [c, rest] of [[[1, 0, 0], 0.05], [[0, 1, 0], 0.05], [[0, 0, -1], 0.1], [[0.6, 0, -0.8], 0.07]] as [number[], number][]) {
      const { s, enc } = world({ maxTravel, shellLife }), obs = new Float32Array(80), way = [0, 1, 2].map(k => c[0]! * m[k]! + c[1]! * m[3 + k]! + c[2]! * m[6 + k]!);
      let y = 0, v = pc / 4727.27;
      for (let i = 0; i < 110; i++) {
        const camera = { ...structuredClone(base), flyPos: base.flyPos!.map((x, k) => x + y * way[k]!) } as unknown as CameraState, eye = cameraFrame(camera).eye;
        s.frame(enc, camera, obs, 'k');
        if (i > 45) s.shells.slice(s.stats.first).forEach(x => expect(Math.hypot(...cameraFrame(x.front.camera!).eye.map((q, k) => q - eye[k]!)) / x.radius).toBeLessThan(i > 105 ? rest : 0.25));
        if (i >= 34) v = i < 104 ? v * 0.93 : 0;
        y += v;
      }
    }
  });

  it('cuts chosen shells in two and leaves the others where they were', () => {
    const whole = shellRadii(CLOSURE_DEFAULTS), cut = shellRadii({ ...CLOSURE_DEFAULTS, splitShells: [1, 2] });
    expect(cut).toHaveLength(whole.length + 2); whole.forEach(r => expect(cut).toContain(r));
    expect(cut[2]! / cut[1]!).toBeCloseTo(cut[3]! / cut[2]!, 9); expect([...cut].sort((a, b) => a - b)).toEqual(cut);
    const { s, enc } = world({ splitShells: [1, 2] }), obs = new Float32Array(80);
    for (let i = 0; i < 300; i++) expect(s.frame(enc, at(i * 0.000667), obs, 'k') || i === 0).toBe(true);
    expect(s.shells).toHaveLength(8);
  });

  it('marches every shell up to the sphere the next one starts at, through changes of speed', () => {
    const { s, enc } = world(), obs = new Float32Array(80);
    const ends = s.shells.map(() => null as null | Float32Array);
    let y = 0, drawn = 0, swaps = 0;
    for (let i = 0; i < 600; i++) {
      y += i < 200 ? 0.000667 : i < 230 ? 0.004 : i < 400 ? 0.0001 : 0.001;
      const before = s.shells.map(x => x.front), acc = s.shells.map(x => Float32Array.of(...x.from, ...x.to));
      const read = s.frame(enc, at(y), obs, 'k');
      // A copy made is shown at once after a start, else once the next has begun.
      s.shells.forEach((x, j) => { if (x.front !== before[j]) { ends[j] = x.front.quick ? Float32Array.of(...x.from, ...x.to) : acc[j]!; swaps++; } });
      if (!read) continue;
      drawn++;
      for (let j = s.stats.first; j < s.shells.length; j++) {
        const e = ends[j]!, own = cameraFrame(s.shells[j]!.front.camera!).eye;
        [0, 1, 2].forEach(k => expect(e[k]).toBeCloseTo(own[k]!, 5));
        if (j + 1 === s.shells.length) { expect(e[7]).toBe(0); continue; }
        const next = cameraFrame(s.shells[j + 1]!.front.camera!).eye;
        [0, 1, 2].forEach(k => expect(e[4 + k]).toBeCloseTo(next[k]!, 5));
        expect(e[7]).toBeCloseTo(s.shells[j + 1]!.radius, 5);
      }
    }
    expect(drawn).toBeGreaterThan(560);
    expect(swaps).toBeGreaterThan(60);
  });

  it('writes no copy that is being shown, and shows none that is not whole', () => {
    const { s, enc, copied } = world(), obs = new Float32Array(80);
    expect(new Set(s.shells.flatMap(x => [x.front.layer, x.back.layer])).size).toBe(12);
    let y = 0;
    for (let i = 0; i < 700; i++) {
      y += i < 200 ? 0.000667 : i < 230 ? 0.004 : i < 400 ? 0.0001 : i < 500 ? 0.019 : 0.001;
      const back = s.shells.map(x => ({ c: x.back, whole: x.at >= x.high }));
      copied.length = 0; const read = s.frame(enc, at(y), obs, 'k');
      s.shells.forEach((x, j) => { if (x.front === back[j]!.c && !x.front.quick) expect(back[j]!.whole).toBe(true); });
      if (read) for (const x of s.shells.slice(s.stats.first)) expect(copied.includes(x.front.layer) && !x.front.quick).toBe(false);
    }
  });

  it('spreads a copy so that rows full of dust get more frames', () => {
    const disc = { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, centre: [0, 0, 0] }, sum = rowCosts(at(0), 0.9, 0.3, 0.6, [disc]), all = sum.at(-1)!;
    const plan = Array.from({ length: 16 }, (_, i) => rowsTo(sum, all * (i + 1) / 16, 945)), each = plan.map((y, i) => y - (plan[i - 1] ?? 0));
    expect(plan.at(-1)).toBe(945);
    expect(Math.min(...each)).toBeGreaterThan(0);
    expect(Math.min(...each)).toBeLessThan(0.5 * Math.max(...each));
    plan.slice(0, -1).forEach(y => expect(y % 2).toBe(0));
  });

  it.each([0, 0.5])('slows down without a gap: the live part only shortens, and what is shown was always in reach (easePower %f)', easePower => {
    const { s, enc } = world({ easePower }), obs = new Float32Array(80); let y = 0, was = 99, step = 0.019, most = 0; const use = (x: (typeof s.shells)[number], c: CameraState) => s['age'](x.front, c, x.radius, 0.3) / (x.front.worn + 0.3);
    for (let i = 0; i < 200; i++) {
      if (i > 40) step *= 0.93;
      y += step; const read = s.frame(enc, at(y), obs, 'k');
      if (i > 20) most = Math.max(most, s.load);
      if (i < 40) continue;
      expect(read).toBe(true); expect(s.stats.first).toBeLessThanOrEqual(was); was = s.stats.first;
      for (const x of s.shells.slice(was)) expect(use(x, at(y))).toBeLessThanOrEqual(1);
    }
    expect(was).toBe(0);
    // What fast flight allowed is not kept at rest, and the change costs no long frame.
    const eye = cameraFrame(at(y)).eye;
    for (const x of s.shells) expect(Math.hypot(...cameraFrame(x.front.camera!).eye.map((e, k) => e - eye[k]!)) / x.radius).toBeLessThan(CLOSURE_DEFAULTS.fastTravel);
    expect(most).toBeLessThan(4.6);
  });

  it('allows more drift the faster the eye moves, without a step', () => {
    const o = { ...CLOSURE_DEFAULTS, easePower: 0.5 }, at7 = travelLimit(o, 0.000667); let last = at7; expect(at7).toBe(o.fastTravel);
    for (let v = 0.0005; v < 0.2; v *= 1.05) { const x = travelLimit(o, v); expect(x).toBeGreaterThanOrEqual(last - 1e-12); expect(x / last).toBeLessThan(1.06); last = x; }
    expect(last).toBe(o.mostTravel);
  });

  it('marches each shell once a life, evenly', () => {
    const { s, enc, marches } = world(), obs = new Float32Array(80), rows: number[] = [];
    for (let i = 0; i < 400; i++) { marches.length = 0; s.frame(enc, at(i * 0.000667), obs, 'k'); if (i > 200) rows.push(marches.reduce((n, m) => n + m.rows * m.width, 0) - 945 * 1512); }
    const mean = rows.reduce((a, b) => a + b, 0) / rows.length;
    expect(Math.max(...rows)).toBeLessThan(1.6 * mean);
    expect(mean).toBeLessThan(0.6 * 945 * 1512);
  });

  it('reaches the life its speed allows soon after a move begins', () => {
    const { s, enc } = world(), obs = new Float32Array(80);
    for (let i = 0; i < 40; i++) s.frame(enc, at(i * 0.000667), obs, 'k');
    expect(s.stats.slices).toBe(7);
  });

  it('gives a held camera copies of its own, drawn once, and moves on from them without a whole march', () => {
    const { s, enc } = world(), obs = new Float32Array(80), drawn: number[] = [], draw = s['compose'].bind(s);
    let i = 0; for (; i < 40; i++) s.frame(enc, at(i * 0.000667), obs, 'k');
    const held = at((i - 1) * 0.000667); let k = 0;
    s['compose'] = (...a: Parameters<typeof draw>) => { drawn.push(k); draw(...a); };
    for (; k < 60; k++) s.hold(enc, held, obs, 'k');
    expect(s.ready(held, 'k')).toBe(true);
    expect(drawn).toEqual([31]);
    for (; i < 60; i++) expect(s.frame(enc, at(i * 0.000667), obs, 'k')).toBe(true);
  });

  it.each([0.07, 0.14])('leaves the near shells out in fast flight, keeps drawing through the change, and takes them up again (limit %f)', fastTravel => {
    const { s, enc } = world({ fastTravel }), obs = new Float32Array(80), first: number[] = [], whole: number[] = []; let y = 0;
    for (let i = 0; i < 700; i++) {
      y += i > 200 && i < 450 ? 0.019 : 0.000667;
      const read = s.frame(enc, at(y), obs, 'k');
      if (!read) whole.push(i);
      if ([200, 440, 690].includes(i)) first.push(s.stats.first);
    }
    expect(first[0]).toBe(0);
    // The first shell a copy of which lasts shellFrames from one end of its reach to the other.
    expect(first[1]).toBe(s.shells.findIndex(x => 2 * travelLimit({ ...CLOSURE_DEFAULTS, fastTravel }, 0.019) * x.radius / 0.019 >= CLOSURE_DEFAULTS.shellFrames)); expect(first[1]).toBeGreaterThan(1);
    expect(first[2]).toBe(0);
    expect(whole).toEqual([]);
  });

  it('starts from nothing in one frame, with small copies, and soon has full ones', () => {
    const { s, enc, marches } = world(), obs = new Float32Array(80), full = 945 * 1512;
    const start = (y: number) => {
      marches.length = 0;
      expect(s.frame(enc, at(y), obs, 'k')).toBe(true);
      expect(marches.reduce((n, m) => n + m.rows * m.width, 0) - full).toBeLessThan(0.27 * full * s.shells.length);
      expect(s.shells.every(x => x.front.part === 0.5)).toBe(true);
      const used: number[] = [];
      for (let i = 1; i < 40; i++) { marches.length = 0; expect(s.frame(enc, at(y + i * 0.000667), obs, 'k')).toBe(true); used.push(marches.reduce((n, m) => n + m.rows * m.width, 0) / full - 1); if (i === 20) expect(s.shells.every(x => x.front.part === 1)).toBe(true); }
      expect(Math.max(...used)).toBeLessThan(1);
    };
    start(0); start(3);
  });

  // After a jump from which the farthest shell could still be read, the eye marched for eight frames as far as that; and the half size copies were drawn from 42 % of their distance away.
  it.each([[0.000667, 0.133], [0.000667, 0.381], [0.000667, 5], [0.019, 0.381], [0.019, 5]])('draws from near copies at once after a jump, at %f a frame', (step, jump) => {
    const { s, enc } = world(), obs = new Float32Array(80); let y = 0;
    for (let i = 0; i < 60; i++) {
      y += i === 30 ? jump : step; const camera = at(y), eye = cameraFrame(camera).eye;
      expect(s.frame(enc, camera, obs, 'k')).toBe(true);
      if (i < 30) continue;
      expect(s.stats.first, `frame ${i - 30} after`).toBeLessThanOrEqual(step > 0.01 ? 3 : 1);
      for (const x of s.shells.slice(s.stats.first)) if (x.front.quick) expect(Math.hypot(...cameraFrame(x.front.camera!).eye.map((q, k) => q - eye[k]!)) / x.radius, `frame ${i - 30} after`).toBeLessThan(0.21);
    }
  });

  it('makes its copies ahead of being drawn, a share a frame, and starts without a whole march', () => {
    for (const step of [0, 0.000667, 0.019]) {
      const { s, enc } = world(), obs = new Float32Array(80), load: number[] = [], warm: boolean[] = [];
      for (let i = 0; i < 34; i++) { warm.push(s.warm(enc, at(i * step), obs, 'k', 34 - i)); load.push(s.load); }
      expect(warm.at(-1), `${step} a frame`).toBe(true); expect(Math.max(...load)).toBeLessThan(0.6);
      for (let i = 34; i < 80; i++) { expect(s.frame(enc, at(i * step), obs, 'k')).toBe(true); expect(s.shells.some(x => x.front.quick)).toBe(false); expect(s.load).toBeLessThan(1.1); }
    }
  });

  it('keeps the work of a frame bounded, and takes up a view again soon after a turn ends', () => {
    const { s, enc, marches } = world(), obs = new Float32Array(80), full = 945 * 1512; let turn = 0;
    const seen = (i: number) => { const c = at(i * 0.000667), m = cameraRotationMatrix(c), C = Math.cos(turn), S = Math.sin(turn), r = new Float64Array(9);
      for (let k = 0; k < 3; k++) { r[k] = C * m[k]! + S * m[6 + k]!; r[3 + k] = m[3 + k]!; r[6 + k] = C * m[6 + k]! - S * m[k]!; }
      return { ...c, flyQuat: mat3ToQuat(r) } as CameraState; };
    let fills = 0;
    for (let i = 0; i < 200; i++) {
      if (i >= 60 && i < 100) turn += 40 / cameraFocalPx(at(0));
      marches.length = 0; const before = s.stats.fills;
      expect(s.frame(enc, seen(i), obs, 'k')).toBe(true);
      const filled = s.stats.fills - before;
      if (i > 0) expect(marches.reduce((n, m) => n + m.rows * m.width, 0) / full - 1 - filled).toBeLessThan(1.1);
      if (i >= 125) fills += filled;
    }
    expect(fills).toBe(0);
  });
});
