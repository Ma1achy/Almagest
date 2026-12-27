// How common imagined life and peoples are (universe/common.ts): which worlds have any, and that the settings travel.
import { describe, expect, it } from 'vitest';
import { defaultCamera } from '../../../../src/core/camera/state';
import { childOf } from '../../../../src/core/chain';
import { PRESETS } from '../../../../src/makers/galaxy/presets/galaxies';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { fromLayers, fromSaved, layersOf, readHash, placeHash, readPlace, toSaved, writePlace, WORLD, type PlaceRecord } from '../../../../src/names/place/index';
import { decodeStateFromHash, encodeStateToHash } from '../../../../src/engine/frame/export';
import type { PersistentGalaxyState } from '../../../../src/makers/galaxy/types';
import type { BareSession } from '../../../../src/session/index';
import { BareTravel } from '../../../../src/session/flight/travel';
import { scenarioState } from '../config/scenario-state';
import { HOME } from '../../../../src/session/universe';
import { fromFile, readMade, toFile } from '../../../../src/ui/universe/list';
import { keyOf } from '../../../../src/universe/catalogue/index';
import { UniverseClock } from '../../../../src/universe/time/clock';
import { barren, carried, carriedBy, commonIn, KINDS, lawful, LAWS, LAW_KEYS, sameLaws, specIn, MOST, NONE, setCommon, share, withLife } from '../../../../src/universe/common';
import { flightFrames } from '../../../../src/universe/time/scene-frames';
import { makeSystem } from '../../../../src/universe/systems/make';
import type { Spec } from '../../../../src/universe/systems/record';

const worlds = Array.from({ length: 20000 }, (_, i) => childOf(i, 'world')), steps = [0, .01, .1, .35, .5, .8, 1], both = (x: number) => ({ imagined: x, peoples: x });
const state = (more: object = {}): PersistentGalaxyState => { const s = scenarioState(800, 600, 'spiral'); return { version: 'galaxy-jepa-s0-v5', params: s.params, obs: { ...s.obs, ...more }, camera: s.camera }; };

