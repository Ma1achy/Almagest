import { valueOf } from '../../names/value';
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { PRESETS } from '../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { detectionLimit } from '../../../../src/makers/cosmos/galaxy/subsystems/stars/members';
import type { ProceduralGalaxyParams } from '../../../../src/makers/cosmos/galaxy/types';
import { ensureParamDefaults, makeDefaultObs } from '../../../../src/engine/render/camera/defaults';
import { Universe, type Host } from '../../../../src/session/universe';
import { divideSky, Picture } from '../../../../src/session/sky/picture';
import { SkySearch } from '../../../../src/session/sky/search';
import { pickRows } from '../../../../src/universe/catalogue/index';
import { packSky, unpackSky } from '../../../../src/universe/sky/opening';
import { Found, FADE_IN_MS } from '../../../../src/universe/catalogue/light/found';
import { HOME } from '../../../../src/universe/address/home';
import type { Cone, Vec3 } from '../../../../src/universe/interface';
import { TODAY } from '../../../../src/universe/time/now';
import { Pool, type Call } from '../../../../src/universe/web/pool';
import { HEADER_BYTES, keyOf, SKY_ROOM, type View } from '../../../../src/universe/sky/index';
import { LIST_BYTES } from '../../../../src/universe/sky/budget';
import { fieldReport, wholeSky } from '../../../../src/universe/address/field-survey';
import { entries, fake, KEPT, record } from '../fake';

const at = record(HOME).place, eye: Vec3 = [0,0,0], axis: Vec3 = [0,0,-1];
const waves = [.797339, .580926, .434162];
const sample = () => {
  const e = entries(), v = new DataView(e.gpu);
  e.rank.set([18, 21, 24, 27]);
  for (let i = 0; i < 4; i++) {
    const d = [1, 4, 500, 2800][i]!;
    for (let j = 0; j < 3; j++) v.setInt32(i * 64 + 4 * j, at.cell[j]! - (j === 2 ? d : 0), true);
    e.offset.set([.0001 * (i + 1), 0, 0], 3 * i);
  }
  return e;
};
const picture = (cut: number, focal = 800, bytes = SKY_ROOM, full = new Set<string>()) => {
  let now = 0;
  const store = new Found(at, () => now);
  store.add(sample(), eye);
  now = FADE_IN_MS;
  const list = [...store.list], view: View = { width: 512, height: 512, eye, focal,
    axes: [[1,0,0],[0,1,0],[0,0,1]], rotation: [1,0,0,0,1,0,0,0,1] };
  const split = divideSky(list, store, 0, [0,1,2,3], full, eye, focal, cut, true), picture = new Picture();
  const sky = picture.draw(view, list, { ...split, key: 'picture' }, full, waves, HEADER_BYTES / 16,
    { key: '', nmgyPerArcsec2: [0,0,0] }, 31, bytes, { key: 'points', middle: eye, unitMpc: .001, reach2: 1 });
  const report = fieldReport(picture.inspect()!);
  return { ...report, limited: picture.limited, total: report.listedNmgy.map((n,i) => n + sky.mean[i]! * report.areaArcsec2) };
};

it('accounts for the same light in each channel at any cut, even when profile storage runs out', () => {
  const all = picture(31);
  expect(all.forms.point).toBeGreaterThan(0);
  expect(all.forms.profile).toBeGreaterThan(0);
  expect(all.drawn).toBe(4);
  expect(picture(31, 800, 16).limited).toBe(true);
  for (const part of [picture(11), picture(18.2), picture(24.2), picture(31,800,16)]) {
    expect(part.even).toBeGreaterThan(0);
    expect(part.drawn + part.even).toBe(4);
    part.total.forEach((flux, i) => expect(flux / all.total[i]!).toBeCloseTo(1, 6));
  }
});

