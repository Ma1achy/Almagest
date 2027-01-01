import { beforeAll, expect, it } from 'vitest';
import { add, scale, sub, unit, type Vector3 } from '../../../../src/core/math/vec';
import { atPlace } from '../../../../src/engine/run/fields/addressed';
import { bentPlaceM } from '../../../../src/makers/land/waters/rivers/inland';
import { plugs } from '../../../../src/session/plug/cards';
import { facesFor } from '../../../../src/session/plug/faces';
import { verbNamed } from '../../../../src/session/plug/register';
import { watersAtDate } from '../../../../src/session/waters/face';
import type { Answer } from '../../../../src/universe/address/faces';
import { NONE } from '../../../../src/universe/common';
import { steps } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

const DAY_S = 86_400, DAYS = [1.5, 3.5, 5.5, 7.5, 9.5, 11.5], RIVER_ROW = 10, MOUTH_WITHIN = 4, LEAST_M3S = 100, LEAST_RAIN_MM_H = 0.2, LOW_PA = -20;
const WORLDS = [[1, '10/273/448/247/0>11/1/3/1/4>A4'], [1, '10/35/-9/-16/0>9/0/1/1/69>A1'], [11, '10/263/248/270/0>0/0/0/0/24222>C5']] as const;
const latLon = (d: Readonly<Vector3>) => [Math.asin(d[2]) * 180 / Math.PI, Math.atan2(d[1], d[0]) * 180 / Math.PI].map(String);

interface Landfall { readonly ask: ReturnType<typeof asker>; readonly address: string; readonly river: string[]; readonly offshore: string[]; readonly storm: string; readonly atS: number }

function asker(seed: number) {
  const universe = { seed, how: NONE }, takes = facesFor(plugs, universe);
  return Object.assign((name: string, args: string[], atS: number, flags: Record<string, string> = {}) => {
    const { plug, card } = verbNamed(name)!;
    return card.answer({ ...universe, address: null, moment: steps(atS), args, flags, take: takes(plug) }) as Promise<Answer<never>>;
  }, { take: takes(verbNamed('water')!.plug) });
}

// source: OURS, the place is looked for by what it has to be, a river near its mouth on an open sea in the rain of a low, so that another climate finds another place
async function landfall(): Promise<Landfall> {
  for (const [seed, address] of WORLDS) {
    const ask = asker(seed), { take } = ask;
    for (const day of DAYS) {
      const atS = day * DAY_S, moment = steps(atS), waters = valueOf(await watersAtDate(take, { address, moment })), { world } = waters;
      const weather = valueOf(await atPlace(take, 'weather', { address, moment })), routing = world.riverRouting?.(), { rivers, radiusM } = world;
      if (!routing || !rivers || !waters.hasRainCycle) break;
      const cell = (k: number): Vector3 => [routing.directions[3 * k]!, routing.directions[3 * k + 1]!, routing.directions[3 * k + 2]!];
      for (const [reach, start] of routing.reachStarts.entries()) {
        const row = rivers.subarray(reach * RIVER_ROW, (reach + 1) * RIVER_ROW);
        let end = start;
        for (let n = 0; n < MOUTH_WITHIN && routing.downstream[end]! >= 0; n++) end = routing.downstream[end]!;
        if (routing.downstream[end]! >= 0 || !(row[9]! > LEAST_M3S)) continue;
        const line = scale(unit([row[0]! + row[3]!, row[1]! + row[4]!, row[2]! + row[5]!]), radiusM);
        let placeM = line;
        for (let n = 0; n < 40; n++) placeM = scale(unit(add(placeM, sub(line, bentPlaceM(placeM, 0.5, radiusM, world.seed)))), radiusM);
        const direction = unit(placeM), water = waters.at({ dir: direction, footprintM: 0.5, subSurfaceDepthM: 0 }, moment);
        if (!water.ok || !water.value.riverPlace) continue;
        const sky = weather.at({ direction, cellM: 1000 }, 'sustained');
        if (!sky.ok || !((sky.value.sky?.precipitation?.groundRateMmH ?? 0) > LEAST_RAIN_MM_H)) continue;
        const mouth = cell(end), out = unit(add(mouth, unit(sub(mouth, direction)), 0.02)), sea = waters.at({ dir: out, footprintM: 1000, subSurfaceDepthM: 0 }, moment);
        if (!sea.ok || sea.value.bodyKind !== 'sea' || !sea.value.surfacePresent || sea.value.iceThicknessM > 0) continue;
        const river = latLon(direction), storm = await ask('storm', [address, ...river], atS) as Answer<{ id: string; pressureAnomalyPa: number }>;
        if (storm.ok && storm.value.id.startsWith('low:') && storm.value.pressureAnomalyPa < LOW_PA) return { ask, address, river, offshore: latLon(out), storm: storm.value.id, atS };
      }
    }
  }
  throw new Error('No world of the list has a low over a river by an open sea');
}

let place: Landfall;
beforeAll(async () => { place = await landfall(); }, 300_000);

it('follows one low from the day before to its rain on a river by the coast', async () => {
  const { ask, address, river, offshore, storm, atS } = place;
  const before = await ask('storm', [address, ...offshore, storm], atS - DAY_S, { height: '80000' }), there = await ask('storm', [address, ...river, storm], atS);
  expect(before).toMatchObject({ ok: true, value: { id: storm } });
  expect(there).toMatchObject({ ok: true, value: { id: storm, name: (valueOf(before) as { name: string }).name } });
  expect((valueOf(there) as { precipitationMmH: number }).precipitationMmH).toBeGreaterThan(LEAST_RAIN_MM_H);
}, 120_000);

it('raises waves on the sea off the mouth under that low', async () => {
  const { ask, address, offshore, atS } = place, { wave } = valueOf(await ask('water', ['waves', address, ...offshore], atS, { distance: '1000' })) as { wave: { significantHeightM: number; swellSignificantHeightM: number } };
  expect(wave.significantHeightM).toBeGreaterThan(0.3);
  expect(wave.significantHeightM).toBeGreaterThanOrEqual(wave.swellSignificantHeightM);
}, 120_000);

it('lets the river rise by that rain, at once or a day later', async () => {
  const { ask, address, river, atS } = place, runoff = async (days: number) => (valueOf(await ask('water', ['runoff', address, ...river], atS + days * DAY_S)) as { runoffM3S: number }).runoffM3S;
  expect(Math.max(await runoff(0), await runoff(1))).toBeGreaterThan(await runoff(-2));
}, 120_000);
