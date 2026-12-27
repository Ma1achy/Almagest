import { describe, expect, it } from 'vitest';
import python from './index.python.json';
import { addressRow, mpcOf, NOW, openCatalogue, placeOf, Sky } from '../../../src/universe/catalogue/index';
import * as co from '../../../src/universe/time/cosmology';
import * as det from '../../../src/universe/det';
import { sample } from '../../../src/universe/address/field';
import { ENTRY_BYTES, KNOTS, type Address, type Cone, type FarEntries, type Place, type Vec3 } from '../../../src/universe/interface';
import { clear, floats, noise, room } from '../../../src/universe/kernels';
import { orbit, family, momentAt, T_NOW } from '../../../src/universe/catalogue/members';
import { hydrogen } from '../../../src/universe/time/light';
import scenes from '../../../src/universe/scenes.json';
import { hashCell, oneNoise } from '../../../src/universe/noise';
import { HOME as HOME_GALAXY } from '../../../src/session/universe';
import { Pool, type Post } from '../../../src/universe/web/pool';
import { serve } from '../../../src/universe/worker';
import { haloPath } from '../../../src/universe/census/galaxy';
import { Web } from '../../../src/universe/web/tree';

const HOME: Place = { cell: [96, 224, 96], offset: [0, 0, 0] };
const sky = openCatalogue(), web = new Web(1);
const cone = (magnitude: number, more: Partial<Cone> = {}): Cone => ({ etaNow: co.ETA_NOW, s: 1, origin: HOME, apex: HOME, axis: [1, 0.2, 0.1], cosHalf: Math.cos(0.12), chi: [0, 150], cut: { magnitude }, ...more });
const rows = (e: FarEntries) => new Map(Array.from({ length: e.count }, (_, i) => [`${e.name[2 * i]},${e.name[2 * i + 1]}`, i]));
const local = (): Post => { const w: Post = { postMessage: m => void answer(m as never), onmessage: null }, answer = serve(r => setTimeout(() => w.onmessage?.({ data: structuredClone(r) }), 0)); return w; };
/** All that must agree about one galaxy, as text. */
const bits = (e: FarEntries, i: number) => [Array.from(e.light.subarray(8 * i, 8 * i + 8)), e.eta[i], Array.from(e.address.subarray(7 * i, 7 * i + 7)), Array.from(e.offset.subarray(3 * i, 3 * i + 3)), Array.from(new Uint8Array(e.gpu, i * ENTRY_BYTES, ENTRY_BYTES)).filter((_, b) => b !== 19)].join('|');

