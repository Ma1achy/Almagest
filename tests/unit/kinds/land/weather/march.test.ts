import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { succeeded } from '../../../../../src/core/result';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import type { CloudColumn } from '../../../../../src/engine/render/volume/clouds/gives';
import { cloudCode } from '../../../../../src/engine/render/volume/clouds/picture.gpu';
import { litBrick, type CloudSpace } from '../../../../../src/engine/render/volume/clouds/samples';
import { cloudTiles } from '../../../../../src/engine/render/volume/clouds/tiles';
import { valueOf } from '../../../names/value';

const radiusM = 6e6;
const sky: CloudColumn = {
  surfaceM: radiusM, cellM: 10, topM: 100, boundariesM: [0, 100], up: [0, 0, 1],
  sample: () => ({ waterKgM3: 3e-4, iceShare: 0, extinctionPerKm: 45, dustOpticalDepth: 0, cover: 1, rainPerKm: 0,
    radiusUm: 10, refractiveIndex: 1.333 }),
  incident: () => succeeded({ sun: [0, 0, 1], shadow: 0, skyNmgy: [0, 0, 0], directNmgy: [1, 1, 1], angularRadiusRad: 0 }),
};
const frame = childFrame(universeFrame(), { id: 'body', kind: 'body', unitPc: PC_PER_KM / 1000 });

function measure(heightM: number, sign: number, width: number) {
  const eyeM: [number, number, number] = [0, 0, radiusM + heightM];
  const view = new FlatView();
  view.rows.next();
  view.rows.floats.set([...eyeM, 2 / width, 0, 0, 0, -2 / width, 1, 0, 0, width, 0, 1, 0, 1, 0, 0, -sign, 0]);
  const brick = valueOf(litBrick(sky, [-50, -50, radiusM], 100, eyeM, visibleBands, 0));
  const space: CloudSpace = { cell: [0, 0, 0], frame, cloudBricks: [brick] };
  expect(cloudTiles([space], view, width, width, 1, 16, 4).ok).toBe(false);
  const { data, count } = valueOf(cloudTiles([space], view, width, width, 1, 16, 1e7));
  expect(count).toBeGreaterThan(0);
  const code = cloudCode() + `
@group(0) @binding(8) var<storage, read_write> output: array<vec4f>;
@compute @workgroup_size(1) fn testRay() {
  let r = cloudRay(bricks[0], vec3f(0.0, 0.0, ${sign}.0));
  output[0] = vec4f(r.light.x, r.transmission, r.firstM, f32(r.samples));
  output[1] = vec4f(f32(r.reads));
}`;
  const out = new Float32Array(8);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('testRay', 1, {
    0: { 4: data[0]!, 5: data[1]!, 6: data[2]!, 7: data[3]!, 8: out },
  });
  return { light: out[0]!, transmission: out[1]!, firstM: out[2]!, samples: out[3]!, reads: out[4]!, ground: brick.groundPass };
}

it('marches the packed weather brick from orbit and inside, clips at ground and counts the samples', () => {
  const outside = measure(200, -1, 16);
  expect(outside.firstM).toBeCloseTo(100, 3);
  expect(outside.transmission / outside.ground).toBeCloseTo(Math.exp(-4.5), 5);
  expect(outside.samples).toBeGreaterThanOrEqual(10);
  // source: emulated 100 m crossing, ten bilinear samples, two neighbouring planes and the ground.
  expect(outside.samples).toBe(10);
  expect(outside.reads).toBe(4 * (outside.samples + 2 + 1));
  expect(outside.light).toBeGreaterThan(0);
  expect(measure(200, -1, 32)).toEqual(outside);
  const inside = measure(50, 1, 16);
  expect(inside.samples).toBe(5);
  expect(inside.reads).toBe(4 * inside.samples);
  expect(inside.firstM).toBe(0);
  expect(inside.transmission).toBeCloseTo(Math.exp(-2.25), 5);
  expect(inside.samples).toBeLessThan(outside.samples);
});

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
