import { lightSpeedMS } from '../../../core/physics/constants';
import { ASTROPHAGE_CELL } from '../star-life/constants';
import type { StarLifeFace } from '../star-life/face';
import type { Vec3 } from '../../shared/light/records';
import type { EmitterRecord } from '../../shared/light/adapters/emit/record';

export type StarLifeGlowFace = Pick<StarLifeFace, 'coverMean'> & {
  readonly suitability: Pick<StarLifeFace['suitability'], 'imaginedEnabled'>;
  readonly arc: Pick<StarLifeFace['arc'], 'petrovaPowerOutW' | 'petrovaPowerBackW' | 'petrovaWavelengthM' | 'shellTemperatureK'>;
};

export interface StarLifeGlowParams {
  readonly address: string;
  readonly seed: number;
  readonly starRadiusM: number;
  readonly face: StarLifeGlowFace;
  readonly imaginedEnabled: boolean;
  readonly arcAxis?: Vec3;
}

// credit: Andy Weir, Project Hail Mary (Astrophage Petrova 25.984 um line and 369.565 K shell, makers/life/star-life/constants.ts).
export function starLifeLightEmitters(p: StarLifeGlowParams): readonly EmitterRecord[] {
  if (!p.imaginedEnabled || !p.face.suitability.imaginedEnabled || !(p.face.coverMean > 0)) {
    return [];
  }
  const { arc, coverMean } = p.face;
  const petrovaPowerW = Math.max(0, arc.petrovaPowerOutW + arc.petrovaPowerBackW);
  const shellAreaM2 = 4 * Math.PI * p.starRadiusM * p.starRadiusM * Math.min(1, coverMean);
  const petrovaHz = lightSpeedMS / arc.petrovaWavelengthM;
  // source: ASTROPHAGE_CELL.driveLineWidthRatio = 1/300 (makers/life/star-life/constants.ts).
  const petrovaSigmaHz = petrovaHz * ASTROPHAGE_CELL.driveLineWidthRatio;
  const out: EmitterRecord[] = [];

  if (shellAreaM2 > 0) {
    out.push({
      id: `${p.address}/star-life-shell`,
      address: `${p.address}/star-life-shell`,
      label: 'Star-life carbon shell thermal glow',
      family: 'living-bodies',
      seed: p.seed,
      areaM2: shellAreaM2,
      shape: { form: 'sphere' },
      surfaces: [{
        name: 'Star-life 369.565 K shell thermal emission',
        mechanism: 'Thermostated carbon-coat Planck radiation at 96.415 C (369.565 K)',
        areaShare: 1,
        temperatureK: arc.shellTemperatureK,
        optics: { form: 'substance', substanceId: 'carbon' },
        basis: 'theory',
        source: 'makers/life/star-life/constants.ts ASTROPHAGE_CELL.shellTemperatureK',
      }],
      darkBecause: 'Dark, because star-life shells at 369.565 K emit zero high-energy photons',
      source: 'makers/life/star-life/constants.ts',
    });
  }

  if (petrovaPowerW > 0) {
    out.push({
      id: `${p.address}/star-life-petrova`,
      address: `${p.address}/star-life-petrova`,
      label: 'Star-life Petrova 25.984 um arc line',
      family: 'living-bodies',
      seed: p.seed ^ 0x2598,
      areaM2: Math.max(1, shellAreaM2 * 0.01),
      // source: Huygens one-face lobe DRIVE_GRIP = 0.5 (half-angle ~pi/3 cone along migration arc).
      shape: { form: 'aperture', axis: p.arcAxis ?? [1, 0, 0], halfAngleRad: Math.PI / 3, bipolar: true },
      excitedGroups: [{
        name: 'Petrova 25.984 um migration drive line',
        mechanism: 'Narrow 25.984 um one-face propulsion emission along stellar breeding arc',
        bands: [{
          form: 'line',
          name: 'Petrova 25.984 um line',
          nuCenterHz: petrovaHz,
          sigmaHz: petrovaSigmaHz,
          watts: petrovaPowerW,
          basis: 'theory',
          source: 'makers/life/star-life/constants.ts PHYSICS.petrovaWavelengthM',
        }],
        basis: 'theory',
        source: 'makers/life/star-life/constants.ts',
      }],
      takesOptics: { form: 'clear-gas', source: 'Optically thin Petrova migration stream' },
      darkBecause: 'Dark, because the Petrova drive line emits solely at 25.984 um',
      source: 'makers/life/star-life/constants.ts',
    });
  }

  return out;
}
