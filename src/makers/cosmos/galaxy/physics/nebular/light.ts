import * as det from '../../../../../core/math/det';
import { alphaB, caseBEmissivity, caseBPerPhoton, CASE_B_LINES, lineRestUm } from '../../../../../core/physics/light/gas/recombination';
import { freeFreeEmissivity } from '../../../../../core/physics/light/gas/freefree';
import { interpolateAt } from '../../../../../core/physics/light/emission/bands';
import { HELIUM_II, OXYGEN } from '../../../../../core/physics/light/emission/lines';
import { evOfNu, umOfNu } from '../../../../../core/physics/light/spectrum/domain';
import { raw } from '../../spectrum/emission/stellar-spectra';
import { inGroup } from '../../spectrum/emission/nebular';
import { continuumOverHa, gridLogU, NEBULAR_LINES, nebularLines, nebularRestUm, nebularTemperature, stromgrenLogU } from '../gas/light/nebula';
import { shockRatio } from '../remnant/shock';
import { hotGasContinuum, lineDeficit } from '../spectrum/sources';
import type { NebulaNear } from './gives';
import { grainHeat, starlight } from './grains';
import { starTeff } from '../../scene/regions/hii-clusters';

export interface Continuum { readonly key: string; readonly amount: number; unit(nuHz: number): number }
export interface GasSpectrum {
  readonly lines: readonly (readonly [restUm: number, ergPerS: number])[];
  readonly continuum?: Continuum;
}
export type GasGroups = readonly [high: GasSpectrum, hydrogen: GasSpectrum, low: GasSpectrum, last: GasSpectrum, hot: GasSpectrum, wind: GasSpectrum];
type LineGroups = readonly [high: GasSpectrum, hydrogen: GasSpectrum, low: GasSpectrum, last: GasSpectrum];

const SOLAR_OH = 8.69;
const NOTHING: GasSpectrum = { lines: [] };

// source: Byler et al. (2017) nebular continuum to 2.25 um; van Hoof et al. (2014) free-free beyond it, from the emission measure that H-alpha gives.
const TABLE_TO_UM = 2.25;
let solar: readonly number[] | undefined;
export function continuumOverHAlpha(nuHz: number, temperatureK: number): number {
  const um = umOfNu(nuHz), axis = raw.scrubber.wavelength_um;
  if (um >= axis[0]! && um < TABLE_TO_UM) return interpolateAt(axis, solar ??= continuumOverHa(SOLAR_OH, det.pow10(6.3)), um);
  return freeFreeEmissivity(nuHz, temperatureK) / caseBEmissivity('Ha', temperatureK, 100);
}
function nebularContinuum(hAlphaErgPerS: number, temperatureK: number): Continuum {
  const step = 250 * Math.max(1, Math.round(temperatureK / 250));
  return { key: 'nebular ' + step, amount: hAlphaErgPerS, unit: nuHz => continuumOverHAlpha(nuHz, step) };
}

// source: Storey & Hummer (1995) case B, every tabulated line of hydrogen at the gas's own temperature and density.
const hydrogenRatios = new Map<string, readonly (readonly [number, number])[]>();
export function hydrogenSpectrum(hAlphaErgPerS: number, temperatureK: number, densityCm3: number): GasSpectrum {
  const t = 100 * Math.round(temperatureK / 100), n = det.pow10((Math.round(4 * det.log10(Math.max(densityCm3, 1))) / 4)), key = t + '/' + n;
  let ratios = hydrogenRatios.get(key);
  if (!ratios) {
    const alpha = caseBPerPhoton('Ha', t, n);
    hydrogenRatios.set(key, ratios = CASE_B_LINES.map(line => [lineRestUm(line), caseBPerPhoton(line, t, n) / alpha] as const));
  }
  return { lines: ratios.map(([um, ratio]) => [um, ratio * hAlphaErgPerS] as const), continuum: nebularContinuum(hAlphaErgPerS, temperatureK) };
}

function photoionised(child: NebulaNear, hAlphaErgPerS: number): LineGroups {
  const oh = child.oxygenOh12 ?? SOLAR_OH, neCm3 = child.densityHCm3 ?? 100, q = child.ionisingPhotonsPerS ?? hAlphaErgPerS / caseBPerPhoton('Ha');
  const temperatureK = nebularTemperature(oh, neCm3);
  const lines = nebularLines({ q, log10U: gridLogU(stromgrenLogU(q, neCm3, alphaB(temperatureK, neCm3))), oh, ageYr: Math.max(child.ageMyr ?? 1, .5) * 1e6, neCm3 });
  const { mix } = child, strongest = { high: lines.OIII5007, low: lines.NII6584, rim: lines.SII6716 + lines.SII6731 };
  const share = { high: mix?.o3, low: mix?.n2, rim: mix?.s2 };
  const part = (group: 'high' | 'low' | 'rim'): GasSpectrum => {
    const own = share[group], scale = own === undefined ? 1 / lines.Ha : own / strongest[group];
    return { lines: NEBULAR_LINES.flatMap((name, i) => inGroup[i] === group ? [[nebularRestUm(name), lines[name] * scale * hAlphaErgPerS] as const] : []) };
  };
  return [part('high'), hydrogenSpectrum(hAlphaErgPerS, temperatureK, neCm3), { ...part('low'), continuum: grainHeat(q, neCm3, child.radiusPc, det.pow10((oh - SOLAR_OH))) }, part('rim')];
}

