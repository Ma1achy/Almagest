import { expect, it } from 'vitest';
import { parse } from '../../../../../src/ui/verbs.mjs';
import { settings } from '../../../../../tools/cli/session/driver.mjs';
import { bareTwin } from '../../../../../tools/cli/twin/page.mjs';
import { strictGpuDevice } from './strict-device';

it('flies 200 continuous frames in bareTwin on strict WebGPU with a whole picture every frame and page thread under 4 ms', async () => {
  const sim = strictGpuDevice({
    stubGlobals: false,
    stats: { lit: 24000, totalSamples: 96000, maxSamples: 12, refWm2Sr: 0.15 },
  });
  const twin = await bareTwin({ size: '640x360', seed: '1', view: 'interstellar/light' }, settings.define, sim);
  try {
    for (let i = 0; i < 40; i++) {
      await twin.turn();
      if (sim.draws.some(d => d.label === 'Read radiance')) break;
    }

    const openedStatus = await twin.run(parse(['light-picture', 'status']));
    expect(openedStatus.pixels).toBe(640 * 360);
    expect(openedStatus.exact).toBe(false);
    expect(openedStatus.stride).toBe(4);
    expect(openedStatus.binDispatches).toBeGreaterThanOrEqual(5);
    expect(openedStatus.composeDispatches).toBeGreaterThanOrEqual(1);
    expect(openedStatus.passBounds.length).toBe(20);

    let framesWithWholePicture = 0;
    let framesWithReproject = 0;
    const frameLightMs = [];

    for (let f = 0; f < 200; f++) {
      const dispatchStart = sim.dispatches.length;
      const drawStart = sim.draws.length;
      await twin.run(parse(['set', 'camera.zoom', String(0.42 + 0.01 * Math.min(f % 40, 40 - f % 40))]));
      await twin.turn();
      const stepDispatches = sim.dispatches.slice(dispatchStart);
      const stepDraws = sim.draws.slice(drawStart);
      const developed = stepDispatches.some(d => d.label === 'Develop light screen');
      const presented = stepDraws.some(d => d.label === 'Read radiance');
      const reprojected = stepDispatches.some(d => d.label === 'Reproject light radiance');
      if (developed && presented) framesWithWholePicture++;
      if (reprojected) framesWithReproject++;
      if (f % 20 === 19) {
        const status = await twin.run(parse(['light-picture', 'status']));
        expect(status.pixels).toBe(640 * 360);
        frameLightMs.push(status.pageLightMs);
      }
    }

    expect(twin.faults).toEqual([]);
    expect(framesWithWholePicture).toBe(200);
    expect(framesWithReproject).toBeGreaterThanOrEqual(100);
    const sortedMs = [...frameLightMs].sort((a, b) => a - b);
    const medianLightMs = sortedMs[Math.floor(sortedMs.length / 2)];
    console.log('200-frame flight proof:', {
      framesWithWholePicture,
      framesWithReproject,
      medianLightMs: Number(medianLightMs.toFixed(3)),
      maxLightMs: Number(Math.max(...frameLightMs).toFixed(3)),
    });
    expect(medianLightMs).toBeLessThan(4);
  } finally {
    await twin.close();
  }
}, 120000);
