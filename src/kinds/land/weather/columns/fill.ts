import type { Vector3 } from '../../../../core/math/vec';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { failed, succeeded } from '../../../../core/result';
import type { AtmosphericBox, CloudBrick, Clouds } from '../../../../engine/render/volume/clouds/gives';
import type { VolumeBoundRecord } from '../../../../engine/render/volume/march/layout';
import type { Answer } from '../../../../universe/address/faces';

export interface Fill extends AtmosphericBox {
  centreM: Vector3;
  edgeM: number;
  side: number;
  eyeM?: Vector3;
  bands?: Bands;
}

export type Filled = Answer<CloudBrick | VolumeBoundRecord | undefined>;

export function fillVolume(clouds: Clouds, box: Fill): Filled {
  const { eyeM, edgeM, side, bands } = box;
  if (!eyeM) return clouds.brick(box, edgeM);
  const cellM = edgeM / Math.max(1, side);
  if (!clouds.volume) return succeeded(undefined);
  return bands ? clouds.volume(box, eyeM, bands, cellM) : failed({ kind: 'part-not-in-yet', what: 'the bands in which the picture shows these clouds' });
}
