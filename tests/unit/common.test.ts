// How common imagined life and peoples are (universe/common.ts): which worlds have any, and that the settings travel.
import { describe, expect, it } from 'vitest';
import { childOf } from '../../src/core/chain';
import { fromSaved, readHash, placeHash, readPlace, toSaved, writePlace, WORLD, type PlaceRecord } from '../../src/names/place';
import { decodeStateFromHash, encodeStateToHash } from '../../src/photometric/export';
import type { PersistentGalaxyState } from '../../src/photometric/types';
import { defaultSessionState } from '../../src/session/renderer-session';
import { fromFile, readMade, toFile } from '../../src/ui/universes';
import { carried, carriedBy, commonIn, KINDS, MOST, NONE, setCommon, share, withLife } from '../../src/universe/common';
import { makeSystem } from '../../src/universe/systems/make';
import { rig } from './interface/rig';

const worlds = Array.from({ length: 20000 }, (_, i) => childOf(i, 'world')), steps = [0, .01, .1, .35, .5, .8, 1], both = (x: number) => ({ imagined: x, peoples: x });
const state = (more: object = {}): PersistentGalaxyState => { const s = defaultSessionState(800, 600, 'spiral'); return { version: 'galaxy-jepa-s0-v5', params: s.params, obs: { ...s.obs, ...more }, camera: s.camera }; };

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
    const { engine, session } = rig(), frame = () => session.starSystem.update(); engine.loadScene('system:7'); const was = engine.record!, plain = JSON.stringify(was); expect(plain).not.toContain('carries');
    engine.setCommon({ imagined: 1 }); frame(); expect(engine.record!.bodies.every(b => b.carries?.imagined !== undefined && b.carries.peoples === undefined)).toBe(true); expect(engine.common).toEqual({ imagined: 1, peoples: 0 });
    engine.setCommon({ imagined: 0 }); frame(); expect(JSON.stringify(engine.record)).toBe(plain);
  });
});
