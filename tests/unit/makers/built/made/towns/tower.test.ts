import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { Mesh } from '../../../../../../src/makers/built/made/living-ground/kit';
import * as land from '../../../../../../src/makers/built/made/settlements/land/index';
import { mats } from '../../../../../../src/makers/built/made/settlements/pen';
import { Stage } from '../../../../../../src/makers/built/made/settlements/stage';
import { VIEWS } from '../../../../../../src/makers/built/made/settlements/views';
import { grown } from '../../../../../../src/makers/built/made/townscapes/towns';

it('seeds every noise sample without changing the bay lighthouse colours', () => {
  const town = grown('light');
  const stage = new Stage(town, VIEWS.light!.year);
  const light = town.coast!.lights[0]!;
  const mesh = new Mesh();
  const noise = vi.spyOn(land, 'noise');
  try {
    stage['tower'](mesh, mats(stage.sc), light.at, light.ground, light.high - light.ground + 1, 3.1, false);
    // source: bay tower before supplying the seed, hash4 in land/noise.ts converted the missing argument to zero
    expect(createHash('sha256').update(mesh.c.a.subarray(0, mesh.c.n)).digest('hex'))
      .toBe('368a990225441d63aa1ec99d4afa118dc1c41c3c712ea34e09cac05264224b4d');
    expect(noise).toHaveBeenCalled();
    expect(noise.mock.calls.every(call => call[3] === 0)).toBe(true);
  } finally {
    noise.mockRestore();
  }
});
