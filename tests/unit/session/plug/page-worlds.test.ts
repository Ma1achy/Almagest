import { expect, it, vi } from 'vitest';
import { visibleBands } from '../../../../src/core/physics/matter/substances/paint';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import type { BareRequest } from '../../../../src/engine/render/frame/choice';
import type { Cell, Eye, WorldLevel } from '../../../../src/engine/render/level/world';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { plugs } from '../../../../src/session/plug/cards';
import { isOn } from '../../../../src/session/plug/register';
import { openPlugs } from '../../../../src/session/plug/worlds';
import { NONE } from '../../../../src/universe/common';
import { flightFrames } from '../../../../src/universe/time/scene-frames';

const parentsOf = (under: NonNullable<NonNullable<(typeof plugs)[number]['world']>['under']>) => under.map(parent => typeof parent === 'string' ? parent : parent.level);

it.each([['no peoples', NONE], ['peoples and imagined life', { ...NONE, peoples: 1, imagined: 1 }]])('opens every system as the page does in real light, with %s, and none of them is at fault', async (_, how) => {
  const worlds = openPlugs(plugs, { seed: 1, how }, () => {}), camera = defaultCamera();
  const request: BareRequest = { address: 'home', time: 0n, camera, frames: flightFrames(1), viewChanged: true, debug: { ...DEBUG }, pictureBands: visibleBands };
  // source: session/plug/need.ts, the views of a debug picture open only when they are asked for by name
  const expected = plugs.filter(plug => plug.world && isOn(plug, how) && (!plug.world.when || plug.world.when.pictureModes)).map(({ id }) => id);
  const parents = new Set(plugs.flatMap(({ world }) => parentsOf(world?.under ?? [])));
  const empty: WorldLevel<Cell> = { here: () => [], size: () => ({ distanceM: 1, radiusM: 1, errorM: 1 }), children: () => [], flat: () => {} };
  const open = () => {
    worlds.begin(request);
    const { levels } = worlds.levels({ request, camera, bodies: null, systems: new Map() });
    expect(worlds.faults).toEqual([]);
    const all: Record<string, WorldLevel<Cell>> = { ...Object.fromEntries([...parents].map(name => [name, empty])), ...levels };
    worlds.hang(all);
    for (const name of parents) if (!levels[name]) all[name]!.attached?.({ address: name }, {} as Eye);
    return levels;
  };
  worlds.start();
  open();
  await vi.waitFor(() => { expect(expected.filter(id => !(id in worlds.held))).toEqual([]); }, 120_000);
  expect(open()).toHaveProperty(['comet-tails/tail']);
  expect(worlds.faults).toEqual([]);
}, 300_000);
