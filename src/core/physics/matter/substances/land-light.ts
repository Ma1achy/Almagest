// source: PRIOR, up to 2.2 um cloud/planet-land-2 (planet-surfaces/materials.ts), typed there from memory of library spectra; at 5 um one round number a stuff. Each number is the light sent
// source: back with the sun 30 degrees from upright, seen from above, over that of a white matte plate: of loose soil physics/matter/hapke.wgsl makes the other directions from it, for rock
// source: it stands for the whole share sent back. Of the spectra typed from memory nobody noted the directions.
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
  // source: the same as the soils of the Moon below: 62231,14 (cals30), 12070,853 (cals32) and 72255,338 (c1ls99)
  'highland': { rock: false, sent: [0.086, 0.107, 0.122, 0.140, 0.154, 0.165, 0.176, 0.186, 0.204, 0.233, 0.279, 0.324, 0.06] },
  'lunar plain': { rock: false, sent: [0.039, 0.048, 0.055, 0.064, 0.072, 0.078, 0.084, 0.087, 0.092, 0.117, 0.148, 0.168, 0.05] },
  'fresh rock': { rock: true, sent: [0.183, 0.222, 0.228, 0.233, 0.237, 0.247, 0.268, 0.255, 0.285, 0.323, 0.336, 0.339, 0.06] },
  // source: PRIOR, makers/land/surfaces/materials.ts; at 5 um round numbers.
  'grey-red rock': { rock: true, sent: [0.052, 0.063, 0.074, 0.092, 0.118, 0.131, 0.140, 0.145, 0.138, 0.145, 0.150, 0.145, 0.05] },
  // source: Johnson, J. R. et al. (2006), Spectrophotometric properties of materials observed by Pancam on the Mars Exploration Rovers, 1. Spirit, doi 10.1029/2005JE002494, and 2.
  // source: Opportunity, doi 10.1029/2006JE002762: their single scattering albedos and two-lobed phase functions at 0.432, 0.601, 0.753 and 1.009 um, worked out by Hapke's law for the sun at
  // source: 30 degrees and the eye above. 'rusty soil' is the mean of 4c, 5c and 6c, soil; 'dusty rock' of 4b, 5b and 6b, rock under
  // source: dust; 'rusty rock' of 4a, 5a and 6a, the greyest rock that was seen; 'rusty sand' of 3b, 7b, 7d and 9a of Opportunity, dark ripples and plains; 'rusty beds' of 2a, 4b and 8a, its
  // source: bedded outcrop. ESTIMATE between those four and beyond 1.009 um, where they follow the bend of 'dust' above
  // source: 'rust dust' has the form of table 2a of Spirit, bright soil in a hollow, and 1.4 times its light, so that dust which hides all under it has .287 over the whole light of the
  // source: sun, near the brightest wide lands on the albedo map of TES (.30; Christensen et al. 2001, Planetary Data System, global_albedo_8ppd)
  'rust dust': { rock: false, sent: [0.071, 0.087, 0.111, 0.175, 0.304, 0.361, 0.396, 0.391, 0.384, 0.399, 0.410, 0.405, 0.03] },
  'rusty soil': { rock: false, sent: [0.025, 0.030, 0.041, 0.075, 0.153, 0.183, 0.202, 0.202, 0.203, 0.211, 0.217, 0.214, 0.04] },
  'rusty sand': { rock: false, sent: [0.029, 0.036, 0.045, 0.071, 0.118, 0.131, 0.138, 0.136, 0.134, 0.139, 0.143, 0.141, 0.05] },
  'rusty rock': { rock: true, sent: [0.033, 0.041, 0.052, 0.086, 0.148, 0.163, 0.171, 0.167, 0.161, 0.168, 0.172, 0.170, 0.05] },
  'dusty rock': { rock: true, sent: [0.031, 0.038, 0.052, 0.098, 0.200, 0.238, 0.261, 0.258, 0.255, 0.265, 0.272, 0.268, 0.05] },
  'rusty beds': { rock: true, sent: [0.051, 0.063, 0.081, 0.135, 0.246, 0.295, 0.324, 0.327, 0.331, 0.344, 0.353, 0.349, 0.09] },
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
  // source: Milliken, R. (2020), RELAB Spectral Library Bundle, NASA Planetary Data System, doi 10.17189/1519032, in the public domain; measured 1989 to 2017 for C. M. Pieters and G. J.
  // source: Taylor on samples that Apollo 11, 12, 16 and 17 brought back:
  // source: 62231,14 (cals30), 12070,853 (cals32), 10084,255 (cals31), the mean of 67511,24 and 67960,36 from the rim of North Ray crater (c1ls128, c1ls130), 12030,132 (cals76), and a chip
  // source: of the boulder 72255,338 (c1ls99); means over 20 nm, and at 5 um a round number
  // source: The two soils of North Ray lie a factor of two apart, .416 and .219 at 0.55 um: 'young highland' is the middle of its kind, and makers/land/surfaces/colour.ts lets the ground
  // source: vary between the two from spot to spot
  'titanium plain': { rock: false, sent: [0.037, 0.043, 0.047, 0.053, 0.058, 0.061, 0.065, 0.066, 0.067, 0.083, 0.104, 0.124, 0.05] },
  'young highland': { rock: false, sent: [0.231, 0.278, 0.298, 0.317, 0.335, 0.352, 0.367, 0.364, 0.380, 0.425, 0.466, 0.486, 0.06] },
  'young plain': { rock: false, sent: [0.085, 0.112, 0.124, 0.136, 0.146, 0.155, 0.165, 0.162, 0.165, 0.201, 0.231, 0.243, 0.05] },
  'shade': { rock: false, sent: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
} as const;
export type LandSubstance = keyof typeof LAND_LIGHT;
export interface Soil { of?: readonly (readonly [LandSubstance, number])[]; sent?: readonly [number, number, number]; water: number }
