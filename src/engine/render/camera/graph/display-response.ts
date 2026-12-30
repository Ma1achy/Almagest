export interface DisplayResponse {
  readonly saturation: number;
  readonly peakCrosstalk: number;
  readonly luminanceCrosstalk: number;
  readonly expNumerator: number;
  readonly expDenominator: number;
  readonly powerGamma: number;
  readonly powerHalfPoint: number;
}

// source: cloud/early-universe film.py (develop, curve, vivid).
export const EARLY_UNIVERSE_DISPLAY: DisplayResponse = {
  saturation: 1.35,
  peakCrosstalk: 0.07,
  luminanceCrosstalk: 0,
  expNumerator: 0.35,
  expDenominator: 0.15,
  powerGamma: 0,
  powerHalfPoint: 0,
};

// source: cloud/cmb eye.py (film).
export const RECOMBINATION_DISPLAY: DisplayResponse = {
  saturation: 1.0,
  peakCrosstalk: 0,
  luminanceCrosstalk: 0.015,
  expNumerator: 0,
  expDenominator: 0,
  powerGamma: 1.65,
  powerHalfPoint: 0.32,
};
