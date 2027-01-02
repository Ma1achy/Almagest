import { BoundedMap } from '../../core/memory/cache';
import { attemptAsync, succeeded } from '../../core/result';
import type { JobSource } from '../../engine/run/jobs/queue';
import { tileWaves } from '../../engine/render/waters/record';
import { waterPlan, type MadeWater, type WaterAsk } from '../../engine/render/waters/requests';
import { waterTile } from '../../engine/render/waters/tile';
import { atPlace } from '../../engine/run/fields/addressed';
import type { Answer, AnswerFault } from '../../universe/address/faces';
import type { TakeFor } from '../plug/contract';
import { seaCore } from '../../makers/land/sea/core';
import { lacePyramid } from '../../makers/land/sea/lace';
import { makeSurfTiles } from '../../makers/land/waters/shore/make-surf-tiles';
import { openWaterLight } from './light';

const makeLace = () => seaCore.ask(core => lacePyramid(core).data);

export function waterJobs(takeFor: TakeFor): JobSource {
  async function open({ universe, address, ticks, lit }: WaterAsk, face: 'waters' | 'first-waters') {
    const take = takeFor(universe), asked = { address, moment: BigInt(ticks) };
    const water = await atPlace(take, face, asked);
    if (!water.ok) return water;
    const light = lit ? await openWaterLight(take, asked) : succeeded(undefined);
    return light.ok ? succeeded({ water: water.value, lightAt: light.value }) : light;
  }
  // source: OURS, the waters of one world at two dates, one while the next is made; all who ask meanwhile share an opening, and one that failed is not kept, for what it lacked may be there for the next tile
  const opened = new BoundedMap<string, ReturnType<typeof open>>(2);
  const run = (face: Parameters<typeof open>[1]) => async (ask: WaterAsk): Promise<Answer<MadeWater>> => {
    const { page, ...world } = ask, key = JSON.stringify([face, world]), opening = opened.getOrMake(key, async () => {
      const done = await attemptAsync(() => open(ask, face), (why): AnswerFault => ({ kind: 'not-loaded', face, why: String(why) }));
      return done.ok ? done.value : done;
    }), found = await opening;
    if (!found.ok) {
      if (opened.peek(key) === opening) opened.delete(key);
      return found;
    }
    const tile = waterTile(page, found.value.water, found.value.lightAt);
    return tile.ok ? succeeded({ tile: tile.value, corners: tileWaves(page, tile.value) }) : tile;
  };
  return { id: waterPlan.id, jobs: { tile: { ...waterPlan.jobs.tile, run: run('waters') }, 'first-tile': { ...waterPlan.jobs['first-tile'], run: run('first-waters') }, lace: { ...waterPlan.jobs.lace, run: makeLace }, surf: { ...waterPlan.jobs.surf, run: makeSurfTiles } } };
}
