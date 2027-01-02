import { expect, it } from 'vitest';
import { parse } from '../../../../src/ui/verbs.mjs';
import { start } from '../../../../tools/cli/session/driver.mjs';

const galaxy = '10/273/448/247/0';
const star = galaxy + '>11/1450/844/5/1501';
const body = star + '>A';
const otherWorld = '10/35/-9/-16/0>9/0/1/1/69>A1';
const go = (address, ...options) => parse(['go', address, '--arrive', '--within', '120', ...options]);

it('opens at a numbered body and flies directly between catalogue galaxies on the twin', async () => {
  const visit = await start(parse(['open', '--on', 'twin', '--seed', '1', '--scene', body, '--arrive', '--within', '120', '--lens', '34', '--at', '2', '--size', '64x48']));
  try {
    const state = await visit.run(parse(['state']));
    expect(state).toMatchObject({ seconds: 2, system: { body: 'A' } });
    expect(state.camera.fovYDeg).toBeCloseTo(34);
    const crossed = await visit.run(go(otherWorld, '--ticks', '0'));
    expect(crossed).toMatchObject({ address: otherWorld, moment: '0', after: { body: 'A1' } });
    expect(crossed.clearanceM).toBeGreaterThan(0);
    await expect(visit.run(go(star + '>NOT-A-BODY'))).rejects.toThrow('body NOT-A-BODY');
    await expect(visit.run(go(galaxy))).resolves.toMatchObject({ address: galaxy });
  } finally {
    await visit.close();
  }
}, 240_000);
