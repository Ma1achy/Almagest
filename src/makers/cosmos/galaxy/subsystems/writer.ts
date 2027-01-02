import * as det from '../../../../core/math/det';
import type { Fraction, MillionSolarLuminosities } from '../laws/types';
import {
  Word,
  STELLAR_POINT_FLOATS,
  SourceProvenance,
  packHalf2x16AsU32,
  packPopulationBits,
  packSourceFlags,
} from '../types';

export function invSoftplusF32(yIn: number): number {
  const y = Math.max(yIn, 1e-8);
  return y > 20.0 ? y : det.log(det.expm1(y));
}

export interface EmitPrimitiveArgs {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  lum1e6Lsun: MillionSolarLuminosities;
  u0: number;
  u1: number;
  tauV0: number;
  microDetail: number;
  dustOrNeb: Fraction;
  clsId: number;
  component: number;
  archetype: number;
  isDustEmission?: boolean;
  isDustExtinction?: boolean;
  isForegroundStar?: boolean;
  provenance?: number;
  hierarchyLevel?: number;
  frameId?: number;
  emitterFamily?: number;
  seedId: number;
}

export class StellarPointWriter {
  readonly buf: Float32Array<ArrayBuffer>;
  readonly words: Uint32Array<ArrayBuffer>;
  readonly capacity: number;
  count = 0;

  constructor(capacity: number) {
    this.capacity = Math.max(capacity, 1);
    this.buf = new Float32Array(new ArrayBuffer(this.capacity * STELLAR_POINT_FLOATS * 4));
    this.words = new Uint32Array(this.buf.buffer);
  }

  emit(a: EmitPrimitiveArgs): number {
    if (this.count >= this.capacity) return -1;
    const idx = this.count;
    const o = idx * STELLAR_POINT_FLOATS;

    const flags = packSourceFlags({
      isDustEmission: a.isDustEmission,
      isDustExtinction: a.isDustExtinction,
      isForegroundStar: a.isForegroundStar,
      hierarchyLevel: a.hierarchyLevel ?? 0,
      archetype: a.archetype,
      frameId: a.frameId,
      emitterFamily: a.emitterFamily,
    });
    const meta = packPopulationBits(
      a.clsId,
      a.component,
      a.provenance ?? SourceProvenance.PROCEDURAL_SCAFFOLD,
      flags,
    );

    const logAmp = a.lum1e6Lsun <= 1e-9 ? -22.0 : invSoftplusF32(a.lum1e6Lsun);

    this.buf[o + Word.pos] = a.x;
    this.buf[o + Word.pos + 1] = a.y;
    this.buf[o + Word.pos + 2] = a.z;
    this.words[o + Word.meta] = meta;

    this.buf[o + Word.scale] = Math.max(a.sx, 1e-4);
    this.buf[o + Word.scale + 1] = Math.max(a.sy, 1e-4);
    this.buf[o + Word.scale + 2] = Math.max(a.sz, 1e-4);
    this.buf[o + Word.dust_or_neb] = a.dustOrNeb;

    this.buf[o + Word.quat] = a.qx;
    this.buf[o + Word.quat + 1] = a.qy;
    this.buf[o + Word.quat + 2] = a.qz;
    this.buf[o + Word.quat + 3] = a.qw;

    this.buf[o + Word.log_amp] = logAmp;
    this.words[o + Word.spec01] = packHalf2x16AsU32(a.u0, a.u1);
    this.words[o + Word.spec23] = packHalf2x16AsU32(a.tauV0, a.microDetail);
    this.words[o + Word.seed_id] = a.seedId;
    this.count++;
    return idx;
  }
}
