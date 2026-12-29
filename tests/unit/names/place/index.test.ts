import { valueOf } from '../value';
import { describe, expect, it } from 'vitest';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, type CameraState } from '../../../../src/engine/render/camera/flight/state';
import { decodeStateFromHash, encodeStateToHash } from '../../../../src/engine/render/frame/export';
import { ALL_SCENARIOS } from '../../../../src/makers/cosmos/galaxy/presets/index';
import type { PersistentGalaxyState } from '../../../../src/engine/render/camera/persistent';
import { scenarioState } from '../../engine/run/config/scenario-state';
import type { SavedSystem } from '../../../../src/session/star-systems/system';
import { BORN } from '../../../../src/universe/systems/stars/remnant';
import { starPlace, starSeed } from '../../../../src/universe/address/index';
import { HOME } from '../../../../src/session/universe';
import { fromLayers, fromText, layersOf, placeHash, readHash, readPlace, sceneKeys, toText, WORLD, writePlace, type PlaceRecord, type SavedPlace } from '../../../../src/names/place/index';
import { fromSaved, toSaved } from '../../../../src/names/place/photograph';
import { ROOM } from '../../../../src/names/picture/tile';
import type { Vector3 } from '../../../../src/names/place/where';

let q = 9; const rnd = () => (q = q * 48271 % 2147483647) / 2147483647, to = (n: number) => (rnd() - .5) * 2 * n;
const state = (scene: string, cam: Partial<CameraState> = {}, seed?: number): PersistentGalaxyState => { const s = scenarioState(1512, 860, scene); return { version: 'galaxy-jepa-s0-v5', params: { ...s.params, ...seed !== undefined ? { seed } : {} }, obs: s.obs, camera: { ...s.camera, ...cam } }; };
const saved = (s: PersistentGalaxyState, more: Partial<SavedPlace> = {}): SavedPlace => ({ hash: encodeStateToHash(s, true), moment: '0', ...more });
const half = (h: number) => { const e = h >> 10 & 31, m = h & 1023, s = h & 32768 ? -1 : 1; return s * (e === 0 ? m * 2 ** -24 : (1 + m / 1024) * 2 ** (e - 15)); };
const star = (): SavedSystem => { const at = [to(2), to(2), to(.05)].map(Math.fround) as Vector3, a = Math.fround(-20 + 15 * rnd()), age = Math.min(13.5, Math.max(1e-3, 10 ** (half(15360 + Math.floor(4000 * rnd())+2000) - 9))); return { seed: starSeed(7, starPlace(Math.floor(rnd() * 2 ** 32), at)), mass: 1, light: Math.log1p(Math.exp(a)) * 1e6, age: Number(age.toPrecision(6)), metals: Number(half(rnd() < .5 ? 48000 : 14000).toPrecision(4)), at, star: true, ...rnd() < .8 ? { crowd: Math.floor(32 * rnd()), ...rnd() < .2 ? { dead: BORN[Math.floor(256 * rnd())]! } : {} } : {} }; };
const turn = () => { const v = [to(1), to(1), to(1), to(1)], n = Math.hypot(...v); return v.map(x => x / n) as [number, number, number, number]; };
const samePose = (a: CameraState, b: CameraState, near = 1) => {
  const ea = cameraEye(a), eb = cameraEye(b), fa = cameraFocalPx(a) * (a.digitalZoom ?? 1), fb = cameraFocalPx(b) * (b.digitalZoom ?? 1); expect(Math.hypot(...ea.map((x, i) => x - eb[i]!)) / near * fa).toBeLessThan(.1);
  expect(fb / fa).toBeCloseTo(1, 5); const ra = cameraRotationMatrix(a), rb = cameraRotationMatrix(b); expect(Math.max(...ra.map((x, i) => Math.abs(x - rb[i]!))) * fa).toBeLessThan(.1);
};

