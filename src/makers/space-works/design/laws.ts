import { failed, succeeded, type Result } from '../../../core/result';
import { untouched } from '../../records/design/bases';
import type { Inventory } from '../../../universe/elements';
import type { Vector3 } from '../../../universe/systems/record';
import { readBodyPath, type SpaceDesignBase } from './bases';
import type { SpaceWorkFault } from '../faults';
import { askAlienMachineBuild, madeCoreAskForBase } from '../made-asks';
import {
  availableMaterialsFor,
  bestMaterialForTension,
  materialForWorkingStress,
  type StructuralMaterial,
} from './materials';
import {
  sumWorkParts,
  type OrbitalPlacement,
  type PartJoint,
  type PropulsionSummary,
  type SpaceWorkRecord,
  type SpinState,
  type ThermalBalance,
  type WorkPart,
} from './parts';
import {
  listKnownBasePeoples,
  peopleSmallFaceFromBase,
  type PeopleSmallFace,
} from './people-face';
import { availableDrivesFor, driveForSpeed, solveRocketBudget } from './propulsion';
import {
  ASTRONOMICAL_UNIT_M,
  RADIATOR_EMISSIVITY,
  SOLAR_LUMINOSITY_W,
  STANDARD_GRAVITY_MS2,
  STEFAN_BOLTZMANN,
  clampRange,
  clampRatio,
  type Kelvin,
  type Kilograms,
  type Metres,
  type Pascals,
  type Ratio,
  type SquareMetres,
  type Watts,
} from '../units';

// source: inverse-square stellar irradiance F = L / (4 * pi * r^2)
export function starFluxAtDistanceWm2(starLuminosityW: Watts, distanceM: Metres): number {
  const safeDistM = Math.max(1e6, distanceM);
  return starLuminosityW / (4 * Math.PI * safeDistM * safeDistM);
}

// source: src/makers/made/core/src/base/budget.rs two-sided Stefan-Boltzmann radiator flux 2 * eps * sigma * (Trad^4 - Tsink^4)
export function solveRadiatorBalance(
  totalHeatInW: Watts,
  preferredRadiatorK: Kelvin,
  sinkTempK: Kelvin,
): Result<{ readonly areaM2: SquareMetres; readonly radiatorTempK: Kelvin; readonly heatOutW: Watts }, SpaceWorkFault> {
  if (totalHeatInW < 0 || !Number.isFinite(totalHeatInW)) {
    return failed({ kind: 'invalid-parameter', name: 'totalHeatInW', value: totalHeatInW });
  }
  const radiatorTempK = Math.max(preferredRadiatorK, sinkTempK + 28);
  const twoSidedFluxWm2 =
    2 * RADIATOR_EMISSIVITY * STEFAN_BOLTZMANN * (radiatorTempK ** 4 - sinkTempK ** 4);
  if (twoSidedFluxWm2 <= 0) {
    return failed({ kind: 'sink-too-warm', radiatorK: radiatorTempK, sinkK: sinkTempK });
  }
  const areaM2 = totalHeatInW / twoSidedFluxWm2;
  const heatOutW = areaM2 * twoSidedFluxWm2;
  return succeeded({ areaM2, radiatorTempK, heatOutW });
}

// source: src/makers/made/core/src/base/budget.rs solar cell sizing with 0.85 eclipse battery efficiency and 0.88 ageing factor
export function solvePowerSupply(
  electricalLoadW: Watts,
  starFluxWm2: number,
  eclipseShare: Ratio,
  cellEfficiency: Ratio,
): {
  readonly useNuclearReactor: boolean;
  readonly collectorAreaM2: SquareMetres;
  readonly powerOutW: Watts;
  readonly reactorMassKg: Kilograms;
  readonly reactorThermalWasteW: Watts;
} {
  const sunlitShare = clampRange(1 - eclipseShare, 0.05, 1);
  const effectiveCellFluxWm2 =
    starFluxWm2 * clampRange(cellEfficiency, 0.08, 0.6) * sunlitShare * (eclipseShare > 0 ? 0.85 : 1) * 0.88;
  if (effectiveCellFluxWm2 < 22) {
    const reactorThermalW = electricalLoadW * 3.0;
    const reactorWasteW = reactorThermalW - electricalLoadW;
    const reactorMassKg = Math.max(180, electricalLoadW / 420);
    return {
      useNuclearReactor: true,
      collectorAreaM2: 0,
      powerOutW: electricalLoadW,
      reactorMassKg,
      reactorThermalWasteW: reactorWasteW,
    };
  }
  const collectorAreaM2 = electricalLoadW / effectiveCellFluxWm2;
  return {
    useNuclearReactor: false,
    collectorAreaM2,
    powerOutW: electricalLoadW,
    reactorMassKg: 0,
    reactorThermalWasteW: 0,
  };
}

// source: thin-walled cylinder / sphere hoop stress sigma = P * r / t (sphere P * r / (2 t)), minimum gauge 2.5 mm for micrometeoroid puncture
export function solvePressureHullWallM(
  pressurePa: Pascals,
  radiusM: Metres,
  spherical: boolean,
  material: StructuralMaterial,
): Metres {
  const factor = spherical ? 0.5 : 1.0;
  const stressWallM = (factor * Math.max(0, pressurePa) * Math.max(0.5, radiusM)) / material.workingStressPa;
  return Math.max(0.0025, stressWallM);
}

// source: Johnson & Holbrow 1977, NASA SP-413: 4500 kg/m2 keeps a town as safe as Earth for life; the shares for shorter stays are OURS
export function requiredRadiationShieldColumnKgM2(
  crew: number,
  stayYears: number,
  magnetosphereProtected: boolean,
  radiationHardness: Ratio,
  medium: 'air' | 'water',
  waterDepthM: Metres,
  material: StructuralMaterial,
): number {
  if (crew <= 0) return 0;
  const baseColumn = magnetosphereProtected
    ? 45 + 90 * Math.min(1, stayYears / 5)
    : 320 + 4180 * Math.min(1, Math.sqrt(stayYears / 10));
  const biologicalFactor = clampRange(1.15 - 0.65 * radiationHardness, 0.3, 1.15);
  const waterCreditKgM2 = medium === 'water' ? Math.min(baseColumn * 0.85, waterDepthM * 1000 * 0.6) : 0;
  const netColumn = Math.max(0, baseColumn * biologicalFactor - waterCreditKgM2);
  return netColumn / Math.max(0.4, material.shieldEffectiveness);
}