describe('which worlds have any', () => {
  it('none at 0, as many as the setting says above it, and a higher one only adds', () => {
    for (const k of KINDS) { let had = new Map<number, number>(); for (const x of steps) { const now = new Map(worlds.flatMap(w => { const s = carriedBy(w, k, both(x)); return s === null ? [] : [[w, s] as const]; })); expect(now.size / worlds.length).toBeCloseTo(MOST[k] * x, 1); for (const [w, s] of had) expect(now.get(w)).toBe(s); had = now; } expect(had.size).toBe(k === 'imagined' ? worlds.length : had.size); }
    expect(worlds.some(w => KINDS.some(k => carriedBy(w, k, NONE) !== null))).toBe(false);
  });
  it('one kind does not tell of the other, and the answer hangs on the world alone', () => {
    const a = worlds.filter(w => carriedBy(w, 'imagined', both(.5)) !== null), b = a.filter(w => carriedBy(w, 'peoples', both(1)) !== null); expect(b.length / a.length).toBeCloseTo(MOST.peoples, 1);
    const w = worlds[7]!, s = carriedBy(w, 'imagined', both(1)); expect(carriedBy(w, 'imagined', { imagined: 1, peoples: 0 })).toBe(s); expect(carriedBy(w, 'peoples', both(1))).not.toBe(s);
    // Worlds that people have seen go by these numbers.
    expect([1, 2, 3].map(x => carriedBy(x, 'imagined', both(1)))).toEqual([948223783,2496916885,3711494350]);
  });
  it('a system is the very same at 0, and else differs by what its bodies say of themselves', () => {
    for (let seed = 1; seed < 60; seed++) {
      const s = makeSystem({ seed, mass: 1, age: 4.6, metals: 0 }); expect(withLife(s, NONE)).toBe(s); const before = JSON.stringify(s), t = withLife(s, { imagined: .4, peoples: 1 }); expect(JSON.stringify(s)).toBe(before);
      expect(JSON.stringify({ ...t, bodies: t.bodies.map(({ carries: _c, ...b }) => { void _c; return b; }) })).toBe(before);
      for (const [i, b] of t.bodies.entries()) { for (const k of KINDS) expect(b.carries?.[k] ?? null).toBe(carried(s, s.bodies[i]!, k, { imagined: .4, peoples: 1 })); if (!b.carries) expect(b).toBe(s.bodies[i]); }
    }
  });
});
describe('the settings belong to the universe', () => {
  it('only shares count, in hundredths, and none is not written', () => {
    for (const x of [undefined, null, NaN, -1, '1', {}, Infinity * 0]) expect(share(x)).toBe(0); expect(share(7)).toBe(1); expect(share(.123)).toBe(.12); expect(share(.29)).toBe(.29);
    const o: { imagined?: number; peoples?: number } = { peoples: .3 }; setCommon(o, { imagined: .5 }); expect(o).toEqual({ imagined: .5 }); setCommon(o, NONE); expect(Object.keys(o)).toEqual([]);
  });
  it('go through a link, and a stranger\'s nonsense does not', () => {
    const go = (more: object) => decodeStateFromHash(encodeStateToHash(state(more), true))!.obs; expect(commonIn(go({ imagined: .35, peoples: 1 }))).toEqual({ imagined: .35, peoples: 1 });
    for (const bad of [{ imagined: 'x', peoples: -2 }, { imagined: 0 }, {}]) { const o = go(bad); expect('imagined' in o || 'peoples' in o).toBe(false); }
    expect(encodeStateToHash(state({ imagined: undefined }), true)).toBe(encodeStateToHash(state(), true));
  });
  it('go through a picture and a short link with the seed, and a place without them sets none', () => {
    const r: PlaceRecord = { world: WORLD, universe: 77, imagined: .07, peoples: .99, scene: { id: 'spiral', seed: 7 }, moment: 5n, camera: { offset: [1, 2, 3], turn: [.5, .5, .5, .5], fov: 12, mode: 'orbit', pivot: [1, 2, 3], about: 'ABCDEF12-abcdefg' } };
    for (const size of ['core', 'whole'] as const) expect(readPlace(writePlace(r, size))!.record).toMatchObject({ universe: 77, imagined: .07, peoples: .99 }); expect(readHash(placeHash(r))!.record).toMatchObject({ imagined: .07, peoples: .99 });
    const { imagined: _i, peoples: _p, ...plain } = r; void _i; void _p; expect(readPlace(writePlace(plain, 'core'))!.record).not.toHaveProperty('imagined');
    const obs = (x: PlaceRecord) => decodeStateFromHash(toSaved(x, state({ imagined: .5 })).hash)!.obs; expect(commonIn(obs(r))).toEqual({ imagined: .07, peoples: .99 }); expect(commonIn(obs(plain))).toEqual(NONE);
    expect(fromSaved({ hash: encodeStateToHash(state({ peoples: .2 }), true), moment: '0' }, 'spiral')).toMatchObject({ peoples: .2 });
  });
  it('are kept with a universe that somebody made', () => {
    const u = readMade({ id: 3, name: 'Two', seed: 9, start: 'spiral', imagined: .4, peoples: 5 })!; expect(u).toMatchObject({ imagined: .4, peoples: 1 }); expect(fromFile(toFile(u))).toMatchObject({ seed: 9, imagined: .4, peoples: 1 }); expect(readMade({ name: 'One', seed: 9, start: 'spiral' })).not.toHaveProperty('imagined');
  });
  it('raised in the engine, the system one is in follows, and undone it is what it was', () => {
    const session = {
      camera: { ...defaultCamera(320, 240), mode: 'fly', flyQuat: [0, 0, 0, 1], flyPos: [0, 0, 1] },
      clock: new UniverseClock(), params: PRESETS.spiral, address: keyOf(HOME),
      changes: new UniverseChanges({ seed: 1 }), flightFrames: () => flightFrames(1),
      gpu: { bodies: null }, flat: { heldStars: () => [] }, markDirty() {},
    };
    const travel = new BareTravel(session as unknown as BareSession, 1), frame = () => travel.stars.update();
    travel.stars.open({ seed: 7, at: [0, 0, 0], light: 1, age: 4.6, metals: 0, mass: 1, star: true });
    const was = travel.stars.system!, plain = JSON.stringify(was); expect(plain).not.toContain('carries');
    setCommon(travel.obs, { imagined: 1 }); frame(); expect(travel.stars.system!.bodies.every(b => b.carries?.imagined !== undefined && b.carries.peoples === undefined)).toBe(true); expect(commonIn(travel.obs)).toEqual({ imagined: 1, peoples: 0 });
    setCommon(travel.obs, { imagined: 0 }); frame(); expect(JSON.stringify(travel.stars.system)).toBe(plain);
    travel.leave();
  });
});
describe('causes that are not ours', () => {
  const specs: Spec[] = Array.from({ length: 700 }, (_, i) => ({ seed: 41000 + i, mass: 1, light: [.02, .3, 1, 1.4][i % 4]!, age: 1 + i % 9, metals: -.1, crowd: 8 })), ours = specs.map(s => makeSystem(s)), planets = (all: typeof ours) => all.reduce((a, s) => a + s.bodies.filter(b => b.kind === 'planet' || b.twin).length, 0);
  it('at ours nothing is written and the very same system is made', () => {
    for (const k of LAW_KEYS) { const l = LAWS[k]; expect(commonIn({ [k]: l.usual })).toEqual(NONE); expect(lawful(k, 'x')).toBe(l.usual); expect(lawful(k, 1e9)).toBe(l.most); expect(lawful(k, -1e9)).toBe(l.least); expect(lawful(k, l.usual)).toBe(l.usual); expect(l.name + l.unit).not.toBe(''); }
    expect(specIn(specs[0]!, NONE)).toBe(specs[0]); expect(barren(NONE)).toEqual([]); expect(sameLaws(NONE, commonIn({ imagined: 1 }))).toBe(true);
  });
  it('planets: none at 0, more at 2, and a star that had some of a sort keeps its place in the draw', () => {
    const at = (x: number) => specs.map(s => makeSystem(specIn(s, commonIn({ planets: x })))), none = at(0), many = at(2), n = planets(ours); expect(planets(none)).toBe(0); expect(barren(commonIn({ planets: 0 }))).toHaveLength(1);
    console.log('PLANETS', n, planets(at(.5)), planets(many)); expect(planets(many)).toBeGreaterThan(1.3 * n); expect(planets(at(.5))).toBeLessThan(.75 * n); expect(JSON.stringify(none[0]!.pairs)).toBe(JSON.stringify(ours[0]!.pairs));
  });
  it('wet worlds: no rocky seas at zero, fewer at a tenth, and the stable orbits for each water supply', () => {
    const at = (x: number) => specs.map(s => makeSystem(specIn(s, commonIn({ wet: x })))), seas = (all: typeof ours) => all.reduce((a, s) => a + s.bodies.filter(b => b.kind === 'planet' && b.make === 'sea').length, 0), none = at(0), many = at(.1);
    expect(seas(none)).toBe(0);
    expect(seas(many)).toBeGreaterThan(0);
    expect(seas(many)).toBeLessThan(.75 * seas(ours));
    expect(barren(commonIn({ wet: 0 }))).toHaveLength(1);

    const orbits = (s: typeof ours[number]) => s.bodies.filter(b => b.kind === 'planet')
      .map(b => ({ seed: b.seed, axisM: b.orbit!.a }));
    const changes = many.flatMap((s, i) => {
      const before = orbits(ours[i]!), after = orbits(s);
      const added = after.filter(p => !before.some(q => p.seed === q.seed));
      const lost = before.filter(p => !after.some(q => p.seed === q.seed));
      expect(after.filter(p => !added.includes(p)), String(s.spec.seed)).toEqual(before.filter(p => !lost.includes(p)));
      return added.length || lost.length ? [{ system: s.spec.seed, before: before.length, added, lost }] : [];
    });
    // source: feedSeeds, retain and settle for the systems above at one tenth of the usual water delivery.
    expect(changes).toEqual([
      { system: 41337, before: 2, added: [{ seed: 2067695830, axisM: 27074000000 }], lost: [{ seed: 3716952200, axisM: 43005400000 }] },
      { system: 41398, before: 11, added: [{ seed: 1149249590, axisM: 49199600000 }], lost: [{ seed: 1393327479, axisM: 36144600000 }] },
      { system: 41620, before: 5, added: [{ seed: 662870306, axisM: 18866100000 }], lost: [] },
    ]);
  });
  it('heavy elements: more of them, more giants', () => {
    const giants = (x: number) => specs.map(s => makeSystem(specIn(s, commonIn({ metals: x })))).reduce((a, s) => a + s.bodies.filter(b => b.make === 'giant' && b.mass > 5e26).length, 0), [few, some, many] = [giants(-1), giants(0), giants(.5)];
    console.log('GIANTS', few, some, many); expect(few).toBeLessThan(.4 * some!); expect(many).toBeGreaterThan(1.5 * some!); expect(specIn(specs[0]!, commonIn({ metals: .5 })).metals).toBe(.4);
  });
  it('each step goes through a link, a short link, a picture\'s layers and a file', () => {
    const base: PlaceRecord = { world: WORLD, universe: 77, imagined: 1, peoples: 1, scene: { id: 'spiral', seed: 7 }, moment: 5n, camera: { offset: [1, 2, 3], turn: [.5, .5, .5, .5], fov: 12, mode: 'orbit', pivot: [1, 2, 3], about: 'ABCDEF12-abcdefg' } };
    for (const k of LAW_KEYS) for (let i = 0; LAWS[k].least + i * LAWS[k].step < LAWS[k].most + LAWS[k].step / 2; i++) {
      const v = lawful(k, LAWS[k].least + i * LAWS[k].step), how = { [k]: v }, want = commonIn({ imagined: 1, peoples: 1, ...how }), r = { ...base, ...how };
      expect(commonIn(readHash(placeHash(r))!.record)).toEqual(want); expect(commonIn(fromLayers(layersOf(r))!.record)).toEqual(want); expect(commonIn(decodeStateFromHash(encodeStateToHash(state(how), true))!.obs)).toEqual(commonIn(how)); expect(commonIn(fromFile(toFile({ id: 1, name: 'a', seed: 9, start: 'spiral', ...how }))!)).toEqual(commonIn(how));
      const cut = layersOf(r); delete (cut as { edits?: Uint8Array }).edits; expect(fromLayers(cut)!.missing.includes('common')).toBe(v !== LAWS[k].usual);
    }
    const plain = layersOf(base); expect(plain.edits.every(x => !x)).toBe(true); expect(fromLayers(plain)!.missing).toEqual([]);
  });
});