describe('the web is the one of the Python', () => {
  it('has its own exact exp, log, sin and cos', () => {
    for (let i = 0; i < 2000; i++) {
      const x = -40 + 0.04 * i + 1e-3;
      expect(Math.abs(det.exp(x) / Math.exp(x) - 1)).toBeLessThan(1e-14); expect(Math.abs(det.log(Math.exp(x)) - x)).toBeLessThan(2e-14);
      expect(Math.abs(det.sin(x) - Math.sin(x))).toBeLessThan(2e-14); expect(Math.abs(det.cos(x) - Math.cos(x))).toBeLessThan(2e-14);
    }
  });
  it('keeps time, distance, growth and power within 1e-4', () => {
    const near = (a: number, b: number) => expect(Math.abs(a / b - 1)).toBeLessThan(1e-4);
    python.z.forEach((z, i) => { near(co.growth(z), python.growth[i]!); near(co.ageAt(z), python.age[i]!); if (z) near(co.chiAt(z), python.chi[i]!); });
    python.k.forEach((k, i) => near(co.power(k), python.P[i]!)); python.M.forEach((m, i) => near(co.sigmaM(m), python.sigma[i]!));
  });
  it('uses the shared noise, bit for bit, in names and in blocks', () => {
    python.noise4.forEach((v, i) => expect(oneNoise(-3, 5 + (i >> 2), 1000 + (i & 3), 4, 1)).toBeCloseTo(v, 5));
    clear(); const p = room(4096); noise(p, -5, 3, 1000, 16, 9, 1);
    const f = floats(p, 4096);
    for (let i = 0; i < 4096; i += 7) expect(Math.abs(f[i]! - oneNoise(-5 + (i >> 8), 3 + ((i >> 4) & 15), 1000 + (i & 15), 9, 1))).toBeLessThan(1e-6);
  });
  it('gives the same density and pull: within 0.002 of the rms, 0.02 Mpc', () => {
    const k = web.knot(9, [1, -2, 1]), at = [[0, 0, 0], [3, 5, 1], [7, 7, 7], [2, 6, 4]] as const;
    for (let c = 0; c < 4; c++) at.forEach(([x, y, z], i) => expect(Math.abs(sample(k.total, c, 64 + x, -128 + y, 64 + z) - python.linear[4 * c + i]!)).toBeLessThan(c ? 0.02 : 0.005));
  });
  it('finds the same haloes: over 95 in 100 in the same cell, born within 0.3 %, moved within 0.02 Mpc', () => {
    const k = web.knot(9, [1, -2, 1]), found = new Map(k.patches.map(({ i }, q) => [[...[0, 1, 2].map(a => k.peaks.cell[3 * i + a]! + k.cell[a]! * 64), k.peaks.radius[i]!.toFixed(3)].join(), [i, q] as const]));
    let same = 0;
    for (const [x, y, z, R, D, ...p] of python.haloes as number[][]) {
      const f = found.get([x, y, z, R!.toFixed(3)].join());
      if (!f) continue;
      same++; expect(Math.abs(k.peaks.born[f[0]]! / D! - 1)).toBeLessThan(3e-3);
      for (let a = 0; a < 3; a++) { expect(Math.abs(k.pull[3 * f[1] + a]! - p[a]!)).toBeLessThan(0.02); expect(Math.abs(k.pull2[3 * f[1] + a]! - p[3 + a]!)).toBeLessThan(0.6); }
    }
    expect(same / python.haloes.length).toBeGreaterThan(0.95);
  });
  it('gives every cell of every family its own name, far from the origin too', () => {
    const seen = new Set<string>();
    for (let f = 0; f < 8; f++) for (let x = -8; x < 8; x++) for (let y = 0; y < 8; y++) for (const z of [0, 1, 1e10]) { const n = hashCell(1, f, x, y, z); seen.add(`${n.hi},${n.lo}`); }
    expect(seen.size).toBe(8 * 16 * 8 * 3);
    expect(hashCell(1, 25, -3, 5, 1000)).toEqual(hashCell(1, 25, -3, 5, 1000));
  });
}, 60000);

