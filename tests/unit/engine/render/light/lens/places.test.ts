import { expect, it } from 'vitest';
import { bentScene, BEFORE_GALAXY, LENS_PLACES, readBent } from '../../../../../../src/engine/render/light/lens/view/places';
import { pointRows, resolvedShare, starSky, CELLS } from '../../../../../../src/engine/render/light/lens/sky/points';
import { compileBandLut } from '../../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import { makeDefaultObs } from '../../../../../../src/engine/render/camera/defaults';
import { RADIATIVE_SPLAT_3D_FLOATS, Word } from '../../../../../../src/makers/cosmos/galaxy/types';
import { SHIFT_ARCHETYPE, SHIFT_FLAGS, SHIFT_PROVENANCE, SplatArchetype } from '../../../../../../src/generated/abi.gen';
import { fedHole } from '../../../../../../src/engine/simulate/worlds/scene';
import { readSystem } from '../../../../../../src/session/star-systems/system';
import { PLACES } from '../../../../../../src/ui/place/index';
import { ROW, spaceRays } from '../../../../../../src/engine/simulate/light/lens/metric';
import { spaceViewOf } from '../../../../../../src/engine/render/light/lens/sky/space-map';

const own = fedHole();
it('has each scene once, and says of the invented that they are', () => {
  expect(new Set(PLACES.map(p => p.id)).size).toBe(PLACES.length);
  for (const p of LENS_PLACES) expect([p.id, p.kind.startsWith('Hypothetical')]).toEqual([p.id, p.bent.kind === 'warp' || p.id.startsWith('dark') || /^Hypothetical/.test(p.note ?? '')]);
});
it('opens each from where its picture was taken, and keeps it in a link', () => {
  for (const p of LENS_PLACES) {
    const s = bentScene(own, p.bent, 0n);
    if (p.world) expect(p.bent).toMatchObject({ world: p.world });
    expect(s.look, p.id).toBeDefined();
    expect(Math.hypot(...s.look!.fwd)).toBeGreaterThan(.1);
    expect(s.spheres.length).toBeGreaterThan(0);
    expect(readBent(JSON.parse(JSON.stringify(p.bent))), p.id).toEqual(p.bent);
    expect(readSystem(JSON.parse(JSON.stringify(PLACES.find(q => q.id === p.id)!.system)))!.bent).toEqual(p.bent);
  }
  expect(readBent({ kind: 'flight', beta: [1, 1, 0] })).toBeNull();
  expect(readBent({ kind: 'space', id: 'none', r: 50, above: 80 })).toBeNull();
  expect(readBent({ kind: 'path', holes: [], balls: [] })).toBeNull();
});
it(
  'stands the hole before the galaxy as in the old picture: 18.1 kpc from its middle, 13.7 above its plane',
  () => { expect(Math.hypot(...BEFORE_GALAXY)).toBeCloseTo(Math.sqrt(329), 6); expect(BEFORE_GALAXY[2]).toBeCloseTo(13.7 / .9925 * .9925, 0); }
);
it('sorts the stars into the cells the shader looks in, each with its light at its distance', () => {
  const n = RADIATIVE_SPLAT_3D_FLOATS,
    records = new Float32Array(3 * n),
    { lut, kExt } = compileBandLut(makeDefaultObs()),
    put = (i: number, at: number[]) => { records.set(at, i * n + Word.pos); records[i * n + Word.log_amp] = 1; records[i * n + Word.quat + 3] = 2; };
  put(0, [1, 0, 0]); put(1, [2, 0, 0]); put(2, [0, 0, -3]); const s = starSky([{ records, count: 3 }], [0, 0, 0], lut, kExt, 1);
  expect(s.count).toBe(3);
  expect(s.cells[CELLS[0] * CELLS[1]]).toBe(3);
  const at = (k: number) => Array.from(s.stars.subarray(8 * k, 8 * k + 8)), near = at(s.stars[3] === 1 ? 0 : 1), far = at(s.stars[3] === 1 ? 1 : 0);
  expect(near[3]).toBe(1);
  expect(near[5]! / far[5]!).toBeCloseTo(4, 4);
  expect(at(2).slice(0, 4)).toEqual([0, 0, -1, 3]);
  expect(starSky([{ records, count: 3 }], [0, 0, 0], lut, kExt, 1, 2.5).count).toBe(1);
});
it('takes from the model\'s own list its points alone, each with the share the detector tells apart, and leaves the dust out of a star measured through it', () => {
  const n = RADIATIVE_SPLAT_3D_FLOATS,
    records = new Float32Array(4 * n),
    u = new Uint32Array(records.buffer),
    { lut, kExt } = compileBandLut(makeDefaultObs()),
    put = (i: number, at: number[], meta: number) => { records.set(at, i * n + Word.pos); records[i * n + Word.log_amp] = 1; u[i * n + Word.meta] = meta; };
  const point = (prov: number, flags = 0) => (SplatArchetype.POINT_STAR << SHIFT_ARCHETYPE | prov << SHIFT_PROVENANCE | flags << SHIFT_FLAGS) >>> 0;
  put(0, [1, 0, 0], point(0)); put(1, [0, 1, 0], point(2)); put(2, [0, 0, 1], SplatArchetype.HII_NEBULA << SHIFT_ARCHETYPE); put(3, [0, 0, 2], point(0, 2));
  records.set([0, 0, 0, 1], 3 * n + Word.quat); records[3 * n + Word.dust_or_neb] = -5; u[3 * n + Word.spec23] = 0xbc00 << 16 >>> 0;
  const rows = pointRows(records, 4); expect([...rows]).toEqual([0, 1, 3]);
  const optics = new Float32Array(64);
  optics.set([1, 1, 1], 16);
  optics[25] = optics[27] = 1;
  const at = (gain: number) => { const o = optics.slice(); o.fill(gain, 16, 19); return { optics: o, pixel: 1 }; },
    seen = (gain: number) => {
      const s = starSky([{ records, count: 4, rows }], [0, 0, 0], lut, kExt, 1, 0, at(gain)),
        one = (d: number) => { for (let i = 0; i < s.count; i++) if (s.stars[8 * i + d] === 1) return [...s.stars.subarray(8 * i + 4, 8 * i + 8)]; return null; };
      return [0, 1, 2].map(one);
    };
  const [plain, member, sun] = seen(1e9);
  expect(member!.slice(0, 3)).toEqual(plain!.slice(0, 3));
  expect(plain![3]).toBe(1);
  expect(sun![3]).toBe(0);
  expect(Math.max(...sun!.slice(0, 3))).toBeGreaterThan(1);
  expect(Math.max(...sun!.slice(0, 3))).toBeLessThan(20);
  const flux = plain!.slice(0, 3),
    sum = flux[0]! + flux[1]! + flux[2]!,
    gain = 25 / sum,
    half = seen(gain);
  expect(resolvedShare(flux, at(gain))).toBeCloseTo(.5, 5);
  expect(half[1]![1]! / half[0]![1]!).toBeCloseTo(.5, 5);
  expect(seen(1e-9)[1]).toBeNull();
});
it('hovers beside the hole where it says so, and does not turn: the shadow from -.50 to 1.23 radians toward the spin, as both old programs have it', () => {
  const edge = (stand: 'rest' | 'turning') => {
    const ways: number[] = [];
    for (let i = 0; i <= 300; i++) { const t = -1.5 + i / 100; ways.push(-Math.cos(t), 0, Math.sin(t)); }
    const { rays } = spaceRays(spaceViewOf({ kind: 'space', id: 'kerr9', r: 5, above: 90, beside: { spin: .95, stand } }), ways)!,
      held = Array.from({ length: 301 }, (_, i) => rays[i * ROW] === 1 ? -1.5 + i / 100 : NaN).filter(x => !Number.isNaN(x));
    return [held[0]!, held[held.length - 1]!];
  };
  expect(edge('rest')[0]).toBeCloseTo(-.5, 1);
  expect(edge('rest')[1]).toBeCloseTo(1.23, 1);
  expect(edge('turning')[0]).toBeCloseTo(.05, 1);
  expect(edge('turning')[1]).toBeCloseTo(1.38, 1);
});
