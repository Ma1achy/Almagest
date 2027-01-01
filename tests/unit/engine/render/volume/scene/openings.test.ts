import { expect, it, vi } from 'vitest';
import { GalaxyMatters } from '../../../../../../src/engine/render/volume/scene/matters';
import { VolumeShelf } from '../../../../../../src/engine/render/picture/volume-shelf';
import { galaxyMatter } from '../../../../../../src/engine/render/volume/galaxies/matter';
import { sceneFrame } from '../../../../../../src/universe/time/scene-frames';
import { NONE } from '../../../../../../src/universe/common';
import { succeeded } from '../../../../../../src/core/result';
import { madeGalaxy } from '../../../../../../src/engine/render/web/galaxy-work';
import { BASE_GALAXY_RECORDS } from '../../../../../../src/makers/cosmos/galaxy/laws/records';
import { flightFrames } from '../../../../../../src/universe/time/scene-frames';

it('gives the rows of another design at the same address another name', async () => {
  const names = await Promise.all([0, 2].map(async design => {
    const ctx = madeGalaxy(BASE_GALAXY_RECORDS[design]!.drawn!).data.structureCtx, wake = vi.fn(), volumes = new VolumeShelf();
    const queue = { request: () => Promise.resolve({ result: succeeded([galaxyMatter(ctx, 64)]) }), peek: () => undefined };
    const matters = new GalaxyMatters({ seed: 1, how: NONE } as never, wake, () => 0, queue as never), frame = sceneFrame(ctx.units.kpcPerUnit), tell = vi.fn();
    matters.prepare('here', 0n, 10);
    await vi.waitFor(() => expect(wake).toHaveBeenCalled());
    const parts = matters.partsOf({ address: 'here', galaxy: { frame }, radiusM: 1, distanceM: 2, camera: {} } as never, { time: 0n, focalPx: 1, frames: flightFrames(1) } as never, { volumes, space: () => 0 } as never, tell);
    expect(tell).not.toHaveBeenCalled();
    return [parts[0]!.matter, parts[0]!.tree, parts[0]!.galaxy];
  }));
  names[0]!.forEach((name, i) => expect(names[1]![i]).not.toBe(name));
}, 120000);
