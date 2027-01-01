import { BoundedMap } from '../../core/memory/cache';
import { succeeded } from '../../core/result';
import type { JobSource } from '../../engine/run/jobs/queue';
import { tileWaves } from '../../engine/render/waters/record';
import { waterPlan, type MadeWater, type WaterAsk } from '../../engine/render/waters/requests';
import { waterTile } from '../../engine/render/waters/tile';
import { atPlace } from '../../engine/run/fields/addressed';
import type { Answer } from '../../universe/address/faces';
import type { TakeFor } from '../plug/contract';
import { seaCore } from '../../makers/land/sea/core';
import { lacePyramid } from '../../makers/land/sea/lace';
import { makeSurfTiles } from '../../makers/land/waters/shore/make-surf-tiles';
import { openWaterLight } from './light';

const makeLace = () => seaCore.ask(core => lacePyramid(core).data);

export function waterJobs(takeFor: TakeFor): JobSource {
  async function open({ universe, address, ticks, lit }: WaterAsk) {
    const take = takeFor(universe, true), asked = { address, moment: BigInt(ticks) };
    const water = await atPlace(take, 'waters', asked);
    if (!water.ok) return water;
    const light = lit ? await openWaterLight(take, asked) : succeeded(undefined);
    return light.ok ? succeeded({ water: water.value, lightAt: light.value }) : light;
  }
  // source: OURS, the waters of one world at two dates, one while the next is made
  const opened = new BoundedMap<string, ReturnType<typeof open>>(2);
  async function run(ask: WaterAsk): Promise<Answer<MadeWater>> {
    const { page, ...world } = ask, found = await opened.getOrMake(JSON.stringify(world), () => open(ask));
    if (!found.ok) return found;
    const tile = waterTile(page, found.value.water, found.value.lightAt);
    return tile.ok ? succeeded({ tile: tile.value, corners: tileWaves(page, tile.value) }) : tile;
  }
  return { id: waterPlan.id, jobs: { tile: { ...waterPlan.jobs.tile, run }, lace: { ...waterPlan.jobs.lace, run: makeLace }, surf: { ...waterPlan.jobs.surf, run: makeSurfTiles } } };
}
