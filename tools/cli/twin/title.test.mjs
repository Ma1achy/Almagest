import { expect, it } from 'vitest';
import { stripOf, emit } from '../../../src/engine/sound/emit';
import { gasMedium } from '../../../src/engine/sound/medium';
import { settings } from '../session/driver.mjs';
import { bareTwin } from './page.mjs';

it('starts the real title menu and enters the universe through its Start button', async () => {
  const visit = await bareTwin({ size: '800x600' }, settings.define, undefined, true);
  try {
    await visit.turn();
    const root = document.getElementById('viewport-root');
    expect(root.style.visibility).toBe('visible');
    const buttons = document.querySelectorAll('button');
    const start = buttons.find(button => button.ariaLabel === 'Start');
    expect(start).toBeDefined();
    start.click();
    expect(root.style.visibility).toBe('hidden');
    expect(visit.faults).toEqual([]);
  } finally {
    await visit.close();
  }
}, 60_000);

it('runs the sound strips worker with the actual seeded sound law', async () => {
  const visit = await bareTwin({ size: '64x48', seed: '1' }, settings.define);
  try {
    const medium = gasMedium({ pressurePa: 101325, temperatureK: 293.15, molarKg: 0.02896 });
    const want = { source: { address: 'floor', make: { law: 'footstep', numbers: {}, seed: 17 } }, row: 0, nth: 0n };
    const expected = stripOf(emit, want, medium);
    expect(expected.ok).toBe(true);
    let heard;
    const worker = new Worker(new URL('../../../src/engine/sound/mix/strips/make.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { heard = data; };
    worker.postMessage({ medium, wanted: [want] });
    const until = AbortSignal.timeout(5000);
    while (!heard && !until.aborted) await visit.turn();
    expect(heard).toEqual(expected);
    expect(heard.value.samples.some(value => value !== 0)).toBe(true);
    worker.terminate();
  } finally {
    await visit.close();
  }
}, 60_000);

it('starts a worker from its source path without a name in the twin', async () => {
  const visit = await bareTwin({ size: '64x48', seed: '1' }, settings.define);
  try {
    const lens = new URL('../../../src/engine/render/camera/lens/exposure.worker.ts', import.meta.url);
    const worker = new Worker(lens, { type: 'module' });
    const answer = new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => resolve(data);
      worker.onerror = ({ message }) => reject(Error(message));
    });
    worker.postMessage({ settings: { width: 0, height: 1, stride: 0 }, sources: [] });
    await expect(answer).resolves.toMatchObject({ answer: { ok: false, error: { kind: 'outside-law', law: 'lens' } }, coarse: true });
    const elsewhere = new URL('./exposure.worker.ts', import.meta.url);
    expect(() => new Worker(elsewhere)).toThrow('This worker is not in the twin');
    expect(visit.faults).toEqual([]);
  } finally {
    await visit.close();
  }
}, 60_000);
