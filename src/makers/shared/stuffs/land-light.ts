// source: PRIOR, up to 2.2 um cloud/planet-land-2 (planet-surfaces/materials.ts), typed there from memory of library spectra; at 5 um one round number a stuff.
export const LAND_UM = [0.35, 0.42, 0.48, 0.55, 0.62, 0.68, 0.75, 0.86, 1.03, 1.25, 1.65, 2.2, 5];
export const LAND_LIGHT = {
  'basalt': { rock: true, sent: [0.045, 0.050, 0.055, 0.060, 0.064, 0.067, 0.070, 0.072, 0.074, 0.080, 0.088, 0.090, 0.05] },
  'sandstone': { rock: true, sent: [0.055, 0.075, 0.095, 0.150, 0.250, 0.290, 0.315, 0.320, 0.330, 0.360, 0.390, 0.360, 0.09] },
  'dust': { rock: false, sent: [0.058, 0.071, 0.088, 0.132, 0.222, 0.276, 0.310, 0.355, 0.370, 0.385, 0.395, 0.390, 0.03] },
  'stained soil': { rock: false, sent: [0.045, 0.062, 0.080, 0.115, 0.160, 0.190, 0.220, 0.265, 0.310, 0.350, 0.390, 0.340, 0.04] },
  'dark sand': { rock: false, sent: [0.035, 0.043, 0.052, 0.068, 0.088, 0.098, 0.104, 0.100, 0.095, 0.102, 0.110, 0.108, 0.05] },
  'shale': { rock: true, sent: [0.085, 0.105, 0.120, 0.138, 0.150, 0.156, 0.162, 0.170, 0.178, 0.190, 0.205, 0.190, 0.07] },
  // source: PRIOR, green leaves and old snow, round numbers.
  'leaves': { rock: false, sent: [0.018, 0.022, 0.027, 0.062, 0.036, 0.026, 0.260, 0.420, 0.430, 0.380, 0.220, 0.100, 0.03] },
  'snow': { rock: false, sent: [0.880, 0.910, 0.920, 0.920, 0.910, 0.900, 0.880, 0.840, 0.740, 0.500, 0.120, 0.100, 0.02] },
  // source: PRIOR, makers/land/terrain-processes/planet-surfaces/materials.ts; at 5 um round numbers.
  'highland': { rock: false, sent: [0.115, 0.155, 0.178, 0.203, 0.226, 0.242, 0.258, 0.278, 0.300, 0.335, 0.395, 0.440, 0.06] },
  'lunar plain': { rock: false, sent: [0.055, 0.070, 0.080, 0.090, 0.099, 0.106, 0.112, 0.116, 0.120, 0.137, 0.162, 0.180, 0.05] },
  'fresh rock': { rock: true, sent: [0.200, 0.255, 0.285, 0.315, 0.340, 0.355, 0.370, 0.372, 0.365, 0.410, 0.460, 0.490, 0.06] },
  'grey-red rock': { rock: true, sent: [0.052, 0.063, 0.074, 0.092, 0.118, 0.131, 0.140, 0.145, 0.138, 0.145, 0.150, 0.145, 0.05] },
  'dry ice': { rock: false, sent: [0.420, 0.500, 0.560, 0.640, 0.720, 0.740, 0.750, 0.745, 0.720, 0.690, 0.600, 0.520, 0.03] },
  'old ice': { rock: true, sent: [0.560, 0.690, 0.760, 0.800, 0.820, 0.825, 0.820, 0.790, 0.680, 0.560, 0.280, 0.240, 0.03] },
  'ice stain': { rock: true, sent: [0.085, 0.130, 0.180, 0.250, 0.345, 0.390, 0.415, 0.480, 0.420, 0.340, 0.180, 0.150, 0.03] },
  'blue ice': { rock: true, sent: [0.560, 0.620, 0.640, 0.590, 0.480, 0.400, 0.300, 0.180, 0.060, 0.030, 0.010, 0.010, 0.02] },
  'lava rock': { rock: true, sent: [0.035, 0.038, 0.041, 0.044, 0.047, 0.049, 0.051, 0.053, 0.055, 0.060, 0.066, 0.068, 0.05] },
  'gravel': { rock: true, sent: [0.120, 0.150, 0.175, 0.205, 0.230, 0.242, 0.250, 0.262, 0.272, 0.285, 0.300, 0.280, 0.06] },
  'sulphur ash': { rock: false, sent: [0.090, 0.150, 0.235, 0.330, 0.370, 0.385, 0.395, 0.400, 0.405, 0.410, 0.415, 0.410, 0.05] },
  // source: PRIOR, cloud/planet-surfaces materials.ts, the first version.
  'first grey-red rock': { rock: true, sent: [0.040, 0.052, 0.066, 0.092, 0.125, 0.140, 0.150, 0.145, 0.138, 0.145, 0.150, 0.145, 0.05] },
  'first dust': { rock: false, sent: [0.045, 0.062, 0.088, 0.155, 0.275, 0.325, 0.350, 0.355, 0.370, 0.385, 0.395, 0.390, 0.03] },
  'first ice stain': { rock: true, sent: [0.120, 0.180, 0.240, 0.330, 0.420, 0.460, 0.480, 0.480, 0.420, 0.340, 0.180, 0.150, 0.03] },
  'shade': { rock: false, sent: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
} as const;
export type LandSubstance = keyof typeof LAND_LIGHT;
export interface Soil { of?: readonly (readonly [LandSubstance, number])[]; sent?: readonly [number, number, number]; water: number }
