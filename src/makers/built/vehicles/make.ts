import { validSupport } from '../kit/hold';
import { explainFit } from '../kit/build';
import { carrierFittings } from './fittings';
import { failed, succeeded, type Result } from '../../../core/result';
import { TAU } from '../../../core/math/vec';
import { airSupport } from '../kit/air';
import { driveVehicle } from '../kit/drive';
import { surfaceSupport } from '../kit/ground';
import { vehicleParts } from './parts';
import type { Support, VehicleCraft, VehicleDrive, VehicleMedium, VehicleMission, VehicleReading, VehicleRefusal, VehicleSite } from './record';
import { sizeVehicle } from './size';
import { waterSupport, type ReadHull } from '../kit/water';

export interface VehicleCauses {
  readonly seed: number;
  readonly mission: VehicleMission;
  readonly craft: VehicleCraft;
  readonly support: Support;
  readonly drive: VehicleDrive;
  readonly site: VehicleSite;
}

const supports: Readonly<Record<VehicleMedium, readonly Support['kind'][]>> = {
  ground: ['wheel', 'leg', 'track'], rail: ['wheel'], snow: ['runner', 'leg', 'track'],
  water: ['hull'], underwater: ['pressure-hull'], air: ['wing', 'envelope', 'rotor'], 'thin-air': ['wing', 'envelope', 'rotor'],
  vacuum: ['landing-leg'],
};

const stations: Readonly<Record<VehicleMedium, VehicleReading['station']>> = {
  ground: 'yard', rail: 'station', snow: 'yard', water: 'port', underwater: 'port', air: 'field', 'thin-air': 'field', vacuum: 'field',
};

