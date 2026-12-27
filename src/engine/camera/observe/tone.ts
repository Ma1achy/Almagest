import {lookFor} from '../graph/looks';
import type {ObsState} from '../../../makers/galaxy/types';
import {EYE_BANDS, type Hydrogen} from '../../../makers/galaxy/physics/cones';
import {bandMean, lineFilterWeight} from '../../../makers/galaxy/physics/gas/light/lines';

// Display levels are set the way the real images are made: black at the
// sky background (a low quantile of the frame's surface brightness, sky
// pedestal excluded) and white a margin above the brightest extended
// light. Families differ only in these parameters, never in code.
export type ToneFamily = 'survey' | 'press' | 'photo';

export interface DisplayLevels {
  /** Quantile of the frame placed at black. */
  black: number;
  /** Quantile of the frame that anchors white. */
  white: number;
  /** White level divided by the white quantile's level. */
  margin: number;
}

export const DISPLAY_LEVELS: Record<ToneFamily, DisplayLevels> = {
  survey: {black: .02, white: .995, margin: 2},
  press: {black: .02, white: .995, margin: 2},
  // A camera renders the scene as exposed; no sky is subtracted.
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

/** The meter's look word: black share, stretched key (0 = no look) and stretch range. */
export function lookLevel(obs: ObsState): [number, number, number, number] {
  const look = lookFor(obs);
  return look ? [look.black, Math.min(.6, look.key*(obs.displayGainMult ?? 1))**(1/look.contrast), ...look.stretch] : [0, 0, 0, 0];
}

const LUMA = [.2126, .7152, .0722] as const;
const unboosted = new Map<Hydrogen, [number, number, number]>();

/**
 * Band weights of the surface brightness that sets the display levels. A look
 * that strengthens hydrogen is metered on the light before that gain: these
 * weights take the gain back out of an H-alpha glow and read stars from 3500 K
 * to 10000 K as the plain weights do.
 */
export function meterWeights(obs: ObsState): readonly [number, number, number] {
  const gain = lookFor(obs)?.hydrogen ?? 1, known = unboosted.get(gain);
  if (gain === 1) return LUMA;
  if (known) return known;
  const star = (k: number) => EYE_BANDS.map(id => bandMean(id, um => 1/(um**3*Math.expm1(14387.769/(um*k))))),
    ha = EYE_BANDS.map(id => lineFilterWeight(id, .6563));
  const rows = [star(3500), star(10000), ha].map((v, i) => {
    const y = v.reduce((s, x, j) => s + x*LUMA[j]!, 0);
    return [...v.map(x => (i === 2 ? gain : 1)*x/y), 1];
  });
  // Gauss-Jordan on the 3 x 3 system.
  for (let i = 0; i < 3; i++) {
    const p = rows[i]!;
    for (let j = 0; j < 3; j++) if (j !== i) { const f = rows[j]![i]!/p[i]!; rows[j] = rows[j]!.map((x, k) => x-f*p[k]!); }
  }
  const weights = rows.map((r, i) => r[3]!/r[i]!) as [number, number, number];
  unboosted.set(gain, weights);
  return weights;
}

// Release layers reach asinh(PRESS_STRETCH) at the white level. Fitted to
// the median ESA/Hubble external-galaxy release (tools/tone/metrics.py over
// tools/refs esahubble: median 0.08, floor 0.015, p99.5 0.81): 12 gives an
// inclined disc median 0.10, floor 0.02, p99.5 0.71 (S 10) to 0.83 (S 30).
export const PRESS_STRETCH = 12;
