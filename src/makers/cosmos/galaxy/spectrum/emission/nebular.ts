import { once } from '../../../../../core/memory/once';
import * as det from '../../../../../core/math/det';
import { lightSpeedUmS } from '../../../../../core/physics/constants';
import { raw } from './stellar-spectra';
import { caseBPerPhoton, lineRestUm } from '../../../../../core/physics/light/gas/recombination';
import {
  NEBULAR_LINES,
  continuumOverHa,
  nebularLines,
  nebularRestUm,
  nebularTemperature,
  gridLogU,
  stromgrenLogU,
} from '../../physics/gas/light/nebula';
import { params as gasParams } from '../../physics/data/params';

// source: Byler+17; Case B hydrogen
export const NEB_LOG_U = gridLogU(stromgrenLogU(1e50, 10));
export const NEBULA_LOG_AGE = 6.3;
export const NEB_MAX_LOG_AGE = det.log10(2e7);
export const HA_E = (() => {
  const grid = raw.scrubber.wavelength_um;
  const i = grid.findIndex(x => x >= .65);
  const width = .5 * det.log(grid[i + 1]! / grid[i - 1]!);
  return raw.scrubber.star_neb_delta.map(row => row.map(v => width * Math.max(0, v[i]! - .5 * (v[i - 1]! + v[i + 1]!))));
})();
const RAW_GRID = raw.scrubber.wavelength_um;
const TABLE_FROM_UM = 2.25, TABLE_TO_UM = 220, BRA_UM = [3.75, 4.35] as const;
const fromTable = (um: number) => um > TABLE_FROM_UM && um < TABLE_TO_UM && !(um > BRA_UM[0] && um < BRA_UM[1]);
export const nebularContinuum = once(() => raw.grids.log10_z_solar.map((logZ, iz) => raw.grids.log10_age_yr.map((age, ia) => {
  const ha = (HA_E[iz]?.[ia] ?? 0) * lightSpeedUmS / lineRestUm('Ha');
  const table = raw.scrubber.star_neb_delta[iz]![ia]!;
  return continuumOverHa(gasParams.solarOH + logZ, det.pow10(age)).map((v, i) => fromTable(RAW_GRID[i]!) ? table[i]! : v * ha);
})));
const HE_I_UM = 1.0833;
const heliumShares = once(() => {
  const lo = RAW_GRID.findIndex(x => x > 1.0), hi = RAW_GRID.findIndex(x => x > 1.17);
  const paG = caseBPerPhoton('Pag') / caseBPerPhoton('Ha') * lineRestUm('Pag') / lineRestUm('Ha');
  return raw.scrubber.star_neb_delta.map((row, iz) => row.map((v, ia) => {
    const ha = HA_E[iz]![ia]!;
    if (!(ha > 0)) return 0;
    let e = 0;
    for (let i = lo + 1; i < hi; i++) {
      const base = v[lo]! + (v[hi]! - v[lo]!) * (i - lo) / (hi - lo);
      e += .5 * det.log(RAW_GRID[i + 1]! / RAW_GRID[i - 1]!) * (v[i]! - base);
    }
    return Math.max(0, e / ha - paG);
  }));
});
const MORE_LINES = ['Pag', 'Bra'] as const;
export const LINE_UMS: readonly number[] = [...NEBULAR_LINES.map(nebularRestUm), ...MORE_LINES.map(name => lineRestUm(name)), HE_I_UM];
export const lineShares = once(() => raw.grids.log10_z_solar.map((logZ, iz) => raw.grids.log10_age_yr.map((age, ia) => {
  const oh = gasParams.solarOH + logZ;
  const l = nebularLines({ q: 1, log10U: NEB_LOG_U, oh, ageYr: det.pow10(age), neCm3: 10 });
  const lines = NEBULAR_LINES.map(name => [nebularRestUm(name), l[name] * nebularRestUm(name) / (l.Ha * nebularRestUm('Ha'))] as const);
  const te = nebularTemperature(oh);
  const more = MORE_LINES.map(name =>
    [lineRestUm(name), caseBPerPhoton(name, te, 10) * lineRestUm(name) / (caseBPerPhoton('Ha', te, 10) * lineRestUm('Ha'))] as const);
  return [...lines, ...more, [HE_I_UM, heliumShares()[iz]![ia]!] as const];
})));

const HIGH_ION = /^(OIII|NeIII|HeI)/, LOW_ION = /^(OII|NII)\d/, RIM_ION = /^(OI|SII)\d/;
export type NebularGroup = 'high' | 'low' | 'rim' | 'none' | null;
export const inGroup = [...NEBULAR_LINES.map(n => HIGH_ION.test(n) ? 'high' : LOW_ION.test(n) ? 'low' : RIM_ION.test(n) ? 'rim' : 'mid'), 'mid', 'mid', 'high'];
export function nebulaGroupRatio(): Record<'high' | 'nitrogen' | 'sulphur', number> {
  const iz = raw.grids.log10_z_solar.reduce((b, z, i, a) => Math.abs(z) < Math.abs(a[b]!) ? i : b, 0);
  const ia = raw.grids.log10_age_yr.reduce((b, t, i, a) => Math.abs(t - NEBULA_LOG_AGE) < Math.abs(a[b]! - NEBULA_LOG_AGE) ? i : b, 0);
  const sum = (g: NebularGroup) => lineShares()[iz]![ia]!.reduce((s, [um, share], i) => s + (inGroup[i] === g && (g !== 'low' || um > 0.5) ? share : 0), 0);
  return { high: sum('high'), nitrogen: sum('low'), sulphur: sum('rim') };
}
