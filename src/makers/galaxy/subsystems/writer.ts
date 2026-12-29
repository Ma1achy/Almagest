import {
  Word,
  SOURCE_FLOATS,
  SourceArchetype,
  SourceProvenance,
  packHalf2x16AsU32,
  packPopulationBits,
  packSourceFlags,
} from '../types';

export function invSoftplusF32(yIn: number): number {
  const y = Math.max(yIn, 1e-8);
  return y > 20.0 ? y : Math.log(Math.expm1(y));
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
  lum1e6Lsun: number; // intrinsic 10^6 L_{sun,r} (stellar) or 10^6 L_{sun,bol} (dust), 0 for pure dark dust
  u0: number; // log10_age_yr or q_pah
  u1: number; // log10_Z_solar or log10_Umin
  tauV0: number; // peak V-band optical depth
  microDetail: number; // Microstructure strength, or -(1 + colour depth) for catalogue stars, -1/8 of it for a single star (near-field.ts)
  dustOrNeb: number; // f_neb or gamma_pdr in [0, 1]
  clsId: number;
  component: number;
  archetype: number;
  isDustEmission?: boolean;
  isDustExtinction?: boolean;
  isForegroundStar?: boolean;
  provenance?: number;
  cellLevel?: number;
  frameId?: number;
  emitterFamily?: number;
  seedId: number;
}

export class SourceWriter {
  readonly buf: Float32Array<ArrayBuffer>;
  readonly words: Uint32Array<ArrayBuffer>;
  readonly capacity: number;
  count = 0;
  /** Point stars this returns false for belong to another catalogue
   * (makers/galaxy/scene/solar-neighbourhood.ts) and are not written. */
  keepStar?: (x: number, y: number, z: number, lum1e6Lsun: number) => boolean;

  readonly seedOffsets: [number, number][] = [];

  constructor(capacity: number, readonly outflows = false) {
    this.capacity = Math.max(capacity, 1);
    this.buf = new Float32Array(new ArrayBuffer(this.capacity * SOURCE_FLOATS * 4));
    this.words = new Uint32Array(this.buf.buffer);
  }

  // Spectrum and heating quadrature use the packed catalogue ABI. The
  // radius is the physical member/illumination scale, never a render kernel.
  population(a: Omit<EmitPrimitiveArgs, 'sx'|'sy'|'sz'|'qx'|'qy'|'qz'|'qw'>, radius = 0): number {
    return this.volumeCell({ ...a, sx: radius, sy: radius, sz: radius, qx: 0, qy: 0, qz: 0, qw: 1 });
  }

  // Oriented support of a finite volume cell (rings, streams, tidal
  // debris). It is only reconstructed in world space by the grid deposit.
  volumeCell(a: EmitPrimitiveArgs): number {
    return this.append(a);
  }

  emit(a: EmitPrimitiveArgs): number {
    return this.append(a);
  }

  private append(a: EmitPrimitiveArgs): number {
    if (this.count >= this.capacity) return -1;
    if (this.keepStar && a.archetype === SourceArchetype.POINT_STAR && !this.keepStar(a.x, a.y, a.z, a.lum1e6Lsun)) return -1;
    const idx = this.count;
    const o = idx * SOURCE_FLOATS;

    const flags = packSourceFlags({
      isDustEmission: a.isDustEmission,
      isDustExtinction: a.isDustExtinction,
      isForegroundStar: a.isForegroundStar,
      cellLevel: a.cellLevel ?? 0,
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