describe('one galaxy, whoever asks', () => {
  it('is the same to the last bit by cone, by radius and by address', () => {
    const e = sky.look(cone(15.5)), clock = cone(0);
    expect(e.count).toBeGreaterThan(10);
    let met = 0;
    for (let i = 0; i < Math.min(e.count, 12); i++) {
      const at = addressRow(e, i), r = sky.recordNow(at, e.eta[i]!);
      expect(Math.fround(r.galaxy.seen.r)).toBe(e.light[8 * i + 4]); expect(Math.fround(r.galaxy.seen.fuv)).toBe(e.light[8 * i]);
      expect(r.galaxy.name).toEqual({ hi: e.name[2 * i], lo: e.name[2 * i + 1] });
      const near = sky.around(r.place, 0.05, clock, 4e9), j = rows(near).get(`${e.name[2 * i]},${e.name[2 * i + 1]}`);
      expect(j).toBeDefined(); expect(bits(near, j!)).toBe(bits(e, i)); met++;
    }
    expect(met).toBeGreaterThan(9);
  });
  it('does not depend on the order in which tiles are made', () => {
    const other = new Sky({ hostRoom: 5e6, fieldRoom: 30e6 });
    // far corner first, with little room
    other.around({ cell: [120, 200, 110], offset: [0, 0, 0] }, 2, NOW, 3e11);
    const a = other.around(HOME, 8, NOW, 1e11), b = sky.around(HOME, 8, NOW, 1e11);
    expect(a.count).toBe(b.count); expect(a.count).toBeGreaterThan(3);
    for (let i = 0; i < a.count; i++) expect(bits(a, i)).toBe(bits(b, i));
  });
  it('does not change across a border of tiles', () => {
    // a corner shared by eight tiles of every level from 9 to 12
    const at = (d: number): Place => placeOf([128 + d, 192 + d, 128 + d]), a = sky.around(at(-1e-6), 5, NOW, 3e10), b = sky.around(at(1e-6), 5, NOW, 3e10), m = rows(b);
    expect(a.count).toBeGreaterThan(5); expect(Math.abs(a.count - b.count)).toBeLessThan(2); expect(m.size).toBe(b.count);
    for (const [name, i] of rows(a)) { const j = m.get(name); if (j !== undefined) expect(bits(a, i)).toBe(bits(b, j)); }
  });
  it('is the same from one worker or three', async () => {
    const c = cone(14.5, { chi: [0, 60] }), whole = sky.look(c), pool = new Pool(3, local), parts = await pool.look(c);
    expect(whole.count).toBeGreaterThan(2); expect(parts.count).toBe(whole.count);
    expect(Buffer.from(parts.gpu).equals(Buffer.from(whole.gpu))).toBe(true); expect(Array.from(parts.offset)).toEqual(Array.from(whole.offset));
  });
  it('is the same found tile by tile, by one worker or three, and stops when it is told to', async () => {
    const c = cone(14.5, { chi: [0, 60] }), whole = sky.look(c), one = [...sky.stream(c)], pool = new Pool(3, local), many: FarEntries[] = [];
    await pool.stream(c, e => { many.push(e); });
    for (const parts of [one, many]) {
      expect(parts.reduce((s, e) => s + e.count, 0)).toBe(whole.count); const at = rows(whole);
      for (const e of parts) for (const [name, i] of rows(e)) expect(bits(e, i)).toEqual(bits(whole, at.get(name)!));
    }
    const stop = new AbortController(); let heard = 0;
    await pool.stream(c, () => { heard++; stop.abort(); }, stop.signal); expect(heard).toBe(1);
    expect((await pool.look(c)).count).toBe(whole.count);
  });
  it('gives the haloes of a ball, heavy levels first, each once, at the place and address of its central galaxy', async () => {
    const parts = [...sky.haloes(HOME, 30, cone(0), 1e12)], n = parts.reduce((s, p) => s + p.count, 0), levels = parts.map(p => p.level);
    expect(levels).toEqual([...levels].sort((a, b) => a - b)); expect(n).toBeGreaterThan(20);
    const galaxies = sky.around(HOME, 30, cone(0), 1e12), central = new Map(Array.from({ length: galaxies.count }, (_, i) => i).filter(i => galaxies.address[7 * i + 5] === -1).map(i => [galaxies.address.subarray(7 * i, 7 * i + 5).join(), i]));
    const seen = new Set<string>(); let both = 0;
    for (const p of parts) for (let i = 0; i < p.count; i++) {
      const key = p.address.subarray(5 * i, 5 * i + 5).join(); expect(seen.has(key)).toBe(false); seen.add(key);
      // 200 times the mean density: .31 of the critical one, 4.0e10 Suns a cubic Mpc.
      expect(p.logMass[i]).toBeGreaterThanOrEqual(12 - 1e-6); expect(4 / 3 * Math.PI * p.radius[i]! ** 3 * 200 * 3.95e10 / 10 ** p.logMass[i]!).toBeCloseTo(1, 1);
      const g = central.get(key); if (g === undefined) continue;
      both++; const cell = new DataView(galaxies.gpu); for (let a = 0; a < 3; a++) expect(p.cell[3 * i + a]! + p.offset[3 * i + a]! - cell.getInt32(64 * g + 4 * a, true) - galaxies.offset[3 * g + a]!).toBeCloseTo(0, 6);
    }
    expect(both).toBe(central.size);
    const pool = new Pool(3, local); let many = 0; await pool.haloes(HOME, 30, cone(0), 1e12, p => { many += p.count; }); expect(many).toBe(n);
  });
  it('comes back from a saved file unchanged, without the web', () => {
    const c = cone(14.5, { chi: [0, 60] }), a = sky.look(c), b = new Sky();
    b.load(sky.save()); const e = b.look(c);
    expect(b.web.made).toBe(0); expect(Buffer.from(e.gpu).equals(Buffer.from(a.gpu))).toBe(true);
  });
}, 60000);