describe('the core of a place', () => {
  it('a star of the galaxy, a frame on a planet and any moment fit, and the system comes back to the last digit', () => {
    let small = 0;
    for (let i = 0; i < 400; i++) {
      const s = star(), r: PlaceRecord = { world: WORLD, scene: { id: 'milky_way', seed: 1719 }, system: s, moment: BigInt(Math.floor(to(2 ** 40))) * (1n << 32n) + BigInt(Math.floor(rnd() * 2 ** 32)),
        camera: { frame: `system-${s.seed}/A${1 + i % 12}${i % 3 ? '' : '-c'}/ground`, offset: [to(7e6), to(7e6), to(7e6)], turn: turn(), fov: 5 + 60 * rnd(), mode: 'fly', ...i % 2 ? { walking: true } : {}, about: `A${1 + i % 12}` } };
      const l = valueOf(layersOf(r)), got = fromLayers(l)!; if (l.core.length === ROOM.core[0]) small++;
      expect(got.missing).toEqual([]); expect(got.record.system).toEqual(s); expect(got.record.moment).toBe(r.moment); expect(got.record.camera).toMatchObject({ frame: r.camera.frame, mode: 'fly', about: r.camera.about });
      got.record.camera.offset.forEach((x, k) => expect(Math.abs(x - r.camera.offset[k]!)).toBeLessThan(1e-5));
    }
    expect(small).toBe(0);
  });
  it('a system made by hand, with typed numbers, fits too', () => {
    for (const s of [{ seed: 2 ** 53 - 1, mass: 1.25, age: 4.5, metals: -.02, at: [1.7346153846153847, 0, .0044] as Vector3 }, { seed: 12, mass: .8, age: 11, metals: 0, light: .52, stars: 2, at: [0, 1 / 3, 0] as Vector3 }] as SavedSystem[]) {
      const r: PlaceRecord = { world: 1, scene: { id: 'spiral', seed: 7 }, system: s, moment: 1n << 70n, camera: { frame: `system-${s.seed}/A3/ground`, offset: [3123456.789, -5212345.678, 1987654.321], turn: turn(), fov: 40, mode: 'fly' } }, got = fromLayers(valueOf(layersOf(r)))!.record.system as SavedSystem;
      expect({ ...got, at: 0 }).toEqual({ ...s, at: 0 }); got.at.forEach((x, k) => expect(x).toBeCloseTo(s.at[k]!, 6));
    }
  });
  it('a scene without a system takes the shorter size; a galaxy of the catalogue comes back', () => {
    const cam = { offset: [1.7, -.2, .004] as Vector3, turn: turn(), fov: 40, mode: 'fly' as const }; expect(valueOf(layersOf({ world: 1, scene: { id: 'spiral', seed: 7 }, moment: 5n, camera: cam })).core.length).toBe(60);
    expect(fromLayers(valueOf(layersOf({ world: 1, scene: { galaxy: HOME }, moment: -5n, camera: cam })))!.record).toMatchObject({ scene: { galaxy: HOME }, moment: -5n });
  });
  it('with the first layer alone the place stands, and it says what is lost', () => {
    const r: PlaceRecord = { world: WORLD, scene: { id: 'spiral', seed: 7 }, changed: true, moment: (12345n << 32n) + 99n, camera: { offset: [1, 2, 3], turn: turn(), fov: 12, mode: 'orbit', pivot: [0, 0, 0] } }, got = fromLayers({ core: valueOf(layersOf(r)).core })!;
    expect(got.missing).toEqual(['lens', 'common', 'fraction', 'settings']); expect(got.record.moment).toBe(12345n << 32n); expect(got.record.camera.offset[2]).toBeCloseTo(3, 9); expect(fromLayers(valueOf(layersOf({ ...r, world: WORLD + 1 })))!.missing).toContain('world');
    expect(fromLayers(valueOf(layersOf({ ...r, world: WORLD - 1 })))!.missing).toContain('world');
  });
  it('every scene of the engine has a key of its own', () => { expect(sceneKeys().size).toBe(new Set(ALL_SCENARIOS.map(s => s.id)).size); });
  it('refuses to write what it could not read', () => {
    const r: PlaceRecord = { world: 1, scene: { id: 'spiral', seed: 7 }, moment: 0n, camera: { offset: [1, 2, 3], turn: turn(), fov: 12, mode: 'fly' } };
    for (const x of [{ ...r, scene: { id: 'nowhere', seed: 1 } }, { ...r, camera: { ...r.camera, offset: [NaN, 0, 0] as Vector3 } }, { ...r, camera: { ...r.camera, turn: [0, 0, 0, 0] as [number, number, number, number] } }, { ...r, camera: { ...r.camera, fov: 0 } }, { ...r, camera: { ...r.camera, frame: 'system-5/A1' } }, { ...r, moment: 1n << 96n }]) expect(layersOf(x)).toMatchObject({ ok: false, error: { message: expect.any(String) } });
  });
});

