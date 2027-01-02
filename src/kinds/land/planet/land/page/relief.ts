import { CELLS, STORE, direction, nodeAt, texelM } from '../../../../../core/math/geometry/cube';
import { len } from '../../../../../core/math/vec';
import { whole } from '../../../../../core/math/det';
import { FIELD_SIDE, coverOf, packCoverShares, roundsAt, packFields, packPaint, pageRelief, setPaint, toneCode, toneOf, type TexelFields } from '../../../../../engine/render/ground/relief';
import { broadOver, listOf, matter, sheetSteps, type Matter, type World } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { PAINT_UM } from '../../../../../makers/land/planet-sites/land/paint';
import { BRIGHT, painted, type MadeSheet } from '../../../../../makers/land/planet-sites/made';
import { groundPainting } from '../../../../../makers/land/planet-sites/made/heights';
import { siteGrid } from '../../../../../makers/land/planet-sites/made/site-grid';
import { siteOf } from '../../../../../makers/land/planet-sites/site-place';
import { recordedSite, type SiteMaker } from '../../../../../makers/land/terrain/site';
import type { TileAt } from '../../../../../universe/address/place-key';
import { paintSoils, type Patch } from '../ground/patch';
import { madeMatter } from '../made/matter';
import { steep } from './index';
import { soilsSend } from './tone';

import { ACROSS, NARROW, SLOPE_POINTS, STORE_POINTS, sheetOf, type SheetRead } from '../../../../../engine/render/ground/sheet';

interface Fine { height: Float32Array; cover: Uint32Array; tone: Uint8Array; fields: TexelFields[] }
// source: OURS, a sixth of a page between two pauses, 10 to 25 ms on the test Mac under load
const BAND = 12;

function* worldTexels(world: World, { face, level, i, j }: TileAt, middleM: number): Generator<void, Fine> {
  const texel = texelM(world.radiusM, level), width = STORE + 2, names = listOf(world);
  const x0 = i * CELLS - 2, y0 = j * CELLS - 2;
  const frost = world.minerals?.frost;
  const height = new Float32Array(2 * STORE * STORE), cover = new Uint32Array(STORE * STORE), tone = new Uint8Array(STORE * STORE), fields: TexelFields[] = [], sent = soilsSend(names);
  const soil: Matter = { share: new Float64Array(names.length), loose: 0, cover: [0, 0, 0, 0] };
  const broad = broadOver(world, { face, level, i, j }, -1, STORE);
  const page = yield* sheetSteps(world, face, level, x0, y0, width, width, true);
  for (let y = 1; y <= STORE; y++) for (let x = 1; x <= STORE; x++) {
    if (x === 1) yield;
    const at = y * width + x, texelAt = (y - 1) * STORE + x - 1;
    const up = direction(face, nodeAt(level, x0 + x), nodeAt(level, y0 + y));
    height[2 * texelAt] = page.h[at]! - middleM;
    if (frost) {
      cover[texelAt] = packCoverShares((page.reliefM ?? page.h)[at]! >= frost.aboveM ? [0, 1] : [1, 0]);
      continue;
    }
    if (world.minerals) { cover[texelAt] = packCoverShares([1]); continue; }
    matter(world, up, page, at, steep(world, face, level, page, x, y), texel, soil, broad?.(x - 2, y - 2));
    const water = paintSoils(page, at, soil.share, soil.water ?? 0);
    const a = x - 2, b = y - 2;
    if (a >= 0 && b >= 0 && a <= CELLS && b <= CELLS && !(a & 1 | b & 1)) fields.push({ slopeVariance: page.lost[at]!, wet: soil.wet ?? 0, pebbles: soil.cover[3], water });
    cover[texelAt] = packCoverShares(soil.share, roundsAt(x0 + x, y0 + y));
    tone[texelAt] = toneCode(cover[texelAt]!, soil.share, sent);
  }
  return { height, cover, tone, fields };
}

// source: OURS, a ring one texel wide around a band of rows gives each its slope
function* paintedTexels(made: NonNullable<World['made']>, { face, level, i, j }: TileAt, middleM: number): Generator<void, Fine | undefined> {
  const width = STORE + 2, height = new Float32Array(2 * STORE * STORE), cover = new Uint32Array(STORE * STORE), fields: TexelFields[] = [];
  for (let first = 0; first < STORE; first += BAND) {
    yield;
    const rows = Math.min(BAND, STORE - first);
    const page = groundPainting(made, face, level, i * CELLS - 2, j * CELLS - 2 + first, width, rows + 2);
    if (!page) return undefined;
    for (let y = 1; y <= rows; y++) for (let x = 1; x <= STORE; x++) {
      const at = y * width + x, texelAt = (first + y - 1) * STORE + x - 1, a = x - 2, b = first + y - 2;
      height[2 * texelAt] = page.h[at]! - middleM;
      cover[texelAt] = packPaint(page.sent.subarray(3 * at, 3 * at + 3), page.matte?.[at] ?? 1);
      if (a >= 0 && b >= 0 && a <= CELLS && b <= CELLS && !(a & 1 | b & 1)) fields.push({ slopeVariance: page.lost[at]!, wet: page.wet?.[at] ?? 0, pebbles: 0, water: 0 });
    }
  }
  return { height, cover, tone: new Uint8Array(STORE * STORE), fields };
}

