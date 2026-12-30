import { len, type Vector3 } from '../../../../core/math/vec';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { succeeded } from '../../../../core/result';
import { visibleBands } from '../../../../engine/render/matter/surface/answers';
import type { AtmosphericBox, CloudBrick, Clouds } from '../../../../engine/render/volume/clouds/gives';
import { litBrick, type LitBrick } from '../../../../engine/render/volume/clouds/samples';
import type { VolumeBoundRecord } from '../../../../engine/render/volume/march/layout';
import type { Answer } from '../../../../universe/address/faces';

export interface Fill extends AtmosphericBox {
  centreM: Vector3;
  edgeM: number;
  side: number;
  eyeM?: Vector3;
  bands?: Bands;
}

export type Filled = Answer<CloudBrick | LitBrick | VolumeBoundRecord | undefined>;

export function fillVolume(clouds: Clouds, box: Fill): Filled {
  const { eyeM, centreM, edgeM, side, bands = visibleBands } = box;
  if (!eyeM) return clouds.brick(box, edgeM);
  const cellM = edgeM / Math.max(1, side);
  if (clouds.volume) return clouds.volume(box, eyeM, bands, cellM);
  const opened = clouds.column({ direction: centreM, cellM });
  if (!opened.ok) return opened;
  const sky = opened.value;
  const heightM = len(centreM) - sky.surfaceM, reachM = Math.sqrt(3) * edgeM / 2;
  if (!sky.varying && (heightM + reachM < 0 || heightM - reachM > sky.topM || !sky.topM)) return succeeded(undefined);
  const made = litBrick(sky, box.leastM, edgeM, eyeM, bands, undefined, side);
  if (!made.ok) return made;
  return succeeded(made.value.layers.length ? made.value : undefined);
}