describe('a kept view, there and back', () => {
  const now = state('barred');
  it('whole: the very same view, settings and all', () => {
    const s = star(), v = saved(state('spiral', {}, 42), { moment: '-123456789012345678901', system: s, changes: [{ since: '0', order: 1, op: 'set', address: { galaxy: { scene: 'spiral', seed: 42 }, star: { seed: s.seed, at: s.at, light: 1, age: s.age, metals: s.metals }, body: 'A1' }, field: 'radius', value: 2 }], place: { frame: `system-${s.seed}/A1`, offset: [1.23456789e7, -5, .1] }, walking: true, about: 'A1' });
    const r = fromSaved(v, 'spiral')!, got = readPlace(valueOf(writePlace(r, 'whole')))!; expect(got.missing).toEqual([]); expect(valueOf(toSaved(got.record, now))).toEqual(v);
  });
  it('core, flying: the same pose, lens and scene, with the visitor\'s own settings', () => {
    for (let i = 0; i < 60; i++) {
      const s = state('spiral', { mode: 'fly', flyPos: [to(9), to(9), to(3)], flyQuat: turn(), fovYDeg: 3 + 70 * rnd(), freeZeroGFly: !!(i & 1) }, 1000 + i), r = fromSaved(saved(s), 'spiral')!, got = readHash(valueOf(placeHash(r)))!, back = decodeStateFromHash(valueOf(toSaved(got.record, now)).hash)!;
      samePose(decodeStateFromHash(saved(s).hash)!.camera, back.camera); expect(back.params.seed).toBe(1000 + i); expect(back.camera.freeZeroGFly).toBe(!!(i & 1)); expect(back.camera.width).toBe(now.camera.width); expect(got.missing).toEqual([]);
    }
  });
  it('core, orbit: turned about the same point, slid aside, tilted and from straight above', () => {
    for (let i = 0; i < 60; i++) {
      const s = state('spiral', { mode: 'orbit', inclDeg: i === 0 ? 0 : 180 * rnd(), azDeg: 360 * rnd(), paDeg: i % 3 ? to(180) : 0, zoom: .3 + 3 * rnd(), orbitDistance: 5 + 1e4 * rnd() ** 4, panGal: [to(2), to(2), to(1)] }), a = decodeStateFromHash(saved(s).hash)!.camera;
      const r = fromSaved(saved(s), 'spiral')!, b = decodeStateFromHash(valueOf(toSaved(fromLayers(valueOf(layersOf(r)))!.record, now)).hash)!.camera; expect(b.mode).toBe('orbit'); samePose(a, b, a.orbitDistance); b.panGal.forEach((x, k) => expect(x).toBeCloseTo(a.panGal[k]!, 5)); expect(b.orbitDistance! / a.orbitDistance!).toBeCloseTo(1, 5);
    }
  });
  it('says when the galaxy itself had been changed, and only then', () => {
    expect(fromSaved(saved(state('spiral', {}, 5)), 'spiral')!.changed).toBeUndefined(); const s = state('spiral'); s.params.dust = 1.23; const r = fromSaved(saved(s), 'spiral')!; expect(r.changed).toBe(true);
    expect(readPlace(valueOf(writePlace(r, 'core')))!.missing).toEqual(['settings']); expect(readPlace(valueOf(writePlace(r, 'whole')))!.missing).toEqual([]);
  });
  it('carries no name, date or path', () => { const v = { ...saved(state('spiral')), name: 'My secret spot', when: 1766600000000 }, text = JSON.stringify(readPlace(valueOf(writePlace(fromSaved(v, 'spiral')!, 'whole'))), (_, x: unknown) => typeof x === 'bigint' ? String(x) : x); expect(text).not.toMatch(/secret|17666/); expect(Object.keys(valueOf(toSaved(fromSaved(v, 'spiral')!, now))).sort()).toEqual(['hash', 'moment']); });
  it('a hash that is none gives nothing', () => { for (const hash of ['', '#state=', '#state=%%%', '#other=1']) expect(fromSaved({ hash, moment: '0' }, 'spiral')).toBeNull(); });
});

