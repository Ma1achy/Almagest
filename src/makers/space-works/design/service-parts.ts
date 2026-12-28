import type { SpaceDesignBase } from './bases';
import type { solvePowerSupply } from './laws';
import type { StructuralMaterial } from './materials';
import type { SpinState, WorkPart } from './parts';
import type { PeopleSmallFace } from './people-face';
import type { SynthesisEnvironment } from './synthesize';
import { ASTRONOMICAL_UNIT_M } from '../units';

export interface ServicePartsResult {
  readonly order: number;
  readonly berthCount: number;
  readonly collectorAbsorbedHeatW: number;
}

export function buildServiceParts(
  base: SpaceDesignBase,
  people: PeopleSmallFace,
  env: SynthesisEnvironment,
  hullMaterial: StructuralMaterial,
  starFluxWm2: number,
  crew: number,
  internalPowerW: number,
  farmAreaM2: number,
  buildDurationYears: number,
  powerPlan: ReturnType<typeof solvePowerSupply>,
  spinState: SpinState | undefined,
  parts: WorkPart[],
  startOrder: number,
): ServicePartsResult {
  let order = startOrder;
  const stepYears = (idx: number, total: number) => (buildDurationYears * idx) / Math.max(1, total);

  let collectorAbsorbedHeatW = 0;
  if (powerPlan.useNuclearReactor) {
    parts.push({
      id: 'collector-reactor-0',
      kind: 'collector',
      label: 'fission-fusion power core',
      reason: `supplies ${Math.round(internalPowerW / 1000)} kW where sunlight is ${starFluxWm2.toFixed(1)} W/m2`,
      materialId: hullMaterial.id,
      count: 1,
      offsetM: [0, -18, 0],
      boxM: [3.2, 5.5, 3.2],
      spanM: 5.5,
      massKg: powerPlan.reactorMassKg,
      powerInW: 0,
      powerOutW: internalPowerW,
      heatInW: powerPlan.reactorThermalWasteW,
      heatOutW: 0,
      temperatureK: 760,
      volumeM3: 18,
      areaM2: 24,
      strengthLimitPa: hullMaterial.workingStressPa,
      installedOrder: ++order,
      addedAtYears: stepYears(2, 8),
      joints: [],
    });
  } else {
    const wingCount = people.symmetry === 'five' ? 5 : people.symmetry === 'radial' ? 6 : 2;
    const wingSpanM = Math.max(2, Math.sqrt((powerPlan.collectorAreaM2 / wingCount) * 3.5));
    const wingChordM = Math.max(1, powerPlan.collectorAreaM2 / (wingCount * wingSpanM));
    collectorAbsorbedHeatW = powerPlan.collectorAreaM2 * starFluxWm2 * 0.04;
    const distAu = (env.distanceToStarM / ASTRONOMICAL_UNIT_M).toFixed(2);
    const eclipsePct = (env.eclipseShare * 100).toFixed(0);
    parts.push({
      id: 'collector-0',
      kind: 'collector',
      label: 'starlight collector wings',
      reason:
        `gathers ${Math.round(internalPowerW / 1000)} kW at ${distAu} AU ` +
        `(flux ${Math.round(starFluxWm2)} W/m2, eclipse ${eclipsePct}%)`,
      materialId: hullMaterial.id,
      count: wingCount,
      offsetM: [wingSpanM * 0.6, 0, 0],
      boxM: [wingSpanM * 2, wingChordM, 0.25],
      spanM: wingSpanM * 2,
      massKg: Math.max(12, powerPlan.collectorAreaM2 * (3.2 - 1.4 * people.techLevel)),
      powerInW: 0,
      powerOutW: internalPowerW,
      heatInW: collectorAbsorbedHeatW,
      heatOutW: 0,
      temperatureK: 315,
      volumeM3: powerPlan.collectorAreaM2 * 0.04,
      areaM2: powerPlan.collectorAreaM2,
      strengthLimitPa: hullMaterial.workingStressPa,
      installedOrder: ++order,
      addedAtYears: stepYears(2, 8),
      joints: [],
    });
  }

  if (
    base.wants.includes('gather-light') ||
    base.wants.includes('grow') ||
    (people.senses.sight > 0.6 && spinState !== undefined)
  ) {
    const mirrorAreaM2 = Math.max(40, farmAreaM2 * 1.15 + (base.wants.includes('gather-light') ? 2400 : 0));
    const mirrorRadiusM = Math.sqrt(mirrorAreaM2 / Math.PI);
    parts.push({
      id: 'mirror-0',
      kind: 'mirror',
      label: 'daylight concentrator mirrors',
      reason: `steers starlight across ${Math.round(mirrorAreaM2)} m2 without heavy glass mass`,
      materialId: hullMaterial.id,
      count: 2,
      offsetM: [0, spinState ? spinState.lengthM * 0.65 : 10, 0],
      boxM: [2 * mirrorRadiusM, 1.2, 2 * mirrorRadiusM],
      spanM: 2 * mirrorRadiusM,
      massKg: mirrorAreaM2 * 0.45,
      powerInW: 0,
      powerOutW: 0,
      heatInW: mirrorAreaM2 * starFluxWm2 * 0.01,
      heatOutW: 0,
      temperatureK: 290,
      volumeM3: mirrorAreaM2 * 0.01,
      areaM2: mirrorAreaM2,
      strengthLimitPa: hullMaterial.workingStressPa,
      installedOrder: ++order,
      addedAtYears: stepYears(5, 8),
      joints: [],
    });
  }

  const berthCount =
    base.family === 'ship'
      ? 1
      : base.family === 'instrument'
        ? 0
        : Math.max(2, Math.min(24, 2 + Math.ceil(Math.sqrt(Math.max(1, crew)) * 0.8)));
  if (berthCount > 0) {
    const dockSizeM = Math.max(2.2, Math.max(people.doorWidthM, people.doorHeightM) * 1.35);
    parts.push({
      id: 'dock-0',
      kind: 'dock',
      label: 'berthing collars and airlocks',
      reason: `${berthCount} exclusive berths sized ${dockSizeM.toFixed(1)} m for ${people.name} ships`,
      materialId: hullMaterial.id,
      count: berthCount,
      offsetM: [0, -10, 0],
      boxM: [dockSizeM * 2, dockSizeM * berthCount * 0.8, dockSizeM * 2],
      spanM: dockSizeM * Math.max(2, berthCount * 0.8),
      massKg: berthCount * dockSizeM * dockSizeM * 165,
      powerInW: berthCount * 220,
      powerOutW: 0,
      heatInW: berthCount * 220,
      heatOutW: 0,
      temperatureK: 288,
      volumeM3: berthCount * dockSizeM * dockSizeM * 2.2,
      areaM2: berthCount * dockSizeM * dockSizeM * 4,
      strengthLimitPa: hullMaterial.workingStressPa,
      installedOrder: ++order,
      addedAtYears: stepYears(3, 8),
      joints: [],
    });
  }

  if (base.wants.includes('mine') || (base.wants.includes('carry') && crew >= 25)) {
    const yardSpanM = Math.max(16, people.maxLaunchPieceM * 3.5);
    parts.push({
      id: 'yard-0',
      kind: 'yard',
      label: 'orbital assembly and ore yard',
      reason: 'berths raw stock and fits replacement structural frames',
      materialId: hullMaterial.id,
      count: 1,
      offsetM: [0, -22, 0],
      boxM: [yardSpanM, yardSpanM * 1.4, yardSpanM * 0.7],
      spanM: yardSpanM * 1.4,
      massKg: yardSpanM * yardSpanM * 28,
      powerInW: 12000,
      powerOutW: 0,
      heatInW: 12000,
      heatOutW: 0,
      temperatureK: 285,
      volumeM3: yardSpanM ** 3 * 0.08,
      areaM2: yardSpanM * yardSpanM * 2,
      strengthLimitPa: hullMaterial.workingStressPa,
      installedOrder: ++order,
      addedAtYears: stepYears(6, 8),
      joints: [],
    });
  }

  return { order, berthCount, collectorAbsorbedHeatW };
}
