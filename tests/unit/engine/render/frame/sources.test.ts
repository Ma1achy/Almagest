import { expect, it } from 'vitest';
import { each } from '../../../../../src/core/math/geometry/components';
import { across, add, cross, dot, scale } from '../../../../../src/core/math/vec';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf, powerW } from '../../../../../src/engine/render/picture/bands';
import { cloud } from '../../../../../src/engine/render/picture/cloud';
import { disc } from '../../../../../src/engine/render/picture/disc';
import { Picture, pixelSr } from '../../../../../src/engine/render/picture/target';
import { litBrick } from '../../../../../src/engine/render/volume/clouds/samples';
import { dirAsked } from '../../../../../src/search/place-asked';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { steps } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';

const channels = valueOf(channelsOf(visibleBands));

it('integrates one dated stellar spectrum over a point and a resolved disc at the same distance', async () => {
  const address = '10/297/449/222/0>14/11264/0/0/1>A';
  const take = facesFor(plugs, { seed: 1, how: NONE })(plugs.find(p => p.id === 'light')!);
  const asked = { address, moment: 0n };
  const light = valueOf(await atPlace(take, 'light', asked));
  const { radius: radiusM } = valueOf(await atPlace(take, 'ages', asked)).body!;
  const watts = valueOf(powerW(light, channels));
  const distanceM = radiusM * 100;
  const irradianceWm2 = scale(watts, 1 / (4 * Math.PI * distanceM ** 2));
  for (const focalPx of [10, 600]) {
    const view = { width: 17, height: 17, focalPx };
    const picture = new Picture(view, visibleBands);
    disc(picture, { address, centreM: [0, 0, distanceM], radiusM, irradianceWm2 });
    const target = picture.advance(Infinity)!;
    const count = target.samples.filter(x => x > 0).length;
    if (focalPx === 10) expect(count).toBe(1);
    else expect(count).toBeGreaterThan(100);
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let i = 0; i < target.samples.length; i++) sum += target.radianceWm2Sr[3 * i + c]! * pixelSr(view, i % 17, Math.floor(i / 17));
      expect(sum / irradianceWm2[c]!).toBeCloseTo(1, 6);
    }
  }
});

it('interleaves real weather cells from the Fenoel tower with a foreground surface', async () => {
  const address = '10/263/248/270/0>0/0/0/0/24222>C5';
  const take = facesFor(plugs, { seed: 11, how: NONE })(plugs.find(p => p.id === 'cloud-volumes')!);
  const clouds = valueOf(await atPlace(take, 'clouds', { address, moment: steps(67590) }));
  const column = valueOf(clouds.column({ direction: [...valueOf(dirAsked(['-19.16', '-16']))], cellM: 32 }));
  const { up, surfaceM, topM } = column;
  const eye = scale(up, surfaceM + 2 * topM);
  const least = each(i => up[i]! * (surfaceM + topM / 2) - topM);
  const brick = valueOf(litBrick(column, least, 2 * topM, eye, visibleBands, 0, 4));
  const picture = new Picture({ width: 3, height: 1, focalPx: 32 }, visibleBands);
  const right = across(up), down = cross(right, up);
  cloud(picture, channels, { eye, world: point => add(add(scale(right, point[0]), scale(down, point[1])), scale(up, -point[2])), camera: point => [dot(point, right), dot(point, down), -dot(point, up)],
    ray: () => scale(up, -1) }, address, brick);
  picture.add(ray => ray.add({ kind: 'surface', address, distanceM: 1, radianceWm2Sr: [1, 2, 3], transmission: [0, 0, 0] }),
    { left: 0, top: 0, right: 1, bottom: 1 });
  const target = picture.advance(Infinity)!;
  expect(target.samples[0]).toBe(1);
  expect(target.radianceWm2Sr[0]).toBe(1);
  expect(target.samples[1]).toBeGreaterThan(1);
  expect(target.transmission[3]).toBeLessThan(1);
  expect(target.radianceWm2Sr[3]).toBeGreaterThan(0);
});

it('uses the light face at dusk for the air in front of a surface', async () => {
  const { surface } = await import('../../../../../src/engine/render/picture/surface');
  const { LightRay } = await import('../../../../../src/engine/render/picture/ray');
  const asked = { address: '10/273/448/247/0>11/0/0/0/39>A1', moment: steps(1748739) };
  const take = facesFor(plugs, { seed: 1, how: NONE })(plugs.find(p => p.id === 'light')!);
  const light = valueOf(await atPlace(take, 'light', asked));
  const { radius } = valueOf(await atPlace(take, 'ages', asked)).body!;
  const direction: [number, number, number] = [-0.131944557565111, 0.243903639879515, 0.960781790097248];
  const beam = valueOf(light.incident({ direction, cellM: 1, eyeM: scale(direction, radius + 1000) }, visibleBands));
  const path = beam.path!;
  expect(path.transmission[0]).toBeLessThan(1);
  const ray = new LightRay(1);
  const leavingNmgySr: [number, number, number] = [1, 2, 3];
  surface(ray, channels, { address: asked.address, distanceM: 1000, leavingNmgySr, transmission: [0, 0, 0], path });
  const read = ray.resolve();
  for (let i = 0; i < 3; i++) {
    const expected = leavingNmgySr[i]! * path.transmission[i]! + path.scatteredNmgySr[i]!;
    expect(read.radianceWm2Sr[i]! / (channels.wm2PerNmgy[i]! * expected)).toBeCloseTo(1, 10);
  }
});
