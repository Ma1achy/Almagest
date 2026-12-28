import { succeeded, type Result } from '../../../../core/result';
import type { SpaceWorkFault } from '../faults';
import type { SpaceDesignBase } from './bases';
import { readBodyPath } from './body-path';
import {
  requiredRadiationShieldColumnKgM2,
  solvePowerSupply,
  solvePressureHullWallM,
  solveSpinHabitatLaw,
} from './laws';
import { materialForWorkingStress, type StructuralMaterial } from './materials';
import type { SpinState, WorkPart } from './parts';
import type { PeopleSmallFace } from './people-face';
import type { SynthesisEnvironment } from './synthesize';
import { clampRange } from '../units';

export interface HabitatPartsResult {
  readonly parts: WorkPart[];
  readonly order: number;
  readonly spinState: SpinState | undefined;
  readonly internalPowerW: number;
  readonly farmAreaM2: number;
  readonly powerPlan: ReturnType<typeof solvePowerSupply>;
}

export function buildHabitatParts(
  base: SpaceDesignBase,
  people: PeopleSmallFace,
  env: SynthesisEnvironment,
  hullMaterial: StructuralMaterial,
  shieldMaterial: StructuralMaterial,
  starFluxWm2: number,
  crew: number,
  perPersonW: number,
  workLoadW: number,
  pressurePa: number,
  buildDurationYears: number,
  designLifeYears: number,
  allowImagined: boolean,
  mended: string[],
): Result<HabitatPartsResult, SpaceWorkFault> {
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
        ? `encloses ${Math.round(roomVolumeM3)} m3 of ${people.medium} at ${Math.round(pressurePa / 1000)} kPa ` +
          `for ${crew} crew (doors ${people.doorWidthM.toFixed(1)}x${people.doorHeightM.toFixed(1)} m)`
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

  return succeeded({ parts, order, spinState, internalPowerW, farmAreaM2, powerPlan });
}
