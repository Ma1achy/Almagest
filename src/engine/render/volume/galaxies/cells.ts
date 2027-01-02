import type { CellBounds } from '../tree/chip';
import { GAS_TABLE } from '../../../../makers/cosmos/galaxy/physics/dust/gas/rows';

const PATCHES = 64;
const LEVELS = Math.log2(PATCHES) + 1;
const FIELDS = 6;
const SECH2_RATE = Math.PI / Math.sqrt(3);

export interface GalaxyPeaks {
  readonly rMin: number;
  readonly lnSpan: number;
  readonly lifted: number;
  readonly digHeight: number;
  readonly dustOn: boolean;
  readonly solar?: { readonly x: number; readonly y: number; readonly reach: number; readonly most: number };
  readonly heights: Float32Array;
  readonly most: Float32Array;
  readonly cloudHalves: Float32Array;
  readonly cloudCentres: Float32Array;
}

const levelAt = (level: number) => {
  let first = 0;
  for (let l = 0; l < level; l++) first += (PATCHES >> l) ** 2;
  return first;
};
const LEVEL_FIRST = Array.from({ length: LEVELS }, (_, l) => levelAt(l));

export function peakLevels(map: Float32Array, aux: Float32Array, side: number): Float32Array {
  const out = new Float32Array((FIELDS + 1) * levelAt(LEVELS)).fill(-Infinity), step = side / PATCHES;
  for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) {
    const o = 4 * (i * side + j), at = (FIELDS + 1) * (Math.floor(i / step) * PATCHES + Math.floor(j / step));
    const values = [map[o]! + aux[o + 3]!, map[o + 1]!, map[o + 2]!, map[o + 3]!, aux[o + 2]!, -aux[o]!, aux[o]!];
    for (let c = 0; c <= FIELDS; c++) out[at + c] = Math.max(out[at + c]!, values[c]!);
  }
  for (let l = 1; l < LEVELS; l++) {
    const wide = PATCHES >> l;
    for (let i = 0; i < 2 * wide; i++) for (let j = 0; j < 2 * wide; j++) for (let c = 0; c <= FIELDS; c++) {
      const to = (FIELDS + 1) * (LEVEL_FIRST[l]! + (i >> 1) * wide + (j >> 1)) + c;
      out[to] = Math.max(out[to]!, out[(FIELDS + 1) * (LEVEL_FIRST[l - 1]! + i * 2 * wide + j) + c]!);
    }
  }
  return out;
}

const sech2Peak = (d: number, h: number) => {
  const rate = SECH2_RATE / Math.max(h, 1e-6), e = Math.exp(-Math.min(60, d * rate));
  return rate * e / (1 + e) ** 2;
};

export interface NebulaSpheres { readonly key: string; readonly count: number; readonly rows: Float64Array }

export class GalaxyCells implements CellBounds {
  revision = 0;
  private readonly clouds: number;
  private nebulae?: NebulaSpheres;
  private readonly found = new Float64Array(FIELDS + 1);

  constructor(private readonly peaks: GalaxyPeaks) { this.clouds = peaks.cloudHalves.length / 3; }

  get items(): number { return this.clouds + (this.nebulae?.count ?? 0); }

  hold(nebulae?: NebulaSpheres): void {
    if (nebulae?.key === this.nebulae?.key) return;
    this.nebulae = nebulae;
    this.revision++;
  }

  touches(item: number, lo: readonly number[], edge: number): boolean {
    if (item >= this.clouds) {
      const { rows } = this.nebulae!, at = 4 * (item - this.clouds);
      let away2 = 0;
      for (let axis = 0; axis < 3; axis++) away2 += Math.max(lo[axis]! - rows[at + axis]!, 0, rows[at + axis]! - lo[axis]! - edge) ** 2;
      return away2 <= rows[at + 3]! ** 2;
    }
    const { cloudCentres, cloudHalves } = this.peaks;
    for (let axis = 0; axis < 3; axis++) {
      const centre = cloudCentres[3 * item + axis]!, half = cloudHalves[3 * item + axis]!;
      if (centre + half < lo[axis]! || centre - half > lo[axis]! + edge) return false;
    }
    return true;
  }

