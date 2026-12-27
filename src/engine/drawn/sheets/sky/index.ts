import type { Params } from '../../lines/params';
import { ownCatalogue, skyCounts, SKY_LENS_EXTRA, SKY_LENS_SIDE, SKY_SHEETS, SkyKind, skyKinds, LIT_DISC_MAX, type BgGalaxy, type FgStar, type SkyCatalogue } from '../../lines/sky/index';
import type { PackedVectors } from '../../lines/vector';
import { sheetStrides, type DynSpec } from '../merger/dynvec';
import type { DrawingsMeta } from '../../lines/variation';

export { LENS_CENTRAL_MIN, LIT_DISC_MAX, LIT_DOT_FILL, LIT_DRAWN_MIN, LIT_SPIKE_LEN, LIT_SPIKE_SHORT, LIT_SPIKE_SLOTS, LIT_SPIKE_TILE, LIT_SPIKE_W, SKY_LENS_EXTRA, SKY_LENS_SIDE, SKY_NP_MAX, SKY_NP_MIN, type SkyCatalogue } from '../../lines/sky/index';

const f = Math.fround;

/** Floats per catalogue entry of a background galaxy: w (3), rad, n (3), spin, item, na, bulge, pad. */
export const BG_WORDS = 12;
/** Floats per foreground star: w (3), size, rot, tile, tint, pad. */
export const FG_WORDS = 8;

export function skyItems(lib: PackedVectors, meta: DrawingsMeta): number[] {
  const out: number[] = [];
  for (const sheet of SKY_SHEETS) {
    const n = meta.vectors?.[sheet]?.n ?? 0;
    for (let i = 0; i < n; i++) out.push(lib.first[sheet] + i);
  }
  return out;
}

export interface SkyDesc {
  catalogue: SkyCatalogue;
  items: Uint32Array<ArrayBuffer>;
  bgBuf: Float32Array<ArrayBuffer>;
  fgBuf: Float32Array<ArrayBuffer>;
  nBg: number;
  nFg: number;
  spec: DynSpec;
  visCap: number;
  /** images per source: 2 with the lens on (the primary and the counter-image, ADR 0103), else 1 */
  nImg: number;
  nImgDots: number;
  massive: boolean;
  fgTiles: number;
  thin: number;
  lit: boolean;
  jwst: boolean;
}

export const SMOOTH_FLAG = 0x40000000;

export const ARMS_FLAG = 0x80000000;

export const SKY_ROWS_PER_GALAXY = 3;

// source: docs/milestones/m7 (measured max 449/1793 galaxies at zoom 0.15)
export function visibleCapacity(nBg: number): number {
  return Math.min(nBg, Math.ceil(nBg * 0.35) + 32);
}

export function packBg(bg: readonly BgGalaxy[]): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.max(1, bg.length) * BG_WORDS);
  bg.forEach((g, i) => {
    const o = i * BG_WORDS;
    out.set(g.w.map(f), o);
    out[o + 3] = f(g.rad);
    out.set(g.n.map(f), o + 4);
    out[o + 7] = f(g.spin);
    new Uint32Array(out.buffer)[o + 8] = g.item;
    out[o + 9] = g.na;
    out[o + 10] = f(g.bulge);
    if (g.tint !== undefined)
      new Uint32Array(out.buffer)[o + 11] =
        (g.tint & 15) | (Math.round(((g.disc ?? LIT_DISC_MAX) / LIT_DISC_MAX) * 255) << 4);
  });
  return out;
}

export function packFg(fg: readonly FgStar[]): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.max(1, fg.length) * FG_WORDS);
  fg.forEach((g, i) => {
    const o = i * FG_WORDS;
    out.set(g.w.map(f), o);
    out[o + 3] = f(g.size);
    out[o + 4] = f(g.rot);
    new Uint32Array(out.buffer)[o + 5] = g.tile;
    out[o + 6] = f(g.tint ?? 0);
  });
  return out;
}

export function describeSky(
  P: Params,
  meta: DrawingsMeta,
  lib: PackedVectors,
  fgTiles: number,
  key: number,
  given?: SkyCatalogue,
): SkyDesc | null {
  const c = skyCounts(P);
  if (!c.bg && !c.fg && !c.companions) return null;
  const items = skyItems(lib, meta);
  if (!fgTiles) c.fg = 0;
  if (!items.length) c.bg = 0;
  const armsFirst = lib.first.arms;
  const armsEnd = armsFirst + (meta.vectors?.arms?.n ?? 0);
  const kinds = P.skyAuto > 0 ? skyKinds(meta) : undefined;
  const itemWords = Uint32Array.from(
    items.map((d, i) =>
      d >= armsFirst && d < armsEnd
        ? (d | ARMS_FLAG) >>> 0
        : kinds?.[i] === SkyKind.smooth
          ? (d | SMOOTH_FLAG) >>> 0
          : d,
    ),
  );
  const cat: SkyCatalogue = given
    ? {
        bg: items.length ? given.bg : [],
        fg: fgTiles ? given.fg : [],
        companions: given.companions,
      }
    : ownCatalogue(
        { ...P, field: c.bg ? P.field : 0, fgstars: c.fg ? P.fgstars : 0 },
        Math.max(1, items.length),
        { fgstars: fgTiles, companions: meta.vectors?.companions?.n ?? 0 },
        key,
        kinds,
      );
  const lensed = P.lensField > 0 && !!P.lensOn;
  const nImg = lensed ? 2 + (P.lensAuto > 0 ? 2 : 0) : 1;
  const nImgDots = lensed ? 2 + SKY_LENS_EXTRA + (P.lensAuto > 0 ? SKY_LENS_SIDE : 0) : 1;
  const strides = sheetStrides(lib, SKY_SHEETS, lensed);
  const visCap = visibleCapacity(cat.bg.length);
  return {
    catalogue: cat,
    items: itemWords.length ? itemWords : new Uint32Array(1),
    bgBuf: packBg(cat.bg),
    fgBuf: packFg(cat.fg),
    nBg: cat.bg.length,
    nFg: cat.fg.length,
    spec: { rows: visCap * SKY_ROWS_PER_GALAXY * nImg, ...strides },
    visCap,
    nImg,
    nImgDots,
    massive: P.bulge > 0.5 || !!P.lensOn || !!P.merger || P.sersicN > 0,
    fgTiles,
    thin: P.skyAuto > 0 ? 1 + 2 * P.bulge : 0,
    lit: P.skyAuto > 0 && P.skyLit > 0,
    jwst: P.skySpikes === 'jwst',
  };
}
