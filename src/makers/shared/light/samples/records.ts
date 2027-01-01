import { parsecM, jupiterMeanRadiusM } from '../../../../core/physics/constants';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { Moment } from '../../../../universe/time/clock';
import { specIn, withLife, type Common } from '../../../../universe/common';
import { SystemBirth } from '../../../../universe/systems/discs/ingredients';
import { formSystem } from '../../../../universe/systems/make';
import { places } from '../../../../universe/systems/orbits/orbit';
import { AU, EARTH_KG, EARTH_M, SUN_K, SUN_KG, SUN_M, bodyOf, stars } from '../../../../universe/systems/record';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import type { PhysicalLightRecord } from '../records';
import {
  JUPITER_KG,
  fireEmitter,
  groundEmitter,
  livingBodyEmitter,
  seaEmitter,
  shipEmitter,
  swarmEmitter,
  townEmitter,
  worldEmitter,
} from '../adapters/emit';
import { sampleGalaxy } from './galaxy';

function resolveGeneratedSystem(systemSeed: number, how: Common) {
  const birth = new SystemBirth();
  const raw = formSystem(specIn({ seed: systemSeed, mass: 1.0, age: 4.6, metals: 0 }, how), birth);
  return withLife(raw, how);
}

function generatedWorld(address: string, rest: string, moment: Moment, how: Common): Result<PhysicalLightRecord, LightFault> {
  const [sysText = '', bodyId = ''] = rest.split(':'), sysSeed = Number(sysText);
  if (!Number.isInteger(sysSeed)) return failed({ kind: 'invalid-address', address, why: 'a generated world is sample:world:SEED:BODY' });
  const sys = resolveGeneratedSystem(sysSeed, how), body = bodyOf(sys, bodyId), primary = stars(sys)[0];
  if (!body || !primary || body.make === 'star' || body.make === 'hole') return failed({ kind: 'unknown-target', address, missing: `world '${bodyId}' with a star` });
  const pos = places(sys, moment), at = pos.get(body.id), sun = pos.get(primary.id);
  if (!at || !sun) return failed({ kind: 'unknown-target', address, missing: 'place of the world at that moment' });
  return succeeded(worldEmitter({
    address,
    seed: body.seed ?? sysSeed,
    worldMake: body.make,
    massKg: body.mass,
    radiusM: body.radius,
    warmthK: Math.max(15, body.warmth),
    pressurePa: body.air,
    rotationDayS: Math.max(600, Math.abs(body.day)),
    ageGyr: sys.spec.age,
    starTemperatureK: primary.temperature,
    starRadiusM: primary.radius,
    starDistanceM: Math.max(primary.radius * 2, Math.hypot(at[0] - sun[0], at[1] - sun[1], at[2] - sun[2])),
    starAgeGyr: sys.spec.age,
    tidalHeatWm2: body.tide,
  }));
}

