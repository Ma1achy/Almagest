import { describe, expect, it } from 'vitest';
import { findPlace } from '../../../../../src/app/measure/routes/places.dev';
import { succeeded } from '../../../../../src/core/result';
import { PREVENT_FIELD } from '../../../../../src/makers/shared/happenings/laws/changes';
import { UniverseChanges } from '../../../../../src/names/change/updates';
import { resolveStar } from '../../../../../src/search/distance/far';
import { plugs } from '../../../../../src/session/plug/cards';
import type { Plug } from '../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../src/session/plug/faces';
import { savingFor } from '../../../../../src/session/saving/registry';
import { placeKey, WHOLE_UNIVERSE } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { keyOf, openCatalogue } from '../../../../../src/universe/catalogue';
import { SECOND, steps, YEAR_S } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';

const YEAR = steps(YEAR_S);
const DAY = steps(86400);

const worldEventsPlug = plugs.find(p => p.id === 'world-events')!;
const withoutMinds = plugs.filter(plug => !plug.gives?.minds);

function openWith(seed: number, how = NONE, list: readonly Plug[] = plugs) {
  return facesFor(list, { seed, how })(worldEventsPlug);
}

describe('happenings face on a seeded universe (#7)', () => {
  const rockPlace = valueOf(findPlace('ground'));
  const seaPlace = valueOf(findPlace('plants'));
  const galaxy = keyOf(rockPlace.where.galaxy);
  const starAddress = placeKey({ galaxy, star: rockPlace.where.star!.in });
  const rockAddress = placeKey({ galaxy, star: rockPlace.where.star!.in, body: rockPlace.where.body });
  const seaGalaxy = keyOf(seaPlace.where.galaxy);
  const seaAddress = placeKey({ galaxy: seaGalaxy, star: seaPlace.where.star!.in, body: seaPlace.where.body });
  const sharedTake = openWith(rockPlace.seed);

  it('answers for the whole universe, a galaxy, a star system, and a rocky world', async () => {
    const face = await sharedTake('happenings');
    expect(face.ok).toBe(true);
    if (!face.ok) return;

    const uni = await face.value.of({ address: WHOLE_UNIVERSE, moment: 0n });
    expect(uni.ok).toBe(true);
    if (uni.ok) {
      expect(uni.value.kinds).toContain('epoch');
    }

    const gal = await face.value.of({ address: galaxy, moment: 0n });
    expect(gal.ok).toBe(true);
    if (gal.ok) {
      expect(gal.value.kinds).toEqual(expect.arrayContaining(['supernova', 'kilonova', 'joining']));
      const nextSn = gal.value.next(0n, { kind: 'supernova' });
      expect(nextSn.ok).toBe(true);
    }

    const sys = await face.value.of({ address: starAddress, moment: 0n });
    expect(sys.ok).toBe(true);
    if (sys.ok) {
      expect(sys.value.kinds).toEqual(expect.arrayContaining(['flare', 'formation', 'fall', 'eclipse']));
      const century = sys.value.between({ from: 0n, to: 100n * YEAR });
      expect(century.ok).toBe(true);
      if (century.ok) {
        expect(century.value.happenings.length).toBeGreaterThan(10);
      }
    }

    const world = await face.value.of({ address: rockAddress, moment: 0n });
    expect(world.ok).toBe(true);
    if (world.ok) {
      expect(world.value.kinds).toEqual(expect.arrayContaining(['flare', 'fall', 'eclipse']));
      const nextFall = world.value.next(0n, { kind: 'fall' });
      const again = world.value.next(0n, { kind: 'fall' });
      expect(again).toEqual(nextFall);
    }
  });

  it('connects live weather storms, waters, tides, and flares on worlds with atmospheres', async () => {
    const face = await sharedTake('happenings');
    const weatherFace = await sharedTake('weather');
    const agesFace = await sharedTake('ages');
    expect(face.ok && weatherFace.ok && agesFace.ok).toBe(true);
    if (!face.ok || !weatherFace.ok || !agesFace.ok) return;

    const world = await face.value.of({ address: seaAddress, moment: 0n });
    const weather = await weatherFace.value.of({ address: seaAddress, moment: 0n });
    expect(world.ok && weather.ok).toBe(true);
    if (!world.ok || !weather.ok) return;
    expect(world.value.kinds).toEqual(expect.arrayContaining(['storm', 'lightning', 'high tide', 'flare', 'eclipse', 'fall']));
    const nowStorms = world.value.between({ from: 0n, to: DAY }, 'storm');
    expect(nowStorms.ok).toBe(true);
    if (nowStorms.ok) {
      expect(nowStorms.value.happenings.length).toBe(weather.value.storms?.length ?? 0);
    }

    const seaStarAddress = placeKey({ galaxy: seaGalaxy, star: seaPlace.where.star!.in });
    const sysAge = await agesFace.value.of({ address: seaStarAddress, moment: 0n });
    expect(sysAge.ok).toBe(true);
    if (!sysAge.ok || !sysAge.value.system) return;
    const stormyBody = sysAge.value.system.system.bodies.find(b => b.kind === 'planet' && !b.locked && b.air > 0);
    if (stormyBody) {
      const stormyAddr = placeKey({ galaxy: seaGalaxy, star: seaPlace.where.star!.in, body: stormyBody.id });
      const stormyCal = await face.value.of({ address: stormyAddr, moment: 0n });
      expect(stormyCal.ok).toBe(true);
      if (stormyCal.ok) {
        const active = stormyCal.value.between({ from: 0n, to: DAY }, 'storm');
        expect(active.ok && active.value.happenings.length).toBeGreaterThan(0);
      }
    }
  });

  it('prevents natural happenings and records edits through the changes face', async () => {
    const store = new UniverseChanges({ seed: rockPlace.seed });
    const saved = savingFor(store, plugs);
    const list = plugs.map(p => (p.id === 'saving' ? saved.plug : p));
    const take = facesFor(list, { seed: rockPlace.seed, how: NONE })(worldEventsPlug);
    const face = await take('happenings');
    expect(face.ok).toBe(true);
    if (!face.ok) return;

    const before = await face.value.of({ address: rockAddress, moment: 0n });
    expect(before.ok).toBe(true);
    if (!before.ok) return;
    const nextFall = before.value.next(0n, { kind: 'fall' });
    expect(nextFall.ok).toBe(true);
    if (!nextFall.ok) return;

    const resolvedStar = resolveStar(rockPlace, openCatalogue({ seed: rockPlace.seed }), NONE)!;
    const changeAddress = { galaxy: rockPlace.where.galaxy, star: resolvedStar, body: rockPlace.where.body! };
    const prevented = await saved.change(changeAddress, PREVENT_FIELD, nextFall.value.id);
    expect(prevented.ok).toBe(true);
    store.set(changeAddress, 'name', 'Shielded');

    const after = await face.value.of({ address: rockAddress, moment: 0n });
    expect(after.ok).toBe(true);
    if (!after.ok) return;
    const atFall = after.value.between({ from: nextFall.value.start, to: nextFall.value.start + SECOND });
    expect(atFall.ok && atFall.value.happenings.some(h => h.id === nextFall.value.id)).toBe(false);
    const edits = after.value.between({ from: -DAY, to: DAY }, 'change');
    expect(edits.ok && edits.value.happenings.length).toBeGreaterThan(0);
  });

  it('reports not-in-yet for minds, peoples, and works when imagined/peoples are enabled without givers', async () => {
    const how = { imagined: 1, peoples: 1 };
    const list = withoutMinds.filter(plug => !plug.gives?.peoples && !plug.gives?.works);
    const take = openWith(rockPlace.seed, how, list);
    const face = await take('happenings');
    expect(face.ok).toBe(true);
    if (!face.ok) return;
    const world = await face.value.of({ address: rockAddress, moment: 0n });
    expect(world.ok).toBe(true);
    if (!world.ok) return;
    expect(world.value.missing.map(m => m.kind)).toEqual(expect.arrayContaining(['migration', 'milestone', 'work']));
    const refused = world.value.next(0n, { kind: 'migration' });
    expect(refused).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  });

  it('reads minds when a minds giver is plugged in', async () => {
    const how = { imagined: 1, peoples: 0 };
    const mockMinds: Plug = {
      id: 'test-minds',
      name: 'Test minds',
      ticket: 'test',
      gives: {
        minds: {
          open: async () => ({
            of: async () => succeeded({
              near: () => succeeded([
                { individual: 1, species: 'elk', atM: [6.371e6, 0, 0], doing: 'migrating south', why: 'winter onset' },
              ]),
            }),
          }),
        },
      },
    };
    const take = openWith(rockPlace.seed, how, [...withoutMinds, mockMinds]);
    const face = await take('happenings');
    expect(face.ok).toBe(true);
    if (!face.ok) return;
    const world = await face.value.of({ address: rockAddress, moment: 0n });
    expect(world.ok).toBe(true);
    if (!world.ok) return;
    expect(world.value.kinds).toContain('migration');
    const seen = world.value.between({ from: 0n, to: SECOND, area: { middle: [1, 0, 0], radiusM: 5000 } }, 'migration');
    expect(seen.ok && seen.value.happenings[0]?.label).toBe('elk migration');
  });

  it('refuses invalid place addresses as a value', async () => {
    const take = openWith(rockPlace.seed);
    const face = await take('happenings');
    expect(face.ok).toBe(true);
    if (!face.ok) return;
    const bad = await face.value.of({ address: 'not>a>valid>place>key>at>all', moment: 0n });
    expect(bad).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
  });
});
