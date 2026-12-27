import { attempt, failed, succeeded, type Result } from '../../core/result';
import { openCatalogue } from '../../universe/catalogue';
import type { Moment } from '../../universe/time/clock';
import { NONE, specIn, withLife, type Common } from '../../universe/common';
import type { Address, GalaxyRecord } from '../../universe/interface';
import { nowIn } from '../../universe/time/now';
import { SystemBirth } from '../../universe/systems/discs/ingredients';
import { formSystem } from '../../universe/systems/make';
import { places } from '../../universe/systems/orbits/orbit';
import { AU, EARTH_KG, EARTH_M, SUN_K, SUN_KG, SUN_M, bodyOf, stars } from '../../universe/systems/record';
import { MILKY_WAY } from '../galaxy/catalogue/milky-way';
import { drawnParams } from '../galaxy/catalogue/census-drawn';
import { PRESETS as GALAXY_PRESETS, defaultParams } from '../galaxy/presets/procedural/index';
import { lightFor } from '../galaxy/physics/galaxy-model';
import { defaultMilkyWayParams } from './adapters/sky/web';
import type { LightFault } from './faults';
import type { LightAddress, PhysicalLightRecord } from './records';

export interface ResolveOptions {
  readonly seed?: number;
  readonly how?: Common;
}

const CATALOGUE_CACHE = new Map<number, ReturnType<typeof openCatalogue>>();

function catalogueFor(seed: number): ReturnType<typeof openCatalogue> {
  let sky = CATALOGUE_CACHE.get(seed);
  if (!sky) {
    sky = openCatalogue({ seed });
    if (CATALOGUE_CACHE.size >= 8) {
      const first = CATALOGUE_CACHE.keys().next().value;
      if (first !== undefined) CATALOGUE_CACHE.delete(first);
    }
    CATALOGUE_CACHE.set(seed, sky);
  }
  return sky;
}

export function galaxyRecordOf(address: string, { galaxy, nucleus }: GalaxyRecord): PhysicalLightRecord {
  return {
    kind: 'the-web',
    address,
    target: 'galaxy',
    galaxyParams: drawnParams(galaxy),
    stellarMassMsun: galaxy.stars,
    haloMassMsun: galaxy.halo,
    sfrMsunYr: galaxy.sfr,
    activeNucleusErgS: nucleus,
    redshiftZ: galaxy.z,
  };
}

function parseHaloAddress(spec: string): Address | null {
  const n = spec.split('/').map(Number);
  return n.length > 4 && n.length < 10 && n.every(Number.isSafeInteger) && n[0]! > 5 && n[0]! < 13 ? { level: n[0]!, cell: [n[1]!, n[2]!, n[3]!], path: n.slice(4) } : null;
}

function sampleGalaxy(address: string, name: string, seed: number): Result<PhysicalLightRecord, LightFault> {
  if (name === 'milky_way') {
    return succeeded({
      kind: 'the-web',
      address,
      target: 'galaxy',
      galaxyParams: defaultMilkyWayParams(),
      stellarMassMsun: MILKY_WAY.stellarMassMsun,
      sfrMsunYr: 1.65,
    });
  }
  if (name === 'spiral') {
    const p = defaultParams({ ...GALAXY_PRESETS.spiral, seed });
    return succeeded({ kind: 'the-web', address, target: 'galaxy', galaxyParams: p, stellarMassMsun: 4.5e10, sfrMsunYr: 2.1 });
  }
  if (name === 'barred') {
    const p = defaultParams({ ...GALAXY_PRESETS.barred, seed });
    return succeeded({ kind: 'the-web', address, target: 'galaxy', galaxyParams: p, stellarMassMsun: 5e10, sfrMsunYr: 1.8 });
  }
  if (name === 'elliptical') {
    const p = defaultParams({
      ...GALAXY_PRESETS.elliptical,
      seed,
      bulge: 0.94,
      bulgeSize: 0.62,
      sersicN: 4.0,
      arms: 0,
      armStrength: 0,
      bar: 0,
      dust: 0,
      nDustEmit: 0,
      knots: 0,
      gasFraction: 0,
    });
    p.intrinsicLum1e6LsunR = lightFor(p, 1.5e11) / 1e6;
    return succeeded({ kind: 'the-web', address, target: 'galaxy', galaxyParams: p, stellarMassMsun: 1.5e11, sfrMsunYr: 0 });
  }
  if (name === 'merger') {
    const p = defaultParams({
      ...GALAXY_PRESETS.spiral,
      seed,
      mergerActive: true,
      mergerMassRatio: 0.85,
      mStage: 2.0,
      dust: 0.92,
      knots: 1.35,
      starFormationRate: 14.0,
      gasFraction: 0.28,
    });
    p.intrinsicLum1e6LsunR = lightFor(p, 7e10) / 1e6;
    return succeeded({ kind: 'the-web', address, target: 'galaxy', galaxyParams: p, stellarMassMsun: 7e10, sfrMsunYr: 14.0 });
  }
  if (name === 'active_nucleus') {
    const p = defaultParams({
      ...GALAXY_PRESETS.elliptical,
      seed,
      bulge: 0.90,
      bulgeSize: 0.62,
      sersicN: 4.3,
      arms: 0,
      armStrength: 0,
      dust: 0.08,
      knots: 0.05,
      agnStrength: 0.65,
      jetStrength: 1.0,
    });
    p.intrinsicLum1e6LsunR = lightFor(p, 2.5e11) / 1e6;
    return succeeded({
      kind: 'the-web',
      address,
      target: 'galaxy',
      galaxyParams: p,
      stellarMassMsun: 2.5e11,
      sfrMsunYr: 0.1,
      activeNucleusErgS: 4.5e44,
      jetStrength: 1.0,
    });
  }
  return failed({
    kind: 'unknown-target',
    address,
    missing: `galaxy sample '${name}'`,
  });
}

