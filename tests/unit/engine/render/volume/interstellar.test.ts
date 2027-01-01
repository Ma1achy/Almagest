import { expect, it } from 'vitest';
import { childFrame, positionAt, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../../src/core/result';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { BareRequest } from '../../../../../src/engine/render/frame/choice';
import type { Eye } from '../../../../../src/engine/render/level/world';
import volume from '../../../../../src/engine/render/volume/plug';
import type { NebulaNear } from '../../../../../src/makers/cosmos/galaxy/physics/nebular/gives';
import type { Plug } from '../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../src/session/plug/faces';
import { viewNamed, plugFaults } from '../../../../../src/session/plug/register';
import { NONE } from '../../../../../src/universe/common';

const GALAXIES = ['10/2/3/4/0', '10/2/3/5/0'];
it('hangs fronts under every open galaxy, only marks resolved sources and hears edits', async () => {
  const asked: string[] = [];
  const listeners = new Set<(keys: readonly string[]) => void>();
  const provider: Plug = {
    id: 'gas', name: 'Gas', ticket: '10', gives: { nebulae: { open: async () => ({
      moved(hear) { listeners.add(hear); return () => listeners.delete(hear); },
      async of({ address }) {
        asked.push(address);
        const child: NebulaNear = { address: address + '>1/0/0/0/1>hii-region', atPc: [20, 0, 0], radiusPc: 1,
          kind: 'ionised', seed: 1, form: 'hii-region', source: { address: address + '>1/0/0/0/1', atPc: [20, 0, 1],
            ageGyr: .001, massSun: 25, place: [1, 0, 0, 0, 1] } };
        return succeeded({ children: [child], birthGas: () => Promise.resolve(undefined), near: () => [child], gas: () => failed({ kind: 'part-not-in-yet', what: 'gas' }) });
      },
    }) } },
  };
  const universe = { seed: 1, how: NONE }, plugs = [provider, volume];
  const take = facesFor(plugs, universe)(volume);
  expect(plugFaults(plugs)).toEqual([]);
  expect(viewNamed('interstellar/fronts', plugs)?.flat).toBe(true);
  expect(volume.world.under).toEqual(['galaxies']);
  let woke!: () => void;
  const ready = new Promise<void>(resolve => { woke = resolve; });
  let wakes = 0;
  const world = await volume.world.open({ ...universe, take, wake() { if (++wakes === 2) woke(); }, cause: () => 0 });
  const camera = defaultCamera(800, 600);
  const frame = childFrame(universeFrame(), { id: 'galaxy', kind: 'galaxy', unitPc: 10 });
  const eye: Eye = { address: '', at: positionAt(frame, [0, 0, 0]), frames: { scene: frame, known: [frame] },
    camera, time: 0n, focalPx: 20, sceneOffset: [0, 0, 0] };
  const open = (system: string) => {
    const request = { time: eye.time, debug: { system } } as BareRequest;
    world.begin!(request);
    return world.levels({ request, camera, bodies: null });
  };
  expect(open('')).toEqual({});
  expect(asked).toEqual([]);
  const homes = GALAXIES.map(address => ({ address, galaxy: { address, frame, radiusM: 10 }, radiusM: 10, distanceM: 1, camera }));
  const levels = open('interstellar/fronts');
  const level = levels.interstellar!, fronts = levels['interstellar/fronts']!;
  for (const home of homes) expect([...level.here(home, eye)]).toEqual([]);
  expect(world.late).toEqual(GALAXIES);
  await ready;
  const scene = new FlatScene();
  scene.owners = new Map();
  for (const home of homes) {
    const [item] = [...level.here(home, eye)];
    expect(level.attached!(item!, eye)).toEqual(['interstellar/fronts']);
    expect([...fronts.here(item!, { ...eye, focalPx: 19 })]).toEqual([]);
    expect(world.about!(home.address + '>1/0/0/0/1')).toBeUndefined();
    const [region] = [...fronts.here(item!, eye)];
    expect(region!.address).toBe(home.address + '>1/0/0/0/1>hii-region');
    const extent = fronts.size(region!, eye);
    expect(extent.distanceM / extent.radiusM).toBeCloseTo(20);
    fronts.flat(region!, eye, scene, 1, 0);
    expect(world.about!(home.address + '>1/0/0/0/1')).toMatchObject({ massSun: 25 });
  }
  expect(scene.owners.get(scene.marks)).toEqual(GALAXIES.map(address => address + '>1/0/0/0/1'));
  expect(scene.owners.get(scene.lines)?.[0]).toBe(GALAXIES[0] + '>1/0/0/0/1>hii-region');
  expect(scene.by).toBe('');
  expect(scene.marks.count).toBe(2);
  expect(scene.lines.count).toBe(16);
  for (const hear of listeners) hear([GALAXIES[0] + '>1/0/0/0/1']);
  expect(listeners.size).toBe(1);
  expect(world.late).toEqual([]);
  open('');
  expect(listeners.size).toBe(0);
});
