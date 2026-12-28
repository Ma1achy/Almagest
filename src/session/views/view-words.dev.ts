import { astronomicalUnitM } from '../../core/physics/constants';
import { PC_PER_KM } from '../../core/physics/frames/coordinates';
import { failed, succeeded, type Result } from '../../core/result';
import type { LimitsAsked } from '../../engine/render/views/limits.dev';
import type { Ends } from './words';

export interface WordsFault { readonly kind: 'words'; readonly say: string }

const PC_M = 1000 / PC_PER_KM;
// source: IAU 2012 resolution B2, the astronomical unit
const UNITS_M: Readonly<Record<string, number>> = { m: 1, km: 1e3, au: astronomicalUnitM, pc: PC_M, kpc: 1e3 * PC_M, mpc: 1e6 * PC_M, gpc: 1e9 * PC_M };
export function lengthM(word: string | undefined): number | undefined {
  const found = /^(\d*\.?\d+(?:e[+-]?\d+)?)([a-z]+)$/i.exec(word ?? ''), unit = found && UNITS_M[found[2]!.toLowerCase()];
  return unit ? Number(found[1]) * unit : undefined;
}

const HELP = 'Use lengths such as 20m, 3AU or 80Mpc: VIEW [FROM TO] [slab THICK [at AHEAD] [tilt DEG] [turn DEG]] [fade] [linear|log] [all]';
const fault = (say: string): Result<never, WordsFault> => failed({ kind: 'words', say: say + '. ' + HELP } as const);

export function viewWords(text: string): Result<{ view: string; limits: LimitsAsked & { ends?: Ends }; said: boolean }, WordsFault> {
  const words = text.trim().split(/\s+/).filter(Boolean), limits: LimitsAsked & { ends?: Ends } = {};
  const first = words.findIndex((w, i) => lengthM(w) !== undefined || ['fade', 'linear', 'log', 'all'].includes(w) || w === 'slab' && i > 0);
  const view = words.slice(0, first < 0 ? undefined : first).join(' '), rest = first < 0 ? [] : words.slice(first);
  const from = lengthM(rest[0]);
  if (from !== undefined) {
    const to = lengthM(rest[1]);
    if (to === undefined || !(to > from)) return fault('Give two distances, the nearer first');
    limits.fromM = from;
    limits.toM = to;
    rest.splice(0, 2);
  }
  while (rest.length) {
    const word = rest.shift()!;
    if (word === 'fade') limits.fade = true;
    else if (word === 'linear' || word === 'log') limits.ends = word;
    else if (word === 'slab') {
      const thickM = lengthM(rest.shift()), slab = { thickM: thickM ?? 0, aheadM: 0, tiltDeg: 0, turnDeg: 0 };
      if (!thickM) return fault('Give the thickness of the slab');
      while (rest[0] === 'at' || rest[0] === 'tilt' || rest[0] === 'turn') {
        const which = rest.shift(), value = which === 'at' ? lengthM(rest[0]) : Number(rest[0]);
        rest.shift();
        if (value === undefined || !Number.isFinite(value)) return fault(`Give a number after ${which}`);
        if (which === 'at') slab.aheadM = value; else if (which === 'tilt') slab.tiltDeg = value; else slab.turnDeg = value;
      }
      limits.slab = slab;
    } else if (word !== 'all') return fault('Not known: ' + word);
  }
  return succeeded({ view, limits, said: first >= 0 });
}
