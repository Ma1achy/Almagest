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

it('goes back to a coarser map of a galaxy once that has its cells under a pixel, and not before', async () => {
  const ctx = madeGalaxy(BASE_GALAXY_RECORDS[0]!.drawn!).data.structureCtx, wake = vi.fn(), sides: number[] = [], made = galaxyMatter(ctx, 64);
  const queue = { request: (_: unknown, __: unknown, { side }: { side: number }) => { sides.push(side); return Promise.resolve({ result: succeeded([{ ...made, side }]) }); }, peek: () => undefined };
  const matters = new GalaxyMatters({ seed: 1, how: NONE } as never, wake, () => 0, queue as never), frame = sceneFrame(ctx.units.kpcPerUnit), tell = vi.fn();
  const seen = async (radiusPx: number) => {
    matters.prepare('here', 0n, radiusPx);
    await vi.waitFor(() => expect(matters.held.get('here')!.asked).toBeUndefined());
    matters.partsOf({ address: 'here', galaxy: { frame }, radiusM: 1, distanceM: 2, camera: {} } as never, { time: 0n, focalPx: 1, frames: flightFrames(1) } as never, { volumes: new VolumeShelf(), space: () => 0 } as never, tell);
    const late = matters.late;
    await vi.waitFor(() => expect(matters.held.get('here')!.asked).toBeUndefined());
    return late;
  };
  await seen(400);
  await seen(150);
  expect(sides).toEqual([64, 1024]);
  expect(await seen(100), 'a coarser map keeps no picture waiting').toEqual([]);
  expect(sides).toEqual([64, 1024, 512]);
  await seen(150);
  await seen(200);
  expect(sides).toEqual([64, 1024, 512, 1024]);
  for (const [i, side] of sides.entries()) if (side < (sides[i - 1] ?? 0)) expect(0.6 * side / (2 * 100)).toBeGreaterThan(1);
  expect(tell).not.toHaveBeenCalled();
}, 120000);

it('sends the stars of a galaxy once while a finer map passes in over a coarser one, and those of a changed galaxy beside the old', async () => {
  const ctx = madeGalaxy(BASE_GALAXY_RECORDS[0]!.drawn!).data.structureCtx, made = galaxyMatter(ctx, 64), at = { revision: 0 };
  const queue = { request: (_: unknown, __: unknown, { side }: { side: number }) => Promise.resolve({ result: succeeded([{ ...made, side, mixture: structuredClone(made.mixture) }]) }), peek: () => undefined };
  const matters = new GalaxyMatters({ seed: 1, how: NONE } as never, vi.fn(), () => at.revision, queue as never), frame = sceneFrame(ctx.units.kpcPerUnit);
  const home = { address: 'here', galaxy: { frame }, radiusM: 1, distanceM: 2, camera: {} } as never, out = { volumes: new VolumeShelf(), space: () => 0 } as never, eye = { time: 0n, focalPx: 1, frames: flightFrames(1) } as never;
  const seen = async (radiusPx: number) => {
    matters.prepare('here', 0n, radiusPx);
    for (let n = 0; n < 2; n++) { await vi.waitFor(() => expect(matters.held.get('here')!.asked).toBeUndefined()); matters.partsOf(home, eye, out, vi.fn()); }
    await vi.waitFor(() => expect(matters.held.get('here')!.asked).toBeUndefined());
    return { now: matters.partsOf(home, eye, out, vi.fn())[0]!, older: matters.olderOf(home, out)?.[0] };
  };
  const finer = await seen(20);
  expect([finer.older!.side, finer.now.side]).toEqual([64, 128]);
  expect(finer.now.mixture).toBe(finer.older!.mixture);
  at.revision = 1;
  const changed = await seen(20);
  expect(changed.now.mixture).not.toBe(finer.now.mixture);
}, 120000);
