import { gravityM3KgS2 } from '../../../../core/physics/constants';
import { unhandled } from '../../../../core/result';
import type { Lines } from '../../../../core/physics/light/emission/lines';
import type { Gassy } from '../../../../universe/systems/air/gassy';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { leaves } from '../flares';
import { radiance } from '../../../../core/physics/light/planck';
import type { Sphere } from '../../../../engine/simulate/worlds/scene';
import type { GasStarLook } from '../../../../universe/systems/stars/gas-star-look';
import { METRES_PER_PC as PC } from '../../../../makers/built/settlements/units';

// source: cloud/stars-look-3
const G = gravityM3KgS2;
export const WOLF: Lines = [[.4650, 1], [.4686, .6], [.5696, .55], [.5808, .55]];
export const RUBBLE_GAS = 4.9e-4;
// source: Share of a black body's light that the molecules and metals of a cool star leave in a band, by the study's pictures: a carbon star's (1, .62, .36), a brown dwarf's dull magenta, from the broad line of sodium.
export function hueOf(g: Gassy, kelvin: number, bands: Bands): Vector3 {
  if (g.kind !== 'dust' && g.kind !== 'brown') return [1, 1, 1]; const keep = (um: number) => g.kind === 'dust' ? leaves(kelvin, um) / radiance(kelvin, um) * Math.exp(-6 * Math.max(.62 - um, 0)) : um > 1.2 ? 1 : Math.exp(-4.5 / (1 + (Math.log(um / .589) / .13) ** 2));
  return [0, 1, 2].map(c => { let a = 0, b = 0; for (const [um, w] of bands.channels[c]!) { const l = w * radiance(kelvin, um, bands.z); a += l * keep(um / (1 + bands.z)); b += l; } return Math.max(a / (b || 1e-30), 0); }) as Vector3;
}
export function unitS(s: Sphere, g: GasStarLook): number { const turn = Math.sqrt(s.radiusM ** 3 / (G * g.mass)); const kind = g.gas.kind; switch (kind) { case 'wind': case 'wolf-rayet': return s.radiusM / 2e6; case 'fast': return turn; case 'rubble': return turn * 17 ** 1.5; case 'dust': return s.radiusM / 1.5e4; case 'brown': return Math.max(g.day, 3600); case 'nebula': return Infinity; default: return unhandled(kind); } }
export const gasReach = (s: Sphere, g: Gassy) => g.kind === 'wind' ? 16 : g.kind === 'wolf-rayet' ? 24 : g.kind === 'fast' ? 9 : g.kind === 'dust' ? 12.7 * g.gap : g.kind === 'rubble' ? 1.06 * g.outer : g.kind === 'nebula' ? 1.25 * g.parsecs * PC / s.radiusM : 1;
