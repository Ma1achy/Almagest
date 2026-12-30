import { MINERAL_UM, intimateSent } from '../../../../core/physics/matter/substances/tables/mineral-light';
import { MIXTURES, type Mixture } from '../../../../core/physics/matter/substances/tables/mixtures';
import { spectrumOf, toRgb } from '../history/minerals.ts';

export const MOST_SOILS = 8;

const distance = (a: readonly number[], b: readonly number[]) => a.reduce((sum, x, i) => sum + (x - b[i]!) ** 2, 0);

// source: linear unmixing of a reflectance into area shares of end members (Adams et al. 1986), at most two of them
function unmix(sent: readonly number[], ends: readonly (readonly number[])[]): Float64Array {
  let best = Infinity;
  const shares = new Float64Array(MOST_SOILS);
  const keep = (left: number, i: number, j: number, second: number) => {
    if (left >= best) return;
    best = left;
    shares.fill(0);
    shares[i]! += 1 - second;
    shares[j]! += second;
  };
  ends.forEach((end, i) => keep(distance(sent, end), i, i, 0));
  ends.forEach((a, i) => ends.forEach((b, j) => {
    if (j <= i) return;
    const across = distance(a, b);
    if (across === 0) return;
    const second = Math.min(1, Math.max(0, a.reduce((sum, x, k) => sum + (sent[k]! - x) * (b[k]! - x), 0) / across));
    keep(distance(sent, a.map((x, k) => x + (b[k]! - x) * second)), i, j, second);
  }));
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
