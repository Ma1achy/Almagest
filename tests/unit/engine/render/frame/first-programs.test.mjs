import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it, vi } from 'vitest';
import { openScreen } from '../../../../../src/engine/render/picture/screen.gpu';
import { strictGpuDevice } from '../picture/strict-device';

// source: OURS, a page opens in the twin in 25 to 160 s by the load of the machine; without the programs it holds back it has as long as it took with all of them, and as much again
const LONGEST_MS = 300_000, LEAST_MS = 60_000;

async function opening(held, longestMs) {
  const { stdout } = await promisify(execFile)(process.execPath, ['--max-old-space-size=4500', join(import.meta.dirname, 'opens.mjs'), String(longestMs), JSON.stringify(held)], { maxBuffer: 1 << 26 });
  return JSON.parse(stdout.trim().split('\n').at(-1));
}

// source: OURS, the picture in light opens with one set of programs, those for stars too, which come some frames after the first picture; it is asked here what they are, so that no list of them stands in a test
async function lightsOwn() {
  const sim = strictGpuDevice();
  try { expect((await openScreen(sim.device, 'bgra8unorm')).ok).toBe(true); } finally { vi.unstubAllGlobals(); }
  return new Set([...sim.createComputePipelineAsync.mock.calls, ...sim.createRenderPipelineAsync.mock.calls].map(([asked]) => asked.label));
}

it('shows the first picture of a galaxy while every program but those of the light itself is never done', async () => {
  const own = await lightsOwn(), all = await opening([], LONGEST_MS);
  expect(all.faults).toEqual([]);
  expect(all.shown).toBe(true);
  const held = all.asked.filter(label => !own.has(label) && !all.drawn.includes(label));
  // source: pass.gpu.ts kinds, the draws of the bare view are asked for beside the page; no part of the picture asks for a program of its own before the first picture
  expect(held.toSorted()).toEqual(['Letters', 'Lines', 'Marks', 'Patches']);
  const alone = await opening(held, Math.max(LEAST_MS, 2 * all.tookMs));
  expect(alone.shown, `never done: ${held.join(', ')}`).toBe(true);
}, 3 * LONGEST_MS);
