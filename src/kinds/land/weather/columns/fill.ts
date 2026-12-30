import { len, type Vector3 } from '../../../../core/math/vec';
import { succeeded } from '../../../../core/result';
import { visibleBands } from '../../../../engine/render/matter/surface/answers';
import type { AtmosphericBox, CloudBrick, Clouds } from '../../../../engine/render/volume/clouds/gives';
import type { VolumeBoundRecord } from '../../../../engine/render/volume/march/layout';
import type { Answer } from '../../../../universe/address/faces';

export interface Fill extends AtmosphericBox {
  centreM: Vector3;
  edgeM: number;
  side: number;
  eyeM?: Vector3;
}

export type Filled = Answer<CloudBrick | VolumeBoundRecord | undefined>;

export function fillVolume(clouds: Clouds, box: Fill): Filled {
  const { eyeM, centreM, edgeM, side } = box;
  if (!eyeM) return clouds.brick(box, edgeM);
  const cellM = edgeM / Math.max(1, side);
  if (clouds.volume) return clouds.volume(box, eyeM, visibleBands, cellM);
  const opened = clouds.column({ direction: centreM, cellM });
  if (!opened.ok) return opened;
  const sky = opened.value;
  const heightM = len(centreM) - sky.surfaceM, reachM = Math.sqrt(3) * edgeM / 2;
  if (!sky.varying && (heightM + reachM < 0 || heightM - reachM > sky.topM || !sky.topM)) return succeeded(undefined);
  return succeeded(undefined);
}
