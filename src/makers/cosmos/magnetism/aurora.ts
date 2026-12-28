import { childOf, draw } from '../../../core/random/chain';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { gravityM3KgS2 as G } from '../../../core/physics/orbits/period';
import type {
  AuroralOval,
  CrustalAuroraPatch,
  FieldModel,
  MoonFootprint,
  StellarWindSample,
  WorldBubble,
} from './records';
import { ovalBand, ovalPowerW } from './scaling';

function unit3(v: Vector3): Vector3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-12 ? [v[0] / len, v[1] / len, v[2] / len] : [1, 0, 0];
}

// source: src/kinds/cosmos/aurora/magnetism.ts ovalOf + Bertaux et al. 2005 Nature 435, 790 Martian crustal aurora + Clarke et al. 2002 moon footprints
export function auroralOvalOf(
  worldField: FieldModel,
  wind: StellarWindSample,
  bubble: WorldBubble,
  airSpecies: AuroralOval['airSpecies'] = 'air',
  moonFootprints: readonly MoonFootprint[] = [],
): AuroralOval {
  const rP = worldField.radiusM;
  const surfaceG = (G * worldField.profile.massKg) / (rP * rP);
  const scaleLow = 24.8 / Math.max(0.2, surfaceG);
  const altitudeRangeKm: readonly [number, number] = airSpecies === 'hydrogen'
    ? [Math.max(20, 70 * scaleLow), 1330 * scaleLow]
    : airSpecies === 'air'
      ? [80, 480]
      : [90, 300];
  const peakAltitudeKm = airSpecies === 'hydrogen' ? 250 * scaleLow : airSpecies === 'air' ? 115 : 135;

  const s = childOf(worldField.seed, 'land', 3);
  const substormPeriodS = 300 + 1500 * draw(s, 'field.aurora-storm');

  if (bubble.shieldKind === 'magnetosphere') {
    const { storm, open: openDeg, outer: outerDeg, colat: centerDeg } = ovalBand(bubble.magnetopauseRadii, wind.stormDrive);
    const isGiant = worldField.profile.bodyClass === 'gas-giant'
      || worldField.profile.bodyClass === 'sub-neptune'
      || worldField.profile.bodyClass === 'brown-dwarf';
    const widthDeg = (outerDeg - openDeg) * (isGiant ? 0.45 : 0.8);
    const windPowerW = ovalPowerW(bubble.magnetopauseRadii, rP, wind.protonDensityCm3, wind.speedKmS, wind.stormDrive);
    const moonPowerW = moonFootprints.reduce((sum, m) => sum + m.alfvenPowerW, 0);
    const totalPowerW = windPowerW + moonPowerW;
    const areaM2 = Math.max(
      1e6,
      4 * Math.PI * Math.sin((centerDeg * Math.PI) / 180) * rP * rP * ((widthDeg * Math.PI) / 180),
    );
    const energyFluxMwM2 = Math.min(900, (1e3 * totalPowerW) / areaM2);
    const electronEnergyKeV = Math.min(35, Math.max(3, 5 * ((worldField.surfaceEquatorialDipoleT / 3e-5) ** 0.3)));

    return {
      present: true,
      kind: 'global-oval',
      airSpecies,
      magneticAxis: worldField.dipoleAxis,
      polewardColatitudeDeg: openDeg,
      centerColatitudeDeg: centerDeg,
      equatorwardColatitudeDeg: outerDeg,
      widthDeg,
      antisunwardShiftDeg: isGiant ? 1.5 : 4.2 + 0.25 * storm,
      totalPowerW,
      energyFluxMwM2,
      electronEnergyKeV,
      altitudeRangeKm,
      peakAltitudeKm,
      substormPeriodS,
      crustalPatches: [],
      moonFootprints,
    };
  }

  if (worldField.regime === 'crustal-patches' && worldField.profile.surfacePressurePa >= 20) {
    const patches: CrustalAuroraPatch[] = worldField.subsurfaceDipoles.slice(0, 12).map(d => {
      const centerDir = unit3(d.positionM);
      const mNorm = Math.hypot(d.momentTm3[0], d.momentTm3[1], d.momentTm3[2]);
      const fluxScale = Math.min(18, 1.2 * (mNorm / Math.max(1e-12, (0.014 * rP) ** 3 * 1e-6)) * (0.5 + 0.5 * wind.stormDrive));
      return {
        centerDir,
        angularRadiusRad: 0.09,
        peakFluxMwM2: fluxScale,
      };
    });
    const totalPowerW = patches.reduce(
      (sum, p) => sum + (p.peakFluxMwM2 * 1e-3) * Math.PI * ((p.angularRadiusRad * rP) ** 2),
      0,
    );

    return {
      present: patches.length > 0,
      kind: 'crustal-patches',
      airSpecies,
      magneticAxis: [0, 0, 1],
      polewardColatitudeDeg: 0,
      centerColatitudeDeg: 0,
      equatorwardColatitudeDeg: 0,
      widthDeg: 0,
      antisunwardShiftDeg: 0,
      totalPowerW,
      energyFluxMwM2: patches.reduce((m, p) => Math.max(m, p.peakFluxMwM2), 0),
      electronEnergyKeV: 0.4,
      altitudeRangeKm,
      peakAltitudeKm,
      substormPeriodS,
      crustalPatches: patches,
      moonFootprints: [],
    };
  }

  return {
    present: false,
    kind: 'none',
    airSpecies,
    magneticAxis: worldField.dipoleAxis,
    polewardColatitudeDeg: 0,
    centerColatitudeDeg: 0,
    equatorwardColatitudeDeg: 0,
    widthDeg: 0,
    antisunwardShiftDeg: 0,
    totalPowerW: 0,
    energyFluxMwM2: 0,
    electronEnergyKeV: 0,
    altitudeRangeKm,
    peakAltitudeKm,
    substormPeriodS,
    crustalPatches: [],
    moonFootprints: [],
  };
}
