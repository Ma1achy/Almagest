import { describe, expect, it } from 'vitest';
import { dot } from '../../../../src/core/math/vec';
import { atPlace } from '../../../../src/engine/run/fields/addressed';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { goodViewFields } from '../../../../src/session/good-views/field';
import goodViewsPlug from '../../../../src/session/good-views/plug';
import { goodViewsVerb } from '../../../../src/session/good-views/verb';
import { visitFaces } from '../../../../src/session/plug/visit-faces';
import type { PlaceKey } from '../../../../src/universe/address/place-key';
import { placeKey, placeParts } from '../../../../src/universe/address/place-key';
import { NONE } from '../../../../src/universe/common';
import { steps } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

const UNIVERSE = { seed: 11, how: NONE };
const GALAXY = '10/263/248/270/0';
const MOMENT = steps(43_200);

interface ProofWorld {
  readonly address: PlaceKey;
  readonly make: string;
  readonly name: string;
  readonly radiusM: number;
}

function liveTake() {
  return visitFaces()(UNIVERSE, new UniverseChanges({ seed: UNIVERSE.seed })).take(goodViewsPlug);
}

async function discoverFiveSeededWorlds(take: ReturnType<typeof liveTake>): Promise<readonly ProofWorld[]> {
  const ages = valueOf(await take('ages'));
  const picked: ProofWorld[] = [];
  const seenMakes = new Set<string>();

  for (let idx = 24222; idx < 24236 && picked.length < 5; idx++) {
    const starAddr = placeKey({ galaxy: GALAXY, star: [0, 0, 0, 0, idx] });
    const state = await ages.of({ address: starAddr, moment: MOMENT });
    if (!state.ok || !state.value.system) continue;
    for (const body of state.value.system.system.bodies) {
      if (picked.length >= 5) break;
      if (body.kind === 'star' || body.make === 'giant' || body.make === 'neptune' || body.make === 'hole' || body.make === 'star') continue;
      if (body.radius < 200_000) continue;
      const address = placeKey({ galaxy: GALAXY, star: [0, 0, 0, 0, idx], body: body.id });
      const preferNewMake = picked.length < 3 && seenMakes.has(body.make);
      if (preferNewMake && idx < 24226) continue;
      const groundCheck = await atPlace(take, 'ground', { address, moment: MOMENT });
      if (!groundCheck.ok) continue;
      picked.push({ address, make: body.make, name: body.name, radiusM: body.radius });
      seenMakes.add(body.make);
    }
  }
  return picked;
}

describe('good-views seeded universe five-world proof', () => {
  it('offers ten distinct scored marks with reason and hour on each of five real seeded worlds deterministically', async () => {
    const take = liveTake();
    const worlds = await discoverFiveSeededWorlds(take);
    expect(worlds).toHaveLength(5);
    expect(new Set(worlds.map(w => w.make)).size).toBeGreaterThanOrEqual(2);

    const resultsByWorld = new Map<PlaceKey, string>();

    for (const world of worlds) {
      const opened = valueOf(await atPlace(take, 'good-views', { address: world.address, moment: MOMENT }));
      const offers = valueOf(await opened.offers({ most: 10 }));
      expect(offers, `${world.name} (${world.make}) should produce ten offers`).toHaveLength(10);

      const ids = new Set<string>();
      for (let i = 0; i < offers.length; i++) {
        const mark = offers[i]!;
        ids.add(mark.id);
        const parts = valueOf(placeParts(mark.address));
        expect(parts.body).toBeDefined();
        expect(parts.ground).toBeDefined();
        expect(mark.worldAddress).toBe(world.address);
        expect(mark.reason.length).toBeGreaterThan(15);
        expect(mark.hour.dayPart).not.toBe('unknown');
        expect(mark.hour.solarElevationDeg).not.toBeNull();
        expect(mark.hour.localSolarHour).not.toBeNull();
        expect(Number.isFinite(mark.score.total)).toBe(true);
        expect(mark.score.light).not.toBeNull();
        expect(mark.lens.focalLengthMm).toBeGreaterThan(0);
        expect(mark.lens.fovYDeg).toBeGreaterThan(0);
        expect(mark.causes).toHaveLength(6);
        if (i > 0) {
          expect(offers[i - 1]!.score.total).toBeGreaterThanOrEqual(mark.score.total);
        }
      }
      expect(ids.size).toBe(10);

      let minDot = 1;
      for (let i = 0; i < offers.length; i++) {
        for (let j = i + 1; j < offers.length; j++) {
          minDot = Math.min(minDot, dot(offers[i]!.direction, offers[j]!.direction));
        }
      }
      expect(minDot).toBeLessThan(0.5);

      resultsByWorld.set(
        world.address,
        JSON.stringify(offers, (_k, v) => (typeof v === 'bigint' ? String(v) : v)),
      );
    }

    const reversedTake = liveTake();
    const fifth = worlds[4]!;
    const first = worlds[0]!;
    const fifthAgain = valueOf(await valueOf(await atPlace(reversedTake, 'good-views', { address: fifth.address, moment: MOMENT })).offers({ most: 10 }));
    const firstAgain = valueOf(await valueOf(await atPlace(reversedTake, 'good-views', { address: first.address, moment: MOMENT })).offers({ most: 10 }));
    expect(JSON.stringify(fifthAgain, (_k, v) => (typeof v === 'bigint' ? String(v) : v))).toBe(resultsByWorld.get(fifth.address));
    expect(JSON.stringify(firstAgain, (_k, v) => (typeof v === 'bigint' ? String(v) : v))).toBe(resultsByWorld.get(first.address));

    const verbCheck = await goodViewsVerb({
      args: ['check', first.address],
      flags: { most: '10' },
      seed: UNIVERSE.seed,
      how: UNIVERSE.how,
      moment: MOMENT,
      address: first.address,
      take,
    });
    expect(verbCheck.ok).toBe(true);

    const fieldSampler = valueOf(await goodViewFields[0]!.from!({ address: first.address, moment: MOMENT }, take));
    const fieldVal = fieldSampler({
      body: () => ({ radius: first.radiusM }),
      point: { dir: [1, 0, 0], groundLevel: 5 },
    } as Parameters<typeof fieldSampler>[0]);
    expect(typeof fieldVal).toBe('number');
  }, 180_000);
});