  most(lo: readonly number[], edge: number, out: Float32Array, at: number): void {
    const { rMin, lnSpan, lifted, digHeight, dustOn, solar, heights, most } = this.peaks, { found } = this;
    const near = (a: number) => Math.max(lo[a]!, 0, -lo[a]! - edge), far = (a: number) => Math.max(Math.abs(lo[a]!), Math.abs(lo[a]! + edge));
    const r0 = Math.hypot(near(0), near(1)), r1 = Math.hypot(far(0), far(1));
    out[at] = out[at + 1] = 0;
    const place = (r: number) => Math.log(Math.max(r, 1e-9) / rMin) / lnSpan;
    const u0 = place(r0), u1 = Math.min(1, place(r1));
    if (u0 >= 1) return;
    const angles: number[] = [];
    if (r0 > 0) for (const x of [0, edge]) for (const y of [0, edge]) angles.push(Math.atan2(lo[1]! + y, lo[0]! + x));
    let turn = angles[0] ?? 0, wide = 2 * Math.PI, from = 0;
    if (r0 > 0) {
      const off = angles.map(a => a - turn - 2 * Math.PI * Math.round((a - turn) / (2 * Math.PI)));
      from = Math.min(...off);
      wide = Math.max(...off) - from;
      turn += from;
    }
    const shift = (u: number) => this.row(heights, u, 3), a = shift(u0), b = shift(u1);
    const v0 = (turn - Math.max(a, b)) / (2 * Math.PI), v1 = (turn + wide - Math.min(a, b)) / (2 * Math.PI);
    const level = Math.min(LEVELS - 1, Math.max(0, Math.ceil(Math.log2(Math.max(1, PATCHES * Math.max(u1 - Math.max(0, u0), v1 - v0))))));
    const side = PATCHES >> level, texel = 0.6 / PATCHES;
    const i0 = Math.max(0, Math.floor((u0 - texel) * side)), i1 = Math.min(side - 1, Math.floor((u1 + texel) * side));
    const j0 = Math.floor((v0 - texel) * side), j1 = Math.min(j0 + side - 1, Math.floor((v1 + texel) * side));
    found.fill(-Infinity);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const o = (FIELDS + 1) * (LEVEL_FIRST[level]! + i * side + ((j % side) + side) % side);
      for (let c = 0; c <= FIELDS; c++) found[c] = Math.max(found[c]!, most[o + c]!);
    }
    const away = Math.max(0, lo[2]! - found[6]!, -found[5]! - lo[2]! - edge);
    const thickness = (k: number) => Math.max(this.row(heights, u0, k), this.row(heights, u1, k)), thinnest = (k: number) => Math.min(this.row(heights, u0, k), this.row(heights, u1, k));
    const sheet = (k: number) => Math.min(sech2Peak(0, thinnest(k)), sech2Peak(away, thickness(k)) * thickness(k) / thinnest(k));
    if (dustOn) {
      let dust = found[3]! * Math.exp(-Math.min(60, away / lifted)) / (2 * lifted);
      for (let k = 0; k < 3; k++) dust += found[k]! * sheet(k);
      if (solar && Math.hypot(Math.max(lo[0]! - solar.x, 0, solar.x - lo[0]! - edge), Math.max(lo[1]! - solar.y, 0, solar.y - lo[1]! - edge)) < solar.reach) dust += solar.most;
      out[at] = dust;
    }
    const young = found[4]! * Math.exp(-Math.min(60, away / digHeight)) / (2 * digHeight);
    out[at + 1] = young > 1e-3 ? young : 0;
  }

  private row(rows: Float32Array, u: number, k: number): number {
    const x = Math.min(Math.max(u * GAS_TABLE - 0.5, 0), GAS_TABLE - 1), i = Math.min(Math.floor(x), GAS_TABLE - 2), f = x - i;
    return rows[8 * i + k]! + f * (rows[8 * (i + 1) + k]! - rows[8 * i + k]!);
  }
}
