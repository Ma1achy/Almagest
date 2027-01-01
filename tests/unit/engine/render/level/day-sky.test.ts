import { expect, it } from 'vitest';
import { scale, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { bandAroundUm } from '../../../../../src/core/physics/light/spectrum/bands';
import { childFrame, PC_PER_KM, positionAt } from '../../../../../src/core/physics/frames/coordinates';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { daySkies, outshinesGalaxy } from '../../../../../src/engine/render/level/day-sky';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf, type Channels } from '../../../../../src/engine/render/picture/bands';
import { AU_M, SUN_RADIUS_M, type BodyScene, type Sphere } from '../../../../../src/engine/simulate/worlds/scene';
import { thinAir } from '../../../../../src/makers/land/planet-sites/air';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';

const frame = childFrame(sceneFrame(1), { id: 'system', kind: 'system', unitPc: PC_PER_KM / 1e3 }), radiusM = 3.39e6, visible = valueOf(channelsOf(visibleBands));
const world: Sphere = { id: 'mars', position: [0, 0, 0], radiusM, temperatureK: 0, albedo: .25, gravity: 3.71, air: thinAir };
const sun: Sphere = { id: 'sun', position: [0, 0, 1.52 * AU_M], radiusM: SUN_RADIUS_M, temperatureK: 5772 };
function hidden(highDeg: number, heightM: number, { channels = visible, on = world, pxPerM = 0, was }: { channels?: Channels; on?: Sphere; pxPerM?: number; was?: boolean } = {}) {
  const high = highDeg * Math.PI / 180, up = unit([Math.cos(high), 0, Math.sin(high)] as Vector3), flyPos = scale(up, radiusM + heightM);
  const camera = { ...defaultCamera(1920, 1080), mode: 'fly' as const, flyPos, place: { at: positionAt(frame, flyPos), flyPos } };
  return outshinesGalaxy(daySkies({ frame, time: 0n, spheres: [on, sun] } as unknown as BodyScene, camera, { scene: frame, known: [frame] }), channels, pxPerM, was);
}
const around = (um: number, width: number): Channels => ({ bands: { ...visibleBands, channels: [[[um, 1]], [[um, 1]], [[um, 1]]], widths: [width, width, width] },
  windows: [0, 1, 2].map(channel => ({ band: valueOf(bandAroundUm(um, width)), weight: 1, channel })), wm2PerNmgy: [1, 1, 1] });

it('asks for no galaxy under the sky of a clear day, and for all of them before the sun is down', () => {
  expect(hidden(60, 2)).toBe(true);
  expect(hidden(30, 2)).toBe(true);
  expect(hidden(1, 2)).toBe(false);
  expect(hidden(-20, 2)).toBe(false);
});
it('lets go of what it has only under a sky half as bright again as the one that brings it back', () => {
  const darkest = (was: boolean) => Array.from({ length: 400 }, (_, i) => .1 * 1.01 ** i).find(wm2Sr => outshinesGalaxy([{ wm2Sr, kelvin: 5772 }], visible, 0, was))!;
  expect(darkest(false) / darkest(true)).toBeCloseTo(1.5, 1);
});
it('hides them over the stony plain of Mars, where the sun stands twenty degrees high in a clear season', () => {
  const clear = { ...world, air: { ...thinAir, dust: { ...thinAir.dust, depth: .1155 } } };
  for (const was of [true, false]) expect(hidden(20, 2, { on: clear, was })).toBe(true);
});
it('asks for them as the eye climbs out of the air', () => {
  expect(hidden(60, 2e3)).toBe(true);
  expect(hidden(60, 1e5)).toBe(false);
});
it('asks for them on a world without air, whatever the sun lights there', () => {
  expect(hidden(60, 2, { on: { ...world, air: undefined } })).toBe(false);
});
it('asks for them by day in the bands where the sun gives little', () => {
  expect(hidden(60, 2, { channels: around(.6563, .002) })).toBe(true);
  expect(hidden(60, 2, { channels: around(2.1e5, .1) })).toBe(false);
  expect(hidden(60, 2, { channels: around(.001, .5) })).toBe(false);
});
it('asks by day for a galaxy whose single stars stand out once the eye zooms far enough', () => {
  // source: M31 at 780 kpc
  const awayM = 2.4e22;
  expect(hidden(60, 2, { pxPerM: 2e3 / awayM })).toBe(true);
  expect(hidden(60, 2, { pxPerM: 2e6 / awayM })).toBe(false);
});
