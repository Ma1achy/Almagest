import { expect, it, vi } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { cosmicSystemKey, NONE } from '../../../../src/universe/common';
import { cosmologyIn } from '../../../../src/universe/cosmology';
import { momentAtCosmicGyr } from '../../../../src/universe/ages/cosmic-time';
import { COSMOLOGY } from '../../../../src/universe/time/epochs';
import { firstLightAt } from '../../../../src/universe/time/afterglow';
import { LAYER } from '../../../../src/kinds/cosmos/primordial/background/sky';
import * as early from '../../../../src/kinds/cosmos/primordial/core';
import { openPrimordialPicture } from '../../../../src/kinds/cosmos/primordial/picture.gpu';
import type { PrimordialSpace } from '../../../../src/kinds/cosmos/primordial/picture';
import primordial from '../../../../src/kinds/cosmos/primordial/plug';
import { facesFor } from '../../../../src/session/plug/faces';
import { flightFrames } from '../../../../src/universe/time/scene-frames';
import { valueOf } from '../../names/value';

it('places first light at the same distant wall as the primordial sky and the catalogue', () => {
  const wall = valueOf(firstLightAt(0n, NONE))!;
  expect(wall.radiusMpc).toBe(LAYER.middle);
  expect(wall.radiusMpc).toBe(COSMOLOGY.chiMax);
  expect(wall.observedTemperatureK).toBe(cosmologyIn(NONE).numbers.firstLightKelvin);
});

it('follows the light cone from before first light and uses the recipe in the bare verb', async () => {
  const how = { ...NONE, systems: { [cosmicSystemKey('hubbleOver100')]: .8 } };
  const wall = valueOf(firstLightAt(0n, how))!, before = momentAtCosmicGyr(wall.emittedGyr / 2, how);
  expect(valueOf(firstLightAt(before, how))).toBeNull();
  expect(wall.radiusMpc).not.toBe(LAYER.middle);
  const earlier = valueOf(firstLightAt(momentAtCosmicGyr(1, how), how))!;
  expect(earlier.radiusMpc).toBeLessThan(wall.radiusMpc);
  expect(earlier.observedTemperatureK).toBeGreaterThan(wall.observedTemperatureK);
  const universe = { seed: 1, how };
  const result = await primordial.verbs[0]!.answer({
    ...universe, moment: 0n, address: null, args: [], flags: {}, take: facesFor([primordial], universe)(primordial),
  });
  expect(valueOf(result)).toMatchObject({ ...wall, emitted: String(wall.emitted) });
});

it('opens the picture host without loading the tables until first light is in the frame', async () => {
  const here = vi.spyOn(early, 'earlyReady').mockReturnValue(false);
  const soon = vi.spyOn(early, 'earlySoon').mockResolvedValue(succeeded(undefined));
  try {
    const host = await openPrimordialPicture();
    const frames = flightFrames(1), scene = new FlatScene(), camera = defaultCamera();
    const frame = { frames, scene, camera, force: true };
    expect(host.prepare(frame)).toBe(false);
    expect(host.waiting).toBe(false);
    expect(soon).not.toHaveBeenCalled();
    const space = scene.spaces[scene.space(frames.scene)]! as PrimordialSpace;
    space.primordial = { seed: 1, how: NONE, moment: 0n, view: 'primordial/first-light' };
    host.prepare(frame);
    expect(host.waiting).toBe(true);
    expect(soon).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    host.prepare(frame);
    expect(host.waiting).toBe(false);
    expect(soon).toHaveBeenCalledTimes(1);
    host.destroy();
  } finally {
    soon.mockRestore();
    here.mockRestore();
  }
});
