import { failed, succeeded, type Result } from '../../core/result';
import { seedOf } from '../../core/random/universe';
import { commonIn, NONE, type Settings } from '../../universe/common';
import { howOf, howText } from '../settings';

export interface ShotUniverse {
  readonly name: string;
  readonly seed: number | null;
  readonly settings: Readonly<Record<string, number>>;
}
export interface OtherUniverse { readonly kind: 'other-universe'; readonly message: string }

const named = (seed: number | null, laws: string) => [...seed === null ? [] : ['seed ' + seed], laws || 'no settings'].join(' and ');

export function shotUniverse(obs: Settings & { readonly universeSeed?: number }, { name, seed, settings }: ShotUniverse): Result<ShotUniverse, OtherUniverse> {
  const given = Object.entries(settings).map(([key, value]) => key + '=' + value).join(','), asked = howOf(given);
  if (!asked.ok) return failed({ kind: 'other-universe', message: `${name}: ${asked.error.why}` });
  const laws = howText(asked.value ?? NONE), here = howText(commonIn(obs)), seedHere = seedOf(obs);
  if (laws === here && (seed === null || seed === seedHere)) return succeeded({ name, seed: seedHere, settings });
  return failed({ kind: 'other-universe', message: `${name} has ${named(seed, laws)}, and this page has ${named(seedHere, here)} for as long as it is open. ` +
    `Open a visit with: open --seed ${seed ?? seedHere}${laws && ' --change ' + laws}` });
}
