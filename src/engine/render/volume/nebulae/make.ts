import { atOnce } from '../../../../makers/cosmos/galaxy/slices';
import { STIR_N } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/stir';
import { drawNebula } from '../../../../makers/cosmos/galaxy/physics/planetary/shape';
import { pnTexels } from '../../../../makers/cosmos/galaxy/physics/planetary/texels';
import { STIR_TEXELS, STIR_TILES, stirSteps } from '../tree/stir';
import { deathOf, shellChildren, shellsLeftBy } from '../../../../makers/cosmos/galaxy/physics/remnant/left';
import type { NebulaNear } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import { mixAsk, mixOf } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/mix';
import { octWrap } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/octa';
import { frontOf, type FrontAsk } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/front-ask';
import { HiiChannel as Hii, packFrontMap } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/front-map';
import { f32ToF16Bits } from '../../../../makers/cosmos/galaxy/types';
import { NEBULA_FORM, type FilledShape, type FrontShape, type Mapped, type Words } from './contract';

export interface FilledAsk { readonly seed: number; readonly n: number; readonly m: number }
export interface FilledMade { readonly map: Mapped<FilledShape>; readonly helium: number }
export interface StirMade { readonly words: Words }

// source: shaders/front.wgsl HiiTexel
const FIRST = [Hii.lnR, Hii.spread2, Hii.K, Hii.w], SECOND = [Hii.absorbed, Hii.lnSwept, Hii.wall, Hii.closed];
const wordsOf = (...parts: readonly Uint16Array[]) => {
  const halves = new Uint16Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { halves.set(part, at); at += part.length; }
  return new Uint32Array(halves.buffer);
};

export function makeFilled({ seed, n, m }: FilledAsk): FilledMade {
  const { texels, coarse, rOutPc, rmsPc, helium } = pnTexels(seed, n, m), { radiusPc } = drawNebula(seed);
  return { map: { form: NEBULA_FORM.filled, texels: wordsOf(texels, coarse), n, m, coarse: coarse.length > 0, reach: rOutPc / radiusPc, rms: rmsPc / radiusPc }, helium };
}

export function makeFront(ask: FrontAsk, n: number): Mapped<FrontShape> {
  const front = frontOf(ask, n), { levels, meanR, maxR } = packFrontMap(front), width = 3 * n / 2 + 4, layer = width * (n + 6), halves = new Uint16Array(2 * 4 * layer);
  let down = 0;
  for (const [l, { n: side, data }] of levels.entries()) {
    if (side < 8) break;
    const x0 = l ? n + 2 : 0;
    for (let j = -1; j <= side; j++) for (let i = -1; i <= side; i++) {
      const [a, b] = octWrap(i, j, side), from = 8 * (a + side * b), to = 4 * (x0 + i + 1 + width * (down + j + 1));
      for (let c = 0; c < 4; c++) {
        halves[to + c] = f32ToF16Bits(data[from + FIRST[c]!]!);
        halves[to + 4 * layer + c] = f32ToF16Bits(data[from + SECOND[c]!]!);
      }
    }
    if (l) down += side + 2;
  }
  return { form: NEBULA_FORM.front, texels: new Uint32Array(halves.buffer), n, widest: maxR / meanR, meanPc: meanR, holds: front.solid.reduce((sum, solid, i) => sum + solid * front.absorbed[i]!, 0), edge: [ask.edge, ask.mean, ask.meanLow] };
}

// source: e0d9805e3 kinds/remnant/population.ts, every death and wind of the census with the shells it left
export function nebulaObjects(children: readonly NebulaNear[]): NebulaNear[] {
  const glowing = children.filter(child => child.radiusPc > 0 && !deathOf(child) && (child.hAlphaErgPerS || child.oIii5007ErgPerS));
  return [
    ...glowing.map(child => { const ask = mixAsk(child); return ask ? { ...child, mix: mixOf(ask) } : child; }),
    ...children.flatMap(child => { const death = deathOf(child); return death ? shellChildren(child, shellsLeftBy(death)) : []; }),
  ];
}

export function makeStir(): StirMade {
  const { texels } = atOnce(stirSteps()), out = new Uint16Array(4 * STIR_TILES * STIR_N ** 3);
  for (let i = 0; i < STIR_TILES * STIR_N ** 3; i++) {
    const layer = Math.floor(i / STIR_N ** 3), x = i % STIR_N, y = Math.floor(i / STIR_N) % STIR_N, z = Math.floor(i / STIR_N ** 2) % STIR_N;
    const from = x + STIR_TEXELS * (layer + STIR_TILES * (y + STIR_TEXELS * z));
    for (let c = 0; c < 4; c++) out[4 * i + c] = texels[4 * from + c]!;
  }
  return { words: wordsOf(out) };
}
