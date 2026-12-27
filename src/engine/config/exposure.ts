import type { AutoExposureConfig } from '../camera/camera-optics';

export const EXPOSURE: AutoExposureConfig = {
  "enabled": false,
  "meteringMode": "matrix",
  "lowPercentile": 0.45,
  "highPercentile": 0.985,
  "targetKeyLuminance": 0.24,
  "minExposureMult": 0.18,
  "maxExposureMult": 6.5,
  "manualExposureMult": 1
};

export const AUTO_EXPOSURE_HIST_BINS = 64;
export const AUTO_EXPOSURE_MIN_LOG2 = -14.0;
export const AUTO_EXPOSURE_MAX_LOG2 = 8.0;
