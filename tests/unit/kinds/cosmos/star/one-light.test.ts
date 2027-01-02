import { expect, it } from 'vitest';
import { irradianceWm2 } from '../../../../../src/core/physics/light/stellar';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { pixelSr } from '../../../../../src/engine/render/picture/target';
import type { Sphere } from '../../../../../src/engine/simulate/worlds/scene';
import { StarTableCache } from '../../../../../src/kinds/cosmos/star/picture/cache';
import { addStarLampsAndFallback, meanDiscRadianceNmgy, packStars, RESOLVED_DISC_PX, starComposeUniformWords, type StarInput } from '../../../../../src/kinds/cosmos/star/picture/pack';
import { sunNow } from '../../../../../src/kinds/cosmos/star/sun/sunspots';
import { starRecordFromSphere } from '../../../../../src/kinds/cosmos/star/picture/records';
import { carryCode } from '../../../../../src/engine/render/light/carried/pass.gpu';
import { CARRIED_FLOATS, carriedRows, carryWords, type CarriedView } from '../../../../../src/engine/render/light/carried/view';
import { starComposeCode } from '../../../../../src/kinds/cosmos/star/picture/shader-code';
import { DAY, SUN_K, SUN_M } from '../../../../../src/universe/systems/record';
import { runGpuPicture } from '../../../engine/render/picture/wgsl-run';
import { able, drawNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

const VIEW = { width: 24, height: 24, focalPx: 700 };
const channels = valueOf(channelsOf(visibleBands));
const cache = new StarTableCache();
const sun: Sphere = {
  id: 'sol', position: [0, 0, 0], radiusM: SUN_M, temperatureK: SUN_K,
  star: { seed: 3, day: 25.38 * DAY, gravity: 274, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
};
const code = starComposeCode()
  .replace(/@group\(0\) @binding\([345]\) var \w+: [^;]+;/g, '')
  .replace(/@binding\(6\) var<storage, read_write> star_hits/, '@binding(3) var<storage, read_write> star_hits')
  .replace(/textureLoad\(hole_seen, [^,]+, 0\)/g, 'vec4u(0u)')
  .replace(/textureDimensions\(t_study\)/g, 'vec3u(1u)')
  .replace(/textureSampleLevel\(t_study, s_study, vec3f\(uv, [\d.]+\), 0\.0\)/g, 'vec4f(0.0)');

function share(radiusPx: number, atPx: readonly [number, number], drawn: boolean | 'alone' = true) {
  const distM = SUN_M * VIEW.focalPx / radiusPx;
  const centreM = [distM * atPx[0] / VIEW.focalPx, distM * atPx[1] / VIEW.focalPx, distM] as [number, number, number];
  const scene = new LightScene(VIEW, visibleBands, channels);
  const record = { ...starRecordFromSphere(sun, 'g>s>sol', 'g', 0n), positionM: centreM };
  const sight = { eye: [0, 0, 0], camera: (v: [number, number, number]) => v } as unknown as StarInput['sight'];
  const input = { record, sight, frame: 0, unitM: 1e3, emitterId: scene.emitterId(record.address), laid: sunNow(sun, 0n) };
  const glow = meanDiscRadianceNmgy(record.temperatureK, visibleBands);
  const awayM = Math.hypot(...centreM);
  const irradianceWm2Of = [0, 1, 2].map(c =>
    irradianceWm2(4 * Math.PI * Math.PI * SUN_M ** 2 * glow[c]! * channels.wm2PerNmgy[c]!, awayM)) as [number, number, number];
  if (drawn !== 'alone') scene.add({ kind: 'point', address: record.address, emitterId: input.emitterId, centreM, radiusM: SUN_M, irradianceWm2: irradianceWm2Of });
  if (drawn === true) {
    const packed = valueOf(packStars([{ ...input, emitterId: 1 }], VIEW, channels, cache, true));
    if (packed.starCount) {
      const data = drawNative(code, [starComposeUniformWords(packed), packed.headers, packed.tables, new Float32Array(16 * VIEW.width * VIEW.height)], [VIEW.width, VIEW.height]);
      const view: CarriedView = { ...VIEW, bodies: [{ slot: 1, address: record.address, way: [centreM[0] / awayM, centreM[1] / awayM, centreM[2] / awayM], distanceM: awayM, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], solidM: SUN_M, glowWm2Sr: [0, 0, 0] }] };
      const rows = carriedRows(view, view, () => input.emitterId), words = carryWords(view, view, rows.length / CARRIED_FLOATS, { ...VIEW, rowStart: 0, joins: false, aside: [0, 0] });
      scene.hitEmitters.add(input.emitterId);
      scene.surfaceHits = { width: VIEW.width, height: VIEW.height, data: drawNative(carryCode('whole'), [new Float32Array(20 * VIEW.width * VIEW.height), words, rows, data], [VIEW.width, VIEW.height], 3, 0) };
    }
  }
  addStarLampsAndFallback([input], scene, channels);
  const { radianceWm2Sr } = runGpuPicture(scene);
  for (let i = 0; scene.surfaceHits && i < VIEW.width * VIEW.height; i++) {
    const { data } = scene.surfaceHits;
    if (data[20 * i]! > 0 && data[20 * i + 17] === 0) expect(radianceWm2Sr[3 * i + 1]! / data[20 * i + 9]!, 'the star\'s own picture, not its flat disc').toBeCloseTo(1, 4);
  }
  let sumWm2 = 0;
  for (let i = 0; i < VIEW.width * VIEW.height; i++) sumWm2 += radianceWm2Sr[3 * i + 1]! * pixelSr(VIEW, i % VIEW.width, Math.floor(i / VIEW.width));
  return sumWm2 / irradianceWm2Of[1]!;
}

it.skipIf(!able)('gives a star its light once, from a point to a disc, wherever it stands in its pixel', () => {
  for (const drawn of [true, false]) for (const radiusPx of [0.02, 0.4, 0.8, 1.4, 1.6, 4]) {
    for (const at of [[0.5, 0.5], [0, 0], [0.3, 0.1]] as const) {
      const got = share(radiusPx, at, drawn), off = !drawn || radiusPx < RESOLVED_DISC_PX ? 0.001 : 0.06;
      expect(Math.abs(got - 1), `${drawn ? 'drawn' : 'waiting'}, ${radiusPx} px, at ${at.join()}: ${got.toFixed(3)}`).toBeLessThan(off);
    }
  }
}, 120_000);

it.skipIf(!able)('gives a star that waits for its own picture, and that no point stands for, the same light as an even disc', () => {
  for (const radiusPx of [RESOLVED_DISC_PX + .1, 4, 9]) expect(share(radiusPx, [0.3, 0.1], 'alone'), `${radiusPx} px`).toBeCloseTo(1, 3);
}, 120_000);
