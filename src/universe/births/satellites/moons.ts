import { solarLuminosityW } from '../../../core/physics/constants';
import { childOf } from '../../../core/random/chain';
import type { Moment } from '../../time/clock';
import * as det from '../../../core/math/det';
import { enrich } from '../../elements';
import { solar } from '../../time/solar';
import { birthDisc } from '../../systems/orbits/birth-disc';
import { Chance, clamp } from '../../systems/chance';
import { ingredients, retain } from '../../systems/discs/ingredients';
import { differentiate } from '../../systems/air/layers';
import { equator, phaseOf, places } from '../../systems/orbits/orbit';
import { BACK } from '../../systems/air/planet';
import { AU, EARTH_KG, STEFAN, SUN_KG, luminosity, massOf, starsUnder, worldSeed, type StarSystem } from '../../systems/record';
import type { LivingMoonRecord } from '../types';

const SUN_W = solarLuminosityW;

export function livingMoonsAt(system: StarSystem, moment: Moment): readonly LivingMoonRecord[] {
  const where = places(system, moment);
  const elements = system.spec.elements ?? enrich(solar, system.spec.metals);
  const out: LivingMoonRecord[] = [];

  for (const moon of system.bodies) {
    if (moon.kind !== 'moon' || moon.twin || !moon.about || !moon.orbit || moon.mass < 5e18) continue;
    const hostPlanet = system.bodies.find(b => b.id === moon.about);
    if (!hostPlanet || !hostPlanet.orbit || !hostPlanet.about) continue;

    const hostStarId = hostPlanet.about;
    const hostStarKg = massOf(system, hostStarId) || SUN_KG;
    const suns = starsUnder(system, hostStarId);
    const watts = suns.reduce((s, st) => s + luminosity(st), 0);
    const aAu = hostPlanet.orbit.a / AU;
    const stellarFluxEarth = (watts / SUN_W) / Math.max(aAu * aAu, 1e-8);
    const stellarFluxWm2 = watts / (4 * Math.PI * Math.max(det.whole(hostPlanet.orbit.a, 2), 1));

    const disc = system.discs?.[hostStarId] ?? birthDisc(Math.min(hostStarKg / SUN_KG, 8), system.spec.age, elements);
    const mSeed = worldSeed(system, moon);
    const chance = new Chance(mSeed >>> 0, 0x6d6f6f6e);
    const sort = moon.make === 'ice' ? 'icy' : 'rocky';
    const formedAu = moon.make === 'ice' ? Math.max(aAu, disc.waterLineAu * 1.05) : aAu;
    const sample = ingredients(chance, sort, 0, formedAu, disc, system.spec.wet ?? 1, moon.mass / EARTH_KG);
    const retained = retain(sample, moon.mass / EARTH_KG, stellarFluxEarth, moon.warmth, system.spec.age);
    const mix = moon.mix ?? differentiate(
      { ...moon, air: moon.air },
      retained,
      system.spec.age,
      { world: childOf(mSeed, 'world'), light: stellarFluxEarth },
    );

    // source: Heller & Barnes 2013, Astrobiology 13, 18, reflected sunlight + thermal IR from host giant on moon at orbital distance a_m
    const hostAlbedo = BACK[hostPlanet.make] ?? 0.34;
    const reflectedFromHostWm2 = stellarFluxWm2 * hostAlbedo * 0.5 * det.whole(hostPlanet.radius / moon.orbit.a, 2);
    const thermalFromHostWm2 = STEFAN * det.whole(Math.max(hostPlanet.warmth, 45), 4) * det.whole(hostPlanet.radius / moon.orbit.a, 2);
    const hostReflectedAndThermalWm2 = reflectedFromHostWm2 + thermalFromHostWm2;
    const tidalHeatWm2 = moon.tide ?? 0;

    // source: daily eclipse when moon passes behind host planet relative to brightest sun
    const primarySun = suns[0] ?? system.bodies.find(b => b.kind === 'star');
    const sunPos = (primarySun && where.get(primarySun.id)) ?? [0, 0, 0];
    const pPos = where.get(hostPlanet.id) ?? [hostPlanet.orbit.a, 0, 0];
    const mPos = where.get(moon.id) ?? [pPos[0] + moon.orbit.a, pPos[1], pPos[2]];
    const sx = pPos[0] - sunPos[0], sy = pPos[1] - sunPos[1], sz = pPos[2] - sunPos[2];
    const sDist = Math.max(det.hypot(sx, sy, sz), 1);
    const ux = sx / sDist, uy = sy / sDist, uz = sz / sDist;
    const rx = mPos[0] - pPos[0], ry = mPos[1] - pPos[1], rz = mPos[2] - pPos[2];
    const alongShadow = rx * ux + ry * uy + rz * uz;
    const perpShadowSq = (rx * rx + ry * ry + rz * rz) - alongShadow * alongShadow;
    const eclipsedNow = alongShadow > 0 && perpShadowSq < hostPlanet.radius * hostPlanet.radius;

    const maxEclipseShare = hostPlanet.radius / (Math.PI * moon.orbit.a);
    const effectiveTilt = hostPlanet.tilt + moon.orbit.inc;
    const dailyEclipseShare = effectiveTilt < det.asin(clamp(hostPlanet.radius / moon.orbit.a, 0, 1))
      ? maxEclipseShare
      : maxEclipseShare * clamp(det.asin(clamp(hostPlanet.radius / moon.orbit.a, 0, 1)) / Math.max(effectiveTilt, 1e-4), 0, 1);

    // source: seasonal cycle follows host planet's heliocentric year and combined obliquity (host tilt + moon inclination)
    const seasonPhase = phaseOf(system, hostPlanet.id, hostPlanet.orbit, moment);
    const pole = equator(system, moon)[2];
    const sinDeclination = clamp(-(ux * pole[0] + uy * pole[1] + uz * pole[2]), -1, 1);
    const airBuffer = clamp(Math.sqrt(moon.air / 101325), 0.25, 4);
    const seasonalSwingK = (34 * det.sin(Math.min(effectiveTilt, Math.PI / 2))) / airBuffer;
    const extraFluxWarmthK = det.pow(
      det.whole(moon.warmth, 4) + hostReflectedAndThermalWm2 / (4 * STEFAN),
      0.25,
    );
    const currentSeasonWarmthK = extraFluxWarmthK + 0.5 * seasonalSwingK * sinDeclination;

    const pressurePa = moon.air;
    const surfaceSea = moon.make === 'sea';
    // source: Fourier conductive ice shell balance d_ice = k_ice * (273 - T_surf) / F_internal, k_ice ≈ 2.6 W/(m K) for cold water ice
    const internalAndTidalWm2 = tidalHeatWm2 + 0.015 * det.pow(moon.mass / EARTH_KG, 0.45);
    const iceShellThicknessM = surfaceSea
      ? 0
      : (moon.make === 'ice' || retained.water > 0.05) && extraFluxWarmthK < 273
        ? (2.6 * (273 - Math.max(extraFluxWarmthK, 35))) / Math.max(internalAndTidalWm2, 1e-5)
        : Infinity;
    const subsurfaceOcean = !surfaceSea && iceShellThicknessM < 1.2e5 && (moon.make === 'ice' || retained.water > 0.05);

    const habitableSurface = surfaceSea && pressurePa >= 1.5e4 && pressurePa <= 8e5 && extraFluxWarmthK >= 258 && extraFluxWarmthK <= 335 && tidalHeatWm2 < 120;
    const habitableOcean = habitableSurface || (subsurfaceOcean && tidalHeatWm2 >= 0.02);

    out.push({
      moonId: moon.id,
      hostPlanetId: hostPlanet.id,
      make: moon.make,
      airPressurePa: pressurePa,
      surfaceWarmthK: extraFluxWarmthK,
      tidalHeatWm2,
      hostReflectedAndThermalWm2,
      seasonalSwingK,
      seasonPhase,
      currentSeasonWarmthK,
      eclipsedNow,
      dailyEclipseShare,
      surfaceSea,
      subsurfaceOcean,
      iceShellThicknessM: Number.isFinite(iceShellThicknessM) ? iceShellThicknessM : 0,
      habitableSurface,
      habitableOcean,
      mix,
    });
  }
  return out;
}