describe('nothing is missed, lost or suddenly there', () => {
  it('lists every galaxy over the cut that a full scan finds', () => {
    const far = 9, e = rows(sky.look(cone(17, { cosHalf: -1, chi: [0, far] }))), all = sky.around(HOME, far, cone(0), 4e9);
    let over = 0;
    const lights = sky.look(cone(40, { cosHalf: -1, chi: [0, far] }));
    expect(lights.count).toBeGreaterThanOrEqual(all.count * 0.98);
    for (let i = 0; i < lights.count; i++) if (lights.rank[i]! <= 17) { over++; expect(e.has(`${lights.name[2 * i]},${lights.name[2 * i + 1]}`)).toBe(true); }
    expect(over).toBe(e.size); expect(rows(lights).size).toBe(lights.count); expect(over).toBeGreaterThan(5);
  });
  it('gives the same after a small move as after a new walk', () => {
    const c = cone(15.5), moved = { ...c, apex: { cell: HOME.cell, offset: [1.2e5, -4e4, 3e4] as Vec3 }, axis: [1, 0.22, 0.11] as Vec3 };
    sky.look(c); const quick = sky.look(moved), fresh = new Sky(); fresh.load(sky.save()); const slow = fresh.look(moved);
    expect(quick.count).toBe(slow.count); expect(Buffer.from(quick.gpu).equals(Buffer.from(slow.gpu))).toBe(true);
  });
  it('has a finite mean light at every epoch, and none before the first stars', async () => {
    const m = await new Sky().mean({ magnitude: 20 });
    expect(m.length).toBe(KNOTS.length * 8); expect(m.every(v => Number.isFinite(v) && v >= 0)).toBe(true);
    KNOTS.forEach((z, k) => { if (z > 20) expect(m[8 * k + 4]).toBe(0); else if (z > 0.5 && z < 12) expect(m[8 * k + 4]).toBeGreaterThan(0); });
  });
  it('keeps a galaxy in view while its disc is, though its middle has left', () => {
    const e = sky.around(HOME, 14, cone(0), 5e11), i = Array.from({ length: e.count }, (_, q) => q).find(q => e.address[7 * q + 5] === -1)!, r = sky.recordNow(addressRow(e, i), e.eta[i]!), x = mpcOf(r.place);
    // the camera 50 kpc from it, looking away by a little more than the view is wide
    const half = 0.5, size = 6 * r.galaxy.radius / 1000 * (1 + r.galaxy.z), dist = 0.05, seen = (off: number) => rows(sky.look(cone(12, { apex: placeOf([x[0] - dist * Math.cos(off), x[1] - dist * Math.sin(off), x[2]]), axis: [1, 0, 0], cosHalf: Math.cos(half), chi: [0, 1] }))).has(`${r.galaxy.name.hi},${r.galaxy.name.lo}`);
    const edge = size >= dist ? Math.PI : half + Math.asin(size / dist);
    expect(seen(0)).toBe(true); expect(seen(half + 0.1 * (Math.min(edge, 3) - half))).toBe(true);
    if (edge < 3) expect(seen(edge + 0.1)).toBe(false);
  });
  it('moves every member without a jump, through its falling in', () => {
    const path = haloPath(3e13, 0, 1), name = { hi: 5, lo: 6 };
    let checked = 0;
    for (const m of family(name, path, momentAt(0), 1e11)) if (m.from && m.slots.length === 1) {
      const z = m.from.z, a = orbit(m.from, path, { ...momentAt(z * 1.0001), t: m.from.t - 1e-5 }), b = orbit(m.from, path, { ...momentAt(z * 0.9999), t: m.from.t + 1e-5 });
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(0.02); checked++;
    }
    expect(checked).toBeGreaterThan(5);
  });
  it('loses a galaxy only by merging as time runs', () => {
    const at = rows(sky.around(HOME, 6, NOW, 2e11)), e = sky.around(HOME, 6, NOW, 2e11), before = sky.around(HOME, 12, { ...NOW, etaNow: co.ETA_NOW - 40 }, 1e11), then = rows(before);
    for (const [name, i] of at) { expect(then.has(name)).toBe(true); const j = then.get(name)!; expect(Math.abs(Math.log10(before.light[8 * j + 7]! / e.light[8 * i + 7]!))).toBeLessThan(0.5); }
  });
  it('adds up: listed light and mean light together do not depend on the cut', async () => {
    const small = new Sky(), k = 0, s = small.sampleAt(k);
    let whole = 0;
    for (let i = 0; i < s.weight.length; i++) whole += s.weight[i]! * s.light[8 * i + 4]!;
    const sum = async (flux: number) => {
      const below = (await small.mean({ flux }, 100))[8 * k + 4]!;
      let above = 0;
      for (let i = 0; i < s.weight.length; i++) { const f = Math.max(0, Math.min(1, s.light[8 * i + 4]! / (4 * Math.PI * 1e4) / flux - 1)); above += s.weight[i]! * s.light[8 * i + 4]! * f * f * (3 - 2 * f); }
      return (below + above) / whole;
    };
    // the mean table works out 40 epochs: only the first is needed here
    small.sampleAt = () => s;
    for (const f of [1e3, 1e4, 1e5]) expect(await sum(f)).toBeCloseTo(1, 3);
  });
}, 60000);

