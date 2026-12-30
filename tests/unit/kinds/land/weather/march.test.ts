import { expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import type { CloudColumn } from '../../../../../src/engine/render/volume/clouds/gives';
import type { CloudSpace } from '../../../../../src/engine/render/volume/clouds/samples';

const radiusM = 6e6;
const sky: CloudColumn = {
  surfaceM: radiusM, cellM: 10, topM: 100, boundariesM: [0, 100], up: [0, 0, 1],
  sample: () => ({ waterKgM3: 3e-4, iceShare: 0, extinctionPerKm: 45, dustOpticalDepth: 0, cover: 1, rainPerKm: 0,
    radiusUm: 10, refractiveIndex: 1.333 }),
  incident: () => succeeded({ sun: [0, 0, 1], shadow: 0, skyNmgy: [0, 0, 0], directNmgy: [1, 1, 1], angularRadiusRad: 0 }),
};
const frame = childFrame(universeFrame(), { id: 'body', kind: 'body', unitPc: PC_PER_KM / 1000 });

it('uses the galaxy tree and returns its brick leases after the picture', async () => {
  const { CloudSlots } = await import('../../../../../src/engine/render/volume/clouds/store');
  const { VtTree } = await import('../../../../../src/engine/render/volume/tree');
  const { VtSlots } = await import('../../../../../src/engine/render/volume/tree/slots');
  const { VtResidency } = await import('../../../../../src/engine/render/volume/tree/residency');
  const { cloudLevels } = await import('../../../../../src/kinds/land/weather/columns/levels');
  const { FlatScene } = await import('../../../../../src/engine/render/debug-picture/scene');
  const { positionAt } = await import('../../../../../src/core/physics/frames/coordinates');
  const tree = new VtTree(), pool = new VtSlots({ dustSlots: 1 });
  const store = { tree, res: new VtResidency(tree, pool, 10), frames: [] };
  const slots = new CloudSlots();
  const galaxy = '10/263/248/270/0';
  function picture() {
    slots.join(galaxy, store);
    const faults: string[] = [];
    const cells = cloudLevels(new Map(), message => faults.push(message), slots);
    const eye = { at: positionAt(frame, [0, 0, radiusM + 50]) } as import('../../../../../src/engine/render/level/world').Eye;
    const roots = [...cells.here({ address: galaxy, place: { galaxy, star: [0, 0, 0, 0, 24222], body: 'C5' },
      own: frame, radiusM, clouds: { column: () => succeeded(sky), brick: () => expect.fail('Use the column for the lit brick') } }, eye)];
    expect([...tree.nodesOf(0)]).toHaveLength(roots.length);
    let node = roots.find(item => cells.size(item, eye).distanceM === 0)!;
    while (node.edgeM > 150) node = [...cells.here(node, eye)].find(item => cells.size(item, eye).distanceM === 0)!;
    const scene = new FlatScene();
    const clear = { ...sky, empty: () => true, sample: () => ({ ...sky.sample(0, 1), extinctionPerKm: 0 }) };
    const empty = { ...node, clouds: { ...node.clouds, column: () => succeeded(clear) } };
    cells.flat(empty, eye, scene, 16, 1);
    expect(pool.dustUsed).toBe(0);
    expect(scene.spaces).toEqual([]);
    cells.flat(node, eye, scene, 16, 1);
    const space = scene.spaces[0] as CloudSpace;
    expect(space.cloudBricks[0]!.slot).toBe(0);
    expect(space.cloudBricks[0]!.samples).toBeGreaterThan(0);
    expect(pool.dustUsed).toBe(1);
    expect(faults).toEqual([]);
    slots.clear();
    expect(pool.dustUsed).toBe(0);
    expect([...tree.nodesOf(0)]).toEqual([]);
    expect(store.frames).toEqual([]);
    return tree.count;
  }
  const allocated = picture();
  expect(picture()).toBe(allocated);
});
