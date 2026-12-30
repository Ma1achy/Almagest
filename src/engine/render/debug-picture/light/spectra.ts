import { STELLAR_POINT_FLOATS as stride } from '../../../../makers/cosmos/galaxy/types';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import { FlatRows } from '../rows/index';

export class Spectra extends FlatRows {
  static readonly position = stride + 4;
  constructor() { super(Spectra.position + 7); }

  put(frame: number, position: Readonly<Vec3>, mark: number, weight: number, words?: Uint32Array, at = 0, temperatureK = 0, radiusM = 0) {
    const i = this.next(), data = this.words, f = this.floats;
    let changed = data[i] !== mark || f[i + 1] !== Math.fround(weight) || f[i + 2] !== Math.fround(temperatureK) || f[i + 3] !== Math.fround(radiusM);
    data[i] = mark; f[i + 1] = weight; f[i + 2] = temperatureK; f[i + 3] = radiusM;
    if (words) for (let k = 0; k < stride; k++) {
      changed ||= data[i + 4 + k] !== words[at + k];
      data[i + 4 + k] = words[at + k]!;
    }
    const atPosition = i + Spectra.position;
    for (let k = 0; k < 3; k++) {
      const high = Math.fround(position[k]!);
      const low = Math.fround(position[k]! - high);
      changed ||= f[atPosition + k] !== high || f[atPosition + k + 4] !== low;
      f[atPosition + k] = high;
      f[atPosition + k + 4] = low;
    }
    changed ||= data[atPosition + 3] !== frame;
    data[atPosition + 3] = frame;
    if (changed) this.dirty(i);
  }
}
