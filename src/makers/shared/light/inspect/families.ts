import { parsecM } from '../../../../core/physics/constants';
import { AU, EARTH_KG, EARTH_M, SUN_K, SUN_KG, SUN_M } from '../../../../universe/systems/record';
import {
  fireEmitter,
  groundEmitter,
  livingBodyEmitter,
  seaEmitter,
  shipEmitter,
  swarmEmitter,
  townEmitter,
  worldEmitter,
} from '../adapters/emit';
import { type FamilyId } from '../face';
import type { PhysicalLightRecord } from '../records';

export function representativeRecordForFamily(family: FamilyId, seed = 1): PhysicalLightRecord {
  switch (family) {
    case 'stars-and-corona':
      return {
        kind: 'stars-and-corona',
        address: 'audit:sun',
        seed,
        massKg: SUN_KG,
        radiusM: SUN_M,
        temperatureK: SUN_K,
        rotationDayS: 25.4 * 86400,
        ageGyr: 4.6,
        metalsDex: 0,
      };
    case 'dead-stars':
      return {
        kind: 'dead-stars',
        address: 'audit:pulsar',
        seed,
        remnantKind: 'neutron star',
        massKg: 1.4 * SUN_KG,
        radiusM: 12000,
        temperatureK: 8.5e5,
        rotationDayS: 0.033,
        ageGyr: 1e-6,
        magneticFieldG: 3.8e12,
      };
    case 'holes-and-jets':
      return {
        kind: 'holes-and-jets',
        address: 'audit:agn-hole',
        seed,
        massSun: 1e8,
        eddington: 0.1,
        jetStrength: 1.0,
      };
    case 'gas-by-kind':
      return {
        kind: 'gas-by-kind',
        address: 'audit:ionised-gas',
        gasKind: 'ionised',
        areaM2: (parsecM) ** 2,
        thicknessM: parsecM,
        hydrogenDensityCm3: 15,
        temperatureK: 8000,
      };
    case 'dust':
      return {
        kind: 'dust',
        address: 'audit:ism-dust',
        areaM2: (parsecM) ** 2,
        tauV: 1.0,
        heatingU: 1.0,
      };
    case 'worlds-day-night':
      return worldEmitter({
        address: 'audit:earth',
        seed,
        worldMake: 'sea',
        massKg: EARTH_KG,
        radiusM: EARTH_M,
        warmthK: 288,
        pressurePa: 101325,
        rotationDayS: 86400,
        ageGyr: 4.5,
        starTemperatureK: SUN_K,
        starRadiusM: SUN_M,
        starDistanceM: AU,
        gases: { o2: 0.21, co2: 0.0004 },
      });
    case 'air-windows':
      return {
        kind: 'air-windows',
        address: 'audit:earth-air-ground',
        areaM2: 1.0,
        surfacePressurePa: 101325,
        observerAltitudeM: 0,
        gravityMS2: 9.80665,
        temperatureK: 288,
        gases: { o2: 0.21, co2: 0.0004 },
        wetSurface: true,
      };
    case 'seas':
      return seaEmitter({
        address: 'audit:ocean',
        areaM2: 1.0,
        depthM: 200,
        temperatureK: 289,
        liquid: 'water',
        incidentIrradianceWm2: 500,
        incidentStarK: SUN_K,
      });
    case 'ground':
      return groundEmitter({
        address: 'audit:basalt-ground',
        areaM2: 1.0,
        material: 'basalt',
        temperatureK: 290,
        incidentIrradianceWm2: 500,
        incidentStarK: SUN_K,
      });
    case 'living-bodies':
      return livingBodyEmitter({
        address: 'audit:warm-deer',
        organism: 'warm-animal',
        areaM2: 1.8,
        massKg: 80,
        temperatureK: 304,
      });
    case 'towns':
      return townEmitter({
        address: 'audit:town',
        areaM2: 3.6e7,
        population: 120000,
        ambientTemperatureK: 287,
        incidentIrradianceWm2: 200,
      });
    case 'fires':
      return fireEmitter({
        address: 'audit:wildfire',
        fireKind: 'wildfire',
        areaM2: 100,
        flameTemperatureK: 1380,
        sootOpticalDepthV: 1.2,
      });
    case 'ships':
      return shipEmitter({
        address: 'audit:ship',
        hullAreaM2: 450,
        hullMaterial: 'aluminium',
        hullTemperatureK: 285,
        reactorPowerW: 2.5e6,
        radiatorTemperatureK: 620,
        driveKind: 'fusion',
        thrustPowerW: 1e8,
      });
    case 'swarms':
      return swarmEmitter({
        address: 'audit:dyson-swarm',
        coverageFraction: 0.15,
        orbitRadiusM: AU,
        starTemperatureK: SUN_K,
        starRadiusM: SUN_M,
      });
    case 'the-web':
      return {
        kind: 'the-web',
        address: 'audit:milky-way',
        target: 'galaxy',
        stellarMassMsun: 5e10,
        sfrMsunYr: 1.65,
      };
    case 'first-light':
      return {
        kind: 'first-light',
        address: 'audit:cmb',
        areaM2: 1.0,
      };
  }
}
