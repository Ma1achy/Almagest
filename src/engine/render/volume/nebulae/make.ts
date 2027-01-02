import { atOnce } from '../../../../makers/cosmos/galaxy/slices';
import { readTile, STIR_N } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/stir';
import { STIR_TEXELS, STIR_TILES, stirNow, stirSteps } from '../tree/stir';
import { deathOf, shellChildren, shellsLeftBy } from '../../../../makers/cosmos/galaxy/physics/remnant/left';
import { isCloud } from './dark-clouds';
import type { NebulaNear } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import { mixAsk, mixOf } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/mix';
import { octWrap } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/octa';
import { frontOf, type FrontAsk } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/front/ask';
import { HiiChannel as Hii, packFrontMap } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/front/map';
import { ALPHA_B, PC_CM } from '../../../../makers/cosmos/galaxy/physics/gas/light/ionisation';
import { f32ToF16Bits } from '../../../../makers/cosmos/galaxy/types';
import { craftRegion, CraftRows } from './crafted';
import type { TileRead } from '../../../../makers/cosmos/galaxy/physics/nebular/crafted/index';
import { NEBULA_FORM, type FrontShape, type Mapped, type Words } from './contract';

export interface StirMade { readonly words: Words }

// source: shaders/front-map.wgsl HiiTexel
const TEXELS_A_ROW = 2;
const FIRST = [Hii.lnR, Hii.spread2, Hii.K, Hii.w], SECOND = [Hii.absorbed, Hii.lnSwept, Hii.wall, Hii.closed];
const wordsOf = (...parts: readonly Uint16Array[]) => {
  const halves = new Uint16Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { halves.set(part, at); at += part.length; }
  return new Uint32Array(halves.buffer);
};

const still: TileRead = () => [0, 0, 0, 0];

export function makeFront(ask: FrontAsk, n: number, tile = still): Mapped<FrontShape> {
  const front = frontOf(ask, n), { seed, massMsun = 0, ageMyr } = ask, crafted = seed === undefined ? undefined : craftRegion({ seed, key: seed, ageMyr, massMsun }, front, tile);
  const { levels, meanR, maxR } = packFrontMap(front), width = 3 * n / 2 + 4, layer = width * (n + 6), layers = crafted ? 3 : 2, craftedAt = Math.ceil(layers * layer / TEXELS_A_ROW);
  const halves = new Uint16Array(8 * (craftedAt + (crafted ? CraftRows.rows : 0))), thinner = Math.log(crafted?.walls ?? 1);
  let down = 0;
  for (const [l, { n: side, data }] of levels.entries()) {
    if (side < 8) break;
    const x0 = l ? n + 2 : 0, pieces = crafted?.levels[l];
    for (let j = -1; j <= side; j++) for (let i = -1; i <= side; i++) {
      const [a, b] = octWrap(i, j, side), from = 8 * (a + side * b), to = 4 * (x0 + i + 1 + width * (down + j + 1));
      for (let c = 0; c < 4; c++) {
        halves[to + c] = f32ToF16Bits(data[from + FIRST[c]!]!);
        halves[to + 4 * layer + c] = f32ToF16Bits(data[from + SECOND[c]!]! + (SECOND[c] === Hii.lnSwept ? thinner : 0));
        if (pieces) halves[to + 8 * layer + c] = f32ToF16Bits(pieces[from / 2 + c]!);
      }
    }
    if (l) down += side + 2;
  }
  const texels = new Uint32Array(halves.buffer);
  if (crafted) texels.set(new Uint32Array(crafted.rows.buffer), 4 * craftedAt);
  // source: crafted/front.ts buildCraftMap, what the pieces take and give back leaves the light of the whole as it was
  const holds = front.solid.reduce((sum, solid, i) => sum + solid * front.absorbed[i]!, 0) / (crafted?.light ?? 1);
  return { form: NEBULA_FORM.front, texels, n, widest: maxR / meanR, meanPc: meanR, holds, edge: [ask.edge, ask.mean, ask.meanLow], clouds: ask.clouds, ageMyr, eddyKmS: ask.eddyKmS ?? 0, craftedAt: crafted ? craftedAt : 0,
    thinCm3: Math.sqrt(front.qH / (ALPHA_B * (meanR * PC_CM) ** 3)) };
}

// source: e0d9805e3 kinds/remnant/population.ts, every death and wind of the census with the shells it left
export function* nebulaObjects(children: readonly NebulaNear[]): Generator<void, NebulaNear[]> {
  const made: NebulaNear[] = [], glowing = children.filter(child => child.radiusPc > 0 && !deathOf(child) && (child.hAlphaErgPerS || child.oIii5007ErgPerS));
  for (const child of glowing) {
    const ask = mixAsk(child);
    made.push(ask ? { ...child, mix: mixOf(ask) } : child);
    yield;
  }
  for (const child of children) {
    const death = deathOf(child);
    if (!death) continue;
    made.push(...shellChildren(child, shellsLeftBy(death)));
    yield;
  }
  for (const child of children) if (isCloud(child)) made.push(child);
  return made;
}

// source: tools/studies/nebular/craft/region.ts tileReader
export const stirRead: TileRead = u => readTile(stirNow(), [u[0]! + .5 / STIR_N, u[1]! + .5 / STIR_N, u[2]! + .5 / STIR_N]);

export function makeStir(): StirMade {
  const { texels } = atOnce(stirSteps()), out = new Uint16Array(4 * STIR_TILES * STIR_N ** 3);
  for (let i = 0; i < STIR_TILES * STIR_N ** 3; i++) {
    const layer = Math.floor(i / STIR_N ** 3), x = i % STIR_N, y = Math.floor(i / STIR_N) % STIR_N, z = Math.floor(i / STIR_N ** 2) % STIR_N;
    const from = x + STIR_TEXELS * (layer + STIR_TILES * (y + STIR_TEXELS * z));
    for (let c = 0; c < 4; c++) out[4 * i + c] = texels[4 * from + c]!;
  }
  return { words: wordsOf(out) };
}
