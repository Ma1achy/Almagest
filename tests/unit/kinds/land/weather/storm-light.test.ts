import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { towerShare } from '../../../../../src/makers/shared/particles/cover';
import { byName } from '../../../../../src/core/random/chain';
import { across, cross, dot, scale, type Vector3 } from '../../../../../src/core/math/vec';
import { each } from '../../../../../src/core/math/geometry/components';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import type { CloudColumn } from '../../../../../src/engine/render/volume/clouds/gives';
import { cloudCode } from '../../../../../src/engine/render/volume/clouds/picture.gpu';
import { litBrick, type CloudSpace } from '../../../../../src/engine/render/volume/clouds/samples';
import { cloudTiles } from '../../../../../src/engine/render/volume/clouds/tiles';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import plug from '../../../../../src/kinds/land/weather/plug';
import { dirAsked } from '../../../../../src/search/place-asked';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { steps } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';

const address = '10/263/248/270/0>0/0/0/0/24222>C5';
const frame = childFrame(universeFrame(), { id: address, kind: 'body', unitPc: PC_PER_KM / 1000 });

function picture(column: CloudColumn, heightM: number, width: number) {
  const { up, surfaceM, topM } = column;
  const back = scale(up, heightM > topM ? 1 : -1);
  const right = across(back), down = cross(right, back);
  const eyeM = scale(up, surfaceM + heightM);
  const edgeM = 2 * topM;
  const leastM = each(i => up[i]! * (surfaceM + topM / 2) - edgeM / 2);
  const brick = valueOf(litBrick(column, leastM, edgeM, eyeM, visibleBands, 0));
  const view = new FlatView();
  view.rows.next();
  const focalPx = width * Math.max(heightM, topM) / 1000;
  view.rows.floats.set([...eyeM, 2 / width, 0, 0, 0, -2 / width, ...right, focalPx, ...down, 1, ...back, 0]);
  const space: CloudSpace = { cell: [0, 0, 0], frame, cloudBricks: [brick] };
  const { data, count } = valueOf(cloudTiles([space], view, width, width, 1, 16, 1e7));
  expect(count).toBeGreaterThan(0);
  const code = cloudCode() + `
@group(0) @binding(8) var<storage, read_write> output: array<vec4f>;
@compute @workgroup_size(1) fn sampleSky(@builtin(global_invocation_id) id: vec3u) {
  let v = views[0];
  let xy = vec2f(id.xy) + vec2f(0.5) - vec2f(1.0 / v.pixelX, -1.0 / v.pixelY);
  let r = cloudRay(bricks[0], normalize(v.right * xy.x + v.down * xy.y - v.back * v.focalPx));
  output[id.y * ${width}u + id.x] = vec4f(r.light, f32(r.samples));
}`;
  const out = new Float32Array(4 * width * width);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('sampleSky', [width, width, 1], {
    0: { 0: view.rows.floats, 4: data[0]!, 5: data[1]!, 6: data[2]!, 7: data[3]!, 8: out },
  });
  let total = 0, samples = 0;
  for (let i = 0; i < out.length; i += 4) {
    total += out[i]! + out[i + 1]! + out[i + 2]!;
    samples += out[i + 3]!;
  }
  return { mean: total / (3 * width ** 2), samples: samples / width ** 2 };
}

it('lights a generated tower at night, low sun and noon, seen from above, within and below', async () => {
  const take = facesFor(plugs, { seed: 11, how: NONE })(plug);
  for (const at of [48078, 55395, 67590]) {
    const asked = { address, moment: steps(at) };
    const weather = valueOf(await atPlace(take, 'weather', asked));
    const clouds = valueOf(await atPlace(take, 'clouds', asked));
    const direction: Vector3 = [...valueOf(dirAsked(['-19.16', '-16']))];
    const spot = { direction, cellM: 32, heightM: 0 };
    const storm = valueOf(weather.at(spot, 'sustained')).sky.storm;
    const column = valueOf(clouds.column(spot));
    expect(valueOf(clouds.column({ ...spot, heightM: 5000 }))).toBe(column);
    expect(valueOf(column.nearby!({ ...spot, cellM: 64 }))).not.toBe(column);
    const light = valueOf(column.incident(5000, visibleBands));
    const high = Math.max(...[light, ...light.others ?? []].slice(0, 3).map(b => dot(b.sun, direction)));
    expect(storm.topM).toBeGreaterThan(8700);
    const seed = byName(11, 'body', address);
    expect(towerShare({ seed, cellM: 32, surfaceM: scale(direction, column.surfaceM) }, storm.coreHalfWidthM)).toBeGreaterThan(0.99);
    if (at === 48078) {
      expect(high).toBeLessThan(0);
      expect(light.echoes).toBeGreaterThan(0);
    } else if (at === 55395) {
      expect(high).toBeGreaterThan(0);
      expect(high).toBeLessThan(0.05);
    } else expect(high).toBeGreaterThan(0.75);
    for (const heightM of [100000, 5000, 50]) {
      const small = picture(column, heightM, 4), large = picture(column, heightM, 8);
      // source: the largest observed change across these nine Fenoel views was 4.44%, rounded up to the next percent.
      expect(Math.abs(small.mean / large.mean - 1)).toBeLessThan(0.05);
      expect(large.mean).toBeGreaterThan(0);
      expect(small.samples).toBeGreaterThan(0);
      expect(large.samples).toBe(small.samples);
    }
  }
}, 120000);
