import { expect, it } from 'vitest';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { layOver } from '../../../../../src/engine/render/picture/layer';
import { traceReference } from '../../../../../src/engine/render/picture/reference';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { valueOf } from '../../../names/value';

const bands = { channels: [[[.62, 1]], [[.55, 1]], [[.45, 1]]] as [number, number][][], z: 0 };
const made = () => new LightScene({ width: 4, height: 4, focalPx: 4 }, bands, valueOf(channelsOf(bands)));
const slab = (light: number, through: number, depthM: number) => ({ bounds: { left: 0, top: 0, right: 4, bottom: 4 }, wide: 2, high: 2,
  radianceWm2Sr: new Float32Array(12).fill(light), transmission: new Float32Array(4).fill(through), depthM });

it('lays two layers in order of distance, the near one dimming the far one, whichever comes first', () => {
  for (const order of [[slab(2, .5, 1), slab(8, .25, 3)], [slab(8, .25, 3), slab(2, .5, 1)]]) {
    const scene = made();
    for (const layer of order) layOver(scene, layer);
    const picture = traceReference(scene);
    expect(picture.radianceWm2Sr[0]).toBeCloseTo(2 + .5 * 8, 5);
    expect(picture.transmission[0]).toBeCloseTo(.125, 5);
    expect(picture.depthM[0]).toBe(1);
  }
});

it('leaves a pixel alone where nothing is sent and nothing held back, and dims a point behind', () => {
  const scene = made();
  layOver(scene, slab(0, 1, 5));
  expect(scene.surfaceHits!.data.every((x, i) => i % 16 !== 0 || x === 0)).toBe(true);
  layOver(scene, slab(0, 0, 5));
  scene.add({ kind: 'point', address: 'star', centreM: [0, 0, 10], radiusM: 0, irradianceWm2: [1, 1, 1] });
  expect(Math.max(...traceReference(scene).radianceWm2Sr)).toBe(0);
});
