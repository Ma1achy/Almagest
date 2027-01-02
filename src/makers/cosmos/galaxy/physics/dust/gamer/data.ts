import own from '../../data/gamer/lut.json';
import lanes from '../../data/gamer/lanes.json';
import { f16BitsToF32 } from '../../../presets/procedural/half';
import type { GamerParams } from './index';

const tables = [own, lanes].map(({ packed, table: _table, formula: _formula, ratio, n, na, ...params }) =>
  ({ packed, ratio, n, na, params: params as GamerParams, decoded: undefined as Float32Array | undefined }));

export function preparedGamerLut(g: GamerParams, frequencyRatio: number, rows: number, bands: number): Float32Array | undefined {
  const found = tables.find(({ ratio, n, na, params }) => frequencyRatio === ratio && rows === n && bands === na && g.sheets === params.sheets &&
    (Object.keys(params) as (keyof GamerParams)[]).every(field => g[field] === params[field]));
  if (!found) return undefined;
  if (!found.decoded) {
    const bytes = atob(found.packed);
    found.decoded = new Float32Array(4 * rows * rows * bands);
    for (let i = 0; i < bytes.length / 2; i++) {
      found.decoded[4 * i] = f16BitsToF32(bytes.charCodeAt(2 * i) | (bytes.charCodeAt(2 * i + 1) << 8));
    }
  }
  return found.decoded.slice();
}
