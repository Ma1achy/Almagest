import * as det from '../../core/math/det';
import type { FarEntries, Place, Vec3 } from '../interface';
import type { Held } from '../catalogue/light/found';
import { addressRow, keyOf } from '../rows';
import { halfLight, readEntries } from './index';

export interface SkyBatch extends FarEntries {
  geometry?: Float64Array;
  bulge?: Float32Array;
}

const STRIDE = 19;
export function prepareSky(part: FarEntries, from: Place): SkyBatch {
  const geometry = new Float64Array(part.count * STRIDE), bulge = new Float32Array(part.count * 8);
  for (const s of readEntries(part, from)) {
    geometry.set([...s.at, ...s.axis, s.turn, s.z, s.kind, +s.satellite, s.ballKpc, s.discKpc, s.flat, s.round,
      s.dustPower, s.dustK, s.radio, s.xray, halfLight(s) * (1 + s.z)], s.row * STRIDE);
    bulge.set(s.ball, s.row * 8);
  }
  return { ...part, geometry, bulge };
}

export type Stored = Held | SkyRow;
export const asHeld = (row: Stored) => row instanceof SkyRow ? row.read() : row;
export const angularKpc = (row: Stored) => row instanceof SkyRow ? row.angularKpc : halfLight(row) * (1 + row.z);

export class SkyRow {
  readonly key: string;
  readonly at: Vec3;
  readonly far: number;
  readonly fade = 1;
  private seen?: Held;

  constructor(private readonly part: SkyBatch, private readonly i: number, eye: Vec3, public arrival: { ms: number }, readonly source: Held['source']) {
    const v = part.geometry!, o = i * STRIDE;
    this.key = keyOf(addressRow(part, i));
    this.at = [v[o]!, v[o + 1]!, v[o + 2]!];
    this.far = det.hypot(this.at[0] - eye[0], this.at[1] - eye[1], this.at[2] - eye[2]);
  }

  get since() { return this.arrival.ms; }
  get rank() { return this.part.rank[this.i]!; }
  get angularKpc() { return this.part.geometry![this.i * STRIDE + 18]!; }
  get name(): [number, number] { return [this.part.name[2 * this.i]!, this.part.name[2 * this.i + 1]!]; }

  read(): Held {
    const { part, i } = this, v = part.geometry!, o = i * STRIDE;
    return this.seen ??= {
      key: this.key, source: this.source, eta: part.eta[i], row: i, name: this.name, at: this.at, rank: this.rank, since: this.since, far: this.far, fade: 1,
      axis: [v[o + 3]!, v[o + 4]!, v[o + 5]!], turn: v[o + 6]!, z: v[o + 7]!, kind: v[o + 8]!, satellite: !!v[o + 9],
      ballKpc: v[o + 10]!, discKpc: v[o + 11]!, flat: v[o + 12]!, round: v[o + 13]!,
      dustPower: v[o + 14]!, dustK: v[o + 15]!, radio: v[o + 16]!, xray: v[o + 17]!,
      light: part.light.subarray(i * 8, i * 8 + 8), ball: part.bulge!.subarray(i * 8, i * 8 + 8),
    };
  }
}