export interface SolvedSpinRing {
  readonly state: SpinState;
  readonly wallThicknessM: Metres;
  readonly shellMassKg: Kilograms;
  readonly material: StructuralMaterial;
  readonly mendedNotes: readonly string[];
}

// source: rotating cylinder hoop stress sigma = rho * g * R + (P + m_floor * g) * R / t and Euler free-spin major-axis stability Iz / Ix > 1.05
export function solveSpinHabitatLaw(
  requestedRadiusM: Metres,
  requestedLengthM: Metres,
  targetGravityMs2: number,
  pressurePa: Pascals,
  floorLoadKgM2: number,
  pairedCounterRotating: boolean,
  preferredMaterial: StructuralMaterial,
  techLevel: Ratio,
  elements: Inventory | undefined,
  allowImagined: boolean,
): Result<SolvedSpinRing, SpaceWorkFault> {
  if (targetGravityMs2 <= 0.02 || requestedRadiusM <= 0) {
    return failed({ kind: 'invalid-parameter', name: 'spinRadiusM', value: requestedRadiusM });
  }
  const mended: string[] = [];
  let radiusM = requestedRadiusM;
  // source: Globus & Hall 2017, NSS Space Settlement Journal: people get used to 4 turns a minute; R >= g / omega^2
  const maxComfortOmega = (4 * 2 * Math.PI) / 60;
  const minComfortRadiusM = targetGravityMs2 / (maxComfortOmega * maxComfortOmega);
  if (radiusM < minComfortRadiusM) {
    radiusM = minComfortRadiusM;
    mended.push(`raised spin radius from ${Math.round(requestedRadiusM)} m to ${Math.round(radiusM)} m to keep turn rate at 4 rpm`);
  }

  let material = preferredMaterial;
  let ownWeightStressPa = material.densityKgM3 * targetGravityMs2 * radiusM;
  if (ownWeightStressPa >= 0.88 * material.workingStressPa) {
    const stronger = materialForWorkingStress(
      ownWeightStressPa * 1.35,
      9000,
      techLevel,
      elements,
      allowImagined,
    ) ?? bestMaterialForTension(techLevel, elements, allowImagined);
    if (stronger.id !== material.id && stronger.workingStressPa > material.workingStressPa) {
      mended.push(`upgraded spin-ring material from ${material.id} to ${stronger.id} for hoop stress`);
      material = stronger;
      ownWeightStressPa = material.densityKgM3 * targetGravityMs2 * radiusM;
    }
  }

  const limitRadiusM = (0.88 * material.workingStressPa) / (material.densityKgM3 * targetGravityMs2);
  if (ownWeightStressPa >= 0.92 * material.workingStressPa) {
    return failed({
      kind: 'material-tears-under-spin',
      radiusM,
      limitRadiusM,
      materialId: material.id,
      neededStrengthPa: ownWeightStressPa * 1.25,
    });
  }

  let lengthM = Math.max(4, requestedLengthM);
  // source: thin cylindrical shell principal moments Iz = M R^2, Ix = M (R^2 / 2 + L^2 / 12) -> Iz / Ix = 1 / (0.5 + (L/R)^2 / 12)
  let inertiaRatio = 1 / (0.5 + (lengthM * lengthM) / (12 * radiusM * radiusM));
  let paired = pairedCounterRotating;
  if (!paired && inertiaRatio < 1.05) {
    if (lengthM <= 3.2 * radiusM) {
      const safeLengthM = Math.sqrt(12 * radiusM * radiusM * (1 / 1.08 - 0.5));
      mended.push(`shortened single spin drum from ${Math.round(lengthM)} m to ${Math.round(safeLengthM)} m so Iz/Ix >= 1.08`);
      lengthM = safeLengthM;
      inertiaRatio = 1 / (0.5 + (lengthM * lengthM) / (12 * radiusM * radiusM));
    } else {
      paired = true;
      mended.push('paired long cylinder with counter-rotating twin so net angular momentum stays stable');
    }
  }
  if (!paired && inertiaRatio < 1.02) {
    return failed({ kind: 'spin-unstable', inertiaRatio, radiusM, lengthM });
  }

  const remainingStressPa = Math.max(1e5, 0.98 * material.workingStressPa - ownWeightStressPa);
  const radialPressurePa = pressurePa + floorLoadKgM2 * targetGravityMs2;
  const wallThicknessM = Math.max(0.004, (radialPressurePa * radiusM) / remainingStressPa);
  const hoopStressPa = ownWeightStressPa + (radialPressurePa * radiusM) / wallThicknessM;
  const drumCount = paired ? 2 : 1;
  const lateralAreaM2 = 2 * Math.PI * radiusM * lengthM;
  const endCapAreaM2 = 2 * Math.PI * radiusM * radiusM;
  const shellMassKg = drumCount * (lateralAreaM2 + 0.65 * endCapAreaM2) * wallThicknessM * material.densityKgM3;
  const omegaRadS = Math.sqrt(targetGravityMs2 / radiusM);

  return succeeded({
    state: {
      radiusM,
      lengthM,
      omegaRadS,
      rimGravityMs2: targetGravityMs2,
      pairedCounterRotating: paired,
      inertiaRatioIzIx: inertiaRatio,
      hoopStressPa,
      materialLimitPa: material.workingStressPa,
    },
    wallThicknessM,
    shellMassKg,
    material,
    mendedNotes: mended,
  });
}

export interface SynthesisEnvironment {
  readonly starLuminosityW: Watts;
  readonly distanceToStarM: Metres;
  readonly eclipseShare: Ratio;
  readonly sinkTempK: Kelvin;
  readonly placement: OrbitalPlacement;
  readonly stationKeepingDeltaVMsPerYear: number;
}

