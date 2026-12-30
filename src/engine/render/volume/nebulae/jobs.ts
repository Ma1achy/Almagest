import { recordBuild } from '../../../../core/runtime/build';
import { atOnce } from '../../../../makers/cosmos/galaxy/slices';
import { STIR_N } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/stir';
import { drawNebula } from '../../../../makers/cosmos/galaxy/physics/planetary/shape';
import { pnTexels } from '../../../../makers/cosmos/galaxy/physics/planetary/texels';
import type { Job, JobSource } from '../../../run/jobs/queue';
import { STIR_TEXELS, STIR_TILES, stirSteps } from '../tree/stir';
import { shellsLeftBy, type DeathAsk } from '../../../../makers/cosmos/galaxy/physics/remnant/left';
import type { Shell } from '../../../../makers/cosmos/galaxy/physics/remnant/shells';
import { mixOf, type Mix, type MixAsk } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/mix';
import { octWrap } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/octa';
import { frontOf, type FrontAsk } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/front-ask';
import { HiiChannel as Hii, packFrontMap } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/front-map';
import { f32ToF16Bits } from '../../../../makers/cosmos/galaxy/types';
import { NEBULA_FORM, type FilledMap, type FrontPicture } from './contract';

export interface FilledAsk { readonly seed: number; readonly n: number; readonly m: number }
export interface FilledMade extends FilledMap { readonly helium: number }
export interface StirMade { readonly words: Uint32Array<ArrayBuffer> }

// source: front.wgsl HiiTexel
const FIRST = [Hii.lnR, Hii.spread2, Hii.K, Hii.w], SECOND = [Hii.absorbed, Hii.lnSwept, Hii.wall, Hii.closed];
const wordsOf = (...parts: readonly Uint16Array[]) => {
  const halves = new Uint16Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { halves.set(part, at); at += part.length; }
  return new Uint32Array(halves.buffer);
};

export function makeFilled({ seed, n, m }: FilledAsk): FilledMade {
  const { texels, coarse, rOutPc, rmsPc, helium } = pnTexels(seed, n, m), { radiusPc } = drawNebula(seed);
  return { form: NEBULA_FORM.filled, texels: wordsOf(texels, coarse), n, m, coarse: coarse.length > 0, reach: rOutPc / radiusPc, rms: rmsPc / radiusPc, helium };
}

export interface FrontsAsk { readonly ask: FrontAsk; readonly n: number }
export function makeFront({ ask, n }: FrontsAsk): FrontPicture {
  const { levels, meanR, maxR } = packFrontMap(frontOf(ask, n)), width = 3 * n / 2 + 4, layer = width * (n + 6), halves = new Uint16Array(2 * 4 * layer);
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
  return { form: NEBULA_FORM.front, texels: new Uint32Array(halves.buffer), n, widest: maxR / meanR, edge: [ask.edge, ask.mean, ask.meanLow] };
}

export interface DeathsAsk { readonly deaths: readonly DeathAsk[]; readonly regions: readonly MixAsk[] }
export interface DeathsMade { readonly shells: readonly (readonly Shell[])[]; readonly mixes: readonly Mix[] }
export const makeShells = ({ deaths, regions }: DeathsAsk): DeathsMade => ({ shells: deaths.map(shellsLeftBy), mixes: regions.map(mixOf) });

export function makeStir(): StirMade {
  const { texels } = atOnce(stirSteps()), out = new Uint16Array(4 * STIR_TILES * STIR_N ** 3);
  for (let i = 0; i < STIR_TILES * STIR_N ** 3; i++) {
    const layer = Math.floor(i / STIR_N ** 3), x = i % STIR_N, y = Math.floor(i / STIR_N) % STIR_N, z = Math.floor(i / STIR_N ** 2) % STIR_N;
    const from = x + STIR_TEXELS * (layer + STIR_TILES * (y + STIR_TEXELS * z));
    for (let c = 0; c < 4; c++) out[4 * i + c] = texels[4 * from + c]!;
  }
  return { words: wordsOf(out) };
}

// source: measured on this machine for 160 x 160 x 60, for the two stirring tiles and for the deaths of one galaxy
const filled: Job<FilledAsk> = { estimateMs: 4000, keep: recordBuild(), run: makeFilled };
const stir: Job = { estimateMs: 700, keep: recordBuild(), run: makeStir };
const front: Job<FrontsAsk> = { estimateMs: 2500, keep: recordBuild(), run: makeFront };
const shells: Job<DeathsAsk> = { estimateMs: 9000, keep: recordBuild(), run: makeShells };
export const nebulaJobs: JobSource = { id: 'interstellar/nebulae', jobs: { filled: filled as Job, front: front as Job, shells: shells as Job, stir } };
