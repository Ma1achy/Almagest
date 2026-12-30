import { recordBuild } from '../../../../core/runtime/build';
import { atOnce } from '../../../../makers/cosmos/galaxy/slices';
import { STIR_N } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/stir';
import { drawNebula } from '../../../../makers/cosmos/galaxy/physics/planetary/shape';
import { pnTexels } from '../../../../makers/cosmos/galaxy/physics/planetary/texels';
import type { Job, JobSource } from '../../../run/jobs/queue';
import { STIR_TEXELS, STIR_TILES, stirSteps } from '../tree/stir';
import { shellsLeftBy, type DeathAsk } from '../../../../makers/cosmos/galaxy/physics/remnant/left';
import type { Shell } from '../../../../makers/cosmos/galaxy/physics/remnant/shells';
import { NEBULA_FORM, type FilledMap } from './contract';

export interface FilledAsk { readonly seed: number; readonly n: number; readonly m: number }
export interface FilledMade extends FilledMap { readonly helium: number }
export interface StirMade { readonly words: Uint32Array<ArrayBuffer> }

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

export interface DeathsAsk { readonly deaths: readonly DeathAsk[] }
export interface DeathsMade { readonly shells: readonly (readonly Shell[])[] }
export const makeShells = ({ deaths }: DeathsAsk): DeathsMade => ({ shells: deaths.map(shellsLeftBy) });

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
const shells: Job<DeathsAsk> = { estimateMs: 3000, keep: recordBuild(), run: makeShells };
export const nebulaJobs: JobSource = { id: 'interstellar/nebulae', jobs: { filled: filled as Job, shells: shells as Job, stir } };
