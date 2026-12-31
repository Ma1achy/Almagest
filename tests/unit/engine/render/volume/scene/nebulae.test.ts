import { expect, it } from 'vitest';
import { visibleBands } from '../../../../../../src/core/physics/matter/substances/paint';
import { succeeded } from '../../../../../../src/core/result';
import { channelsOf } from '../../../../../../src/engine/render/picture/bands';
import { GalaxyNebulae } from '../../../../../../src/engine/render/volume/scene/nebulae';
import { flightFrames } from '../../../../../../src/universe/time/scene-frames';
import { NONE } from '../../../../../../src/universe/common';
import { valueOf } from '../../../../names/value';

it('asks for the nebulae of each galaxy once, however many are in view', async () => {
  const asked: string[] = [], frame = flightFrames(1).scene;
  const queue = { request: (_: unknown, job: string, wish: { address?: string }) => { asked.push(`${job}/${wish.address ?? ''}`); return Promise.resolve(job === 'stir' ? { words: new Uint32Array(4) } : { result: succeeded([]) }); } };
  const nebulae = new GalaxyNebulae({ seed: 1, how: NONE } as never, () => {}, queue as never), channels = valueOf(channelsOf(visibleBands));
  const eye = { at: { frame, cell: [0, 0, 0], offset: [0, 0, 0] }, time: 0n, focalPx: 600 };
  const homes = Array.from({ length: 26 }, (_, i) => ({ address: 'galaxy ' + i, galaxy: { frame }, radiusM: 1, distanceM: 1, camera: { width: 960, height: 600 } }));
  for (let turn = 0; turn < 4; turn++) {
    for (const home of homes) nebulae.of(home as never, eye as never, [], 0, channels, 'bands');
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  const whole = asked.filter(name => name.startsWith('nebulae/'));
  expect(whole).toHaveLength(homes.length);
  expect(new Set(whole).size).toBe(homes.length);
});
