import { MINERAL_UM, intimateSent } from '../../../../core/physics/matter/substances/tables/minerals/light';
import { MIXTURES, type Mixture } from '../../../../core/physics/matter/substances/tables/mixtures';
import { spectrumOf, toRgb } from '../history/minerals.ts';

export const MOST_SOILS = 8;

// source: linear unmixing of a reflectance into area shares of end members (Adams et al. 1986), at most two of them
export function unmix(sent: readonly number[], ends: readonly (readonly number[])[]): Float64Array {
  let best = Infinity, first = 0, other = 0, part = 0;
  for (let i = 0; i < ends.length; i++) {
    const end = ends[i]!;
    let left = 0;
    for (let k = 0; k < sent.length; k++) left += (sent[k]! - end[k]!) ** 2;
    if (left < best) { best = left; first = other = i; part = 0; }
  }
  for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
    const a = ends[i]!, b = ends[j]!;
    let across = 0, along = 0, left = 0;
    for (let k = 0; k < a.length; k++) { across += (a[k]! - b[k]!) ** 2; along += (sent[k]! - a[k]!) * (b[k]! - a[k]!); }
    if (across === 0) continue;
    const second = Math.min(1, Math.max(0, along / across));
    for (let k = 0; k < sent.length; k++) left += (sent[k]! - (a[k]! + (b[k]! - a[k]!) * second)) ** 2;
    if (left < best) { best = left; first = i; other = j; part = second; }
  }
  const shares = new Float64Array(MOST_SOILS);
  shares[first]! += 1 - part;
  shares[other]! += part;
  return shares;
}

export class Exposed {
  private readonly spectra: readonly number[][];
  private readonly colours: readonly number[][];
  private readonly known = new WeakMap<readonly number[], Float64Array>();
  constructor(readonly names: readonly Mixture[]) {
    this.spectra = names.map(name => MINERAL_UM.map(um => intimateSent(MIXTURES[name].of, um)));
    this.colours = names.map(name => toRgb(um => intimateSent(MIXTURES[name].of, um)));
  }
  shares(colour: readonly number[]): Float64Array {
    const known = this.known.get(colour);
    if (known) return known;
    const spectrum = spectrumOf(colour);
    const shares = spectrum ? unmix(spectrum, this.spectra) : unmix(colour, this.colours);
    this.known.set(colour, shares);
    return shares;
  }
}