/** Kept albums, sent links and marked pictures hold these bytes: they must not change. Written by the code of 76ad8c710. */
describe('the bytes are frozen', () => {
  const orbit: PlaceRecord = { world: 1, scene: { id: 'spiral', seed: 7 }, moment: (12345n << 32n) + 99n, camera: { offset: [1, 2, 3], turn: [.5, .5, .5, .5], fov: 12, mode: 'orbit', pivot: [0, 0, 0] } };
  const foot: PlaceRecord = { world: 1, scene: { id: 'spiral', seed: 7 }, system: { seed: 12, mass: 1.25, age: 4.5, metals: -.02, at: [1.5, 0, .25] }, moment: -5n, state: '#state=abc', camera: { frame: 'system-12/A3/ground', offset: [3123456.5, -5212345.25, 1987654.125], turn: [.5, -.5, .5, .5], fov: 40, mode: 'fly', walking: true } };
  it.each([
    ['orbit', 'core', orbit, 'QTwAAAAAEBOfsE4EPh2hAAAAAACAAAAAADAAAAAACi1BOWoJy1BOgdgcgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQUAAAAAAAGOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOwiveQ'],
    ['orbit', 'whole', orbit, 'QTwAAAAwEBOfsE4EPh2hAAAAAACAAAAAADAAAAAACi1BOWoJy1BOgdgcgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQUAAAAAAAGOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAW251bGwsbnVsbCxbMSwyLDNdLFswLjUsMC41LDAuNSwwLjVdLFswLDAsMF0sMTJdtw1ZqA'],
    ['on foot', 'core', foot, 'QVQAAAAAEBOfsE4EPwmIQAABbpR9EAAAfQ_wAAAAAAAAD6AAAAigs73i-pAIAAbB3RsAAB5URiAADKV9q1BNagmkGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQiAAAP____sAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAqSKOA'],
    ['on foot', 'whole', foot, 'QVQAAACQEBOfsE4EPwmIQAABbpR9EAAAfQ_wAAAAAAAAD6AAAAigs73i-pAIAAbB3RsAAB5URiAADKV9q1BNagmkGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQiAAAP____sAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWyIjc3RhdGU9YWJjIix7InNlZWQiOjEyLCJtYXNzIjoxLjI1LCJhZ2UiOjQuNSwibWV0YWxzIjotMC4wMiwiYXQiOlsxLjUsMCwwLjI1XX0sWzMxMjM0NTYuNSwtNTIxMjM0NS4yNSwxOTg3NjU0LjEyNV0sWzAuNSwtMC41LDAuNSwwLjVdLG51bGwsNDBdDzUJ_g'],
  ] as const)('%s, %s', (_, size, r, text) => { expect(toText(valueOf(writePlace(r, size)))).toBe(text); expect(readPlace(fromText(text)!)!.record.camera.about).toBeUndefined(); });
  it('a system of the scene list goes by its name, and no other word does', () => {
    const r: PlaceRecord = { ...foot, system: 'wet-world', state: undefined, camera: { ...foot.camera, frame: 'wet-world/world/ground' } };
    for (const size of ['whole', 'core'] as const) expect(readPlace(valueOf(writePlace(r, size)))!.record).toMatchObject({ system: 'wet-world', camera: { frame: 'wet-world/world/ground', walking: true } });
    for (const system of ['Wet world', 'system-5', '', 'x', '../a', 'Wet-world', 'a'.repeat(32)]) if (system) expect(writePlace({ ...r, system }, 'core')).toMatchObject({ ok: false, error: { kind: 'place' } });
    const v: SavedPlace = saved(state('spiral'), { system: 'wet-world', place: { frame: 'wet-world/world', offset: [1, 2, 3] } }); expect(valueOf(toSaved(readPlace(valueOf(writePlace(fromSaved(v, 'spiral')!, 'whole')))!.record, state('barred')))).toEqual(v);
  });
  it('the seed of another universe comes back in both sizes and in a link; the usual one costs nothing and is never written', () => {
    const now = state('barred');
    for (const r of [orbit, foot]) for (const size of ['whole', 'core'] as const) {
      expect(valueOf(writePlace({ ...r, universe: 1 }, size))).toEqual(valueOf(writePlace(r, size))); expect(readPlace(valueOf(writePlace(r, size)))!.record).not.toHaveProperty('universe');
      for (const universe of [2, 77, 2 ** 31 - 1]) { const got = readPlace(valueOf(writePlace({ ...r, universe }, size)))!; expect(got.record.universe).toBe(universe); expect(valueOf(toSaved(got.record, now)).universe).toBe(universe); expect(got.record.moment).toBe(readPlace(valueOf(writePlace(r, size)))!.record.moment); }
      for (const universe of [0, -1, 1.5, 2 ** 31, NaN]) expect(writePlace({ ...r, universe }, size)).toMatchObject({ ok: false, error: { message: expect.stringContaining('universe') } });
    }
    expect(readHash(valueOf(placeHash({ ...orbit, universe: 5 })))!.record.universe).toBe(5);
    const v = saved(state('spiral'), { universe: 9 }); expect(valueOf(toSaved(readPlace(valueOf(writePlace(fromSaved(v, 'spiral')!, 'whole')))!.record, now))).toEqual(v);
    for (let i = 0; i < 200; i++) { const s = star(), r: PlaceRecord = { world: WORLD, universe: 2 ** 31 - 1, scene: { id: 'milky_way', seed: 999999 }, system: s, moment: (1n << 94n) + 5n, camera: { frame: `system-${s.seed}/A12-c/ground`, offset: [to(7e6), to(7e6), to(7e6)], turn: turn(), fov: 5 + 60 * rnd(), mode: 'fly', walking: true, about: 'A12-c' } }; expect(fromLayers(valueOf(layersOf(r)))!.record.universe).toBe(2 ** 31 - 1); }
  });
  it('the ball turned about comes back in both sizes, and is absent where there is none', () => {
    const now = state('barred');
    for (const size of ['whole', 'core'] as const) {
      expect(valueOf(toSaved(readPlace(valueOf(writePlace({ ...foot, camera: { ...foot.camera, walking: false, about: 'A3-c' } }, size)))!.record, now)).about).toBe('A3-c');
      expect(valueOf(toSaved(readPlace(valueOf(writePlace(foot, size)))!.record, now))).not.toHaveProperty('about');
    }
  });
});

