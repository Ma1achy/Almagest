// source: OURS, seconds in which a finer level that comes late passes in over the one that stood for it
export const ARRIVES_S = 0.4;
// source: OURS, a slow frame counts for no more than this
const LONGEST_STEP_S = 0.1;
// source: OURS, the share of an arrival that goes by in a frame; with no time told it is all there at once
export const arrivalStep = (nowS: number | undefined, beforeS: number | undefined) =>
  nowS === undefined || beforeS === undefined ? Infinity : Math.min(LONGEST_STEP_S, Math.max(0, nowS - beforeS)) / ARRIVES_S;
// source: OURS, less than this is the rounding of the steps' sum, far under one step of the finest clock
const ROUNDING = 1e-6;
export const shareAfter = (share: number, step: number) => {
  const after = share + step;
  return after > 1 - ROUNDING ? 1 : after < ROUNDING ? 0 : after;
};
