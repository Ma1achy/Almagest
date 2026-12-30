import { pow } from '../../../core/math/det';
import { solarLuminosityW } from '../../../core/physics/constants';
import { tidalFluxWm2 } from '../../../core/physics/orbits/tides';
import { ingredients, retain } from '../discs/ingredients';
import { balance, solid } from '../bodies';
import { Chance } from '../chance';
import type { BirthDisc } from '../orbits/birth-disc';
import { AU, EARTH_KG, EARTH_M, STEFAN, SUN_KG, type Body, type Make, type Spec } from '../record';
import { ground, surfaceAt } from './planet';
import { bodyAlbedo } from './albedo';
import { setLayers } from './layers';

export function moonMaterial(disc: BirthDisc, world: number, massEarth: number, ageGyr: number, wet: number,
  orbitAu: number, icy: boolean, fluxEarth: number, warmthK: number) {
  const chance = new Chance(world >>> 0, 0x6d6f6f6e);
  const formedAu = icy ? Math.max(orbitAu, disc.waterLineAu) : orbitAu;
  const sample = ingredients(chance, icy ? 'icy' : 'rocky', 0, formedAu, disc, wet, massEarth);
  return retain({ ...sample, initialGas: 0 }, massEarth, fluxEarth, warmthK, ageGyr);
}

export function madeMoon(
  base: Omit<Body, 'make' | 'radius' | 'warmth' | 'air'> & { readonly orbit: NonNullable<Body['orbit']> },
  parent: Body & { orbit: NonNullable<Body['orbit']> },
  disc: BirthDisc, spec: Spec, world: number, starKg: number, starWatts: number, icy: boolean, airDraw: number,
): Body {
  const orbitAu = parent.orbit.a / AU;
  const brightSuns = starWatts / solarLuminosityW;
  const fluxEarth = brightSuns / (orbitAu * orbitAu);
  const sunK = balance(brightSuns, orbitAu, 0, parent.orbit.e);
  const massEarth = base.mass / EARTH_KG;
  const retained = moonMaterial(disc, world, massEarth, spec.age, spec.wet ?? 1, orbitAu, icy, fluxEarth, sunK);
  const { iron, water } = retained;
  const size = solid(massEarth, iron, water);
  const radius = Number((size * EARTH_M).toPrecision(6));
  const tide = tidalFluxWm2({ massKg: base.mass, radiusM: radius, ironShare: iron, waterShare: water, surfaceWarmthK: sunK },
    { hostMassKg: parent.mass, semiMajorAxisM: base.orbit.a, eccentricity: base.orbit.e });
  const warmed = (kelvin: number) => pow(kelvin * kelvin * kelvin * kelvin + tide / STEFAN, .25);
  const bareK = warmed(sunK);
  const surface = ground(airDraw, massEarth, size, water, fluxEarth, bareK, starKg / SUN_KG, icy);
  const warmthAt = (make: Make, pressurePa: number) => Number(warmed(sunK * pow(1 - bodyAlbedo(make, pressurePa), .25)).toPrecision(4));
  const body = { ...base, ...surface, air: Number(surface.air.toPrecision(3)), radius, tide, warmth: warmthAt(surface.make, surface.air) };
  return setLayers(body, retained, spec.age, { world, light: fluxEarth },
    air => surfaceAt(air, water, bareK, icy), warmthAt);
}