export function makeVehicle({ seed, mission, craft, support, drive, site }: VehicleCauses, readHull: ReadHull): Result<VehicleReading, VehicleRefusal> {
  const { medium, cruiseMps, distanceM, occupants, crew } = mission;
  if (!supports[medium].includes(support.kind) || (medium === 'vacuum') !== (drive.kind === 'rocket') ||
      drive.kind === 'glide' && support.kind !== 'wing' || drive.kind === 'drift' && support.kind !== 'envelope')
    return failed({ kind: 'refused-vehicle', law: 'support', says: 'The support and drive do not work in this medium.' });
  if (!validSupport(support) || !Number.isFinite(site.gravityMS2) || site.gravityMS2 <= 0 ||
      !Object.values(drive).every(value => typeof value !== 'number' || Number.isFinite(value) && value >= 0) ||
      !(drive.efficiency > 0 && drive.efficiency <= 1))
    return failed({ kind: 'refused-vehicle', law: 'dimensions', says: 'Gravity, drive and support ratings must be finite and physically valid.' });
  if (site.air && (![site.air.densityKgM3, site.air.pressurePa].every(n => Number.isFinite(n) && n >= 0) ||
    !Number.isFinite(site.air.windAlongMps)) || site.water &&
    (![site.water.depthM, site.water.densityKgM3, site.water.iceCoverShare].every(n => Number.isFinite(n) && n >= 0) ||
      site.water.iceCoverShare > 1 || !Number.isFinite(site.water.currentAlongMps)) || site.ground &&
    (![site.ground.bearingPa, site.ground.traction].every(n => Number.isFinite(n) && n >= 0) || !Number.isFinite(site.ground.gradeTan)))
    return failed({ kind: 'refused-vehicle', law: 'dimensions', says: 'Use finite measurements of the medium and ground.' });
  const sized = sizeVehicle(seed, mission, craft);
  if (!sized.ok) return sized;
  const { lengthM, widthM, heightM, bareMassKg } = sized.value;
  const durationS = distanceM / cruiseMps;
  const breathingWater = medium === 'underwater';
  const occupantAmbient = breathingWater ? crew.breath === 'water' && site.waterBreathable
    : crew.breath === 'air' && site.air?.breathable && site.air.densityKgM3 > 0 && site.air.pressurePa > 0 && medium !== 'vacuum';
  const cabin = occupants > 0 && !occupantAmbient;
  const lifeSupport = craft.lifeSupport;
  if (cabin && (!lifeSupport || lifeSupport.breathable !== crew.breath || lifeSupport.enduranceS < durationS))
    return failed({ kind: 'refused-vehicle', law: 'breath', says: 'The crew need a compatible supply of breathable fluid for the whole journey.' });

  const loadedKg = bareMassKg + drive.dryKg + drive.storesKg;
  let massKg = loadedKg;
  let contactPa: number | undefined, draughtM: number | undefined, liftN: number | undefined;
  let maximumGradeTan: number | undefined, envelopeRadiusM: number | undefined;
  let resistanceN = 0, liftWorkW = 0, tractionLimitN = Infinity;
  let burner: { readonly heatW: number; readonly rangeM: number } | undefined;
  if (support.kind === 'hull' || support.kind === 'pressure-hull') {
    const water = waterSupport(support, sized.value, site, massKg, readHull);
    if (!water.ok) return water;
    ({ draughtM, massKg } = water.value);
  } else if (support.kind === 'wing' || support.kind === 'envelope' || support.kind === 'rotor') {
    const airspeedMps = cruiseMps - (site.air?.windAlongMps ?? 0);
    const air = airSupport(support, site, massKg, airspeedMps, Math.min(craft.maxWidthM, craft.maxHeightM), cruiseMps);
    if (!air.ok) return air;
    ({ liftN, liftWorkW, inducedDragN: resistanceN, radiusM: envelopeRadiusM, burner } = air.value);
    massKg += air.value.attachedKg;
  } else {
    const ground = surfaceSupport(support, medium, site, massKg);
    if (!ground.ok) return ground;
    ({ contactPa, maximumGradeTan } = ground.value);
    if (support.kind !== 'landing-leg') ({ resistanceN, tractionLimitN } = ground.value);
  }
  const powered = driveVehicle(mission, drive, site, massKg, resistanceN, liftWorkW,
    craft.lampInputW + (cabin ? lifeSupport!.inputW : 0), tractionLimitN);
  if (!powered.ok) return powered;
  const rangeM = burner ? Math.min(burner.rangeM, powered.value.rangeM === 'unbounded' ? Infinity : powered.value.rangeM) : powered.value.rangeM;
  if (rangeM !== 'unbounded' && rangeM < mission.distanceM)
    return failed({ kind: 'refused-vehicle', law: 'range', says: 'The burner runs out of heat before the end of the journey.',
      actual: rangeM, limit: mission.distanceM, unit: 'm' });
  const burnerW = burner?.heatW ?? 0;
  const parts = vehicleParts(mission, sized.value, support, drive, cabin, craft.lampInputW, envelopeRadiusM);
  const { motor, ...budget } = powered.value;
  const fitted = carrierFittings({ seed, mission, craft, support, drive, site }, parts, sized.value, massKg - loadedKg, motor, contactPa, burnerW);
  if (!fitted.ok) return failed({ kind: 'refused-vehicle', law: 'bearing', says: explainFit(fitted.error) });
  const turnsPerM = support.kind === 'wheel' || support.kind === 'track' ? 1 / (TAU * support.radiusM) : 0;
  return succeeded({
    ...budget, fittings: fitted.value.parts, rangeM, inputW: powered.value.inputW + burnerW, heatW: fitted.value.heatW, address: mission.address, medium, material: craft.material, crew, occupants, cargoKg: mission.cargoKg, cargoM3: mission.cargoM3,
    dimensions: { lengthM, widthM, heightM }, parts, support, drive: drive.kind, station: stations[medium], massKg,
    speedMps: cruiseMps, distanceM, draughtM, liftN, contactPa, maximumGradeTan,
    movement: { turnsPerM, shaftRevsPerS: drive.shaftRevsPerS, lampInputW: fitted.value.lampInputW, driveWorkW: fitted.value.workW },
  });
}
