import { frequencyWeight } from '../../../../core/physics/light/planck';
import {lookFor} from '../graph/looks';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import {EYE_BANDS, type Hydrogen} from '../../../../core/physics/light/filters/cones';
import { REC709_LUMA } from '../../../../core/physics/light/srgb.twin';
import {bandMean, lineFilterWeight} from '../../../../core/physics/light/gas/recombination';

export type ToneFamily = 'survey' | 'press' | 'photo';

export interface DisplayLevels {
  black: number;
  white: number;
  margin: number;
}

export const DISPLAY_LEVELS: Record<ToneFamily, DisplayLevels> = {
  survey: {black: .02, white: .995, margin: 2},
  press: {black: .02, white: .995, margin: 2},
  photo: {black: 0, white: .995, margin: 2},
};

export function toneFamily(obs: ObsState): ToneFamily {
  if (obs.pressProcessing) return 'press';
  if (obs.cameraPreset === 'ideal_space' || obs.surveyPreset === 'alexa65_rgb') return 'photo';
  return 'survey';
}

export function displayLevels(obs: ObsState): [number, number, number, number] {
  const l = DISPLAY_LEVELS[toneFamily(obs)], look = lookFor(obs);
  return look ? [.02, .995, look.margin, 0] : [l.black, l.white, l.margin, 0];
}

export function lookLevel(obs: ObsState): [number, number, number, number] {
  const look = lookFor(obs);
  return look ? [look.black, Math.min(.6, look.key*(obs.displayGainMult ?? 1))**(1/look.contrast), ...look.stretch] : [0, 0, 0, 0];
}

const LUMA: readonly [number, number, number] = [REC709_LUMA[0]!, REC709_LUMA[1]!, REC709_LUMA[2]!];
const unboosted = new Map<Hydrogen, [number, number, number]>();

export function meterWeights(obs: ObsState): readonly [number, number, number] {
  const gain = lookFor(obs)?.hydrogen ?? 1, known = unboosted.get(gain);
  if (gain === 1) return LUMA;
  if (known) return known;
  const star = (k: number) => EYE_BANDS.map(id => bandMean(id, um => frequencyWeight(um, k))),
    ha = EYE_BANDS.map(id => lineFilterWeight(id, .6563));
  const rows = [star(3500), star(10000), ha].map((v, i) => {
    const y = v.reduce((s, x, j) => s + x*LUMA[j]!, 0);
    return [...v.map(x => (i === 2 ? gain : 1)*x/y), 1];
  });
  for (let i = 0; i < 3; i++) {
    const p = rows[i]!;
    for (let j = 0; j < 3; j++) if (j !== i) { const f = rows[j]![i]!/p[i]!; rows[j] = rows[j]!.map((x, k) => x-f*p[k]!); }
  }
  const weights = rows.map((r, i) => r[3]!/r[i]!) as [number, number, number];
  unboosted.set(gain, weights);
  return weights;
}

// source: fitted to ESA/Hubble releases (tools/measure/tone/metrics.py)
export const PRESS_STRETCH = 12;
