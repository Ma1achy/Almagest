import { expect, it, onTestFinished, vi } from 'vitest';
import { bandAroundUm } from '../../../../src/core/physics/light/spectrum/bands';
import { stopWork, supplyWorkers } from '../../../../src/engine/run/jobs';
import type { CrewCall } from '../../../../src/engine/run/jobs/crew';
import { slices } from '../../../../src/engine/run/memory/slices';
import { galaxyJobs } from '../../../../src/engine/render/web/galaxy-work';
import { webTileJobs } from '../../../../src/engine/simulate/web/work';
import { plugs } from '../../../../src/session/plug/cards';
import { facesFor } from '../../../../src/session/plug/faces';
import { pluggedJobs } from '../../../../src/session/plug/jobs';
import { catalogueWork } from '../../../../src/session/workers/catalogue-work';
import { NONE } from '../../../../src/universe/common';
import { valueOf } from '../../names/value';

const STAR = '10/273/448/247/0>11/0/0/0/39', GREEN = valueOf(bandAroundUm(.55));
// source: A2 with the soils of Mars (2 January 2027) sends back .1122 of the green, its first guess .1120, by chance the same; at .9 um they send back .214 and .241, and A1 .361 and .318
const INFRARED = valueOf(bandAroundUm(.9));

it('lights a world by its base rock first, and by its own ground as soon as that is weighed, dry or with a sea', async () => {
  vi.stubGlobal('Worker', class {});
  onTestFinished(() => { stopWork(); vi.unstubAllGlobals(); });
  const always = [galaxyJobs, webTileJobs, catalogueWork], own = slices(always), plugged = pluggedJobs(), asked: string[] = [];
  supplyWorkers(() => {
    const hand = { onmessage(_: unknown) {}, terminate() {}, async postMessage(call: CrewCall) {
      if (!('job' in call)) return;
      if (['mean', 'charter', 'climate'].includes(call.job)) asked.push(call.job);
      const run = always.some(({ id }) => id === call.source) ? own : valueOf(await plugged(call.source, call.job)!), made = await run(structuredClone({ ...call, slices: false }));
      hand.onmessage({ data: structuredClone(made!.reply) });
    } };
    return hand as never;
  });
  const light = valueOf(await facesFor(plugs, { seed: 1, how: NONE })(plugs.find(p => p.id === 'surface')!)('light')), told: string[] = [];
  light.moved!(addresses => { told.push(...addresses); });
  for (const id of ['A2', 'A1']) {
    const place = { address: `${STAR}>${id}`, moment: 0n }, first = valueOf(await light.of(place));
    expect(first.surfaceM).toBeUndefined();
    await vi.waitFor(() => { expect(told).toContain(place.address); }, { timeout: 200_000, interval: 50 });
    const then = valueOf(await light.of(place)), [share, infrared] = [GREEN, INFRARED].map(band => [first, then].map(one => valueOf(one.takes(band)).reflected)) as [number[], number[]];
    expect(Math.abs(then.surfaceM!)).toBeGreaterThan(1);
    expect(infrared[1]).not.toBeCloseTo(infrared[0]!, 3);
    // source: an ocean world keeps its sea and its clouds; without them it sent back half
    if (id === 'A1') expect(Math.abs(share[1]! / share[0]! - 1)).toBeLessThan(.1);
  }
  expect(asked).toEqual(['mean', 'charter', 'climate', 'mean']);
}, 400_000);