describe('links and bytes from strangers', () => {
  const r = fromSaved(saved(state('spiral', { mode: 'fly', flyPos: [1, 2, 3], flyQuat: turn() })), 'spiral')!, link = valueOf(placeHash(r));
  it('an ordinary view link fits with every setting and is found in a message', () => {
    const core = valueOf(placeHash(r, 'core'));
    expect(core.length).toBeLessThan(200);
    expect(readHash(`look: https://example.org/almagest/${core} , wow`)).toEqual(readPlace(valueOf(writePlace(r, 'core'))));
    expect(readHash(`look: https://example.org/almagest/${link} , wow`)).toEqual(readPlace(valueOf(writePlace(r, 'whole'))));
    expect(link.length).toBeLessThan(512);
    console.log('ordinary view link characters', link.length);
  });
  it('letters and bytes: there and back, one spelling', () => { for (let n = 0; n < 60; n++) { const b = Uint8Array.from({ length: n }, () => rnd() * 256); expect(fromText(toText(b))).toEqual(b); } expect(fromText('A')).toBeNull(); expect(fromText('AB')).toBeNull(); expect(fromText('*')).toBeNull(); });
  it('one wrong bit anywhere is refused', () => { const w = valueOf(writePlace(r, 'core')); for (let i = 0; i < w.length * 8; i++) { const x = w.slice(); x[i >> 3]! ^= 1 << (i & 7); expect(readPlace(x)).toBeNull(); } });
  it('random layers behind right checks give a sound record or nothing', () => {
    let some = 0; const good = valueOf(layersOf(r));
    for (let i = 0; i < 30000; i++) {
      const core = i & 1 ? Uint8Array.from({ length: i & 2 ? 60 : 84 }, () => rnd() * 256) : good.core.slice(), view = i & 4 ? good.view.slice() : Uint8Array.from({ length: 36 }, () => rnd() * 256); core[0] = 0x10 | core[0]! & 15; if (!(i & 1)) for (let k = 0; k < 3; k++) core[1 + Math.floor(rnd() * (core.length - 1))]! ^= 1 << Math.floor(rnd() * 8);
      const got = fromLayers({ core, view }); if (!got) continue; some++;
      const c = got.record.camera; expect(c.offset.every(Number.isFinite)).toBe(true); expect(Math.hypot(...c.turn)).toBeCloseTo(1, 6); expect(c.fov > 0 && c.fov < 180).toBe(true); expect(() => valueOf(toSaved(got.record, state('spiral')))).not.toThrow();
    }
    expect(some).toBeGreaterThan(50);
  });
  it('settings that are not sound are refused with their file; too long ones are not read', () => {
    const w = valueOf(writePlace({ ...r, state: '#state=<script>' }, 'whole')), got = readPlace(w)!; expect(got.record.state).toBeUndefined(); expect(readPlace(new Uint8Array(5_000_000))).toBeNull(); expect(writePlace({ ...r, state: 'x'.repeat(2 ** 21) }, 'whole')).toMatchObject({ ok: false, error: { kind: 'settings' } });
  });
});