export function synthesizeSpaceWorkParts(
  base: SpaceDesignBase,
  people: PeopleSmallFace,
  env: SynthesisEnvironment,
  address: string,
  foundedMoment: SpaceWorkRecord['foundedMoment'],
  buildDurationYears: number,
  designLifeYears: number,
  allowImagined: boolean,
): Result<SpaceWorkRecord, SpaceWorkFault> {
  if (base.imagined && !allowImagined) {
    return failed({
      kind: 'imagined-disabled',
      id: base.id,
      brokenRule: base.brokenRule ?? 'imagined base design',
    });
  }

  if (base.sourceGroup === 'alien-machine') {
    const rests = readBodyPath(base.body, 'rests');
    const handsRaw = readBodyPath(base.body, 'hands');
    const hands = typeof handsRaw === 'number' && handsRaw > 0 ? handsRaw : 1;
    const rawLevel = readBodyPath(base.body, 'level');
    const level = typeof rawLevel === 'number' ? rawLevel : 1;
    if (level >= 4 && !allowImagined) {
      return failed({
        kind: 'imagined-disabled',
        id: base.id,
        brokenRule: base.brokenRule ?? 'level-4 alien machine bends a physical rule',
      });
    }
    const uses = readBodyPath(base.body, 'uses');
    if (Array.isArray(uses)) {
      if (uses.includes('fire') && people.medium === 'water') {
        return failed({ kind: 'ability-shut', abilityId: 'fire', reason: 'no fire under water' });
      }
      if (uses.includes('smooth water') && people.medium !== 'water') {
        return failed({ kind: 'ability-shut', abilityId: 'smooth water', reason: 'requires water medium' });
      }
    }
    if (rests === 'held') {
      const builtThing = askAlienMachineBuild(base);
      if (!builtThing.ok) return builtThing;
      const weighedKg = builtThing.value.massKg;
      const mediumDensity = people.medium === 'water' ? 1025 : 1.2;
      const effectiveLoadN = weighedKg * people.homeGravityMs2 * Math.max(0.05, 1 - mediumDensity / 2400);
      const gripCapN = people.gripForceN * Math.min(people.limbs, Math.max(2, hands * 2));
      if (effectiveLoadN > gripCapN) {
        return failed({ kind: 'grip-overloaded', loadN: effectiveLoadN, capacityN: gripCapN });
      }
    }
  }
  const mended: string[] = [...(base.mended ?? [])];
  const materials = availableMaterialsFor(people.techLevel, people.elements, allowImagined);
  const hullMaterial = bestMaterialForTension(people.techLevel, people.elements, allowImagined, people.joinStyle);
  const shieldMaterial = materials[0]!;
  const starFluxWm2 = starFluxAtDistanceWm2(env.starLuminosityW, env.distanceToStarM);

  const rawCrew = readBodyPath(base.body, 'need.crew');
  const crew = typeof rawCrew === 'number' && rawCrew >= 0
    ? Math.round(rawCrew)
    : base.family === 'instrument'
      ? 0
      : base.family === 'ship'
        ? 4
        : 12;
  const perPersonW = (() => {
    const rawEach = readBodyPath(base.body, 'need.each');
    if (typeof rawEach === 'number' && rawEach > 0) return rawEach;
    return clampRange(people.powerPerPersonW * 0.65, 1800, 35000);
  })();
  const workLoadW = (() => {
    const rawWork = readBodyPath(base.body, 'need.work');
    if (typeof rawWork === 'number' && rawWork >= 0) return rawWork;
    return base.family === 'instrument' ? 2400 : Math.max(8000, crew * 3200);
  })();

  const pressurePa = (() => {
    const rawP = readBodyPath(base.body, 'need.pressure');
    if (typeof rawP === 'number' && rawP > 0) return rawP;
    return crew > 0 ? people.breathPressurePa : 0;
  })();

  const hasFarm = base.wants.includes('grow') || crew >= 40 || designLifeYears >= 12;
  // source: closed-loop bioregenerative hydroponic farm ~18 m^2 and 1.6 kW lighting per inhabitant
  const farmAreaM2 = crew > 0 && hasFarm ? crew * 18 * Math.sqrt(people.bodyMassKg / 65) : 0;
  const farmPowerW = farmAreaM2 * (starFluxWm2 > 350 ? 280 : 950);
  const internalPowerW = Math.max(450, crew * perPersonW + workLoadW + farmPowerW);

  const cellEff = clampRange(
    typeof readBodyPath(base.body, 'craft.cell') === 'number'
      ? (readBodyPath(base.body, 'craft.cell') as number)
      : 0.16 + 0.28 * people.techLevel,
    0.12,
    0.52,
  );
  const powerPlan = solvePowerSupply(internalPowerW, starFluxWm2, env.eclipseShare, cellEff);
  if (powerPlan.useNuclearReactor && starFluxWm2 < 80) {
    mended.push(`switched primary power to fission/fusion core because starlight flux is ${starFluxWm2.toFixed(1)} W/m2`);
  }

  const parts: WorkPart[] = [];
  let order = 0;
  const stepYears = (idx: number, total: number) => (buildDurationYears * idx) / Math.max(1, total);

  const spinRadiusRaw =
    (readBodyPath(base.body, 'need.radius') as number | undefined) ??
    (readBodyPath(base.body, 'spin.r') as number | undefined) ??
    0;
  const spinGravityRaw =
    (readBodyPath(base.body, 'need.gravity') as number | undefined) ??
    (readBodyPath(base.body, 'spin.g') as number | undefined) ??
    (crew >= 30 && !people.fliesInAir && people.medium === 'air' ? people.homeGravityMs2 * 0.75 : 0);

  let spinState: SpinState | undefined;
  const roomVolumeM3 = Math.max(
    base.family === 'instrument' ? 6 : 24,
    crew * people.roomPerPersonM3 * (designLifeYears > 5 ? 1.8 : 1.0) + farmAreaM2 * 2.6,
  );

  if (spinRadiusRaw > 8 && spinGravityRaw > 0.2) {
    const reqLenM =
      (readBodyPath(base.body, 'need.length') as number | undefined) ??
      Math.max(8, roomVolumeM3 / Math.max(20, 2 * Math.PI * spinRadiusRaw * 4));
    const groundLoad = (readBodyPath(base.body, 'need.ground') as number | undefined) ?? 380;
    const baseMaterial = (() => {
      const rawStrength = readBodyPath(base.body, 'craft.strength');
      if (typeof rawStrength === 'number' && rawStrength > 0) {
        const rawDensity = (readBodyPath(base.body, 'craft.density') as number | undefined) ?? 2800;
        const matched = materialForWorkingStress(rawStrength * 0.95, rawDensity * 1.4, Math.max(people.techLevel, 0.95), people.elements, allowImagined);
        if (matched) return matched;
      }
      return hullMaterial;
    })();
    const isPairedKind = readBodyPath(base.body, 'kind') === 'pair';
    const spinSolved = solveSpinHabitatLaw(
      spinRadiusRaw,
      reqLenM,
      spinGravityRaw,
      pressurePa,
      groundLoad,
      isPairedKind,
      baseMaterial,
      people.techLevel,
      people.elements,
      allowImagined,
    );
    if (!spinSolved.ok) return spinSolved;
    spinState = spinSolved.value.state;
    mended.push(...spinSolved.value.mendedNotes);

    const fluidFillKg =
      people.medium === 'water' ? Math.min(roomVolumeM3 * 1000, 2 * Math.PI * spinState.radiusM * spinState.lengthM * 3.5 * 1000) : 0;
    parts.push({
      id: 'spin-ring-0',
      kind: 'spin-ring',
      label: spinState.pairedCounterRotating ? 'paired counter-rotating habitat drums' : 'centrifugal spin ring',
      reason: `holds ${crew} inhabitants at ${spinState.rimGravityMs2.toFixed(1)} m/s2 (${people.medium} at ${Math.round(pressurePa / 1000)} kPa)`,
      materialId: spinSolved.value.material.id,
      count: spinState.pairedCounterRotating ? 2 : 1,
      offsetM: [0, 0, 0],
      boxM: [2 * spinState.radiusM, spinState.lengthM, 2 * spinState.radiusM],
      spanM: Math.max(2 * spinState.radiusM, spinState.lengthM),
      massKg: spinSolved.value.shellMassKg + fluidFillKg + groundLoad * 2 * Math.PI * spinState.radiusM * spinState.lengthM * (spinState.pairedCounterRotating ? 2 : 1),
      powerInW: crew * perPersonW + workLoadW,
      powerOutW: 0,
      heatInW: crew * perPersonW + workLoadW,
      heatOutW: 0,
      temperatureK: 0.5 * (people.comfortTempRangeK[0] + people.comfortTempRangeK[1]),
      volumeM3: roomVolumeM3,
      areaM2: 2 * Math.PI * spinState.radiusM * spinState.lengthM,
      workingStressPa: spinState.hoopStressPa,
      strengthLimitPa: spinState.materialLimitPa,
      installedOrder: ++order,
      addedAtYears: stepYears(2, 8),
      joints: [
        {
          id: 'joint-spin-truss',
          toPartId: 'truss-0',
          style: people.joinStyle,
          loadN: spinSolved.value.shellMassKg * 0.02 * spinState.rimGravityMs2 + 5000,
          capacityN: Math.max(
            spinSolved.value.material.workingStressPa * 0.04,
            (spinSolved.value.shellMassKg * 0.02 * spinState.rimGravityMs2 + 5000) * 1.8,
          ),
        },
      ],
    });
  } else {
    const spherical = people.medium === 'water' || people.symmetry === 'radial';
    const pieceDiameterM = Math.max(people.doorWidthM * 2.1, people.maxLaunchPieceM);
    const radiusM = spherical
      ? Math.cbrt((3 * roomVolumeM3) / (4 * Math.PI))
      : Math.min(pieceDiameterM * 0.5, Math.max(1.6, Math.cbrt(roomVolumeM3) * 0.38));
    const moduleCount = spherical
      ? Math.max(1, Math.ceil(roomVolumeM3 / ((4 / 3) * Math.PI * Math.min(radiusM, pieceDiameterM) ** 3)))
      : Math.max(1, Math.ceil(roomVolumeM3 / (Math.PI * radiusM * radiusM * Math.max(4, radiusM * 3.4))));
    const eachVolM3 = roomVolumeM3 / moduleCount;
    const modRadiusM = spherical ? Math.cbrt((3 * eachVolM3) / (4 * Math.PI)) : radiusM;
    const modLenM = spherical ? 2 * modRadiusM : eachVolM3 / (Math.PI * modRadiusM * modRadiusM);
    const wallM = solvePressureHullWallM(pressurePa, modRadiusM, spherical, hullMaterial);
    const areaEachM2 = spherical
      ? 4 * Math.PI * modRadiusM * modRadiusM
      : 2 * Math.PI * modRadiusM * modLenM + 2 * Math.PI * modRadiusM * modRadiusM;
    const dryHullKg = moduleCount * areaEachM2 * wallM * hullMaterial.densityKgM3 * 1.38;
    const fluidMassKg =
      crew > 0
        ? people.medium === 'water'
          ? roomVolumeM3 * 1000
          : (roomVolumeM3 * pressurePa) / (287.05 * 293)
        : 0;
    const workingStressPa = ((spherical ? 0.5 : 1) * pressurePa * modRadiusM) / wallM;

    parts.push({
      id: 'hull-0',
      kind: 'hull',
      label: spherical ? 'pressurized fluid spheres' : 'pressurized hull modules',
      reason: crew > 0
        ? `encloses ${Math.round(roomVolumeM3)} m3 of ${people.medium} at ${Math.round(pressurePa / 1000)} kPa for ${crew} crew (doors ${people.doorWidthM.toFixed(1)}x${people.doorHeightM.toFixed(1)} m)`
        : 'houses avionics and instruments',
      materialId: hullMaterial.id,
      count: moduleCount,
      offsetM: [0, 0, 0],
      boxM: [2 * modRadiusM * Math.ceil(Math.sqrt(moduleCount)), modLenM * Math.ceil(Math.sqrt(moduleCount)), 2 * modRadiusM],
      spanM: Math.max(2 * modRadiusM, modLenM * Math.ceil(Math.sqrt(moduleCount))),
      massKg: dryHullKg + fluidMassKg,
      powerInW: crew * perPersonW + workLoadW,
      powerOutW: 0,
      heatInW: crew * perPersonW + workLoadW,
      heatOutW: 0,
      temperatureK: crew > 0 ? 0.5 * (people.comfortTempRangeK[0] + people.comfortTempRangeK[1]) : 285,
      volumeM3: roomVolumeM3,
      areaM2: moduleCount * areaEachM2,
      workingStressPa,
      strengthLimitPa: hullMaterial.workingStressPa,
      installedOrder: ++order,
      addedAtYears: stepYears(1, 8),
      joints: [
        {
          id: 'joint-hull-truss',
          toPartId: 'truss-0',
          style: people.joinStyle,
          loadN: Math.max(1200, dryHullKg * 0.05),
          capacityN: Math.max(hullMaterial.workingStressPa * 0.02, Math.max(1200, dryHullKg * 0.05) * 1.8),
        },
      ],
    });
  }

  if (farmAreaM2 > 0) {
    const farmVolM3 = farmAreaM2 * 2.4;
    const farmMassKg = farmAreaM2 * (people.medium === 'water' ? 190 : 85);
    const farmSideM = Math.sqrt(farmAreaM2);
    parts.push({
      id: 'farm-0',
      kind: 'farm',
      label: people.medium === 'water' ? 'kelp and reef tanks' : 'closed-loop garden decks',
      reason: `recycles food and oxygen over ${Math.round(farmAreaM2)} m2 for ${crew} inhabitants`,
      materialId: hullMaterial.id,
      count: Math.max(1, Math.ceil(farmAreaM2 / 240)),
      offsetM: [0, 6, 0],
      boxM: [farmSideM, 3.2, farmSideM],
      spanM: farmSideM,
      massKg: farmMassKg,
      powerInW: farmPowerW,
      powerOutW: 0,
      heatInW: farmPowerW,
      heatOutW: 0,
      temperatureK: 295,
      volumeM3: farmVolM3,
      areaM2: farmAreaM2,
      strengthLimitPa: hullMaterial.workingStressPa,
      installedOrder: ++order,
      addedAtYears: stepYears(4, 8),
      joints: [
        {
          id: 'joint-farm-truss',
          toPartId: 'truss-0',
          style: people.joinStyle,
          loadN: farmMassKg * 0.2,
          capacityN: Math.max(hullMaterial.workingStressPa * 0.015, farmMassKg * 0.36),
        },
      ],
    });
  }

  if (crew > 0) {
    const waterDepthCreditM = people.medium === 'water' ? Math.cbrt(roomVolumeM3) * 0.45 : 0;
    const shieldColKgM2 = requiredRadiationShieldColumnKgM2(
      crew,
      Math.min(designLifeYears, 12),
      env.placement.magnetosphereProtected,
      people.radiationHardness,
      people.medium,
      waterDepthCreditM,
      shieldMaterial,
    );
    if (shieldColKgM2 > 1) {
      const refugeAreaM2 = Math.max(18, Math.pow(crew * people.roomPerPersonM3 * 0.35, 2 / 3) * 6);
      const shieldMassKg = shieldColKgM2 * refugeAreaM2;
      const shieldThickM = shieldColKgM2 / shieldMaterial.densityKgM3;
      const sideM = Math.sqrt(refugeAreaM2 / 6);
      parts.push({
        id: 'shield-0',
        kind: 'shield',
        label: 'ray and flare storm shield',
        reason: `provides ${Math.round(shieldColKgM2)} kg/m2 cosmic-ray and solar-flare column outside atmosphere`,
        materialId: shieldMaterial.id,
        count: 1,
        offsetM: [0, 0, 2],
        boxM: [sideM + 2 * shieldThickM, sideM + 2 * shieldThickM, sideM + 2 * shieldThickM],
        spanM: sideM + 2 * shieldThickM,
        massKg: shieldMassKg,
        powerInW: 0,
        powerOutW: 0,
        heatInW: 0,
        heatOutW: 0,
        temperatureK: 280,
        volumeM3: refugeAreaM2 * shieldThickM,
        areaM2: refugeAreaM2,
        strengthLimitPa: shieldMaterial.workingStressPa,
        installedOrder: ++order,
        addedAtYears: stepYears(3, 8),
        joints: [],
      });
    }
  }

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
    parts.push({
      id: 'collector-0',
      kind: 'collector',
      label: 'starlight collector wings',
      reason: `gathers ${Math.round(internalPowerW / 1000)} kW at ${(env.distanceToStarM / ASTRONOMICAL_UNIT_M).toFixed(2)} AU (flux ${Math.round(starFluxWm2)} W/m2, eclipse ${(env.eclipseShare * 100).toFixed(0)}%)`,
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

  if (base.wants.includes('gather-light') || base.wants.includes('grow') || people.senses.sight > 0.6 && spinState !== undefined) {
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

  const prePropSums = sumWorkParts(parts);
  // source: src/makers/made/core/src/craft/size.rs Need.to == "high" sounding-rocket burnout speed and ship.rs need.speed / need.burn
  const deltaVAskedMs = (() => {
    const rawSpeed = readBodyPath(base.body, 'need.speed');
    if (typeof rawSpeed === 'number' && rawSpeed > 0) return rawSpeed;
    const rawTo = readBodyPath(base.body, 'need.to');
    const rawMore = readBodyPath(base.body, 'need.more');
    if (typeof rawMore === 'number' && rawMore > 0) {
      if (rawTo === 'high') {
        return Math.sqrt(2 * STANDARD_GRAVITY_MS2 * rawMore) * 1.25;
      }
      return rawMore;
    }
    if (base.family === 'ship') return 3400;
    return Math.max(45, env.stationKeepingDeltaVMsPerYear * Math.min(designLifeYears, 10));
  })();

  const rawPushAccelMs2 = readBodyPath(base.body, 'need.push');
  const baseBurnDurationS = (() => {
    if (typeof rawPushAccelMs2 === 'number' && rawPushAccelMs2 > 0) {
      return Math.max(60, deltaVAskedMs / rawPushAccelMs2);
    }
    const rawBurnDays = readBodyPath(base.body, 'need.burn');
    if (typeof rawBurnDays === 'number' && rawBurnDays > 0) return Math.max(60, rawBurnDays * 86400);
    const rawDays = readBodyPath(base.body, 'need.days');
    if (typeof rawDays === 'number' && rawDays > 10) return Math.max(900, rawDays * 0.1 * 86400);
    return base.family === 'ship' ? 900 : 7200;
  })();

  let propulsion: PropulsionSummary | undefined;
  const drives = availableDrivesFor(people.techLevel, people.elements, allowImagined, false);
  const requestedDriveTag = readBodyPath(base.body, 'craft.drive');
  const rawFuelList = readBodyPath(base.body, 'craft.fuel');
  const primaryFuelTag = Array.isArray(rawFuelList) && typeof rawFuelList[0] === 'string' ? rawFuelList[0] : undefined;
  const chosenDrive = (() => {
    if (requestedDriveTag === 'anti') return drives.find(d => d.id === 'antimatter-pion') ?? driveForSpeed(drives, deltaVAskedMs) ?? drives[0]!;
    if (requestedDriveTag === 'fusion') {
      return (
        drives.find(d => d.id === (deltaVAskedMs > 1.0e6 ? 'interstellar-fusion' : 'fusion-torch')) ??
        drives.find(d => d.id === 'interstellar-fusion') ??
        drives[drives.length - 1]!
      );
    }
    if (requestedDriveTag === 'pulse') return drives.find(d => d.id === 'nuclear-pulse') ?? driveForSpeed(drives, deltaVAskedMs) ?? drives[0]!;
    if (requestedDriveTag === 'nuclear') return drives.find(d => d.id === 'nuclear-thermal') ?? driveForSpeed(drives, deltaVAskedMs) ?? drives[0]!;
    if (requestedDriveTag === 'electric') return drives.find(d => d.id === 'solar-electric') ?? driveForSpeed(drives, deltaVAskedMs) ?? drives[0]!;
    if (requestedDriveTag === 'sail') return drives.find(d => d.id === 'solar-sail') ?? driveForSpeed(drives, deltaVAskedMs) ?? drives[0]!;
    if (requestedDriveTag === 'beam') return drives.find(d => d.id === 'laser-beam-sail') ?? driveForSpeed(drives, deltaVAskedMs) ?? drives[0]!;
    if (requestedDriveTag === 'bent') return drives.find(d => d.id === 'rule-bent') ?? driveForSpeed(drives, deltaVAskedMs) ?? drives[0]!;
    if (primaryFuelTag === 'alcohol') return drives.find(d => d.id === 'alcohol-lox') ?? drives[0]!;
    if (primaryFuelTag === 'kero') return drives.find(d => d.id === 'kerosene-lox') ?? drives[0]!;
    if (primaryFuelTag === 'methane') return drives.find(d => d.id === 'methane-lox') ?? drives[0]!;
    if (primaryFuelTag === 'hydrogen') return drives.find(d => d.id === 'hydrogen-lox') ?? drives[0]!;
    if (primaryFuelTag === 'storable') return drives.find(d => d.id === 'storable-hypergolic') ?? drives[0]!;
    if (primaryFuelTag === 'solid') return drives.find(d => d.id === 'solid-grain') ?? drives[0]!;
    if (primaryFuelTag === 'nuclear') return drives.find(d => d.id === 'nuclear-thermal') ?? drives[0]!;
    if (base.family !== 'ship') {
      return (
        drives.find(d => d.id === 'solar-electric') ??
        drives.find(d => d.id === 'storable-hypergolic') ??
        drives[0]!
      );
    }
    if (deltaVAskedMs <= 12000) {
      return (
        drives.find(d => d.id === 'nuclear-thermal') ??
        drives.find(d => d.id === 'methane-lox') ??
        drives.find(d => d.id === 'kerosene-lox') ??
        drives[0]!
      );
    }
    return driveForSpeed(drives, deltaVAskedMs) ?? drives[0]!;
  })();
  // source: Stuhlinger 1964 Ion Propulsion for Space Flight power-limited rocket max acceleration a_max = 2 * alpha / ve
  const powerLimitedMinBurnS = chosenDrive.propellantless
    ? 60
    : (deltaVAskedMs * chosenDrive.vacExhaustMs) / Math.max(1, 0.55 * chosenDrive.enginePowerPerKgW);
  const burnDurationS =
    chosenDrive.id === 'solar-sail'
      ? Math.max(baseBurnDurationS, deltaVAskedMs / (3e-4 * starFluxWm2 / 1361))
      : chosenDrive.id === 'laser-beam-sail'
        ? Math.max(baseBurnDurationS, deltaVAskedMs / 25)
        : Math.max(baseBurnDurationS, powerLimitedMinBurnS);
  const stageCountFromFuel = Array.isArray(rawFuelList) && rawFuelList.length > 0 ? rawFuelList.length : undefined;
  const payloadForPropKg = Math.max(120, prePropSums.massKg);
  const rocketRes = solveRocketBudget(
    chosenDrive,
    {
      payloadKg: payloadForPropKg,
      deltaVMs: deltaVAskedMs,
      burnDurationS,
      surfaceGravityMs2: 0,
      surfaceLaunch: false,
      sinkTempK: env.sinkTempK,
      starFluxWm2,
      hullTechFactor: clampRange(1.25 - 0.55 * people.techLevel, 0.55, 1.25),
      radiatorKgPerM2: 7.5,
      stages:
        stageCountFromFuel ??
        (base.family === 'ship' && deltaVAskedMs > chosenDrive.vacExhaustMs * 1.9 ? 2 : 1),
    },
    allowImagined,
  );
  if (!rocketRes.ok) return rocketRes;
  const rb = rocketRes.value;
  propulsion = {
    driveId: rb.driveId,
    stages: rb.stages,
    deltaVMs: deltaVAskedMs,
    exhaustVelocityMs: rb.exhaustVelocityMs,
    propellantMassKg: rb.propellantMassKg,
    tankVolumeM3: rb.tankVolumeM3,
    thrustN: rb.thrustN,
    deliveredMomentumNs: rb.deliveredMomentumNs,
  };

  if (rb.propellantMassKg > 0.5) {
    const tankRadiusM = Math.max(0.45, Math.cbrt((3 * rb.tankVolumeM3) / (8 * Math.PI)));
    const tankLenM = Math.max(1.0, rb.tankVolumeM3 / (Math.PI * tankRadiusM * tankRadiusM));
    parts.push({
      id: 'tank-0',
      kind: 'tank',
      label: `${chosenDrive.name} propellant tanks`,
      reason: `holds ${Math.round(rb.propellantMassKg)} kg (${rb.tankVolumeM3.toFixed(1)} m3) for ${Math.round(deltaVAskedMs)} m/s delta-v`,
      materialId: hullMaterial.id,
      count: rb.stages,
      offsetM: [0, -14, 0],
      boxM: [2 * tankRadiusM, tankLenM, 2 * tankRadiusM],
      spanM: Math.max(2 * tankRadiusM, tankLenM),
      massKg: rb.tankMassKg + rb.propellantMassKg,
      powerInW: 0,
      powerOutW: 0,
      heatInW: 0,
      heatOutW: 0,
      temperatureK: 190,
      volumeM3: rb.tankVolumeM3,
      areaM2: 2 * Math.PI * tankRadiusM * tankLenM,
      strengthLimitPa: hullMaterial.workingStressPa,
      installedOrder: ++order,
      addedAtYears: stepYears(2, 8),
      joints: [],
    });
  }

  parts.push({
    id: 'engine-0',
    kind: 'engine',
    label: `${chosenDrive.name} thrusters`,
    reason: `delivers ${Math.round(rb.thrustN)} N thrust and ${rb.deliveredMomentumNs.toExponential(2)} N*s impulse`,
    materialId: hullMaterial.id,
    count: Math.max(2, people.symmetry === 'five' ? 5 : 4),
    offsetM: [0, -17, 0],
    boxM: [2.2, 3.0, 2.2],
    spanM: 3.0,
    massKg: Math.max(18, rb.engineMassKg),
    powerInW: 0,
    powerOutW: 0,
    heatInW: base.family === 'ship' ? rb.wasteHeatW * 0.05 : 0,
    heatOutW: 0,
    temperatureK: rb.radiatorTempK,
    volumeM3: Math.max(1.5, rb.engineMassKg / 450),
    areaM2: 8,
    strengthLimitPa: hullMaterial.workingStressPa,
    installedOrder: ++order,
    addedAtYears: stepYears(2, 8),
    joints: [],
  });

  const preTruss = sumWorkParts(parts);
  const backboneLenM = Math.max(12, preTruss.maxSpanM * 1.12);
  const trussWidthM = Math.max(1.2, backboneLenM * 0.04);
  const trussMassKg = Math.max(35, preTruss.massKg * 0.032);
  const trussJoints: PartJoint[] = parts.map(p => {
    const loadN = Math.max(500, p.massKg * 0.04);
    return {
      id: `truss-to-${p.id}`,
      toPartId: p.id,
      style: people.joinStyle,
      loadN,
      capacityN: Math.max(5000, hullMaterial.workingStressPa * 0.05, loadN * 1.8),
    };
  });
  parts.push({
    id: 'truss-0',
    kind: 'truss',
    label: `${people.joinStyle} spine truss`,
    reason: `ties ${parts.length + 1} modules across ${Math.round(backboneLenM)} m without bending under burn or spin loads`,
    materialId: hullMaterial.id,
    count: 1,
    offsetM: [0, 0, 0],
    boxM: [trussWidthM, backboneLenM, trussWidthM],
    spanM: backboneLenM,
    massKg: trussMassKg,
    powerInW: 0,
    powerOutW: 0,
    heatInW: 0,
    heatOutW: 0,
    temperatureK: 270,
    volumeM3: trussWidthM * trussWidthM * backboneLenM * 0.12,
    areaM2: 4 * trussWidthM * backboneLenM * 0.25,
    strengthLimitPa: hullMaterial.workingStressPa,
    installedOrder: 1,
    addedAtYears: 0,
    joints: trussJoints,
  });

  let totalHeatBeforeRadiatorW = 0;
  let totalPowerConsumedW = 0;
  for (const part of parts) {
    totalHeatBeforeRadiatorW += part.heatInW;
    totalPowerConsumedW += part.powerInW;
  }

  if (!powerPlan.useNuclearReactor && Math.abs(totalPowerConsumedW - powerPlan.powerOutW) > 1e-6) {
    const idx = parts.findIndex(p => p.id === 'collector-0');
    if (idx >= 0) {
      const col = parts[idx]!;
      const scale = totalPowerConsumedW / Math.max(1e-6, col.powerOutW);
      const extraHeatW = col.heatInW * (scale - 1);
      totalHeatBeforeRadiatorW += extraHeatW;
      parts[idx] = {
        ...col,
        powerOutW: totalPowerConsumedW,
        areaM2: col.areaM2 * scale,
        massKg: Math.max(1, col.massKg * scale),
        heatInW: col.heatInW * scale,
      };
    }
  } else if (powerPlan.useNuclearReactor && Math.abs(totalPowerConsumedW - powerPlan.powerOutW) > 1e-6) {
    const idx = parts.findIndex(p => p.id === 'collector-reactor-0');
    if (idx >= 0) {
      const core = parts[idx]!;
      const scale = totalPowerConsumedW / Math.max(1e-6, core.powerOutW);
      const extraHeatW = core.heatInW * (scale - 1);
      totalHeatBeforeRadiatorW += extraHeatW;
      parts[idx] = {
        ...core,
        powerOutW: totalPowerConsumedW,
        massKg: Math.max(40, core.massKg * scale),
        heatInW: core.heatInW * scale,
      };
    }
  }

  const preferredRadK =
    (readBodyPath(base.body, 'craft.trad') as number | undefined) ??
    (people.medium === 'water' ? 284 : 305);
  const radRes = solveRadiatorBalance(totalHeatBeforeRadiatorW, preferredRadK, env.sinkTempK);
  if (!radRes.ok) return radRes;
  const rad = radRes.value;
  if (rad.radiatorTempK > preferredRadK + 1) {
    mended.push(`raised radiator temperature from ${Math.round(preferredRadK)} K to ${Math.round(rad.radiatorTempK)} K above sink ${Math.round(env.sinkTempK)} K`);
  }
  const radWings = 2;
  const radSpanM = Math.max(1.5, Math.sqrt((rad.areaM2 / radWings) * 2.8));
  const radWidthM = Math.max(0.8, rad.areaM2 / (radWings * radSpanM));
  parts.push({
    id: 'radiator-0',
    kind: 'radiator',
    label: 'edge-on black-body radiator fins',
    reason: `radiates ${Math.round(rad.heatOutW / 1000)} kW as gray body (eps=${RADIATOR_EMISSIVITY}) at ${Math.round(rad.radiatorTempK)} K into ${Math.round(env.sinkTempK)} K sink`,
    materialId: hullMaterial.id,
    count: radWings,
    offsetM: [0, 0, -radSpanM * 0.55],
    boxM: [radWidthM, 0.2, radSpanM * 2],
    spanM: radSpanM * 2,
    massKg: Math.max(8, rad.areaM2 * 6.8),
    powerInW: 0,
    powerOutW: 0,
    heatInW: 0,
    heatOutW: rad.heatOutW,
    temperatureK: rad.radiatorTempK,
    volumeM3: rad.areaM2 * 0.02,
    areaM2: rad.areaM2,
    strengthLimitPa: hullMaterial.workingStressPa,
    installedOrder: ++order,
    addedAtYears: stepYears(2, 8),
    joints: [],
  });

  const totals = sumWorkParts(parts);
  const dryMassKg = Math.max(1, totals.massKg - rb.propellantMassKg);
  const boundingBoxM: Vector3 = totals.boxM;
  const collectorPart = parts.find(p => p.id === 'collector-0');
  const collectorAreaM2 = collectorPart ? collectorPart.areaM2 : 0;

  const thermal: ThermalBalance = {
    starFluxWm2,
    eclipseShare: env.eclipseShare,
    sinkTempK: env.sinkTempK,
    radiatorTempK: rad.radiatorTempK,
    internalPowerW: totals.powerOutW,
    absorbedSunlightW: collectorAbsorbedHeatW,
    totalHeatInW: totals.heatInW,
    totalHeatOutW: totals.heatOutW,
    radiatorAreaM2: rad.areaM2,
    collectorAreaM2,
  };

  const workImagined =
    base.imagined ||
    people.imagined ||
    chosenDrive.imagined ||
    parts.some(p => p.materialId === 'long-carbon-nanotube' || p.materialId === 'hoopstuff');

  return succeeded({
    id: `${base.id}-${(base.seed >>> 0).toString(16)}`,
    address,
    name: base.name,
    family: base.family,
    subKind: base.sourceGroup,
    want: base.wants[0] ?? 'live',
    peopleId: people.id,
    seed: base.seed,
    foundedMoment,
    buildDurationYears,
    designLifeYears,
    keptByPeople: people.activeAtMoment,
    abandonedAfterYears: people.activeAtMoment ? undefined : buildDurationYears + designLifeYears * 0.6,
    crewCapacity: crew,
    berthCount,
    medium: people.medium,
    internalPressurePa: pressurePa,
    placement: env.placement,
    parts,
    totalDryMassKg: dryMassKg,
    totalWetMassKg: totals.massKg,
    totalVolumeM3: totals.volumeM3,
    boundingBoxM,
    spanM: totals.maxSpanM,
    powerGeneratedW: totals.powerOutW,
    powerConsumedW: totals.powerInW,
    heatInW: totals.heatInW,
    heatOutW: totals.heatOutW,
    dimmedStarlightW: collectorAreaM2 * starFluxWm2,
    spin: spinState,
    thermal,
    propulsion,
    recipe: base.recipe ?? untouched(`${base.sourceGroup}:${base.id}`),
    mended,
    madeCoreLine: madeCoreAskForBase(base),
    imagined: workImagined,
    brokenRule: base.brokenRule ?? chosenDrive.brokenRule,
  });
}

export interface BaseAuditReport {
  readonly baseId: string;
  readonly family: SpaceDesignBase['family'];
  readonly sourceGroup: SpaceDesignBase['sourceGroup'];
  readonly imagined: boolean;
  readonly result: Result<SpaceWorkRecord, SpaceWorkFault>;
}

export function auditSpaceBase(base: SpaceDesignBase, allowImagined: boolean): BaseAuditReport {
  const peopleLookup = peopleSmallFaceFromBase(base.peopleId);
  const defaultPeople = listKnownBasePeoples().find(p => !p.imagined) ?? listKnownBasePeoples()[0];
  const basePeople = peopleLookup.ok ? peopleLookup.value : defaultPeople;
  if (!basePeople) {
    return {
      baseId: base.id,
      family: base.family,
      sourceGroup: base.sourceGroup,
      imagined: base.imagined,
      result: failed({ kind: 'unknown-base', id: base.peopleId }),
    };
  }
  const elevatedPeople: PeopleSmallFace = {
    ...basePeople,
    techLevel: Math.max(basePeople.techLevel, base.imagined ? 0.98 : 0.93),
  };
  const sunFlux = (readBodyPath(base.body, 'place.sun') as number | undefined) ?? 1361;
  const distM = Math.sqrt(SOLAR_LUMINOSITY_W / (4 * Math.PI * Math.max(10, sunFlux)));
  const sinkK = (readBodyPath(base.body, 'place.sink') as number | undefined) ?? 200;
  const shade = clampRatio((readBodyPath(base.body, 'place.shade') as number | undefined) ?? 0.32);

  const placement: OrbitalPlacement = {
    hostBodyId: 'audit-world',
    orbitUse: 'low',
    orbit: { a: 6.78e6, e: 0.001, inc: 0.4, node: 0, peri: 0, phase: 0 },
    altitudeM: 4.1e5,
    orbitalRadiusM: 6.78e6,
    periodS: 5560,
    airDensityAtOrbitKgM3: 1e-12,
    scaleHeightM: 58000,
    magnetosphereProtected: true,
  };

  const result = synthesizeSpaceWorkParts(
    base,
    elevatedPeople,
    {
      starLuminosityW: SOLAR_LUMINOSITY_W,
      distanceToStarM: distM,
      eclipseShare: shade,
      sinkTempK: sinkK,
      placement,
      stationKeepingDeltaVMsPerYear: 28,
    },
    `audit/${base.sourceGroup}/${base.id}`,
    0n,
    3,
    25,
    allowImagined,
  );
  return {
    baseId: base.id,
    family: base.family,
    sourceGroup: base.sourceGroup,
    imagined: base.imagined,
    result,
  };
}
