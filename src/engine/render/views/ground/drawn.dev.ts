import { CELLS, STORE, direction, faceOf, texelM } from '../../../../core/math/geometry/cube';
import { add, dot, len, scale, unit } from '../../../../core/math/vec';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { FlatRows } from '../../debug-picture/rows';
import { heightsOf, RELIEF_WORDS } from '../../ground/relief';
import { COVERED_AT, EDGES_AT, RELIEF_AT, SHELL_AT, SOIL_WORDS, TILE_AT } from '../../matter/surface/soil';

export interface DrawnPlace { readonly slot: number; readonly level: number; readonly altitudeM: number; readonly texelM: number }
export interface HiddenRim { readonly pages: readonly [string, string]; readonly apartTexels: number; readonly apartM: number; readonly texelM: number }
export class DrawnGround {
  // source: IEEE 754, a level of 26 leaves 52 bits for a place on its face, and the face and level beside it would pass the 53 that a number holds
  private readonly slots = new Map<number, Map<number, number>>();
  private readonly sheets = new Map<number, { readonly heights: Float32Array; readonly baseM: number; readonly covered: number }>();
  private readonly levels: number[];
  readonly radiusM: number;
  constructor(private readonly soil: Pick<FlatRows, 'words' | 'floats' | 'count'>, relief: Pick<FlatRows, 'floats'>) {
    const levels = new Set<number>();
    for (let slot = 0; slot < soil.count; slot++) if (soil.words[slot * SOIL_WORDS + RELIEF_AT]) {
      const { face, level, i, j } = this.tileOf(slot);
      const plane = this.slots.get(level * 6 + face) ?? new Map<number, number>();
      this.slots.set(level * 6 + face, plane.set(j * 2 ** level + i, slot));
      const at = slot * SOIL_WORDS, row = (soil.words[at + RELIEF_AT]! - 1) * RELIEF_WORDS;
      this.sheets.set(slot, { heights: heightsOf(relief.floats.subarray(row, row + RELIEF_WORDS)), baseM: soil.floats[at + SHELL_AT + 2]!, covered: soil.words[at + EDGES_AT]! >> COVERED_AT & 15 });
      levels.add(level);
    }
    this.levels = [...levels].sort((a, b) => b - a);
    this.radiusM = soil.count ? soil.floats[SHELL_AT + 3]! : 0;
  }
  private tileOf(slot: number) { const at = slot * SOIL_WORDS + TILE_AT, { words } = this.soil; return { face: words[at]!, level: words[at + 1]!, i: words[at + 2]!, j: words[at + 3]! }; }
  private find(face: number, level: number, i: number, j: number) { return this.slots.get(level * 6 + face)?.get(j * 2 ** level + i); }

  at(way: Vec3): DrawnPlace | undefined {
    const { face, u, v } = faceOf(way);
    for (const level of this.levels) {
      const wide = 2 ** level, x = (u + 1) / 2 * wide, y = (v + 1) / 2 * wide, i = Math.min(wide - 1, Math.floor(x)), j = Math.min(wide - 1, Math.floor(y));
      const slot = this.find(face, level, i, j);
      if (slot === undefined || this.sheets.get(slot)!.covered >> Number(x - i >= .5) + 2 * Number(y - j >= .5) & 1) continue;
      return { slot, level, altitudeM: this.altitudeOn(slot, way), texelM: texelM(this.radiusM, level) };
    }
    return undefined;
  }

  altitudeOn(slot: number, way: Vec3) {
    const { u, v } = faceOf(way), { level, i, j } = this.tileOf(slot), { heights, baseM } = this.sheets.get(slot)!, wide = 2 ** level;
    const s = (u + 1) / 2 * wide - i, t = (v + 1) / 2 * wide - j;
    const a = Math.max(0, Math.min(CELLS - 1, Math.floor(s * CELLS))), b = Math.max(0, Math.min(CELLS - 1, Math.floor(t * CELLS))), p = s * CELLS - a, q = t * CELLS - b, o = (b + 1) * STORE + a + 1;
    return baseM + (1 - q) * ((1 - p) * heights[o]! + p * heights[o + 1]!) + q * ((1 - p) * heights[o + STORE]! + p * heights[o + STORE + 1]!);
  }

