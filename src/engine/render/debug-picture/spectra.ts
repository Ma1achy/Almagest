import { RADIATIVE_SPLAT_3D_FLOATS as stride } from '../../../makers/cosmos/galaxy/types';
import { FlatRows } from './rows.gpu';

export class Spectra extends FlatRows {
  constructor() { super(stride + 4); }

  put(mark: number, weight: number, words?: Uint32Array, at = 0, temperatureK = 0, radiusM = 0) {
    const i = this.next(), data = this.words, f = this.floats;
    let changed = data[i] !== mark || f[i + 1] !== Math.fround(weight) || f[i + 2] !== Math.fround(temperatureK) || f[i + 3] !== Math.fround(radiusM);
    data[i] = mark; f[i + 1] = weight; f[i + 2] = temperatureK; f[i + 3] = radiusM;
    if (words) for (let k = 0; k < stride; k++) {
      changed ||= data[i + 4 + k] !== words[at + k];
      data[i + 4 + k] = words[at + k]!;
    }
    if (changed) this.dirty(i);
  }
}
