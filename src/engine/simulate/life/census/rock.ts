import { sat } from '../../../../makers/land/terrain/noise';
import type { CensusAt, CrowdForm } from './form';

export interface RockBody { readonly surfaceK: number; readonly heatWm2: number; readonly radiusM: number; readonly icy: boolean }

// source: conductivity of crustal rock and of water ice near the melting point, W/m/K (Beardsmore & Cull 2001; Hobbs 1974)
const CONDUCT = { rock: 2.5, ice: 2.3 };
// source: Takai and others 2008, life has been grown to 395 K; water freezes at 273 K
const HOTTEST_K = 395, FREEZING_K = 273;
// source: PRIOR, some 2 m of cover stops most of the particles that break molecules (Dartnell and others 2007)
const SHIELD_M = 2;
// source: Magnabosco and others 2018, some 5e29 cells in the Earth's continental deep over 1.5e14 m2, some 3 km of habitable rock
const CELLS_M3 = 5e29 / 1.5e14 / 3000;
const EARTH_HEAT = 0.087;

export function rockCensus(body: RockBody, imagined: boolean): CensusAt {
  if (!imagined) return { entries: [], why: 'Life without air is imagined, and imagined life is off' };
  const k = body.icy ? CONDUCT.ice : CONDUCT.rock, perK = body.heatWm2 > 0 ? k / body.heatWm2 : Infinity;
  const top = Math.max(SHIELD_M, (FREEZING_K - body.surfaceK) * perK), bottom = Math.min(0.1 * body.radiusM, (HOTTEST_K - body.surfaceK) * perK);
  if (!(bottom > top)) return { entries: [], why: `No depth holds liquid water: ${body.surfaceK.toFixed(0)} K at the top, ${(1000 * body.heatWm2).toFixed(1)} mW/m2 from within` };
  const perM2 = CELLS_M3 * (bottom - top) * sat(body.heatWm2 / EARTH_HEAT);
  const form: CrowdForm = { id: 'rock:cells', name: 'rock-dwelling cells', group: 'rock-life', medium: 'rock', motion: 'creeps', habit: 'evergreen', heightM: 1e-6, widthM: 1e-6, company: 1e4, patchM: 5000, lifeYr: 1000, fallenYr: 0 };
  return { entries: [{ form, perM2, cover: 0, leaf: { leaf: 1, turned: 0, growth: 1 }, why: `water stays liquid from ${top.toFixed(0)} to ${bottom.toFixed(0)} m down` }], why: 'life in the ground' };
}
