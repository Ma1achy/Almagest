import rayStep from '../../../../../core/math/integration/ray-step.wgsl?raw';
import numbers from '../../../../../core/math/numbers.wgsl?raw';
import type { Vector3 } from '../../../../../core/math/vec';
import { parsecM } from '../../../../../core/physics/constants';
import { succeeded } from '../../../../../core/result';
import type { FlatSpace } from '../../../../../engine/render/debug-picture/scene';
import type { FlatFrame, Host } from '../../../../../engine/render/frame/hosts';
import type { Channels } from '../../../../../engine/render/picture/bands';
import type { BodyShaderPart, LightScene } from '../../../../../engine/render/picture/contract';
import { litBodies } from '../../../../../engine/render/picture/lit-bodies';
import { contentMark } from '../../../../../engine/render/picture/steady-blocks';
import { keptOf, placedRows, type NamedRows } from '../../../../../engine/render/picture/named-rows';
import type { Answer } from '../../../../../universe/address/faces';
import type { RingedSpace } from '../../../../../engine/render/volume/rings/gives';
import ringCast from '../../../../../engine/render/volume/rings/cast.wgsl?raw';
import globe from './globe.wgsl?raw';
import night from './night.wgsl?raw';
import piece from './piece.wgsl?raw';
import { GLOBE_CONSTANTS, nearRows } from './rows';

export interface GiantGlobe {
  readonly address: string;
  readonly shape: readonly [radiusM: number, inverse: number, number, number];
  readonly map: string;
  readonly light: string;
  readonly pieces: readonly string[];
  readonly rows: NamedRows;
}
export interface GiantSpace extends FlatSpace { readonly giants: GiantGlobe[] }

// source: ./globe.wgsl GAS_AIR_REACH, scale heights of air over the edge that still show
const AIR_REACH = 12;

export const giantPart: BodyShaderPart = {
  id: 'giants', space: 'body', hookId: 4, modules: [rayStep, numbers, ringCast, GLOBE_CONSTANTS, piece, night, globe],
  spanFn: 'gas_span', goFn: 'gas_go', beginFn: 'gas_begin', readingFn: 'gas_reading',
};

function giveLight({ scene }: FlatFrame, picture: LightScene, { wm2PerNmgy }: Channels): Answer<void> {
  for (const [frame, space] of scene.spaces.entries()) {
    const { giants, rings } = space as Partial<GiantSpace> & RingedSpace;
    for (const { address, shape: [radiusM, inverse, , thin], map: mapKey, light: lightKey, pieces, rows } of giants ?? []) {
      const unitM = space.frame.unitPc * parsecM, wide = radiusM / unitM * (1 + AIR_REACH * thin), beside = nearRows(address, pieces, rings?.sheets[0]?.rows);
      const map = scene.volumes.get(mapKey), light = scene.volumes.get(lightKey), kept = keptOf(beside, scene.volumes);
      if (!map || !light || !kept) { picture.comesLate(giantPart.hookId, { address, what: 'its weather', waitsFor: [mapKey, lightKey, ...beside.points.map(({ key }) => key)] }); continue; }
      const own = placedRows(rows, wm2PerNmgy as Vector3, () => undefined), mark = contentMark([lightKey, ...beside.points.map(({ key }) => key)]);
      picture.add({ kind: 'custom-volume', address, frame, emitterId: 0, hookId: giantPart.hookId, unitM,
        least: [-wide, -wide, -wide], edge: 2 * wide, params: [radiusM, inverse, 0, thin], blocks: [map, { ...own, key: own.key + '/' + mark.key }, light],
        kept, rows: first => placedRows(beside, wm2PerNmgy as Vector3, first) });
    }
  }
  return succeeded(undefined);
}

export function giantHost(): Host<FlatFrame> {
  return { name: 'volume', needs: ['scene'], volumeShaderParts: () => [giantPart], wouldLight: litBodies<GiantSpace>(giantPart.hookId, ({ giants }) => giants), expects: ({ planet }) => !!planet?.giant, giveLight,
    prepare: () => false, draw: () => false, destroy() {}, bytes: 0, chipMs: null };
}
