import { LightScene } from '../../../../../../src/engine/render/picture/contract';
import { channelsOf } from '../../../../../../src/engine/render/picture/bands';
import type { Bands } from '../../../../../../src/core/physics/light/emission/bands';
import type { GasPower, NebulaGiver, NebulaMap } from '../../../../../../src/engine/render/volume/nebulae/contract';
import { valueOf } from '../../../../names/value';

const LINE = .004;
export const line = (...um: [number, number, number]): Bands => ({ channels: um.map(at => [[at, 1]]) as Bands['channels'], widths: [LINE, LINE, LINE], z: 0 });
export const whole = (light: Float32Array) => light.reduce((sum, x) => sum + x, 0);
const zero: [number, number, number] = [0, 0, 0];
export const unitPower: GasPower = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1].map(() => 0) as [number, number, number], zero, zero];

export function giver(map: NebulaMap, more: Partial<NebulaGiver> = {}): NebulaGiver {
  return { kind: 'nebula', address: 'g>0/3/0/0/1>nebula', frame: 0, centreM: [0, 0, 8], radiusM: 1, phase: [.1, .2, .3], groupsWSr: unitPower, map, ...more };
}
export function sceneOf(nebula: NebulaGiver, side: number, focalPx: number, bands: Bands = line(.5008, .6563, .6585)): LightScene {
  const scene = new LightScene({ width: side, height: side, focalPx }, bands, valueOf(channelsOf(bands)));
  scene.add(nebula);
  return scene;
}