it('keeps the centres under a longer lens, distinguishes full from profiles and counts once at a bin edge', () => {
  const a = picture(31), b = picture(31, 30000, SKY_ROOM, new Set([a.marks[0]!.key]));
  expect(b.marks.map(m => m.key)).toEqual(a.marks.map(m => m.key));
  expect(b.forms.full).toBe(1);
  expect(b.drawn).toBe(4);
  expect(b.bins.reduce((n, x) => n + x.count, 0)).toBe(4);
  expect(b.bins.filter(bin => bin.source === 'HDF-S F606W fit').reduce((n,x) => n + x.observedDeg2!,0)).toBeCloseTo(1313400);
  const store = new Found(at);
  store.add(sample(), eye);
  const map = wholeSky(store.list, eye, keyOf(HOME), Infinity);
  expect(map).toHaveLength(3);
  expect(map.every(m => m.key !== keyOf(HOME) && Math.hypot(m.x,m.y) <= 1)).toBe(true);
});

it('keeps the brightest in the same order under a byte limit for any worker order', async () => {
  const result = async (workers: number, reverse: boolean) => {
    let next = 0;
    const pool = new Pool(workers, () => {
      const id = next++;
      return fake([], () => pickRows(sample(), (reverse ? [3,2,1,0] : [0,1,2,3]).filter(i => i % workers === id)));
    });
    const store = new Found(at), search = new SkySearch(pool, { skyBudgetBytes: 2 * LIST_BYTES }, TODAY, s=>s, ()=>{}, e=>{throw Error(e);});
    await vi.waitFor(() => {
      search.follow(store, { at, eye, axis, half: .1 }, .001, 1e6, .1, true, ()=>{});
      expect(search.status(store.size,false)).toMatchObject({ pending: false, reached: 'bytes', listBytes: 2*LIST_BYTES });
    }, { timeout: 10_000, interval: 1 });
    search.close();
    pool.close();
    return store.list.map(s=>s.rank);
  };
  for (const slow of [false,true]) {
    // On a slow machine every look at the clock finds the allowance spent.
    let ms = 0;
    const clock = slow ? vi.spyOn(performance, 'now').mockImplementation(() => ms += 1) : undefined;
    try {
      for (const n of [1,2,3,4]) for (const reverse of [true,false]) expect(await result(n,reverse)).toEqual([18,21]);
    } finally { clock?.mockRestore(); }
  }
});

it('uses the detector above the forecast and reports an expired time budget without claiming the field', async () => {
  const pool = new Pool(1, () => fake()), store = new Found(at);
  const search = new SkySearch(pool, { skyBudgetMs: 20 }, TODAY, s=>s, ()=>{}, e=>{throw Error(e);});
  const instrument = new Float32Array(28);
  instrument[17] = 10;
  const follow = () => {
    search.detect(detectionLimit(instrument,4));
    search.follow(store, { at, eye, axis, half: 1 }, .01, 1e6, .05, true, ()=>{});
    return search.goal;
  };
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
  try {
    const wide = follow();
    instrument[27] = 1000;
    expect(follow()).toBeGreaterThan(wide);
    clock.mockReturnValue(21);
    follow();
    expect(search.status(store.size,false)).toMatchObject({ pending: false, reached: 'time', completeTo: -Infinity });
  } finally { clock.mockRestore(); search.close(); pool.close(); }
});

it('takes the surroundings of every guest from the catalogue at its address, even with the sky hidden', async () => {
  for (const slow of [false, true]) {
    let ms = 0;
    const clock = slow ? vi.spyOn(performance, 'now').mockImplementation(() => ms += 1) : undefined;
    try {
      const asked: Call[] = [];
      for (const seed of [1,7]) {
        const params = ensureParamDefaults(structuredClone(PRESETS.spiral) as ProceduralGalaxyParams);
        const h: Host = { params: { ...params, seed }, camera: defaultCamera(), obs: { ...makeDefaultObs(), enableDeepField: false },
          qualityTier: 'desktop_96k', renderer: { universe: null, canPrepare: false, sceneState: () => 'shown' },
          markDirty() {}, markModelDirty() {}, setCameraMode() {} };
        const u = new Universe(h, () => fake(asked), 1);
        await u.open();
        for (let j = 0; j < 10 && !u.companions().length; j++) { u.tick(0); await Promise.resolve(); }
        const cone = asked.filter(c => c.method === 'look').at(-1)!.args[0] as Cone;
        expect(cone.apex).toEqual(at);
        expect(cone.cut.magnitude).toBe(Infinity);
        expect(asked.filter(c => c.method === 'stream')).toEqual([]);
        expect(u.companions().map(s=>s.key).sort()).toEqual([keyOf(KEPT[1]!.at), keyOf(KEPT[3]!.at)].sort());
        expect(u.catalogue().list.map(s=>s.key).sort()).toEqual(KEPT.map(s=>keyOf(s.at)).sort());
        u.close();
      }
    } finally { clock?.mockRestore(); }
  }
});

