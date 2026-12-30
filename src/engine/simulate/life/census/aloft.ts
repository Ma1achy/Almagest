import { niches } from '../../../../makers/life/fauna/aloft/place';
import { eta, fall, heat, type Air } from '../../../../makers/life/fauna/aloft/air';
import { molar, type Planet } from '../../../../makers/land/planet-sites/living/record';
import { stefanWm2K4 } from '../../../../core/physics/constants';
import type { CensusAt, CensusEntry, CrowdForm, Motion } from './form';

// source: PRIOR, the airs of makers/life/fauna/aloft/air.ts: what follows the mass of the gas, the rest from the body
export function airOf(planet: Planet, name: string): Air {
  const mu = 1000 * molar(planet.gases), hydrogen = mu < 4, flux = 4 * stefanWm2K4 * planet.warmth ** 4;
  return {
    name, g: planet.gravity, mu, cp: hydrogen ? 3.4 : mu > 35 ? 4.5 : 3.5, eta: hydrogen ? 8.9e-6 : mu > 35 ? 1.5e-5 : 1.8e-5, k: hydrogen ? 0.17 : mu > 35 ? 0.017 : 0.026,
    p0: planet.giant ? 1 : Math.max(0.01, planet.pressure / 1e5), T0: planet.warmth, nabla: hydrogen ? 0.3 : 0.2, at: [], flux, star: planet.sky ? 5772 : 0,
    depth: planet.giant ? 16 : 3, more: planet.giant ? 24 : 2, mix: planet.giant ? 1000 : 30, rise: planet.giant ? 100 : 8, shear: 1e-3, convect: Math.max(0.05, 0.6 * flux), bolts: planet.giant ? 3e-4 : 1e-5,
    drop: planet.warmth < 130 && !planet.giant ? 'methane' : 'water', rhoDrop: 1000, wet: planet.giant ? 0.9 : Math.min(0.98, planet.water + 0.4),
  };
}

const MOTION: Readonly<Record<string, Motion>> = { haze: 'drifts', 'great float': 'drifts', 'gas float': 'drifts', swimmer: 'swims', flier: 'flies', guest: 'creeps' };
// source: ESTIMATE, one mote of the living haze weighs as a droplet of 5 um
const MOTE_G = 5e-10;

export function aloftCensus(air: Air, imagined: boolean): CensusAt {
  if (!imagined) return { entries: [], why: 'Life in the air is imagined, and imagined life is off' };
  const found = niches(air, { imaginedLife: true });
  const entries = found.map((n): CensusEntry => {
    const [small, big] = n.size, sizeM = Math.sqrt(small * big), perM2 = Number.isFinite(n.count) ? n.count / 1e9 : n.mass / MOTE_G;
    const form: CrowdForm = {
      id: `aloft:${n.way}`, name: n.way, group: 'cloud-life', medium: 'air', motion: MOTION[n.way] ?? 'drifts', habit: 'evergreen', heightM: sizeM, widthM: sizeM, company: n.way === 'haze' ? 1 : 5 + Math.round(20 * Math.min(1, 1 / sizeM)),
      patchM: Math.max(2000, 100 * sizeM), lifeYr: Math.max(0.05, Math.min(100, sizeM / 5)), fallenYr: 0,
    };
    const sinks = fall(air, n.p, small / 2, air.rhoDrop);
    return { form, perM2, cover: 0, leaf: { leaf: 1, turned: 0, growth: 1 }, why: `at ${n.p.toFixed(2)} bar, ${heat(air, n.p).toFixed(0)} K, eats ${n.eats}; the air holds ${(eta(air, heat(air, n.p)) * 1e6).toFixed(1)} uPa s and the smallest sink ${sinks.toExponential(1)} m/s` };
  }).filter(e => e.perM2 > 0).sort((a, b) => a.form.id < b.form.id ? -1 : 1);
  return { entries, why: entries.length ? 'life adrift in the air' : 'nothing lives in this air: no wet mild level with food' };
}