// source: made/page.ts, the light a made world sends back is its shares times BRIGHT, and its shade is the share that sends none
function* madeTexels(world: World, made: NonNullable<World['made']>, { face, level, i, j }: TileAt, middleM: number): Generator<void, Fine | undefined> {
  if (!made.colour || painted(made)) return undefined;
  const texel = texelM(world.radiusM, level), width = STORE + 2, names = listOf(world), sent = soilsSend(names);
  const height = new Float32Array(2 * STORE * STORE), cover = new Uint32Array(STORE * STORE), tone = new Uint8Array(STORE * STORE);
  const soil: Matter = { share: new Float64Array(names.length), loose: 0, cover: [0, 0, 0, 0] };
  for (let first = 0; first < STORE; first += BAND) {
    yield;
    const rows = Math.min(BAND, STORE - first), y0 = j * CELLS - 2 + first;
    const page = (yield* sheetSteps(world, face, level, i * CELLS - 2, y0, width, rows + 2, true)) as MadeSheet;
    for (let y = 1; y <= rows; y++) for (let x = 1; x <= STORE; x++) {
      const at = y * width + x, texelAt = (first + y - 1) * STORE + x - 1, up = direction(face, nodeAt(level, i * CELLS - 2 + x), nodeAt(level, y0 + y));
      height[2 * texelAt] = page.h[at]! - middleM;
      madeMatter(world, made, { c: page.c.subarray((at - 4) * made.channels) }, up, page.h[at]!, len(steep(world, face, level, page, x, y)), texel, names, soil);
      cover[texelAt] = packCoverShares(soil.share.subarray(0, -1), roundsAt(i * CELLS - 2 + x, y0 + y));
      tone[texelAt] = toneCode(cover[texelAt]!, soil.share, sent, BRIGHT);
    }
  }
  return { height, cover, tone, fields: [] };
}

function chipTexels(chip: SheetRead, middleM: number): Fine {
  const height = new Float32Array(2 * STORE * STORE), cover = new Uint32Array(STORE * STORE), fields: TexelFields[] = [];
  for (let n = 0; n < STORE * STORE; n++) {
    const a = n % STORE - 1, b = Math.floor(n / STORE) - 1;
    height[2 * n] = chip.heightM(n) - middleM;
    cover[n] = chip.paint(n);
    if (a >= 0 && b >= 0 && a <= CELLS && b <= CELLS && !(a & 1 | b & 1)) fields.push({ slopeVariance: chip.lost(n), wet: chip.wet(n), pebbles: 0, water: 0 });
  }
  return { height, cover, tone: new Uint8Array(STORE * STORE), fields };
}

function lostSlopes(ground: SiteMaker, radiusM: number, { face, level, i, j }: TileAt, chip?: SheetRead): Float64Array {
  const texel = texelM(radiusM, level), bed = ground.bed ?? ground.height, within = ground.within ?? ((x, y, fp) => bed(x, y, fp));
  const wide = ACROSS + 2, raw = new Float64Array(wide * wide), lost = new Float64Array(ACROSS * ACROSS);
  const at = (x: number, y: number) => ground.flat(direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y)));
  const heightM = (n: number) => {
    if (chip) return chip.heightM(STORE_POINTS + n);
    const { x, y, width } = SLOPE_POINTS[n]!, [eastM, northM, here] = at(x, y);
    return here ? within(eastM, northM, width * texel, texel) : 0;
  };
  const slope = (n: number, width: number) => {
    const h = heightM(n);
    return [(heightM(n + 1) - h) / (width * texel), (heightM(n + 2) - h) / (width * texel)] as const;
  };
  for (let y = 0; y < wide; y++) for (let x = 0; x < wide; x++) {
    const n = 6 * (y * wide + x), narrow = slope(n, NARROW), drawn = slope(n + 3, 1);
    raw[y * wide + x] = Math.min(1, whole(narrow[0] - drawn[0], 2) + whole(narrow[1] - drawn[1], 2));
  }
  for (let y = 0; y < ACROSS; y++) for (let x = 0; x < ACROSS; x++) for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++)
    lost[y * ACROSS + x]! += (2 - Math.abs(a - 1)) * (2 - Math.abs(b - 1)) / 16 * raw[(y + b) * wide + x + a]!;
  return lost;
}