it('does not move a galaxy across the exposure cut when packing the first sky', () => {
  const e = sample();
  e.rank.set([30.2998,30.3001,24.4999,24.5001]);
  expect(valueOf(unpackSky(packSky({ entries:e, from: at, looks: [] }))).entries.rank).toEqual(e.rank);
});

it('asks for a missing all-sky map at the same eye without repeating the deep cone', async () => {
  const calls: Call[] = [];
  const pool = new Pool(1, () => fake(calls)), store = new Found(at);
  store.answered({ eye, axis, half: .001, magnitude: 31 });
  const search = new SkySearch(pool, {}, TODAY, s=>s, ()=>{}, e=>{throw Error(e);});
  search.measuredDepth = 30.3;
  const tick = () => search.follow(store, { at, eye, axis, half: .0007 }, 1e-6, 1e6, .05, true, ()=>{});
  tick();
  await vi.waitFor(() => {
    tick();
    expect(search.status(store.size,false)).toMatchObject({ completeTo: 31, allSkyTo: 14, pending: false });
  }, { timeout: 10_000, interval: 1 });
  const cones = calls.filter(c => c.method === 'stream').map(c => c.args[0] as Cone);
  expect(cones).toHaveLength(1);
  expect(cones[0]).toMatchObject({ apex: at, origin: at, cosHalf: -1, cut:{ magnitude:14 } });
  expect(search.status(store.size,false)).toMatchObject({ completeTo: 31, allSkyTo: 14 });
  search.close();
  pool.close();
});

it('puts the shipped home field inside the scatter of three independent catalogue sightlines', () => {
  const sky = valueOf(unpackSky(readFileSync('src/universe/sky/opening.bin')));
  const store = new Found(sky.from, () => 0);
  store.add(sky.entries, eye);
  for (const look of sky.looks) store.answered({ ...look, eye });
  const list = store.list;
  const half = Math.atan(Math.SQRT2 * Math.tan(Math.sqrt(11) * Math.PI / 21600));
  expect(store.depth(eye, axis, half)).toBeGreaterThanOrEqual(30.3);
  expect(store.depth(eye, axis, Math.PI)).toBeGreaterThanOrEqual(14);
  const marks = list.filter(g => {
    const [x,y,z] = g.at;
    return g.key !== keyOf(HOME) && Math.max(Math.abs(x),Math.abs(y)) < -z * Math.tan(half) / Math.SQRT2;
  });
  // source: tools/universe/deep-survey.ts and positions.ts, seeds 1–3 in REPORT.md, mean and sample standard deviation.
  expect(Math.abs(marks.filter(s => s.rank < 30.3).length - 3800.33)).toBeLessThan(155.26);
  expect(Math.abs(marks.filter(s => s.rank >= 23.5 && s.rank < 28.5).length - 1540)).toBeLessThan(45.03);
  expect(new Set(marks.map(m => m.key)).size).toBe(marks.length);
});

it('keeps stable catalogue order across replies and a change of apparent brightness', () => {
  const store = new Found(at), e = sample();
  store.add(pickRows(e,[2,3,1,0]), eye);
  const keys = () => store.list.map(g => g.key);
  const initial = keys();
  expect(initial).toEqual([...initial].sort());
  e.rank.reverse();
  store.add(e, [0,0,-3000]);
  expect(keys()).toEqual(initial);
});
