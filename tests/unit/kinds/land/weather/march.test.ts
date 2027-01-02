import { expect, it } from 'vitest';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { succeeded } from '../../../../../src/core/result';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import type { VolumeBoundRecord, VolumeSpace } from '../../../../../src/engine/render/volume/march/layout';

const radiusM = 6e6;
const record = (maxExtinctionPerM: number): VolumeBoundRecord => ({ leastM: [0, 0, radiusM], sizeM: [1, 1, 1], maxExtinctionPerM, maxEmissionPerM: 0, minStepM: 0, up: [0, 0, 1], surfaceM: radiusM,
  recordFirst: 0, recordCount: 1, lamps: [], flags: 0, maxSteps: 1, offsets: [], extras: [] });
const frame = childFrame(universeFrame(), { id: 'body', kind: 'body', unitPc: PC_PER_KM / 1000 });

it('stands in the tree of its galaxy, leaves it after the picture, and needs none of its bricks though all are taken', async () => {
  const { CloudTrees } = await import('../../../../../src/engine/render/volume/clouds/store');
  const { VtTree } = await import('../../../../../src/engine/render/volume/tree');
  const { VtSlots } = await import('../../../../../src/engine/render/volume/tree/slots');
  const { VtResidency } = await import('../../../../../src/engine/render/volume/tree/residency');
  const { cloudLevels } = await import('../../../../../src/kinds/land/weather/columns/levels');
  const { FlatScene } = await import('../../../../../src/engine/render/debug-picture/scene');
  const { positionAt } = await import('../../../../../src/core/physics/frames/coordinates');
  const tree = new VtTree(), pool = new VtSlots({ dustSlots: 1 });
  const store = { tree, res: new VtResidency(tree, pool, 10), frames: [] };
  expect(pool.alloc('dust', false)).not.toBeNull();
  const slots = new CloudTrees();
  const galaxy = '10/263/248/270/0';
  function picture() {
    slots.join(galaxy, store);
    const faults: string[] = [];
    const cells = cloudLevels(new Map(), message => faults.push(message), slots, false, undefined, visibleBands);
    const eye = { at: positionAt(frame, [0, 0, radiusM + 50]) } as import('../../../../../src/engine/render/level/world').Eye;
    const roots = [...cells.here({ address: galaxy, place: { galaxy, star: [0, 0, 0, 0, 24222], body: 'C5' },
      own: frame, radiusM, clouds: { column: () => expect.fail('Use the volume'), volume: () => succeeded(record(1)), brick: () => expect.fail('Use the volume') } }, eye)];
    expect([...tree.nodesOf(0)]).toHaveLength(roots.length);
    let node = roots.find(item => cells.size(item, eye).distanceM === 0)!;
    while (node.edgeM > 150) node = [...cells.here(node, eye)].find(item => cells.size(item, eye).distanceM === 0)!;
    const scene = new FlatScene();
    const empty = { ...node, clouds: { ...node.clouds, volume: () => succeeded(record(0)) } };
    cells.flat(empty, eye, scene, 16, 1);
    expect(scene.spaces).toEqual([]);
    cells.flat(node, eye, scene, 16, 1);
    const space = scene.spaces[0] as VolumeSpace;
    expect(space.volumes).toHaveLength(1);
    expect(pool.dustUsed).toBe(1);
    expect(faults).toEqual([]);
    slots.clear();
    expect(pool.dustUsed).toBe(1);
    expect([...tree.nodesOf(0)]).toEqual([]);
    expect(store.frames).toEqual([]);
    return tree.count;
  }
  const allocated = picture();
  expect(picture()).toBe(allocated);
});
