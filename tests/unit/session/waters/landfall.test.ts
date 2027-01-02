import { beforeAll, expect, it } from 'vitest';
import { add, angle, scale, sub, unit, type Vector3 } from '../../../../src/core/math/vec';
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
import { fetchOfDurationM, grownHeightM, HIGH_SHARE, LOW_SHARE, upwindReach, type Reach, type Wind } from './grown-sea';

const DAY_S = 86_400, DAYS = [9.5, 5.5, 14.5, 20.5, 30.5, 45.5], LOWS = 30, MOUTHS = 60, OFF_KM = [20, 60], SWELL_KM = [60, 150, 300], RIVER_ROW = 10, MOUTH_WITHIN = 4, LEAST_M3S = 100, LEAST_RAIN_MM_H = 0.2, LOW_PA = -20, LEAST_WIND_MS = 5, LEAST_SWELL_M = 0.1;
const WORLDS = [[1, '10/273/448/247/0>11/1/3/1/4>A4'], [1, '10/35/-9/-16/0>9/0/1/1/69>A1'], [11, '10/263/248/270/0>0/0/0/0/24222>C5']] as const;
const latLon = (d: Readonly<Vector3>) => [Math.asin(d[2]) * 180 / Math.PI, Math.atan2(d[1], d[0]) * 180 / Math.PI].map(String);

interface Landfall { readonly ask: ReturnType<typeof asker>; readonly address: string; readonly river: string[]; readonly offshore: string[]; readonly storm: string; readonly atS: number;
  readonly swellCoast: { readonly river: string[]; readonly offshore: string[] } | undefined; readonly wind: Wind; readonly reach: Reach; readonly gravityMS2: number }

function asker(seed: number) {
  const universe = { seed, how: NONE }, takes = facesFor(plugs, universe);
  return Object.assign((name: string, args: string[], atS: number, flags: Record<string, string> = {}) => {
    const { plug, card } = verbNamed(name)!;
    return card.answer({ ...universe, address: null, moment: steps(atS), args, flags, take: takes(plug) }) as Promise<Answer<never>>;
  }, { take: takes(verbNamed('water')!.plug) });
}

// source: rivers/inland.ts, a river runs bent about the line of its reach, so the place on the line is moved until it lies in the water
function riverAt(way: Vector3, radiusM: number, seed: number): Vector3 {
  const line = scale(way, radiusM);
  let placeM = line;
  for (let n = 0; n < 40; n++) placeM = scale(unit(add(placeM, sub(line, bentPlaceM(placeM, 0.5, radiusM, seed)))), radiusM);
  return unit(placeM);
}

// source: OURS, the place is looked for by what it has to be, a river near its mouth on an open sea in the rain of a low, so that another climate finds another place
async function landfall(): Promise<Landfall> {
  const left = new Map<string, number>(), fell = (why: string) => { left.set(why, (left.get(why) ?? 0) + 1); };
  for (const [seed, address] of WORLDS) {
    const ask = asker(seed), { take } = ask;
    for (const day of DAYS) {
      const atS = day * DAY_S, moment = steps(atS), waters = valueOf(await watersAtDate(take, { address, moment })), { world } = waters;
      const weather = valueOf(await atPlace(take, 'weather', { address, moment })), routing = world.riverRouting?.(), { rivers, radiusM } = world;
      if (!routing || !rivers || !waters.hasRainCycle) break;
      const cell = (k: number): Vector3 => [routing.directions[3 * k]!, routing.directions[3 * k + 1]!, routing.directions[3 * k + 2]!];
      const mouths = [...routing.reachStarts.entries()].flatMap(([reach, start]) => {
        const row = rivers.subarray(reach * RIVER_ROW, (reach + 1) * RIVER_ROW);
        let end = start;
        for (let n = 0; n < MOUTH_WITHIN && routing.downstream[end]! >= 0; n++) end = routing.downstream[end]!;
        return routing.downstream[end]! >= 0 || !(row[9]! > LEAST_M3S) ? [] : [{ way: unit([row[0]! + row[3]!, row[1]! + row[4]!, row[2]! + row[5]!]), mouth: cell(end) }];
      });
      const lows = (weather.storms ?? []).filter(({ id }) => id.startsWith('low:')).map(low => ({ low, near: mouths.map(at => ({ ...at, offM: radiusM * angle(at.way, low.centerDir) }))
        .filter(({ offM }) => offM < low.radiusM).sort((a, b) => a.offM - b.offM).slice(0, MOUTHS) })).filter(({ near }) => near.length).slice(0, LOWS);
      for (const { low, near } of lows) for (const { way, mouth } of near) {
        const direction = riverAt(way, radiusM, world.seed), water = waters.at({ dir: direction, footprintM: 0.5, subSurfaceDepthM: 0 }, moment);
        if (!water.ok || !water.value.riverPlace) { fell('no water in the river'); continue; }
        // source: waters/face.ts, a river is fed by what falls as water, and snow lies until it melts
        const rain = weather.rainAt?.({ direction, cellM: 1000 }, moment);
        if (!rain?.ok || !(rain.value > LEAST_RAIN_MM_H)) { fell('too little rain'); continue; }
        const river = latLon(direction), storm = await ask('storm', [address, ...river, low.id], atS) as Answer<{ id: string; pressureAnomalyPa: number }>;
        if (!storm.ok || !(storm.value.pressureAnomalyPa < LOW_PA)) { fell(storm.ok ? 'the low too weak there' : storm.error.kind); continue; }
        for (const km of OFF_KM) {
          const out = unit(add(mouth, unit(sub(mouth, direction)), 1000 * km / radiusM)), sea = waters.at({ dir: out, footprintM: 1000, subSurfaceDepthM: 0 }, moment), air = weather.at({ direction: out, cellM: 1000, heightM: 10 }, 'sustained');
          if (!sea.ok || !air.ok || sea.value.bodyKind !== 'sea' || !sea.value.surfacePresent || sea.value.iceThicknessM > 0) { fell('no open sea'); continue; }
          const { wind } = air.value;
          if (!wind || !(Math.hypot(wind.eastMS, wind.northMS) > LEAST_WIND_MS)) { fell('little wind'); continue; }
          const reach = upwindReach(out, wind, { radiusM, gravityMS2: world.gravityMS2, levelM: sea.value.stillLevelM, bedHeightM: at => world.bedHeightM(at, 1000) });
          // source: OURS, swell runs in from storms far off, so the coast that it reaches is looked for by itself
          let swellCoast: Landfall['swellCoast'];
          search: for (const at of mouths) for (const offKm of SWELL_KM) {
            const beyond = unit(add(at.mouth, unit(sub(at.mouth, at.way)), 1000 * offKm / radiusM)), open = waters.at({ dir: beyond, footprintM: 1000, subSurfaceDepthM: 0 }, moment);
            if (!open.ok || open.value.bodyKind !== 'sea' || !(open.value.wave.swellSignificantHeightM > LEAST_SWELL_M)) continue;
            swellCoast = { river: latLon(riverAt(at.way, radiusM, world.seed)), offshore: latLon(beyond) };
            break search;
          }
          return { ask, address, river, offshore: latLon(out), storm: low.id, atS, swellCoast, wind, reach, gravityMS2: world.gravityMS2 };
        }
      }
    }
  }
  throw new Error('No world of the list has a low over a river by an open sea. Places fell out by: ' + JSON.stringify([...left]));
}