function resolveGeneratedSystem(systemSeed: number, how: Common) {
  const birth = new SystemBirth();
  const raw = formSystem(specIn({ seed: systemSeed, mass: 1.0, age: 4.6, metals: 0 }, how), birth);
  return withLife(raw, how);
}

export function resolveLightAddress(
  address: LightAddress,
  moment: Moment,
  options: ResolveOptions = {},
): Result<PhysicalLightRecord, LightFault> {
  if (typeof address !== 'string') {
    if (!address || typeof address.address !== 'string' || !address.address.trim()) {
      return failed({ kind: 'invalid-address', address: String(address), why: 'record address must be non-empty' });
    }
    return succeeded(address);
  }

  const trimmed = address.trim();
  const seed = options.seed ?? 1;
  const how = options.how ?? NONE;
  if (trimmed === 'first-light') return succeeded({ kind: 'first-light', address: trimmed, areaM2: 1 });
  if (trimmed.startsWith('sample:')) return resolveSample(trimmed, moment, seed, how);
  if (!trimmed.startsWith('galaxy:')) {
    return failed({ kind: 'invalid-address', address, why: 'use galaxy:LEVEL/X/Y/Z/SLOT, first-light, a record, or sample:KIND:NAME' });
  }
  const halo = parseHaloAddress(trimmed.slice('galaxy:'.length));
  if (!halo) return failed({ kind: 'invalid-address', address, why: 'a galaxy is galaxy:LEVEL/X/Y/Z/SLOT with LEVEL 6 to 12' });
  const found = attempt(() => catalogueFor(seed).recordNow(halo, nowIn(how, moment).eta), thrown => ({ kind: 'no-galaxy' as const, thrown }));
  if (!found.ok) return failed({ kind: 'unknown-target', address: trimmed, missing: `galaxy (${String(found.error.thrown)})` });
  return succeeded(galaxyRecordOf(trimmed, found.value));
}

function generatedWorld(address: string, rest: string, moment: Moment, how: Common): Result<PhysicalLightRecord, LightFault> {
  const [sysText = '', bodyId = ''] = rest.split(':'), sysSeed = Number(sysText);
  if (!Number.isInteger(sysSeed)) return failed({ kind: 'invalid-address', address, why: 'a generated world is sample:world:SEED:BODY' });
  const sys = resolveGeneratedSystem(sysSeed, how), body = bodyOf(sys, bodyId), primary = stars(sys)[0];
  if (!body || !primary || body.make === 'star' || body.make === 'hole') return failed({ kind: 'unknown-target', address, missing: `world '${bodyId}' with a star` });
  const pos = places(sys, moment), at = pos.get(body.id), sun = pos.get(primary.id);
  if (!at || !sun) return failed({ kind: 'unknown-target', address, missing: 'place of the world at that moment' });
  return succeeded({
    kind: 'worlds-day-night',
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
  });
}

