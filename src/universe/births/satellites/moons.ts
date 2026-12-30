import { solarLuminosityW } from '../../../core/physics/constants';
import type { Moment } from '../../time/clock';
import * as det from '../../../core/math/det';
import { dot, sub, unit } from '../../../core/math/vec';
import { enrich } from '../../elements';
import { solar } from '../../time/solar';
import { birthDisc } from '../../systems/orbits/birth-disc';
import { clamp } from '../../systems/chance';
import { differentiate } from '../../systems/air/layers';
import { moonMaterial } from '../../systems/air/moon';
import { equator, phaseOf, places } from '../../systems/orbits/orbit';
import { stellarLightAt } from '../../systems/orbits/stellar-light';
import { irradianceWm2 } from '../../../core/physics/light/stellar';
import { bodyAlbedo } from '../../systems/air/albedo';
import { AU, EARTH_KG, STEFAN, SUN_KG, massOf, worldSeed, type StarSystem, type Vector3 } from '../../systems/record';
import type { StellarLight } from '../../systems/orbits/stellar-light';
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
    const aAu = hostPlanet.orbit.a / AU;
    const planetM = where.get(hostPlanet.id)!, moonM = where.get(moon.id)!;
    const light = stellarLightAt(system, where, planetM);
    const stellarFluxWm2 = light.reduce((sum, star) => sum + star.fluxWm2, 0);
    const stellarFluxEarth = stellarFluxWm2 / irradianceWm2(SUN_W, AU);

    let mix = moon.mix;
    /*legacy: Saved moons made before the shared material chain have only bulk properties. */
    if (!mix) {
      const disc = system.discs?.[hostStarId] ?? birthDisc(Math.min(hostStarKg / SUN_KG, 8), system.spec.age, elements);
      const world = worldSeed(system, moon);
      const retained = moonMaterial(disc, world, moon.mass / EARTH_KG, system.spec.age, system.spec.wet ?? 1,
        aAu, moon.make === 'ice', stellarFluxEarth, moon.warmth);
      mix = differentiate(moon, retained, system.spec.age, { world, light: stellarFluxEarth });
    }

    // source: Heller & Barnes 2013, Astrobiology 13, 18, reflected sunlight + thermal IR from host giant on moon at orbital distance a_m
    const hostAlbedo = bodyAlbedo(hostPlanet.make, hostPlanet.air);
    const reflectedFromHostWm2 = stellarFluxWm2 * hostAlbedo * 0.5 * det.whole(hostPlanet.radius / moon.orbit.a, 2);
    const thermalFromHostWm2 = STEFAN * det.whole(Math.max(hostPlanet.warmth, 45), 4) * det.whole(hostPlanet.radius / moon.orbit.a, 2);
    const hostReflectedAndThermalWm2 = reflectedFromHostWm2 + thermalFromHostWm2;
    const tidalHeatWm2 = moon.tide ?? 0;

    // source: daily eclipse when moon passes behind host planet relative to brightest sun
    const primarySun = light.reduce<StellarLight | undefined>((bright, star) => star.fluxWm2 > (bright?.fluxWm2 ?? 0) ? star : bright, undefined);
    const shadow: Vector3 = primarySun ? unit(primarySun.fromStarM, primarySun.distanceM) : [0, 0, 0];
    const relativeM = sub(moonM, planetM);
    const alongShadow = dot(relativeM, shadow);
    const perpShadowSq = dot(relativeM, relativeM) - alongShadow * alongShadow;
    const eclipsedNow = alongShadow > 0 && perpShadowSq < hostPlanet.radius * hostPlanet.radius;

    const maxEclipseShare = primarySun ? hostPlanet.radius / (Math.PI * moon.orbit.a) : 0;
    const effectiveTilt = hostPlanet.tilt + moon.orbit.inc;
    const dailyEclipseShare = effectiveTilt < det.asin(clamp(hostPlanet.radius / moon.orbit.a, 0, 1))
      ? maxEclipseShare
      : maxEclipseShare * clamp(det.asin(clamp(hostPlanet.radius / moon.orbit.a, 0, 1)) / Math.max(effectiveTilt, 1e-4), 0, 1);

    // source: seasonal cycle follows host planet's heliocentric year and combined obliquity (host tilt + moon inclination)
    const seasonPhase = phaseOf(system, hostPlanet.id, hostPlanet.orbit, moment);
    const pole = equator(system, moon)[2];
    const sinDeclination = clamp(-dot(shadow, pole), -1, 1);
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
      : (moon.make === 'ice' || mix.water > 0.05) && extraFluxWarmthK < 273
        ? (2.6 * (273 - Math.max(extraFluxWarmthK, 35))) / Math.max(internalAndTidalWm2, 1e-5)
        : Infinity;
    const subsurfaceOcean = !surfaceSea && iceShellThicknessM < 1.2e5 && (moon.make === 'ice' || mix.water > 0.05);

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