let place: Landfall;
beforeAll(async () => {
  const startMs = performance.now();
  place = await landfall();
  console.log('found in', ((performance.now() - startMs) / 1000).toFixed(0), 's', place.storm, place.address, 'day', place.atS / DAY_S, 'river', place.river.join(' '));
}, 300_000);

it('follows one low from the day before to its rain on a river by the coast', async () => {
  const { ask, address, river, offshore, storm, atS } = place;
  const before = await ask('storm', [address, ...offshore, storm], atS - DAY_S, { height: '80000' }), there = await ask('storm', [address, ...river, storm], atS);
  expect(before).toMatchObject({ ok: true, value: { id: storm } });
  expect(there).toMatchObject({ ok: true, value: { id: storm, name: (valueOf(before) as { name: string }).name } });
  expect((valueOf(there) as { precipitationMmH: number }).precipitationMmH).toBeGreaterThan(LEAST_RAIN_MM_H);
}, 120_000);

interface Waves { readonly significantHeightM: number; readonly swellSignificantHeightM: number }
const wavesAt = async ({ ask, address, atS }: Landfall, spot: string[], cellM: string) => (valueOf(await ask('water', ['waves', address, ...spot], atS, { distance: cellM })) as { wave: Waves }).wave;

it('raises the waves off the mouth as high as the wind there, its fetch and the depth let them grow in a day', async () => {
  const { offshore, wind, reach, gravityMS2 } = place, { significantHeightM: allM, swellSignificantHeightM: swellM } = await wavesAt(place, offshore, '1000');
  const windMS = Math.hypot(wind.eastMS, wind.northMS), fetchM = Math.min(reach.fetchM, fetchOfDurationM(windMS, DAY_S, gravityMS2)), grownM = grownHeightM(windMS, { ...reach, fetchM }, gravityMS2), share = Math.sqrt(Math.max(0, allM ** 2 - swellM ** 2)) / grownM;
  console.log('wind', windMS.toFixed(1), 'm/s, fetch', (reach.fetchM / 1000).toFixed(0), 'km, held to', (fetchM / 1000).toFixed(0), 'km, depth', reach.depthM.toFixed(0), 'm, grown', grownM.toFixed(2), 'm, all', allM.toFixed(2), 'm, swell', swellM.toFixed(2), 'm');
  expect(share).toBeGreaterThan(LOW_SHARE);
  expect(share).toBeLessThan(HIGH_SHARE);
}, 120_000);

it('lets in less swell at the mouth than runs in the open', async () => {
  const { swellCoast } = place;
  expect(swellCoast, 'a river mouth with swell off it').toBeDefined();
  const inside = await wavesAt(place, swellCoast!.river, '1'), open = await wavesAt(place, swellCoast!.offshore, '1000');
  console.log('swell', open.swellSignificantHeightM.toFixed(2), 'm in the open,', inside.swellSignificantHeightM.toFixed(2), 'm in the mouth, where the waves stand', inside.significantHeightM.toFixed(2), 'm');
  expect(open.swellSignificantHeightM).toBeGreaterThan(LEAST_SWELL_M);
  expect(inside.swellSignificantHeightM).toBeLessThan(0.5 * open.swellSignificantHeightM);
}, 120_000);

it('lets the river rise by that rain, at once or a day later', async () => {
  const { ask, address, river, atS } = place, runoff = async (days: number) => (valueOf(await ask('water', ['runoff', address, ...river], atS + days * DAY_S)) as { runoffM3S: number }).runoffM3S;
  expect(Math.max(await runoff(0), await runoff(1))).toBeGreaterThan(await runoff(-2));
}, 120_000);