function resolveSample(trimmed: string, moment: Moment, seed: number, how: Common): Result<PhysicalLightRecord, LightFault> {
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
        areaM2: (3.08567758e16) ** 2,
        thicknessM: 3.08567758e16,
        hydrogenDensityCm3: phase === 'hot-halo' ? 1e-3 : phase === 'molecular' ? 200 : 5,
        temperatureK: tempByPhase,
      });
    }
    case 'dust':
      if (rest !== '') return unknownSample();
      return succeeded({
        kind: 'dust',
        address: trimmed,
        areaM2: (3.08567758e16) ** 2,
        tauV: 1.0,
        heatingU: 1.0,
      });
    case 'world': {
      if (rest.includes(':')) return generatedWorld(trimmed, rest, moment, how);
      if (rest !== 'earth' && rest !== 'giant') return unknownSample();
      const isGiant = rest === 'giant';
      return succeeded({
        kind: 'worlds-day-night',
        address: trimmed,
        seed: seed + 41,
        worldMake: isGiant ? 'giant' : 'sea',
        massKg: isGiant ? 1.898e27 : EARTH_KG,
        radiusM: isGiant ? 6.9911e7 : EARTH_M,
        warmthK: isGiant ? 124 : 288,
        pressurePa: isGiant ? 1e5 : 101325,
        rotationDayS: isGiant ? 35730 : 86400,
        ageGyr: 4.5,
        starTemperatureK: SUN_K,
        starRadiusM: SUN_M,
        starDistanceM: isGiant ? 5.2 * AU : AU,
        gases: isGiant ? { h2: 0.86, he: 0.138, ch4: 0.002 } : { o2: 0.21, co2: 0.0004 },
      });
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
      return succeeded({
        kind: 'seas',
        address: trimmed,
        areaM2: 1.0,
        depthM: 200,
        temperatureK: 289,
        liquid: rest,
        incidentIrradianceWm2: 500,
        incidentStarK: SUN_K,
      });
    case 'ground':
      const material = (['basalt', 'sand', 'snow'] as const).find(x => x === rest);
      if (!material) return unknownSample();
      return succeeded({
        kind: 'ground',
        address: trimmed,
        areaM2: 1.0,
        material,
        temperatureK: 290,
        incidentIrradianceWm2: 400,
        incidentStarK: SUN_K,
      });
    case 'living': {
      if (rest !== 'canopy' && rest !== 'animal') return unknownSample();
      const animal = rest === 'animal';
      return succeeded({
        kind: 'living-bodies',
        address: trimmed,
        organism: animal ? 'warm-animal' : 'plant-canopy',
        areaM2: animal ? 1.8 : 4.0,
        massKg: animal ? 75 : undefined,
        temperatureK: animal ? 304 : 291,
        incidentIrradianceWm2: animal ? 0 : 450,
        incidentStarK: SUN_K,
      });
    }
    case 'town': {
      const pop = Number(rest);
      if (rest === '' || !(pop >= 0 && Number.isFinite(pop))) return unknownSample();
      return succeeded({
        kind: 'towns',
        address: trimmed,
        areaM2: 3.6e7,
        population: pop,
        powerPerPersonW: 3200,
        ambientTemperatureK: 287,
        nightLightingShare: 0.018,
        radioLeakageShare: 2.5e-4,
        incidentIrradianceWm2: 220,
        incidentStarK: SUN_K,
      });
    }
    case 'fire':
      if (rest !== 'wild' && rest !== 'lava') return unknownSample();
      return succeeded({
        kind: 'fires',
        address: trimmed,
        fireKind: rest === 'lava' ? 'lava-fissure' : 'wildfire',
        areaM2: 100,
        flameTemperatureK: 1380,
        emberTemperatureK: 1020,
        sootOpticalDepthV: 1.4,
        smokeColumnTauV: 2.5,
      });
    case 'ship': {
      if (rest !== 'coasting' && rest !== 'chemical' && rest !== 'fusion' && rest !== 'pion') return unknownSample();
      return succeeded({
        kind: 'ships',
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
      });
    }
    case 'swarm': {
      const cov = Number(rest);
      if (rest === '' || !(cov >= 0 && cov <= 1)) return unknownSample();
      return succeeded({
        kind: 'swarms',
        address: trimmed,
        coverageFraction: cov,
        orbitRadiusM: AU,
        starTemperatureK: SUN_K,
        starRadiusM: SUN_M,
      });
    }
    default:
      return unknownSample();
  }
}
