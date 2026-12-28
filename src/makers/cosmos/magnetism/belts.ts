import type { Vector3 } from '../../../core/physics/light/sunlight';
import type {
  FieldModel,
  MoonCouplingInput,
  MoonFootprint,
  RadiationBeltModel,
  RadiationBeltZone,
  WorldBubble,
} from './records';
import { fieldAtPoint } from './sample';
import { traceFieldLine } from './trace';

const MU0 = 4e-7 * Math.PI;

function dot3(a: Vector3, b: Vector3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

// source: Goldreich & Lynden-Bell 1969 ApJ 156, 59; Saur et al. 2004; Clarke et al. 2002 Io-Jupiter electrodynamic footprint & plasma torus
export function computeMoonFootprints(
  giantField: FieldModel,
  bubble: WorldBubble,
  moons: readonly MoonCouplingInput[] = [],
): readonly MoonFootprint[] {
  if (bubble.shieldKind !== 'magnetosphere' || !moons.length) return [];
  const out: MoonFootprint[] = [];
  const absSpinS = Math.max(600, Math.abs(giantField.spinPeriodS));
  const omegaGiant = (2 * Math.PI) / absSpinS;

  for (const moon of moons) {
    const distM = Math.hypot(moon.positionM[0], moon.positionM[1], moon.positionM[2]);
    if (distM <= giantField.radiusM * 1.1 || distM >= bubble.magnetopauseRadiusM * 0.95) continue;

    const sample = fieldAtPoint(giantField, moon.positionM, 'all-poles');
    if (!sample.ok || sample.value.magnitudeT <= 1e-11) continue;

    const corotationSpeedMs = omegaGiant * distM;
    const relSpeedMs = Math.abs(corotationSpeedMs - moon.orbitalSpeedMs);
    const conductanceBoost = moon.volcanicOutgassingKgS > 10
      ? 2.2
      : moon.subsurfaceOcean
        ? 1.15
        : 0.45;
    const effectiveRadiusM = moon.radiusM * conductanceBoost;
    // source: Neubauer 1980 JGR 85, 1171 Alfven wing power P ~ (pi * R_eff^2 / mu0) * B^2 * v_rel * M_A (with Alfven Mach M_A ~ 0.25)
    const alfvenPowerW = (Math.PI * effectiveRadiusM * effectiveRadiusM / MU0)
      * (sample.value.magnitudeT ** 2)
      * relSpeedMs
      * 0.25;
    // source: Bagenal & Delamere 2011 JGR 116, A05209 Io plasma torus peak ~2000 cm^-3 at ~1000 kg/s outgassing
    const torusDensityCm3 = moon.volcanicOutgassingKgS > 0
      ? 2000 * ((moon.volcanicOutgassingKgS / 1000) ** 0.75) * ((5.9 * giantField.radiusM / distM) ** 2)
      : 0.5;

    const traced = traceFieldLine(giantField, moon.positionM, {
      level: 'all-poles',
      maxRadiusM: Math.max(distM * 1.5, bubble.magnetopauseRadiusM),
      maxSteps: 420,
    });

    out.push({
      moonId: moon.id,
      moonName: moon.name,
      alfvenPowerW,
      torusDensityCm3,
      orbitLShell: traced.ok ? traced.value.lShell : distM / giantField.radiusM,
      northFootDir: traced.ok ? traced.value.northFootDir : null,
      southFootDir: traced.ok ? traced.value.southFootDir : null,
    });
  }
  return out;
}

// source: Kivelson & Russell 1995 ch. 10 Van Allen inner proton & outer electron belts; Divine & Garrett 1983 Jovian belt scaling
export function radiationBeltsOf(
  worldField: FieldModel,
  bubble: WorldBubble,
  moonFootprints: readonly MoonFootprint[] = [],
): RadiationBeltModel {
  if (bubble.shieldKind !== 'magnetosphere' || bubble.magnetopauseRadii < 1.6) {
    return {
      present: false,
      maxTrappedLShell: 1,
      zones: [],
      doseAtPointSvYr: () => 0,
    };
  }

  const maxTrappedLShell = Math.max(1.3, 0.82 * bubble.magnetopauseRadii);
  const bRatioEarth = Math.max(0.01, worldField.surfaceEquatorialDipoleT / 3.05e-5);
  const zones: RadiationBeltZone[] = [];

  const innerPeakL = Math.min(0.45 * maxTrappedLShell, Math.max(1.35, 1.5 * (bRatioEarth ** 0.08)));
  if (innerPeakL > 1.2 && maxTrappedLShell > 1.8) {
    zones.push({
      name: 'inner-proton',
      peakLShell: innerPeakL,
      innerLShell: 1.12,
      outerLShell: Math.min(maxTrappedLShell, innerPeakL * 1.75),
      // source: Earth inner Van Allen belt unshielded dose ~150-400 Sv/yr, scaling with B_eq^1.1
      peakDoseSvYr: 240 * (bRatioEarth ** 1.05),
      characteristicEnergyMeV: 35 * (bRatioEarth ** 0.35),
    });
  }

  if (maxTrappedLShell > 3.2) {
    const outerPeakL = Math.min(0.68 * maxTrappedLShell, Math.max(3.2, 4.5 * (bRatioEarth ** 0.12)));
    zones.push({
      name: 'outer-electron',
      peakLShell: outerPeakL,
      innerLShell: Math.max(2.2, outerPeakL * 0.62),
      outerLShell: maxTrappedLShell,
      peakDoseSvYr: 180 * (bRatioEarth ** 0.95),
      characteristicEnergyMeV: 2.5 * (bRatioEarth ** 0.25),
    });
  }

  for (const fp of moonFootprints) {
    if (fp.torusDensityCm3 > 10 && fp.orbitLShell > 1.4 && fp.orbitLShell < maxTrappedLShell) {
      zones.push({
        name: 'moon-torus',
        peakLShell: fp.orbitLShell,
        innerLShell: Math.max(1.3, fp.orbitLShell * 0.6),
        outerLShell: Math.min(maxTrappedLShell, fp.orbitLShell * 2.1),
        // source: Divine & Garrett 1983 / Europa ~1970 Sv/yr at L=9.4 fed by Io torus at L=5.9
        peakDoseSvYr: 6200 * (fp.torusDensityCm3 / 2000) * (worldField.surfaceEquatorialDipoleT / 4.2e-4),
        characteristicEnergyMeV: 12,
      });
    }
  }

  const rP = worldField.radiusM;
  const axis = worldField.dipoleAxis;

  return {
    present: zones.length > 0,
    maxTrappedLShell,
    zones,
    doseAtPointSvYr(pointM: Vector3): number {
      const r = Math.hypot(pointM[0], pointM[1], pointM[2]);
      if (r <= rP * 1.01) return 0;
      const pHat: Vector3 = [pointM[0] / r, pointM[1] / r, pointM[2] / r];
      const sinMagLat = dot3(pHat, axis);
      const cos2 = Math.max(0.03, 1 - sinMagLat * sinMagLat);
      const lShell = (r / rP) / cos2;
      if (lShell <= 1.05 || lShell > maxTrappedLShell) return 0;
      const mirrorFactor = cos2 * cos2;
      let totalSvYr = 0;
      for (const z of zones) {
        const width = z.name === 'moon-torus' ? 0.55 : 0.34;
        const logDist = Math.log(lShell / z.peakLShell) / width;
        totalSvYr += z.peakDoseSvYr * Math.exp(-0.5 * logDist * logDist) * mirrorFactor;
      }
      return totalSvYr;
    },
  };
}