// source: [N II] 6548/6584 = 1/2.96, Osterbrock & Ferland (2006).
const NITROGEN = [[.65848, 1], [.65481, 1 / 2.96]] as const;
const MEASURED_K = 1e4, MEASURED_CM3 = 1e3;
const scaled = (lines: readonly (readonly [number, number])[], power: number) => lines.map(([um, share]) => [um, share * power] as const);
function measured(child: NebulaNear, helium: number): LineGroups {
  const hAlpha = child.hAlphaErgPerS ?? 0, oxygen = child.oIii5007ErgPerS ?? 0, nitrogen = child.nIi6584ErgPerS ?? 0;
  const hydrogen = hydrogenSpectrum(hAlpha, MEASURED_K, MEASURED_CM3);
  if (child.shell) {
    const { speed } = child.shell, sulphur = child.sIi6725ErgPerS ?? 0;
    // source: shock-lines.json, the lines that the four sheets of a shell carry with them
    return [
      { lines: [...scaled(OXYGEN, oxygen), [.38699, oxygen * shockRatio('NeIII3869', 'OIII5007', speed)], [.46857, oxygen * shockRatio('HeII4686', 'OIII5007', speed)]] },
      hydrogen,
      { lines: [...scaled(NITROGEN, nitrogen), [.37285, nitrogen * shockRatio('OII3727', 'NII6584', speed)]] },
      { lines: [[.67183, .55 * sulphur], [.67327, .45 * sulphur], [.6302, sulphur * shockRatio('OI6300', 'SII6725', speed)]] },
    ];
  }
  const hBeta = hAlpha * caseBPerPhoton('Hb', MEASURED_K, MEASURED_CM3) / caseBPerPhoton('Ha', MEASURED_K, MEASURED_CM3);
  return [{ lines: scaled(OXYGEN, oxygen) }, hydrogen, { lines: scaled(NITROGEN, nitrogen) }, { lines: scaled(HELIUM_II, helium * hBeta) }];
}

// source: makers/shared/light/adapters/sky/gas.ts 'hot-halo', lines of heavy elements over the continuum of thin hot gas
function hotSpectrum({ temperatureK, emissionCm3, oxygenOh12 }: NonNullable<NebulaNear['hot']>): GasSpectrum {
  const logT = Math.round(20 * det.log10(Math.min(1e9, Math.max(1e5, temperatureK)))) / 20, dex = Math.round(10 * (oxygenOh12 - SOLAR_OH)) / 10;
  const metal = logT < 7 ? Math.max(1, lineDeficit() * det.pow10(dex)) : 1.3;
  return { lines: [], continuum: { key: `hot ${logT} ${dex}`, amount: emissionCm3, unit(nuHz) {
    const ev = evOfNu(nuHz);
    return hotGasContinuum(nuHz, det.pow10(logT)) * (ev >= 50 && ev <= 3000 ? metal : 1);
  } } };
}

// source: Hester (2008), ARA&A 46, 127: the Crab's spectrum falls as nu^-0.3 in the radio, as nu^-0.73 through the visible and as nu^-1.1 in X-rays
const RED_HZ = 4.87e14, RADIO_TO_HZ = 1e13, VISIBLE_TO_HZ = 1e16;
export function pulsarWindOverRed(nuHz: number): number {
  const at = (from: number, to: number, slope: number) => det.pow((to / from), -slope);
  if (nuHz < RADIO_TO_HZ) return at(RED_HZ, RADIO_TO_HZ, .73) * at(RADIO_TO_HZ, nuHz, .3);
  if (nuHz < VISIBLE_TO_HZ) return at(RED_HZ, nuHz, .73);
  return at(RED_HZ, VISIBLE_TO_HZ, .73) * at(VISIBLE_TO_HZ, nuHz, 1.1);
}

function lineGroups(child: NebulaNear, heliumOverHBeta: number): LineGroups {
  if (child.oIii5007ErgPerS !== undefined) return measured(child, heliumOverHBeta);
  return child.hAlphaErgPerS ? photoionised(child, child.hAlphaErgPerS) : [NOTHING, NOTHING, NOTHING, NOTHING];
}
function around(child: NebulaNear): GasSpectrum {
  const { synchrotronErgPerSHz, ionisingPhotonsPerS, progenitorMassMsun } = child;
  if (synchrotronErgPerSHz) return { lines: [], continuum: { key: 'pulsar wind', amount: synchrotronErgPerSHz, unit: pulsarWindOverRed } };
  return ionisingPhotonsPerS && progenitorMassMsun ? { lines: [], continuum: starlight(ionisingPhotonsPerS, starTeff(progenitorMassMsun)) } : NOTHING;
}
export function gasGroups(child: NebulaNear, heliumOverHBeta = 0): GasGroups {
  return [...lineGroups(child, heliumOverHBeta), child.hot ? hotSpectrum(child.hot) : NOTHING, around(child)];
}
