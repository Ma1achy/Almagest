import { expect, it, vi } from 'vitest';
import { universeFrame } from '../../../src/core/physics/frames/coordinates';
import { defaultCamera } from '../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../src/engine/render/debug-picture/scene';
import type { FrameReading } from '../../../src/engine/render/level/world';
import { DEBUG } from '../../../src/engine/run/config/debug-overlay';
import type { BareSelection } from '../../../src/session/selection';
import { markPixels } from '../../../src/session/inquiry/mark-pixels';
import { succeeded } from '../../../src/core/result';
import { pictureAddress } from '../../../src/session/inquiry/picture-address';
import { readFacts } from '../../../src/session/inquiry/facts/verb';
import type { StarPlace } from '../../../src/universe/address';
import { standIns } from '../names/stand-in';

it('reads the picked ground tile on the date of the picture and asks the facts face for its causes', async () => {
  const galaxy = '10/273/448/247/0', moment = 19n;
  const systems = new Map([['system-40', { scene: { of: [8, 12, 3, 0, 17] as StarPlace } }]]);
  const address = pictureAddress(galaxy + '/system-40/A1/3/9/14/501', systems, 'tree-5');
  expect(address).toBe(galaxy + '>8/12/3/0/17>A1>ground 3/9/14/501>thing tree-5');
  const why = vi.fn(() => succeeded([{ stage: 'ground', value: 'Basalt' }]));
  const of = vi.fn(async () => succeeded({ name: { name: 'Slope' }, why }));
  const host = { take: standIns({ facts: { of } }) };
  vi.spyOn(host, 'take');
  const { take } = host;
  expect(await readFacts(take, { address: address!, moment }, '')).toEqual(
    succeeded({ name: { name: 'Slope' }, steps: [{ stage: 'ground', value: 'Basalt' }] }),
  );
  expect(take).toHaveBeenCalledExactlyOnceWith('facts');
  expect(of).toHaveBeenCalledExactlyOnceWith({ address, moment });
  expect(why).toHaveBeenCalledExactlyOnceWith('');
});

it('projects a matching address at its drawn place', () => {
  const address = '10/273/448/247/0', camera = defaultCamera(640, 480), frame = universeFrame();
  const request = { address, time: 0n, camera, frames: { scene: frame, known: [frame] }, debug: DEBUG, viewChanged: false };
  const out = new FlatScene();
  out.mark(out.space(frame), 0, 0, 0, 0xffffffff, 2);
  const selection = { out, scenes: new Map() } as unknown as BareSelection;
  const reading = { made: [{ address, level: 'galaxies', ends: [0, 0, 1, 0] }] } as FrameReading;
  expect(markPixels(selection, request, reading, [address, '10/273/448/248/0'])).toEqual([
    { address, pixel: [camera.width / 2, camera.height / 2] },
  ]);
});