export function resolveSample(trimmed: string, moment: Moment, seed: number, how: Common): Result<PhysicalLightRecord, LightFault> {
  const [, prefix = '', ...more] = trimmed.split(':'), rest = more.join(':');
  const unknownSample = (): Result<PhysicalLightRecord, LightFault> => failed({ kind: 'invalid-address', address: trimmed, why: `no sample '${prefix}:${rest}'` });

  switch (prefix) {
    case 'galaxy':
      return sampleGalaxy(trimmed, rest, seed);
    case 'web': {
      if (rest === 'cluster') return succeeded({ kind: 'the-web', address: trimmed, target: 'cluster', haloMassMsun: 5e14, stellarMassMsun: 3e12, sfrMsunYr: 15 });
      if (rest === 'filament') return succeeded({ kind: 'the-web', address: trimmed, target: 'filament', haloMassMsun: 3e13, stellarMassMsun: 4e11, sfrMsunYr: 4 });
      if (rest === 'void') return succeeded({ kind: 'the-web', address: trimmed, target: 'void', volumeMpc3: 1000, overdensity: 0.12 });
      return unknownSample();
    }
    case 'star': {
      const sysSeed = rest === '' ? seed : Number(rest);
      if (!Number.isInteger(sysSeed)) return unknownSample();
      const sys = resolveGeneratedSystem(sysSeed, how);
      const primary = stars(sys)[0];
      if (!primary) return failed({ kind: 'unknown-target', address: trimmed, missing: 'star in that system' });
      return succeeded({
        kind: 'stars-and-corona',
        address: trimmed,
        seed: sysSeed,
        massKg: primary.mass,
        radiusM: primary.radius,
        temperatureK: primary.temperature,
        rotationDayS: Math.max(3600, primary.day),
        ageGyr: sys.spec.age,
        metalsDex: sys.spec.metals,
      });
    }
    case 'dead-star': {
      if (rest !== 'pulsar' && rest !== 'white-dwarf') return unknownSample();
      const isWd = rest === 'white-dwarf';
      return succeeded({
        kind: 'dead-stars',
        address: trimmed,
        seed: seed + 19,
        remnantKind: isWd ? 'white dwarf' : 'neutron star',
        massKg: isWd ? 0.65 * SUN_KG : 1.4 * SUN_KG,
        radiusM: isWd ? 7.2e6 : 12000,
        temperatureK: isWd ? 18000 : 8.5e5,
        rotationDayS: isWd ? 1200 : 0.033,
        ageGyr: isWd ? 0.3 : 1e-6,
        magneticFieldG: isWd ? 1e5 : 3.8e12,
      });
    }
    case 'hole': {
      if (rest !== 'quiet' && rest !== 'stellar' && rest !== 'agn') return unknownSample();
      const quiet = rest === 'quiet', agn = rest === 'agn';
      return succeeded({
        kind: 'holes-and-jets',
        address: trimmed,
        seed: seed + 23,
        massSun: agn ? 5e8 : 10,
        eddington: quiet ? 0 : agn ? 0.15 : 0.08,
        jetStrength: agn ? 1.0 : quiet ? 0 : 0.2,
      });
    }
    case 'gas': {
      if (rest !== 'cold-atomic' && rest !== 'molecular' && rest !== 'ionised' && rest !== 'shocked' && rest !== 'hot-halo') return unknownSample();
      const phase = rest;
      const tempByPhase =
        phase === 'molecular' ? 20 : phase === 'ionised' ? 8000 : phase === 'shocked' ? 1.5e6 : phase === 'hot-halo' ? 2.2e6 : 100;
      return succeeded({
        kind: 'gas-by-kind',
        address: trimmed,
        gasKind: phase,
        areaM2: (parsecM) ** 2,
        thicknessM: parsecM,
        hydrogenDensityCm3: phase === 'hot-halo' ? 1e-3 : phase === 'molecular' ? 200 : 5,
        temperatureK: tempByPhase,
      });
    }
    case 'dust':
      if (rest !== '') return unknownSample();
      return succeeded({
        kind: 'dust',
        address: trimmed,
        areaM2: (parsecM) ** 2,
        tauV: 1.0,
        heatingU: 1.0,
      });
    case 'world': {
      if (rest.includes(':')) return generatedWorld(trimmed, rest, moment, how);
      if (rest !== 'earth' && rest !== 'giant') return unknownSample();
      const isGiant = rest === 'giant';
      return succeeded(worldEmitter({
        address: trimmed,
        seed: seed + 41,
        worldMake: isGiant ? 'giant' : 'sea',
        massKg: isGiant ? JUPITER_KG : EARTH_KG,
        radiusM: isGiant ? jupiterMeanRadiusM : EARTH_M,
        warmthK: isGiant ? 124 : 288,
        pressurePa: isGiant ? 1e5 : 101325,
        rotationDayS: isGiant ? 35730 : 86400,
        ageGyr: 4.5,
        starTemperatureK: SUN_K,
        starRadiusM: SUN_M,
        starDistanceM: isGiant ? 5.2 * AU : AU,
        gases: isGiant ? { h2: 0.86, he: 0.138, ch4: 0.002 } : { o2: 0.21, co2: 0.0004 },
      }));
    }
    case 'air': {
      if (rest !== 'ground' && rest !== 'orbit') return unknownSample();
      const inSpace = rest === 'orbit';
      return succeeded({
        kind: 'air-windows',
        address: trimmed,
        areaM2: 1.0,
        surfacePressurePa: 101325,
        observerAltitudeM: inSpace ? 400000 : 0,
        gravityMS2: 9.80665,
        temperatureK: 288,
        gases: { o2: 0.21, co2: 0.0004 },
        wetSurface: true,
        daytimeIonosphere: true,
      });
    }
    case 'sea':
      if (rest !== 'water' && rest !== 'methane' && rest !== 'lava') return unknownSample();
      return succeeded(seaEmitter({
        address: trimmed,
        areaM2: 1.0,
        depthM: 200,
        temperatureK: 289,
        liquid: rest,
        incidentIrradianceWm2: 500,
        incidentStarK: SUN_K,
      }));
    case 'ground': {
      const material = (['basalt', 'sand', 'snow'] as const).find(x => x === rest);
      if (!material) return unknownSample();
      return succeeded(groundEmitter({
        address: trimmed,
        areaM2: 1.0,
        material,
        temperatureK: 290,
        incidentIrradianceWm2: 400,
        incidentStarK: SUN_K,
      }));
    }
    case 'living': {
      if (rest !== 'canopy' && rest !== 'animal') return unknownSample();
      const animal = rest === 'animal';
      return succeeded(livingBodyEmitter({
        address: trimmed,
        organism: animal ? 'warm-animal' : 'plant-canopy',
        areaM2: animal ? 1.8 : 4.0,
        massKg: animal ? 75 : undefined,
        temperatureK: animal ? 304 : 291,
        incidentIrradianceWm2: animal ? 0 : 450,
        incidentStarK: SUN_K,
      }));
    }
    case 'town': {
      const pop = Number(rest);
      if (rest === '' || !(pop >= 0 && Number.isFinite(pop))) return unknownSample();
      return succeeded(townEmitter({
        address: trimmed,
        areaM2: 3.6e7,
        population: pop,
        powerPerPersonW: 3200,
        ambientTemperatureK: 287,
        nightLightingShare: 0.018,
        radioLeakageShare: 2.5e-4,
        incidentIrradianceWm2: 220,
        incidentStarK: SUN_K,
      }));
    }
    case 'fire':
      if (rest !== 'wild' && rest !== 'lava') return unknownSample();
      return succeeded(fireEmitter({
        address: trimmed,
        fireKind: rest === 'lava' ? 'lava-fissure' : 'wildfire',
        areaM2: 100,
        flameTemperatureK: 1380,
        emberTemperatureK: 1020,
        sootOpticalDepthV: 1.4,
        smokeColumnTauV: 2.5,
      }));
    case 'ship': {
      if (rest !== 'coasting' && rest !== 'chemical' && rest !== 'fusion' && rest !== 'pion') return unknownSample();
      return succeeded(shipEmitter({
        address: trimmed,
        hullAreaM2: 450,
        hullMaterial: 'aluminium',
        hullTemperatureK: 285,
        reactorPowerW: 2.5e6,
        radiatorTemperatureK: 620,
        driveKind: rest === 'coasting' ? 'none' : rest,
        thrustPowerW: rest === 'coasting' ? 0 : 5e8,
        searchlightLumens: 12000,
        radarWatts: 1500,
      }));
    }
    case 'swarm': {
      const cov = Number(rest);
      if (rest === '' || !(cov >= 0 && cov <= 1)) return unknownSample();
      return succeeded(swarmEmitter({
        address: trimmed,
        coverageFraction: cov,
        orbitRadiusM: AU,
        starTemperatureK: SUN_K,
        starRadiusM: SUN_M,
      }));
    }
    default:
      return unknownSample();
  }
}