describe('light on its way', () => {
  it('loses to hydrogen only what lies between galaxy and camera', () => {
    expect(hydrogen(0.6166, 8)).toBeLessThan(1e-3); expect(hydrogen(0.6166, 8, 8)).toBe(1); expect(hydrogen(0.6166, 2)).toBe(1);
    // in between it only falls with the way
    let last = 1;
    for (let c = 7.9; c > 0; c -= 0.4) { const h = hydrogen(0.6166, 8, c); expect(h).toBeLessThanOrEqual(last * 1.0001 + 0.2); last = h; }
  });
  it('keeps its named scenes: each galaxy is still there', () => {
    // Home is the larger spiral of `group`: both move when the universe changes (tools/objects/universe/README.md).
    expect(HOME_GALAXY).toEqual(scenes.find(s => s.name === 'group')!.at);
    const group = scenes.find(s => s.name === 'group')!, r = new Sky().recordNow(group.at as Address, co.ETA_NOW);
    expect(r.galaxy.kind).toBe(group.numbers.kind); expect(Math.log10(r.galaxy.stars)).toBeCloseTo(group.numbers.logStars as number, 1);
    expect(scenes.map(s => s.name)).toEqual(expect.arrayContaining(['cluster', 'compact-group', 'merger', 'wall', 'void', 'z2', 'z8', 'dark-ages', 'first-light', 'path']));
  });
}, 60000);

describe('groups, search and edits', () => {
  it('has a partner to fly to for a galaxy about to merge', async () => {
    const e = sky.around(HOME, 14, NOW, 5e10);
    let pairs = 0;
    for (let i = 0; i < e.count && pairs < 2; i++) {
      const at = addressRow(e, i);
      if (at.path.length > 1) continue;
      const p = await sky.pair(at);
      if (!p) continue;
      const r = sky.recordNow(p.other, co.ETA_NOW), me = sky.recordNow(at, co.ETA_NOW);
      const d = mpcOf(r.place).map((v, a) => v - mpcOf(me.place)[a]!);
      for (let a = 0; a < 3; a++) expect(d[a]).toBeCloseTo(p.orbit[a]!, 2);
      pairs++;
    }
    expect(pairs).toBeGreaterThan(0);
  });
  it('finds by wish, by name, and hides or changes by edit', async () => {
    const at: Address = await sky.pick({ logStars: [10, 11.5], reach: 60 }, HOME), r = sky.recordNow(at, co.ETA_NOW);
    expect(Math.log10(r.galaxy.stars)).toBeGreaterThan(10);
    expect(await sky.locate(r.galaxy.name)).toEqual(at);
    sky.edits([{ id: 'a', at, hide: true }]);
    expect(() => sky.recordNow(at, co.ETA_NOW)).toThrow();
    sky.edits([{ id: 'a', at, set: { bar: 0.9 } }]);
    expect(sky.recordNow(at, co.ETA_NOW).galaxy.bar).toBe(0.9);
    sky.edits([]);
    expect(sky.recordNow(at, co.ETA_NOW).galaxy).toEqual(r.galaxy);
  });
  it('knows the time of every place on the three clocks', () => {
    const near = sky.around(HOME, 4, NOW, 1e11), late = sky.around(HOME, 4, { etaNow: co.ETA_NOW, s: 1, origin: HOME }, 1e11);
    for (let i = 0; i < near.count; i++) expect(near.eta[i]).toBe(co.ETA_NOW);
    for (let i = 0; i < late.count; i++) expect(co.ETA_NOW - late.eta[i]!).toBeLessThan(6);
    expect(T_NOW).toBeCloseTo(13.79, 1);
  });
}, 60000);
