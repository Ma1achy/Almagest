import { expect, it } from 'vitest';
import { towerShare } from '../../../../../src/makers/shared/particles/cover';
import { byName } from '../../../../../src/core/random/chain';
import { across, add, cross, dot, scale, unit } from '../../../../../src/core/math/vec';
import { each } from '../../../../../src/core/math/geometry/components';
import { childFrame, PC_PER_KM, universeFrame, type Frame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import type { CloudColumn } from '../../../../../src/engine/render/volume/clouds/gives';
import { cloudRayCode } from './brick-rays';
import { litBrick, type CloudSpace } from '../../../../../src/engine/render/volume/clouds/samples';
import { cloudTiles } from './layer-tiles';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import plug from '../../../../../src/kinds/land/weather/plug';
import { verbNamed } from '../../../../../src/session/plug/register';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { steps } from '../../../../../src/universe/time/clock';
import { drawNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

function tower(column: CloudColumn, heightM: number) {
  const { up, surfaceM, topM } = column;
  const back = scale(up, heightM > topM ? 1 : -1);
  const right = across(back), down = cross(right, back);
  const eyeM = scale(up, surfaceM + heightM);
  const edgeM = 2 * topM;
  const leastM = each(i => up[i]! * (surfaceM + topM / 2) - edgeM / 2);
  // source: the four-cell cloud brick fixture in tests/unit/engine/render/picture/live-proof.test.ts.
  const brick = valueOf(litBrick(column, leastM, edgeM, eyeM, visibleBands, 0, 4));
  return { eyeM, back, right, down, brick, scaleM: Math.max(heightM, topM) };
}

function picture({ eyeM, back, right, down, brick, scaleM }: ReturnType<typeof tower>, width: number, frame: Frame) {
  const view = new FlatView();
  view.rows.next();
  const focalPx = width * scaleM / 1000;
  view.rows.floats.set([...eyeM, 2 / width, 0, 0, 0, -2 / width, ...right, focalPx, ...down, 1, ...back, 0]);
  const space: CloudSpace = { cell: [0, 0, 0], frame, cloudBricks: [brick] };
  const { data, count } = valueOf(cloudTiles([space], view, width, width, 1, 16, 1e7));
  expect(count).toBeGreaterThan(0);
  const coarse = 4, stride = 4, samplesAtCoarseCentres = width > coarse ? coarse ** 2 : 0;
  const code = cloudRayCode() + `
@group(0) @binding(8) var<storage, read_write> output: array<vec4f>;
@compute @workgroup_size(1) fn sampleSky(@builtin(global_invocation_id) id: vec3u) {
  let v = views[0];
  let index = id.y * ${width}u + id.x;
  var pixel = vec2f(id.xy) + vec2f(0.5);
  if (id.y >= ${width}u) {
    let coarseIndex = index - ${width * width}u;
    pixel = (vec2f(f32(coarseIndex % ${coarse}u), f32(coarseIndex / ${coarse}u)) + vec2f(0.5)) * ${width / coarse}.0;
  }
  let xy = pixel - vec2f(1.0 / v.pixelX, -1.0 / v.pixelY);
  let r = cloudRay(bricks[0], normalize(v.right * xy.x + v.down * xy.y - v.back * v.focalPx));
  output[index] = vec4f(r.light, f32(r.samples));
}`;
  const pixels = width * width, dummy = new Uint32Array(1);
  const out = drawNative(
    code, [view.rows.floats, dummy, dummy, dummy, ...data, new Float32Array(stride * (pixels + samplesAtCoarseCentres))],
    [width, width + samplesAtCoarseCentres / width], 2,
  );
  let total = 0;
  for (let i = 0; i < stride * pixels; i += stride) total += out[i]! + out[i + 1]! + out[i + 2]!;
  const first = samplesAtCoarseCentres ? pixels : 0;
  const samples = Array.from({ length: coarse ** 2 }, (_, index) => out[stride * (first + index) + 3]!);
  return { mean: total / (3 * pixels), samples };
}

it('lights a generated tower at night, low sun and noon, seen from above, within and below', async () => {
  // source: find storm, seed 1 at the epoch, then the dated cloud columns at night, near sunrise and in high sun.
  const universe = { seed: 1, how: NONE }, takes = facesFor(plugs, universe), take = takes(plug);
  const scope = '10/35/-9/-16/0>9/0/1/1/69>A1', stormId = 'low:S:3:0:-1';
  const { card, plug: search } = verbNamed('find')!;
  const finders = plugs.flatMap(own => (own.finders ?? []).map(card => ({ card, take: takes(own) })));
  const found = valueOf(await card.answer({
    ...universe, address: null, moment: 0n, args: ['storm', 'near', scope], flags: { budget: '1', n: '100' }, take: takes(search), finders,
  })) as { matches: readonly { address: string }[] };
  const place = found.matches.map(({ address }) => valueOf(placeParts(address)))
    .find(parts => parts.thing === 'storm:' + stormId && placeKey({ galaxy: parts.galaxy, star: parts.star, body: parts.body }) === scope);
  expect(place).toBeDefined();
  const { galaxy, star, body } = place!;
  const address = placeKey({ galaxy, star, body });
  const frame = childFrame(universeFrame(), { id: address, kind: 'body', unitPc: PC_PER_KM / 1000 });
  const bodySeed = byName(universe.seed, 'body', address);
  const stops = [
    { phase: 'night', timeS: 130000, east: -.00227124322175851, north: -.061514162147839 },
    { phase: 'low', timeS: 111760, east: .00227124322175851, north: -.02810729731520124 },
    { phase: 'noon', timeS: 125000, east: .06037854053695975, north: -.0007570810739195034 },
  ] as const;
  for (const stop of stops) {
    const asked = { address, moment: steps(stop.timeS) };
    const weather = valueOf(await atPlace(take, 'weather', asked));
    const tracked = weather.storms?.find(s => s.id === stormId);
    expect(tracked, stop.phase).toBeDefined();
    const centre = tracked!.centerDir, east = unit(cross([0, 0, 1], centre)), north = cross(centre, east);
    const direction = unit(add(add(centre, east, stop.east), north, stop.north));
    const spot = { direction, cellM: 32, heightM: 0 };
    const air = valueOf(weather.at(spot, 'sustained'));
    expect(air.nearestStorm?.id).toBe(stormId);
    const storm = air.sky.storm;
    const clouds = valueOf(await atPlace(take, 'clouds', asked));
    const column = valueOf(clouds.column(spot));
    expect(valueOf(clouds.column({ ...spot, heightM: 5000 }))).toBe(column);
    expect(valueOf(column.nearby!({ ...spot, cellM: 64 }))).not.toBe(column);
    const light = valueOf(column.incident(5000, visibleBands));
    const beams = light.others ?? [];
    const direct = [light, ...beams.slice(0, beams.length - (light.echoes ?? 0))];
    const high = Math.max(...direct.map(beam => dot(beam.sun, direction)));
    expect(storm.topM).toBeGreaterThan(8700);
    expect(towerShare({ seed: bodySeed, cellM: 32, surfaceM: scale(direction, column.surfaceM) }, storm.coreHalfWidthM)).toBeGreaterThan(0.99);
    if (stop.phase === 'night') {
      expect(high).toBeLessThan(0);
      expect(light.echoes).toBeGreaterThan(0);
    } else if (stop.phase === 'low') {
      expect(high).toBeGreaterThan(0);
      expect(high).toBeLessThan(0.05);
    } else expect(high).toBeGreaterThan(0.75);
    for (const heightM of [100000, 5000, 50]) {
      const box = tower(column, heightM);
      const small = picture(box, 4, frame), large = picture(box, 8, frame);
      const view = stop.phase + ' at ' + heightM + ' m';
      // source: the previous Fenoel fixture differed by at most 4.44% over these nine views.
      const difference = Math.abs(small.mean / large.mean - 1);
      console.log(view, 'mean radiance difference', difference);
      expect.soft(difference, view).toBeLessThan(0.05);
      expect.soft(large.mean, view).toBeGreaterThan(0);
      expect.soft(small.samples.some(count => count > 0), view).toBe(true);
      expect.soft(large.samples, view).toEqual(small.samples);
    }
  }
}, 120000);
