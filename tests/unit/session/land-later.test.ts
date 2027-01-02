import { expect, it } from 'vitest';
import { Passing } from '../../../src/engine/run/level/passing';
import { faceOf } from '../../../src/core/math/geometry/cube';
import { cross, len, scale, unit, type Vector3 } from '../../../src/core/math/vec';
import { childFrame, universeFrame } from '../../../src/core/physics/frames/coordinates';
import { atPlace } from '../../../src/engine/run/fields/addressed';
import { Jobs } from '../../../src/engine/run/jobs/queue';
import { drawnMaker } from '../../../src/kinds/land/planet/land/page/maker';
import { groundJobs, loadClimateJobs } from '../../../src/kinds/land/planet/land/page/work';
import { FlatBodies } from '../../../src/session/bodies';
import { surfaceWith } from '../../../src/session/deep-field/dated-surface';
import { plugs } from '../../../src/session/plug/cards';
import { facesFor } from '../../../src/session/plug/faces';
import { SIDE } from '../../../src/session/things/ground';
import { NONE } from '../../../src/universe/common';
import type { TileAt } from '../../../src/universe/address/place-key';
import { over } from '../kinds/land/planet/land/ground/under';
import { valueOf } from '../names/value';

const address = '10/273/448/247/0>11/0/0/0/39>A1', moment = 111643379892224n, SPOTS = 20_000;
const take = facesFor(plugs, { seed: 1, how: NONE })({ id: 'land-later', name: 'Land later', ticket: 'test', reads: ['ages', 'world-land'] });
type Jobbed = Record<string, { run(data: unknown): unknown }>;
const key = ({ face, level, i, j }: TileAt) => [face, level, i, j].join('/');

it('covers a world with filled ground from the first pages on, when its land comes after the visitor', async () => {
  const { system } = valueOf(await atPlace(take, 'ages', { address, moment })).system!, body = system.bodies.find(({ id }) => id === 'A1')!;
  const table = { ...groundJobs, ...await loadClimateJobs() } as unknown as Jobbed;
  const { recipe } = structuredClone(valueOf(await atPlace(take, 'world-land', { address, moment })));
  const without = surfaceWith(system, body), landed = surfaceWith(system, body, recipe), { radiusM } = landed;
  expect(without.land).toBeUndefined();
  for (const [upM, frames] of [[1.04e7, 12], [3000, 6]] as const) {
    const jobs = new Jobs({ size: 4, stop() {}, ahead: () => true, async run<T>(_: string, job: string, data: unknown) {
      await new Promise(done => { setImmediate(done); });
      return structuredClone(await table[job]!.run(data)) as T;
    } });
    const bodies = new FlatBodies(() => {}, () => drawnMaker(SIDE, jobs), () => jobs), level = bodies.level();
    const own = childFrame(universeFrame(), { id: 'A1', kind: 'body', unitPc: 1 }), view = over([.5587939, .5640657, -.6079303], upM, radiusM);
    const distanceM = 1000 * len(view.eye), up = unit(view.eye), east = unit(cross([0, 0, 1], up)), north = cross(up, east), edge = Math.acos(radiusM / distanceM);
    const look = async (sphere: object, nowS: number) => {
      bodies.begin([], new Passing(nowS));
      const seen = [...level.here({ sphere, own, view, distanceM, address: 'A1', system: own } as never, {} as never) ?? []] as unknown as
        { patch: { slot: number; name: TileAt; edges: number }; ground: { page(patch: object): { rows?: Uint32Array; pointsM: Vector3[] } | undefined } }[];
      bodies.end();
      await new Promise(done => { setTimeout(done, 2); });
      return seen;
    };
    for (let k = 0; k < 3; k++) expect(await look(without, k)).toEqual([]);
    let drawn: Awaited<ReturnType<typeof look>> = [];
    // source: OURS, a choice of ground goes on over several pictures by time, so a slow machine has fewer choices in as many pictures
    for (let k = 0, since = 0; (since < frames || drawn.length <= 20) && k < 400; k++) {
      drawn = await look(landed, 3 + k / 20);
      if (!drawn.length) continue;
      since++;
      const standing = new Map(drawn.filter(({ patch }) => patch.slot >= 0).map(item => [key(item.patch.name), item]));
      let holes = 0;
      for (let n = 0; n < SPOTS; n++) {
        const away = edge * Math.sqrt((n + .5) / SPOTS), turn = n * Math.PI * (3 - Math.sqrt(5)), east_ = scale(east, Math.sin(away) * Math.cos(turn)), north_ = scale(north, Math.sin(away) * Math.sin(turn));
        const { face, u, v } = faceOf(up.map((x, a) => x * Math.cos(away) + east_[a]! + north_[a]!) as Vector3);
        let covered = false;
        for (let l = 0; l < 20 && !covered; l++) {
          const x = (u + 1) / 2 * 2 ** l, y = (v + 1) / 2 * 2 ** l, item = standing.get(key({ face, level: l, i: Math.floor(x), j: Math.floor(y) }));
          covered = !!item && !(item.patch.edges >> 4 + Number(x % 1 >= .5) + 2 * Number(y % 1 >= .5) & 1);
        }
        if (!covered) holes++;
      }
      expect(holes, `${upM} m up, picture ${since}`).toBe(0);
      for (const { patch, ground } of standing.values()) {
        const page = ground.page(patch);
        expect(page?.rows?.some(word => word), key(patch.name)).toBe(true);
        expect(page!.pointsM.flat().every(Number.isFinite), key(patch.name)).toBe(true);
      }
    }
    expect(drawn.length).toBeGreaterThan(20);
    expect(bodies.faults).toEqual([]);
    jobs.stop();
  }
}, 500_000);
