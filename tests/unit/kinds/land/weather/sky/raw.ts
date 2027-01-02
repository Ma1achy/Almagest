import type { Vector3 } from '../../../../../../src/core/math/vec';
import { reserveSky } from '../../../../../../src/engine/render/volume/clouds/reserve';
import { spanCount } from '../../../../../../src/kinds/land/weather/march/sky';
import { boundOf } from '../../../../../../src/kinds/land/weather/sky/prepare';

const c: Vector3 = [1, 0, 0];
export function raw(size: number, hours = 48) {
  const sheets = [60, 400].map(halfKm => ({ c, size, halfKm, words: new Uint32Array(), spans: new Float32Array() }));
  return reserveSky(boundOf({ radiusKm: 6371, topKm: 19, hours, eyeDir: c, flowKmH: [0, 0, 0], starDir: c, sheets,
    billows: new Float32Array(8), isHalved: true, vols: [{ c, halfKm: 400, nx: 16, nz: 12, topKm: 18, depths: new Float32Array() }] }), spanCount);
}
