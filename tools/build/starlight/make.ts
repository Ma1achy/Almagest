import { BAND_NAMES, BANDS, type Band } from '../../../src/universe/census/bands';
import sed from '../../../src/generated/default_sed_v2.json';

const { grids: grid, scrubber } = sed, waves = scrubber.wavelength_um as number[];
const KNOWN: Partial<Record<Band, string>> = { fuv: 'galex.fuv', nuv: 'galex.nuv', g: 'sdss.g', r: 'sdss.r', i: 'sdss.i', k: 'jwst.nircam.f200w' };

function weights(um: number): [number, number] {
  let i = 1;
  while (i < waves.length - 1 && waves[i]! < um) i++;
  return [i, (um - waves[i - 1]!) / (waves[i]! - waves[i - 1]!)];
}
const curve = (um: number) => { const [i, f] = weights(um), k = scrubber.k_ext as number[]; return k[i - 1]! * (1 - f) + k[i]! * f; };

export function starlight() {
  const at = BAND_NAMES.map(b => weights(BANDS[b])), ml = grid.mass_to_light_r_solar as number[][];
  const star = scrubber.star_cont as number[][][], neb = scrubber.star_neb_delta as number[][][];
  const filters = sed.bands as unknown as Record<string, { star_cont_by_z: number[][][]; star_neb_delta_by_z: number[][][] }>;
  return {
    log10AgeYr: grid.log10_age_yr, log10ZSolar: grid.log10_z_solar, massToLightRSolar: ml, reddening: BAND_NAMES.map(b => curve(BANDS[b]) / curve(0.55)),
    perMsun: grid.log10_z_solar.map((_, z) => grid.log10_age_yr.map((_, a) => BAND_NAMES.map((name, b) => {
      const [i, f] = at[b]!, q = filters[KNOWN[name] ?? ''];
      return q ? (q.star_cont_by_z[0]![z]![a]! + q.star_neb_delta_by_z[0]![z]![a]!) / ml[z]![a]!
        : ((star[z]![a]![i - 1]! + neb[z]![a]![i - 1]!) * (1 - f) + (star[z]![a]![i]! + neb[z]![a]![i]!) * f) / ml[z]![a]!;
    }))),
  };
}
