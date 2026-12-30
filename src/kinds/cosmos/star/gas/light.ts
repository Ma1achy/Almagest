import { gravityM3KgS2 } from '../../../../core/physics/constants';
import { unhandled } from '../../../../core/result';
import type { Lines } from '../../../../core/physics/light/emission/lines';
import type { Gassy } from '../../../../universe/systems/air/gassy';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { leaves } from '../flares';
import { radiance } from '../../../../core/physics/light/planck';
import { limbDarkening, type Sphere } from '../../../../engine/simulate/worlds/scene';
import type { GasStarLook } from '../../../../universe/systems/stars/gas-star-look';
export { gasReach } from './reach';

// source: cloud/stars-look-3
const G = gravityM3KgS2;
export const WOLF: Lines = [[.4650, 1], [.4686, .6], [.5696, .55], [.5808, .55]];
export const RUBBLE_GAS = 4.9e-4;
// source: Burrows, Marley & Sharp (2000) brown dwarf Na I D (589 nm) & K I (768 nm) pressure-broadened alkali wings; cloud/stars-look-3 carbon star molecular opacity
export function hueOf(g: Gassy, kelvin: number, bands: Bands): Vector3 {
  if (g.kind !== 'dust' && g.kind !== 'brown') return [1, 1, 1];
  const keep = (um: number) => g.kind === 'dust'
    ? leaves(kelvin, um) / radiance(kelvin, um) * Math.exp(-6 * Math.max(.62 - um, 0))
    : um > 1.2 ? 1 : Math.exp(-3.0 / (1 + (Math.log(um / .589) / .10) ** 2) - 3.8 / (1 + (Math.log(um / .768) / .15) ** 2));
  return [0, 1, 2].map(c => { let a = 0, b = 0; for (const [um, w] of bands.channels[c]!) { const l = w * radiance(kelvin, um, bands.z); a += l * keep(um / (1 + bands.z)); b += l; } return Math.max(a / (b || 1e-30), 0); }) as Vector3;
}
function bandMean(bands: Bands, atRestUm: (restUm: number, obsUm: number) => number): Vector3 {
  const z1 = 1 + bands.z;
  return [0, 1, 2].map(c => {
    let a = 0, b = 0;
    for (const [um, w] of bands.channels[c]!) { a += w * atRestUm(um / z1, um); b += w; }
    return a / (b || 1e-30);
  }) as Vector3;
}
// source: Draine (2003) power-law dust extinction (0.55 um / lambda)^beta integrated over passband
export function bandExtinction(bands: Bands, beta: number): Vector3 {
  return bandMean(bands, restUm => Math.min(50, Math.max(0.05, (0.55 / Math.max(restUm, 1e-4)) ** beta)));
}
// source: Draine (2003) warm silicate grain albedo slope (lambda / 0.55 um)^slope integrated over passband
export function bandDustAlbedo(bands: Bands, base: number, slope: number): Vector3 {
  return bandMean(bands, restUm => Math.min(1.5, Math.max(0.05, base * (Math.max(restUm, 1e-4) / 0.55) ** slope)));
}
// source: Mathis, Mezger & Panagia (1983) optical interstellar radiation field (~5800 K) scattered by dust
export function bandAmbientStarlight(bands: Bands, kelvin = 5800, scatterSlope = 0.4): Vector3 {
  const raw = bandMean(bands, (restUm, obsUm) => radiance(kelvin, obsUm, bands.z) * Math.min(20, Math.max(0.05, (0.55 / Math.max(restUm, 1e-4)) ** scatterSlope)));
  const top = Math.max(raw[0], raw[1], raw[2], 1e-30);
  return [raw[0] / top, raw[1] / top, raw[2] / top];
}
// source: Eddington-Barbier solar limb-darkening baseline scaled to cloud/stars-look-3 0.60 at 540 nm
export function bandLimbBase(bands: Bands): Vector3 {
  return bandMean(bands, (_restUm, obsUm) => Math.min(0.90, Math.max(0.25, 0.85 * limbDarkening(5800, obsUm, bands.z))));
}
// source: Betelgeuse cool-lane TiO blue-green optical absorption depression below 3150 K
export function bandCoolTio(bands: Bands): Vector3 {
  return bandMean(bands, restUm => Math.exp(-0.55 * Math.max(0.65 - restUm, 0)));
}
export function unitS(s: Sphere, g: GasStarLook): number { const turn = Math.sqrt(s.radiusM ** 3 / (G * g.mass)); const kind = g.gas.kind; switch (kind) { case 'wind': case 'wolf-rayet': return s.radiusM / 2e6; case 'fast': return turn; case 'rubble': return turn * 17 ** 1.5; case 'dust': return s.radiusM / 1.5e4; case 'brown': return Math.max(g.day, 3600); case 'nebula': return Infinity; default: return unhandled(kind); } }
