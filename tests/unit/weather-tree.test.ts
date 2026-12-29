import { beforeAll, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import field from '../../src/weather/march/field.wgsl?raw';
import towers from '../../src/weather/march/towers.wgsl?raw';
import { VT_NO_SLOT, VT_SLOT_MASK, VtNodeWord } from '../../src/photometric/volume/layout';
import { VT_CLOUD_SLOTS, VtCloudPool } from '../../src/photometric/volume/pool';
import { VtTree, type VtSystemDesc } from '../../src/photometric/volume/tree';
import { CloudBricks, reachOf, type BrickEye, type Pour } from '../../src/weather/cloud-bricks';
import { Weather, type GrowAt } from '../../src/weather/core';
import { WHERE } from '../../src/weather/towers';
import { frameAt, inFrame, type V3 } from '../../src/weather/march/sky';

const R = 6371, unit = (v: readonly number[]) => { const l = Math.hypot(...v); return v.map(x => x / l) as unknown as V3; }, one = (h: number) => { const e = h >> 10 & 31, m = h & 1023, a = e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24; return h & 0x8000 ? -a : a; };
/** A chip that only remembers what was written. */
class Chip {
  slots = new Map<number, Uint32Array>(); where: Uint32Array<ArrayBuffer> = new Uint32Array(0); set: Float32Array<ArrayBuffer> = new Float32Array(0); foot: Float32Array<ArrayBuffer> = new Float32Array(0); tables = 0;
  device = { createTexture: (t: { label: string; size: number[] }) => ({ ...t, createView: () => ({}), destroy() {} }), createSampler: () => ({}), createBuffer: () => ({ destroy() {} }), queue: {
    writeBuffer: (_b: unknown, _o: number, f: Float32Array<ArrayBuffer>) => { this.set = f; },
    writeTexture: (to: { texture: { label: string }; origin?: number[] }, data: Uint32Array<ArrayBuffer> | Float32Array<ArrayBuffer>) => { const l = to.texture.label; if (l === 'where grown clouds are') { this.where = data as Uint32Array<ArrayBuffer>; this.tables++; } else if (l === 'feet of grown clouds') this.foot = data as Float32Array<ArrayBuffer>; else { const [x, y, z] = to.origin!.map(v => v / 18); this.slots.set(z! * 256 + y! * 16 + x!, data as Uint32Array); } } } } as unknown as GPUDevice;
}
let maker: Weather, at: GrowAt;
beforeAll(() => {
  for (const k of ['GPUTextureUsage', 'GPUBufferUsage']) (globalThis as Record<string, unknown>)[k] ??= new Proxy({}, { get: () => 1 });
  const like = [6.371e6, 7.29e-5, 9.81, 101325, 0] as const, w = 32, land = new Float32Array(w * w / 2 * 6).map((_, i) => i % 6 === 0 ? -3000 : 0), end = <T>(g: Generator<number, T>) => { for (;;) { const s = g.next(); if (s.done) return s.value; } };
  maker = new Weather(); const history = end(new Weather().history(end(new Weather().climate(land, like, 1, 32, 1)), like, 32, 1)); maker.sky(history, land, like, 48, undefined, 32, 64);
  const c = Array.from({ length: 12 }, (_, i) => { const a = 30 * i * Math.PI / 180, b = (i % 3 - 1) * 0.12; return unit([Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)]); }).find(c => maker.grow({ c, half: 6, cells: 100, topKm: 4, storms: false }).count > 0)!;
  at = { c, half: 6, cells: 100, topKm: 4, storms: false };
}, 120000);
const galaxy: VtSystemDesc = { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0], aabbLo: [-3, -3, -1], aabbHi: [3, 3, 1], rootLevel: -1, maxLevel: 8, kpcPerUnit: 1, tableRow: 0, eyeRow: 0 };
function stand(tree = new VtTree()) {
  const chip = new Chip(), pool = new VtCloudPool(chip.device), home = { ground: tree, clouds: pool }; let slow: Promise<void> = Promise.resolve(); const asked: Pour[] = [], stock = maker.stock(at);
  const set = new CloudBricks(chip.device, { radiusKm: R, hours: 48 }, [[at, stock], null], () => home, async (_b, q) => { asked.push(...q); await slow; const most = new Float32Array(q.length), words = new Uint32Array(5832 * q.length); q.forEach((p, i) => { const b = maker.brick(stock.id, ...p); most[i] = b.most; words.set(b.words, 5832 * i); }); return { most, words }; }, () => {});
  return { chip, pool, home, set, stock, asked, wait: (p: Promise<void>) => { slow = p; } };
}
const eyeAt = (pix: number, altKm = 2): BrickEye => ({ at: unit(at.c.map((x, i) => x + [2e-4, -3e-4, 1e-4][i]!)), altKm, pix });
const cut = (from: string, to: string) => { const i = field.indexOf(from), j = field.indexOf(to, i); return field.slice(i, j); };
function apart(code: string): string { let o = '', a = 0; for (const m of code.matchAll(/fn (\w+)\(([^)]*)\)[^{;]*\{/g)) { if (m.index < a) continue; let end = m.index + m[0].length; for (let deep = 1; deep; end++) deep += code[end] === '{' ? 1 : code[end] === '}' ? -1 : 0; let f = code.slice(m.index, end); if (!m[2]!.includes('@')) for (const [, name] of m[2]!.matchAll(/(\w+)\s*:/g)) f = f.replace(new RegExp(`(?<![.\\w])${name}\\b`, 'g'), `${m[1]}_${name}`); o += code.slice(a, m.index) + f; a = end; } return o + code.slice(a); }
/** The shader's own text over what was written: depth, dryness, foot, room and whether it is in the block, then the way that it says is clear. */
function reader(s: ReturnType<typeof stand>, eye: BrickEye) {
  const { chip } = s, most = Math.max(...chip.slots.keys(), 0) + 1, atlas = new Float32Array(4 * 5832 * most); for (const [slot, w] of chip.slots) w.forEach((x, i) => { atlas[4 * (slot * 5832 + i)] = one(x & 0xffff); atlas[4 * (slot * 5832 + i) + 1] = one(x >>> 16); });
  s.set.entries(eye, [0, 0, 0], 0); const Z = eye.at, [E, N] = frameAt(Z), foot = new Float32Array(4 * chip.foot.length); chip.foot.forEach((v, i) => { foot[4 * i] = v; });
  const text = towers.replace(/@group\(0\) @binding\((?:18|19|20|29)\)[^\n]*\n/g, '').replace('@group(0) @binding(17) var<uniform> towers', '@group(0) @binding(1) var<storage, read> towers').replace(/fn grown_foot[^\n]*\n/, 'fn grown_foot(b: u32, i: vec2i) -> f32 { return feet[i.y * 100 + i.x].x; }\n')
    .replace(/fn brick_tap[^\n]*\n/, 'fn brick_tap(at: vec3f) -> vec2f { let slot = floor(at / 18.0); let q = at - 18.0 * slot - 0.5; let low = floor(q); let f = q - low; let from = 5832.0 * (slot.x + 16.0 * slot.y + 256.0 * slot.z); if (any(low < vec3f(0.0)) || any(low > vec3f(17.0))) { return vec2f(777.0); } var s = vec2f(0.0); for (var a = 0u; a < 8u; a++) { let o = vec3f(f32(a & 1u), f32((a >> 1u) & 1u), f32(a >> 2u)); let w = mix(1.0 - f, f, o); let v = w.x * w.y * w.z; if (v > 0.0) { let i = low + o; s += v * atlas[u32(from + (i.z * 18.0 + i.y) * 18.0 + i.x)].xy; } } return s; }\n')
    .replace(/fn brick_where[^\n]*\n/, `fn brick_where(at: vec3i) -> vec2u { return places[(at.z * ${WHERE[1]} + at.y) * ${WHERE[0]} + at.x]; }\n`);
  const exec = new WgslExec(new WgslParser().parse(apart(`struct Sky { r: f32, body: array<vec4f, 3> }
@group(0) @binding(0) var<storage, read> billows: array<vec4f>; @group(0) @binding(2) var<storage, read> atlas: array<vec4f>; @group(0) @binding(3) var<storage, read_write> asked: array<vec4f>; @group(0) @binding(4) var<storage, read> sky: Sky; @group(0) @binding(5) var<storage, read> places: array<vec2u>; @group(0) @binding(6) var<storage, read> feet: array<vec4f>;
${cut('fn sm(', '\n')}\n${cut('fn height_of(', '\n')}\n${cut('fn on_body(', '\n')}\n${cut('fn billow_at(', '\n')}\n${cut('fn billow(', '\n}')}\n}
${text}
@compute @workgroup_size(1) fn main() { let q = asked[0]; let g = grown_read(0u, q.xyz, height_of(q.xyz)); asked[0] = vec4f(g.deep, g.dry, g.foot, g.room); asked[1] = vec4f(g.there, grown_way(q.xyz), 0.0, 0.0); }`)));
  const sky = new Float32Array([R, 0, 0, 0, ...E, 0, ...N, 0, ...Z, 0]), lumps = new Float32Array(4), [e, n] = frameAt(at.c);
  return (x: number, y: number, z: number) => { const l = Math.hypot(x, y) / R, k = Math.sin(l) / Math.max(l, 1e-12) / R, d = unit(at.c.map((v, j) => v * Math.cos(l) + (e[j]! * x + n[j]! * y) * k)), io = new Float32Array([...inFrame(Z, R, d, z), 0, 0, 0, 0, 0]); exec.dispatchWorkgroups('main', [1, 1, 1], { 0: { 0: lumps, 1: chip.set, 2: atlas, 3: io, 4: sky, 5: chip.where, 6: foot } }); return { deep: io[0]!, dry: io[1]!, foot: io[2]!, room: io[3]!, there: io[4]!, way: io[5]! }; };
}
it('through tree, slots and table the shader reads the block that the core grows', async () => {
  const s = stand(), eye = eyeAt(1e-6); await s.set.whole(eye); const read = reader(s, eye), whole = maker.grow(at), n = whole.cells, cell = 0.12; expect(s.set.stats).toMatchObject({ missing: 0, refused: 0 });
  let seed = 7; const any = () => (seed = seed * 16807 % 2147483647) / 2147483647; const block = (x: number, y: number, z: number) => { const u = [(x + 6) / cell - 0.5, (y + 6) / cell - 0.5, z / cell], low = u.map(Math.floor), f = u.map((v, k) => v - low[k]!); let deep = 0, dry = 0; for (let q = 0; q < 8; q++) { const o = [q & 1, q >> 1 & 1, q >> 2], w = o.reduce((a, b, k) => a * (b ? f[k]! : 1 - f[k]!), 1), v = whole.words[((low[2]! + o[2]!) * n + low[1]! + o[1]!) * n + low[0]! + o[0]!]!; deep += w * one(v & 0xffff); dry += w * one(v >>> 16); } return { deep, dry, foot: whole.foot[low[1]! * n + low[0]!]! }; };
  let nearest = -9, was = -9, cloud = 0, clear = 0, worst = 0, dry = 0, long = 0, foot = 0;
  for (let i = 0; i < 4000; i++) {
    const p = [11 * (any() - 0.5), 11 * (any() - 0.5), 0.05 + 3.7 * any()] as const, { deep, dry: d2, foot: f0 } = block(...p);
    const g = read(...p); expect(g.there).toBe(1); if (deep > -0.14) { cloud++; worst = Math.max(worst, Math.abs(g.deep - deep)); dry = Math.max(dry, Math.abs(g.dry - d2)); foot = Math.max(foot, Math.abs(g.foot - f0)); if (deep > 0) expect(g.way).toBe(0); }
    // How near a cloud the end of the way that it says is clear may come, on any side; and the same of the whole block's own way.
    else {
      clear++; long = Math.max(long, g.way); const old = Math.max(-deep - 0.14, 0);
      for (let q = 0; q < 12; q++) { const v = unit([any() - 0.5, any() - 0.5, any() - 0.5]), end = (way: number) => { const e = p.map((x, k) => x + v[k]! * way) as unknown as V3; return Math.abs(e[0]) < 5.8 && Math.abs(e[1]) < 5.8 && e[2] > 0 && e[2] < 3.9 ? block(...e).deep : -9; }; nearest = Math.max(nearest, end(g.way)); was = Math.max(was, end(old)); }
    }
  }
  if (process.env.SHOW) console.log('TREE', cloud, 'places at clouds, worst km', worst, 'dry', dry, 'foot', foot, ';', clear, 'clear, longest way', long, 'deepest at the end of one', nearest, 'of the block', was, JSON.stringify(s.set.stats), 'poured', s.asked.length);
  expect(cloud).toBeGreaterThan(60); expect(worst).toBeLessThan(0.012); expect(dry).toBeLessThan(0.01); expect(foot).toBeLessThan(1e-6); expect(long).toBeGreaterThan(0.6); expect(nearest).toBeLessThan(Math.max(was, -0.05) + 0.02);
}, 300000);
it('one size passes into the next without a step, and nobody sees which bricks are there', async () => {
  // Pixels so wide that the finest cells reach 2 km and the next ones 4.
  const pix = reachOf(0.12, 1, 1) / 2, s = stand(), eye = eyeAt(pix, 1.2); expect(reachOf(0.12, 1, pix)).toBeCloseTo(2, 6); await s.set.whole(eye); const few = reader(s, eye), sizes = new Set(s.asked.map(q => q[0])); expect([...sizes].sort((a, b) => a - b)).toEqual([1, 2, 4, 8, 16]);
  const all = stand(); await all.set.whole(eyeAt(1e-6, 1.2)); all.set.want([eye]); const every = reader(all, eye); expect(all.asked.length).toBeGreaterThan(s.asked.length);
  let step = 0, seen = 0, other = 0;
  for (let l = 0; l < 6; l++) { let was: number | null = null; for (let k = 0; k <= 200; k++) { const r = 5 * k / 200, a = l * Math.PI / 3, g = few(r * Math.cos(a), r * Math.sin(a), 1.2), h = every(r * Math.cos(a), r * Math.sin(a), 1.2); other = Math.max(other, Math.abs(Math.max(g.deep, -0.1) - Math.max(h.deep, -0.1))); const now = Math.max(g.deep, -0.14); if (was !== null) step = Math.max(step, Math.abs(now - was)); if (now > 0) seen++; was = now; } }
  if (process.env.SHOW) console.log('SIZES', seen, 'in cloud, largest step over 25 m', step, 'against all bricks', other, 'poured', s.asked.length, all.asked.length);
  expect(seen).toBeGreaterThan(20); expect(step).toBeLessThan(0.06); expect(other).toBeLessThan(1e-4);
}, 300000);
it('until a brick comes the coarser one over it is read, and a picture never changes by itself', async () => {
  const s = stand(), far = eyeAt(1, 60); await s.set.whole(far); const coarse = s.chip.tables, words = s.chip.where.slice(); expect(new Set(s.asked.map(q => q[0]))).toEqual(new Set([16]));
  let go = () => {}; s.wait(new Promise<void>(r => { go = r; })); const near = eyeAt(1e-6, 3); expect(s.set.want([near])).toBe(false); expect(s.set.due).toBe(false); await new Promise(r => setTimeout(r, 5)); expect(s.chip.tables).toBe(coarse);
  go(); await new Promise(r => setTimeout(r, 200)); expect(s.set.due).toBe(true); expect(s.chip.where).toEqual(words); s.set.settle(); expect(s.chip.tables).toBe(coarse + 1); expect(s.chip.where).not.toEqual(words); expect(s.set.due).toBe(false);
  // Every place that some cloud touches has a brick, whatever its size.
  for (let i = 0; i < s.stock.held.length; i++) { const [a, b] = s.stock.n, t = 2 * ((Math.floor(i / a / b) * WHERE[1] + Math.floor(i / a) % b) * WHERE[0] + i % a); expect(s.chip.where[t]! >>> 0).not.toBe(0); if (!s.stock.held[i]) expect(s.chip.where[t]! & 0x8000).toBe(0); }
}, 300000);
it('clouds and galaxies stand in one tree, and neither sees the other', async () => {
  const tree = new VtTree(), before = tree.addSystem(galaxy), s = stand(tree), made = tree.made; await s.set.whole(eyeAt(1e-6)); expect(tree.made, 'what hangs on galaxies stays').toBe(made); expect(tree.split(tree.roots[before]!.first)).toBeGreaterThan(0); expect(tree.made).toBe(made + 8); expect(tree.guests.size).toBe(1); expect(tree.systems).toHaveLength(1);
  const mine = [...tree.nodesOf(before)], after = tree.addSystem({ ...galaxy, translation: [9, 0, 0] }), theirs = new Set([...mine, ...tree.nodesOf(after)]); let bricks = 0;
  for (let n = 0; n < tree.count; n++) { const slot = tree.word(n, VtNodeWord.dust) & VT_SLOT_MASK; if (slot !== VT_NO_SLOT && tree.word(n, VtNodeWord.levelParent)) { bricks++; expect(theirs.has(n)).toBe(false); expect(slot).toBeLessThan(VT_CLOUD_SLOTS); } } expect(bricks).toBe(s.pool.used());
  // Another scene brings another tree: they come into it with the bricks they have.
  const poured = s.asked.length, table = s.chip.where.slice(); s.home.ground = new VtTree(); expect(s.set.due).toBe(true); expect(s.set.want([eyeAt(1e-6)])).toBe(true); s.set.settle(); expect(s.asked.length).toBe(poured); expect(s.chip.where).toEqual(table);
  // Their nodes and slots are given back.
  const used = s.home.ground.count; s.set.destroy(); expect(s.home.ground.guests.size).toBe(0); expect(s.pool.used()).toBe(0); s.home.ground.addSystem(galaxy); expect(s.home.ground.count).toBeLessThanOrEqual(used);
}, 300000);
it('a full pool keeps the coarse bricks, and what no eye wants makes room', async () => {
  const s = stand(), held: number[] = []; for (let slot = s.pool.alloc(); slot !== null; slot = s.pool.alloc()) held.push(slot); for (const x of held.slice(0, 12)) s.pool.free(x);
  await s.set.whole(eyeAt(1e-6)).catch(() => {}); expect(s.pool.used()).toBe(VT_CLOUD_SLOTS);
}, 20000);
it('a worker that gives no answer is not asked for ever', async () => {
  const s = stand(); s.wait(Promise.reject(new Error('the worker is gone'))); await expect(s.set.whole(eyeAt(1e-6))).rejects.toThrow('the worker is gone'); const n = s.asked.length; s.set.want([eyeAt(1e-6)]); expect(s.asked.length).toBe(n);
}, 20000);
