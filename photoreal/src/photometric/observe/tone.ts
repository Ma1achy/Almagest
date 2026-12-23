import {lookFor} from '../../graph/looks';
import type {ObsState} from '../types';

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

// Release layers reach asinh(PRESS_STRETCH) at the white level. Fitted to
// the median ESA/Hubble external-galaxy release (tools/tone/metrics.py over
// tools/refs esahubble: median 0.08, floor 0.015, p99.5 0.81): 12 gives an
// inclined disc median 0.10, floor 0.02, p99.5 0.71 (S 10) to 0.83 (S 30).
export const PRESS_STRETCH = 12;
