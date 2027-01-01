import { expect, it } from 'vitest';
import { settings } from '../../../../../tools/cli/session/driver.mjs';
import { bareTwin } from '../../../../../tools/cli/twin/page.mjs';
import { strictGpuDevice } from '../picture/strict-device';

// source: OURS, a page opens in the twin in 5 to 160 s by the load of the machine; without the programs it holds back it has as long as it took with all of them, and as much again
const LONGEST_MS = 300_000, LEAST_MS = 60_000;

// source: OURS, opens the page on a galaxy and answers what the programs of its first picture are; a program that `made` refuses is never done
async function opening(made, longestMs) {
  const startMs = performance.now();
  const sim = strictGpuDevice({ stubGlobals: false, stats: { lit: 24000, totalSamples: 96000, maxSamples: 12, refWm2Sr: 0.15 } }), held = new Set();
  for (const make of [sim.createComputePipelineAsync, sim.createRenderPipelineAsync]) {
    const build = make.getMockImplementation();
    make.mockImplementation(asked => made(asked.label) ? build(asked) : (held.add(asked.label), new Promise(() => {})));
  }
  const twin = await bareTwin({ size: '320x180', seed: '1', view: 'interstellar/light' }, settings.define, sim);
  try {
    const shown = () => sim.dispatches.some(d => d.label === 'Look tone') && sim.draws.some(d => d.label === 'Read radiance');
    while (!shown() && performance.now() - startMs < longestMs) await twin.turn();
    return { shown: shown(), tookMs: performance.now() - startMs, used: new Set([...sim.dispatches, ...sim.draws].map(d => d.label)), held };
  } finally {
    await twin.close();
  }
}

it('shows the first picture of a galaxy while every program that it does not draw with is never done', async () => {
  const all = await opening(() => true, LONGEST_MS);
  expect(all.shown).toBe(true);
  const alone = await opening(label => all.used.has(label), Math.max(LEAST_MS, 2 * all.tookMs));
  expect(alone.shown, `never done: ${[...alone.held].join(', ')}`).toBe(true);
  expect(alone.held.size).toBeGreaterThan(0);
}, 3 * LONGEST_MS);