  get topM() { return this.top ??= Math.max(...[...this.sheets.values()].map(({ heights, baseM }) => baseM + heights.reduce((a, b) => Math.max(a, b)))); }
  private top?: number;

  *rims(perRim: number): Iterable<readonly [inside: Vec3, outside: Vec3]> {
    const HAIR = 1e-10;
    for (const slot of this.sheets.keys()) {
      const { face, level, i, j } = this.tileOf(slot), wide = 2 ** level;
      if (this.sheets.get(slot)!.covered === 15) continue;
      for (let k = 0; k < perRim; k++) for (const [x, y, dx, dy] of [[0, (k + .37) / perRim, -1, 0], [1, (k + .37) / perRim, 1, 0], [(k + .37) / perRim, 0, 0, -1], [(k + .37) / perRim, 1, 0, 1]] as const) {
        const near = (sign: number) => direction(face, 2 * (i + x) / wide - 1 + sign * HAIR * dx, 2 * (j + y) / wide - 1 + sign * HAIR * dy);
        yield [near(-1), near(1)];
      }
    }
  }

  hiddenRims(most = 1): { readonly pairs: number; readonly worstTexels: number; readonly meanTexels: number; readonly widest: readonly HiddenRim[] } {
    const all: HiddenRim[] = [];
    for (const [slot, { heights, baseM, covered }] of this.sheets) {
      const { face, level, i, j } = this.tileOf(slot), wideM = texelM(this.radiusM, level);
      for (const [di, dj] of [[1, 0], [0, 1]] as const) {
        if (i + di >= 2 ** level || j + dj >= 2 ** level) continue;
        const next = this.find(face, level, i + di, j + dj), beside = next === undefined ? undefined : this.sheets.get(next)!;
        if (!beside || covered !== 15 && beside.covered !== 15) continue;
        let apart = 0;
        for (let k = 0; k <= CELLS; k++) {
          const mine = di ? (k + 1) * STORE + CELLS + 1 : (CELLS + 1) * STORE + k + 1, theirs = di ? (k + 1) * STORE + 1 : STORE + k + 1;
          apart = Math.max(apart, Math.abs(baseM + heights[mine]! - beside.baseM - beside.heights[theirs]!) / wideM);
        }
        all.push({ pages: [[face, level, i, j].join('/'), [face, level, i + di, j + dj].join('/')], apartTexels: apart, apartM: apart * wideM, texelM: wideM });
      }
    }
    all.sort((a, b) => b.apartTexels - a.apartTexels);
    return { pairs: all.length, worstTexels: all[0]?.apartTexels ?? 0, meanTexels: all.length ? all.reduce((sum, { apartTexels }) => sum + apartTexels, 0) / all.length : 0, widest: all.slice(0, most) };
  }

  under(fromM: Vec3, way: Vec3, reachM: number, startM: number, deepM: (place: DrawnPlace, awayM: number) => number): { awayM: number; belowM: number; place: DrawnPlace } | undefined {
    for (let awayM = startM; awayM < reachM;) {
      const p = add(fromM, scale(way, awayM)), r = len(p), place = this.at(unit(p));
      if (!place) return undefined;
      const belowM = place.altitudeM - (r - this.radiusM);
      if (belowM > deepM(place, awayM)) return { awayM, belowM, place };
      if (r - this.radiusM > this.topM && dot(p, way) > 0) return undefined;
      // source: OURS, a quarter of a texel at a time, farther where the ground lies far below, for no slope of these pages passes 4
      awayM += Math.max(.25 * place.texelM, -belowM / 5);
    }
    return undefined;
  }
}