function between(corners: ArrayLike<number>, across: number, x: number, y: number) {
  const a = Math.min(Math.floor(x), across - 2), b = Math.min(Math.floor(y), across - 2), u = x - a, v = y - b, o = b * across + a;
  return u + v <= 1 ? (1 - u - v) * corners[o]! + u * corners[o + 1]! + v * corners[o + across]!
    : (u + v - 1) * corners[o + across + 1]! + (1 - v) * corners[o + 1]! + (1 - u) * corners[o + across]!;
}

export function* reliefSteps(world: World, tile: TileAt & { readonly chip?: ArrayBuffer }, side: number, patch: Patch) {
  const { face, level, i, j } = tile;
  const design = siteOf(world.made), chip = tile.chip && design ? sheetOf(tile.chip, design.site) : undefined;
  const ground = design && recordedSite(design.site, PAINT_UM);
  const middleM = (patch.lowM + patch.highM) / 2;
  const { soils } = ground ?? {}, exposed = soils?.exposed;
  const texels = chip ? chipTexels(chip, middleM) : !world.made ? yield* worldTexels(world, tile, middleM)
    : !soils && !world.edits?.length && !world.skins?.length ? yield* paintedTexels(world.made, tile, middleM) : undefined;
  const soiled = texels || !world.made || world.edits?.length || world.skins?.length || ground ? undefined : yield* madeTexels(world, world.made, tile, middleM);
  let relief: Float32Array;
  const wet = new Float32Array(STORE * STORE);
  if (texels) {
    relief = patch.relief = pageRelief(texels, side, texelM(world.radiusM, level));
    if (world.made) { setPaint(relief, texels.cover); patch.painted = true; }
    else coverOf(relief).set(texels.cover);
    toneOf(relief).set(texels.tone);
    if (!ground) {
      texels.fields.forEach((field, n) => packFields(relief, n % FIELD_SIDE, Math.floor(n / FIELD_SIDE), field));
      return patch;
    }
  } else if (soiled) {
    relief = patch.relief = pageRelief(soiled, side, texelM(world.radiusM, level));
    coverOf(relief).set(soiled.cover);
    toneOf(relief).set(soiled.tone);
    return patch;
  } else {
    const x = i * CELLS - 1, y = j * CELLS - 1;
    const height = new Float32Array(2 * STORE * STORE);
    const cover = exposed && new Uint32Array(STORE * STORE), tone = new Uint8Array(STORE * STORE), sent = exposed ? soilsSend(soils!.names) : [];
    const place = ground && { flat: ground.flat, height: exposed ?? ground.bed ?? ground.height };
    for (let row = 0; row < STORE; row++) {
      yield;
      const { h } = place
        ? siteGrid(place, world.radiusM, face, level, x, y + row, STORE, 1, 1, 1,
          cover && (col => {
            const shares = soils!.sample(), word = cover[row * STORE + col] = packCoverShares(shares, roundsAt(x + col, y + row));
            tone[row * STORE + col] = toneCode(word, shares, sent);
            wet[row * STORE + col] = soils!.wet?.() ?? 0;
          }))
        : yield* sheetSteps(world, face, level, x, y + row, STORE, 1, true);
      for (let col = 0; col < STORE; col++) height[2 * (row * STORE + col)] = h[col]! - middleM;
    }
    relief = patch.relief = pageRelief({ height }, side, texelM(world.radiusM, level));
    if (cover) { coverOf(relief).set(cover); toneOf(relief).set(tone); }
    if (!ground) return patch;
  }
  const lost = lostSlopes(ground, world.radiusM, tile, chip), part = (n: number, across: number) => n * (across - 1) / (FIELD_SIDE - 1);
  for (let y = 0; y < FIELD_SIDE; y++) for (let x = 0; x < FIELD_SIDE; x++) packFields(relief, x, y, {
    slopeVariance: Math.max(between(lost, ACROSS, part(x, ACROSS), part(y, ACROSS)), texels?.fields[y * FIELD_SIDE + x]!.slopeVariance ?? 0), wet: texels?.fields[y * FIELD_SIDE + x]!.wet ?? wet[(2 * y + 1) * STORE + 2 * x + 1]!, pebbles: 0,
    water: between(patch.waters, side + 1, part(x, side + 1), part(y, side + 1)),
  });
  return patch;
}
