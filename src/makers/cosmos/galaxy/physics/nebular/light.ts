import { alphaB, caseBEmissivity, caseBPerPhoton, CASE_B_LINES, lineRestUm } from '../../../../../core/physics/light/gas/recombination';
import { freeFreeEmissivity } from '../../../../../core/physics/light/gas/freefree';
import { interpolateAt } from '../../../../../core/physics/light/emission/bands';
import { HELIUM_II, OXYGEN } from '../../../../../core/physics/light/emission/lines';
import { umOfNu } from '../../../../../core/physics/light/spectrum/domain';
import { raw } from '../../spectrum/emission/stellar-spectra';
import { inGroup } from '../../spectrum/emission/nebular';
import { continuumOverHa, gridLogU, NEBULAR_LINES, nebularLines, nebularRestUm, nebularTemperature, stromgrenLogU } from '../gas/light/nebula';
import type { NebulaNear } from './gives';

export interface GasSpectrum {
  readonly lines: readonly (readonly [restUm: number, ergPerS: number])[];
  readonly continuum?: { readonly hAlphaErgPerS: number; readonly temperatureK: number };
}
// source: kinds/cosmos/nebula groups of lines that shine together in a photoionised layer.
export const GAS_GROUPS = ['high', 'hydrogen', 'low', 'last'] as const;
export type GasGroups = readonly [high: GasSpectrum, hydrogen: GasSpectrum, low: GasSpectrum, last: GasSpectrum];

const SOLAR_OH = 8.69;
const NOTHING: GasSpectrum = { lines: [] };

// source: Storey & Hummer (1995) case B, every tabulated line of hydrogen at the gas's own temperature and density.
export function hydrogenSpectrum(hAlphaErgPerS: number, temperatureK: number, densityCm3: number): GasSpectrum {
  const alpha = caseBPerPhoton('Ha', temperatureK, densityCm3);
  return {
    lines: CASE_B_LINES.map(line => [lineRestUm(line), hAlphaErgPerS * caseBPerPhoton(line, temperatureK, densityCm3) / alpha] as const),
    continuum: { hAlphaErgPerS, temperatureK },
  };
}

// source: Byler et al. (2017) nebular continuum to 2.25 um; van Hoof et al. (2014) free-free beyond it, from the emission measure that H-alpha gives.
const TABLE_TO_UM = 2.25;
let solar: readonly number[] | undefined;
export function continuumErgPerSHz(source: NonNullable<GasSpectrum['continuum']>, nuHz: number): number {
  const { hAlphaErgPerS, temperatureK } = source, um = umOfNu(nuHz), axis = raw.scrubber.wavelength_um;
  if (um >= axis[0]! && um < TABLE_TO_UM) {
    solar ??= continuumOverHa(SOLAR_OH, 10 ** 6.3);
    return hAlphaErgPerS * interpolateAt(axis, solar, um);
  }
  return hAlphaErgPerS / caseBEmissivity('Ha', temperatureK, 100) * freeFreeEmissivity(nuHz, temperatureK);
}

function photoionised(child: NebulaNear, hAlphaErgPerS: number): GasGroups {
  const oh = child.oxygenOh12 ?? SOLAR_OH, neCm3 = child.densityHCm3 ?? 100, q = child.ionisingPhotonsPerS ?? hAlphaErgPerS / caseBPerPhoton('Ha');
  const temperatureK = nebularTemperature(oh, neCm3);
  const lines = nebularLines({ q, log10U: gridLogU(stromgrenLogU(q, neCm3, alphaB(temperatureK, neCm3))), oh, ageYr: Math.max(child.ageMyr ?? 1, .5) * 1e6, neCm3 });
  const part = (group: string): GasSpectrum => ({
    lines: NEBULAR_LINES.flatMap((name, i) => inGroup[i] === group ? [[nebularRestUm(name), lines[name] * hAlphaErgPerS / lines.Ha] as const] : []),
  });
  return [part('high'), hydrogenSpectrum(hAlphaErgPerS, temperatureK, neCm3), part('low'), part('rim')];
}

// source: [N II] 6548/6584 = 1/2.96, Osterbrock & Ferland (2006).
const NITROGEN = [[.65848, 1], [.65481, 1 / 2.96]] as const;
const PLANETARY_K = 1e4, PLANETARY_CM3 = 1e3;
function measured(child: NebulaNear, hAlphaErgPerS: number, helium: number): GasGroups {
  const of = (lines: readonly (readonly [number, number])[], power: number): GasSpectrum => ({ lines: lines.map(([um, share]) => [um, share * power] as const) });
  const hBeta = hAlphaErgPerS * caseBPerPhoton('Hb', PLANETARY_K, PLANETARY_CM3) / caseBPerPhoton('Ha', PLANETARY_K, PLANETARY_CM3);
  return [
    of(OXYGEN, child.oIii5007ErgPerS ?? 0), hydrogenSpectrum(hAlphaErgPerS, PLANETARY_K, PLANETARY_CM3),
    of(NITROGEN, child.nIi6584ErgPerS ?? 0), of(HELIUM_II, helium * hBeta),
  ];
}

export function gasGroups(child: NebulaNear, helium = 0): GasGroups {
  const power = child.hAlphaErgPerS ?? 0;
  if (!(power > 0)) return [NOTHING, NOTHING, NOTHING, NOTHING];
  return child.oIii5007ErgPerS === undefined ? photoionised(child, power) : measured(child, power, helium);
}
