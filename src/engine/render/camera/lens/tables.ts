import type { LensPrescription, LensSurface } from './prescription';

// source: Mandler / US Patent 2,622,478 50 mm f/1.8 6-element Double-Gauss scaled to 50.0 mm EFL
const DOUBLE_GAUSS_50_SURFACES: readonly LensSurface[] = [
  { radiusMm: 29.265, thicknessMm: 3.733, glassIndex: 1.6700, abbeNumber: 47.2, semiDiameterMm: 15.787, coating: 'single-mgf2', referenceNm: 540 },
  { radiusMm: 84.231, thicknessMm: 0.119, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 15.489, coating: 'single-mgf2', referenceNm: 540 },
  { radiusMm: 19.138, thicknessMm: 3.996, glassIndex: 1.6700, abbeNumber: 47.2, semiDiameterMm: 13.305, coating: 'single-mgf2', referenceNm: 560 },
  { radiusMm: 40.480, thicknessMm: 3.252, glassIndex: 1.6990, abbeNumber: 30.1, semiDiameterMm: 11.815, coating: 'uncoated' },
  { radiusMm: 12.659, thicknessMm: 5.664, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 10.227, coating: 'single-mgf2', referenceNm: 550 },
  { radiusMm: Infinity, thicknessMm: 4.468, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 9.575, coating: 'ideal', isStop: true },
  { radiusMm: -14.392, thicknessMm: 1.172, glassIndex: 1.6034, abbeNumber: 38.0, semiDiameterMm: 10.425, coating: 'single-mgf2', referenceNm: 550 },
  { radiusMm: 40.480, thicknessMm: 6.022, glassIndex: 1.6584, abbeNumber: 50.9, semiDiameterMm: 12.163, coating: 'uncoated' },
  { radiusMm: -20.240, thicknessMm: 0.189, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 13.156, coating: 'single-mgf2', referenceNm: 560 },
  { radiusMm: 433.952, thicknessMm: 3.197, glassIndex: 1.7170, abbeNumber: 48.0, semiDiameterMm: 14.148, coating: 'single-mgf2', referenceNm: 540 },
  { radiusMm: -39.447, thicknessMm: 35.853, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 14.148, coating: 'single-mgf2', referenceNm: 540 },
];

// source: Laikin, Lens Design (4th ed.) retrofocus wide-angle form scaled to 24.0 mm f/2.0
const RETROFOCUS_24_SURFACES: readonly LensSurface[] = [
  { radiusMm: 124.612, thicknessMm: 6.231, glassIndex: 1.6204, abbeNumber: 60.3, semiDiameterMm: 42.0, coating: 'multi-coat', referenceNm: 540 },
  { radiusMm: 38.821, thicknessMm: 17.254, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 32.0, coating: 'multi-coat', referenceNm: 540 },
  { radiusMm: 91.063, thicknessMm: 5.272, glassIndex: 1.6204, abbeNumber: 60.3, semiDiameterMm: 28.0, coating: 'multi-coat', referenceNm: 550 },
  { radiusMm: 50.324, thicknessMm: 15.577, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 24.5, coating: 'multi-coat', referenceNm: 550 },
  { radiusMm: 68.297, thicknessMm: 11.982, glassIndex: 1.7725, abbeNumber: 49.6, semiDiameterMm: 22.0, coating: 'multi-coat', referenceNm: 555 },
  { radiusMm: -155.765, thicknessMm: 3.834, glassIndex: 1.6727, abbeNumber: 32.1, semiDiameterMm: 20.5, coating: 'uncoated' },
  { radiusMm: 69.495, thicknessMm: 7.189, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 19.0, coating: 'multi-coat', referenceNm: 555 },
  { radiusMm: Infinity, thicknessMm: 7.189, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 9.298, coating: 'ideal', isStop: true },
  { radiusMm: 86.270, thicknessMm: 11.023, glassIndex: 1.7432, abbeNumber: 49.3, semiDiameterMm: 20.0, coating: 'multi-coat', referenceNm: 545, mouldRingAmplitudeUm: 0.04, mouldRingCycles: 9 },
  { radiusMm: -53.919, thicknessMm: 0.959, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 21.0, coating: 'multi-coat', referenceNm: 545 },
  { radiusMm: 153.369, thicknessMm: 8.148, glassIndex: 1.6968, abbeNumber: 55.5, semiDiameterMm: 23.0, coating: 'multi-coat', referenceNm: 550 },
  { radiusMm: -91.063, thicknessMm: 35.557, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 23.0, coating: 'multi-coat', referenceNm: 550 },
];

// source: Smith, Modern Lens Design, classical telephoto doublet + negative rear group scaled to 135.0 mm f/2.8
const TELEPHOTO_135_SURFACES: readonly LensSurface[] = [
  { radiusMm: 165.879, thicknessMm: 18.850, glassIndex: 1.6204, abbeNumber: 60.3, semiDiameterMm: 27.5, coating: 'multi-coat', referenceNm: 545 },
  { radiusMm: -464.964, thicknessMm: 1.005, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 27.0, coating: 'multi-coat', referenceNm: 545 },
  { radiusMm: 130.693, thicknessMm: 16.337, glassIndex: 1.6204, abbeNumber: 60.3, semiDiameterMm: 25.5, coating: 'multi-coat', referenceNm: 555 },
  { radiusMm: -180.959, thicknessMm: 7.540, glassIndex: 1.6727, abbeNumber: 32.1, semiDiameterMm: 24.0, coating: 'uncoated' },
  { radiusMm: 490.098, thicknessMm: 30.160, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 22.5, coating: 'multi-coat', referenceNm: 555 },
  { radiusMm: Infinity, thicknessMm: 40.213, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 13.671, coating: 'ideal', isStop: true },
  { radiusMm: -145.773, thicknessMm: 7.037, glassIndex: 1.6477, abbeNumber: 33.8, semiDiameterMm: 17.5, coating: 'multi-coat', referenceNm: 550 },
  { radiusMm: 206.092, thicknessMm: 11.059, glassIndex: 1.6968, abbeNumber: 55.5, semiDiameterMm: 18.0, coating: 'uncoated' },
  { radiusMm: -452.398, thicknessMm: 21.814, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 19.0, coating: 'multi-coat', referenceNm: 550 },
];

// source: ESTIMATE, 4-element moulded plastic aspheric smartphone 6.9 mm f/1.8 wide lens
const PHONE_WIDE_7_SURFACES: readonly LensSurface[] = [
  { radiusMm: Infinity, thicknessMm: 0.140, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 1.917, coating: 'ideal', isStop: true },
  { radiusMm: 2.760, thicknessMm: 0.861, glassIndex: 1.5440, abbeNumber: 56.0, semiDiameterMm: 2.292, coating: 'multi-coat', referenceNm: 540, conic: -0.25, mouldRingAmplitudeUm: 0.055, mouldRingCycles: 11 },
  { radiusMm: 13.565, thicknessMm: 0.234, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 2.245, coating: 'multi-coat', referenceNm: 540 },
  { radiusMm: -5.800, thicknessMm: 0.421, glassIndex: 1.6355, abbeNumber: 23.9, semiDiameterMm: 2.245, coating: 'multi-coat', referenceNm: 550 },
  { radiusMm: 5.426, thicknessMm: 0.421, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 2.432, coating: 'multi-coat', referenceNm: 550 },
  { radiusMm: 5.800, thicknessMm: 0.730, glassIndex: 1.5440, abbeNumber: 56.0, semiDiameterMm: 2.947, coating: 'multi-coat', referenceNm: 545, conic: -0.5 },
  { radiusMm: -4.490, thicknessMm: 0.421, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 3.227, coating: 'multi-coat', referenceNm: 545 },
  { radiusMm: 16.839, thicknessMm: 0.515, glassIndex: 1.5440, abbeNumber: 56.0, semiDiameterMm: 4.116, coating: 'multi-coat', referenceNm: 550 },
  { radiusMm: 13.097, thicknessMm: 4.850, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 4.490, coating: 'multi-coat', referenceNm: 550 },
];

// source: Rutten & van Venrooij, Telescope Optics, Maksutov-Cassegrain 500 mm f/8 reflex telephoto
const MIRROR_500_SURFACES: readonly LensSurface[] = [
  { radiusMm: -81.532, thicknessMm: 5.196, glassIndex: 1.5168, abbeNumber: 64.2, semiDiameterMm: 33.572, innerSemiDiameterMm: 11.830, coating: 'multi-coat', referenceNm: 550 },
  { radiusMm: -84.250, thicknessMm: 76.336, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 33.572, innerSemiDiameterMm: 11.830, coating: 'multi-coat', referenceNm: 550 },
  { radiusMm: Infinity, thicknessMm: 0.0, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 32.099, innerSemiDiameterMm: 11.670, coating: 'ideal', isStop: true },
  { radiusMm: -263.780, thicknessMm: -81.532, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 33.572, innerSemiDiameterMm: 10.791, coating: 'ideal', isMirror: true, mirrorReflectance: 0.94 },
  { radiusMm: -155.870, thicknessMm: 99.917, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 15.187, coating: 'ideal', isMirror: true, mirrorReflectance: 0.94 },
  { radiusMm: -175.854, thicknessMm: 2.078, glassIndex: 1.5168, abbeNumber: 64.2, semiDiameterMm: 15.987, coating: 'multi-coat', referenceNm: 550 },
  { radiusMm: 335.721, thicknessMm: 67.104, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 15.987, coating: 'multi-coat', referenceNm: 550 },
];

// source: Kingslake & Johnson, Lens Design Fundamentals, 50 mm f/2.8 Cooke Triplet
const COOKE_TRIPLET_50_SURFACES: readonly LensSurface[] = [
  { radiusMm: 22.192, thicknessMm: 3.287, glassIndex: 1.6204, abbeNumber: 60.3, semiDiameterMm: 10.284, coating: 'single-mgf2', referenceNm: 550 },
  { radiusMm: -439.360, thicknessMm: 6.060, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 10.284, coating: 'single-mgf2', referenceNm: 550 },
  { radiusMm: -22.393, thicknessMm: 1.008, glassIndex: 1.6166, abbeNumber: 36.6, semiDiameterMm: 7.562, coating: 'single-mgf2', referenceNm: 550 },
  { radiusMm: 20.458, thicknessMm: 1.109, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 7.562, coating: 'single-mgf2', referenceNm: 550 },
  { radiusMm: Infinity, thicknessMm: 3.680, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 6.938, coating: 'ideal', isStop: true },
  { radiusMm: 80.338, thicknessMm: 2.974, glassIndex: 1.6204, abbeNumber: 60.3, semiDiameterMm: 9.881, coating: 'single-mgf2', referenceNm: 550 },
  { radiusMm: -18.552, thicknessMm: 42.324, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 9.881, coating: 'single-mgf2', referenceNm: 550 },
];

// source: Kingslake, A History of the Photographic Lens, 85 mm f/1.8 Petzval portrait doublet
const PETZVAL_85_SURFACES: readonly LensSurface[] = [
  { radiusMm: 59.712, thicknessMm: 8.268, glassIndex: 1.5168, abbeNumber: 64.2, semiDiameterMm: 26.2, coating: 'uncoated' },
  { radiusMm: -48.229, thicknessMm: 2.756, glassIndex: 1.6200, abbeNumber: 36.4, semiDiameterMm: 25.5, coating: 'uncoated' },
  { radiusMm: -252.629, thicknessMm: 29.856, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 24.0, coating: 'uncoated' },
  { radiusMm: Infinity, thicknessMm: 29.856, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 15.939, coating: 'ideal', isStop: true },
  { radiusMm: 91.865, thicknessMm: 2.526, glassIndex: 1.6200, abbeNumber: 36.4, semiDiameterMm: 21.0, coating: 'uncoated' },
  { radiusMm: 36.746, thicknessMm: 3.445, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 20.4, coating: 'uncoated' },
  { radiusMm: 39.043, thicknessMm: 6.890, glassIndex: 1.5168, abbeNumber: 64.2, semiDiameterMm: 21.2, coating: 'uncoated' },
  { radiusMm: -97.607, thicknessMm: 27.810, glassIndex: 1.0, abbeNumber: 0, semiDiameterMm: 21.6, coating: 'uncoated' },
];

// source: ESTIMATE, no iris or mould scans. Seeded blade errors 0–1.5% of radius and mould heights 0–0.055 µm span the design records.
export const LENS_PRESCRIPTIONS: Readonly<Record<string, LensPrescription>> = {
  'double-gauss-50': {
    id: 'double-gauss-50',
    name: '50 mm f/1.8 Double-Gauss',
    nominalFocalLengthMm: 50,
    fNumberRange: [1.8, 16],
    sensorWidthMm: 36,
    sensorHeightMm: 24,
    surfaces: DOUBLE_GAUSS_50_SURFACES,
    iris: { bladeCount: 5, bladeRadiusRatio: 4.5, turnDeg: 0, bladeErrorFrac: 0.015, seed: 5018, dustCount: 0, scratchCount: 0 },
  },
  'retrofocus-24': {
    id: 'retrofocus-24',
    name: '24 mm f/2.0 Retrofocus Wide',
    nominalFocalLengthMm: 24,
    fNumberRange: [2.0, 22],
    sensorWidthMm: 36,
    sensorHeightMm: 24,
    surfaces: RETROFOCUS_24_SURFACES,
    iris: { bladeCount: 9, bladeRadiusRatio: 1.6, turnDeg: 10, bladeErrorFrac: 0.008, seed: 2420, dustCount: 0, scratchCount: 0 },
  },
  'telephoto-135': {
    id: 'telephoto-135',
    name: '135 mm f/2.8 Telephoto',
    nominalFocalLengthMm: 135,
    fNumberRange: [2.8, 22],
    sensorWidthMm: 36,
    sensorHeightMm: 24,
    surfaces: TELEPHOTO_135_SURFACES,
    iris: { bladeCount: 8, bladeRadiusRatio: 2.2, turnDeg: 0, bladeErrorFrac: 0.01, seed: 13528, dustCount: 0, scratchCount: 0 },
  },
  'phone-wide-7': {
    id: 'phone-wide-7',
    name: 'Phone 6.9 mm f/1.8 Wide',
    nominalFocalLengthMm: 6.9,
    fNumberRange: [1.8, 1.8],
    sensorWidthMm: 9.8,
    sensorHeightMm: 7.35,
    surfaces: PHONE_WIDE_7_SURFACES,
    iris: { bladeCount: 0, bladeRadiusRatio: 1.0, turnDeg: 0, bladeErrorFrac: 0, seed: 6918, dustCount: 0, scratchCount: 0 },
  },
  'mirror-500': {
    id: 'mirror-500',
    name: '500 mm f/8 Mirror Reflex',
    nominalFocalLengthMm: 500,
    fNumberRange: [8.0, 8.0],
    sensorWidthMm: 36,
    sensorHeightMm: 24,
    surfaces: MIRROR_500_SURFACES,
    iris: { bladeCount: 0, bladeRadiusRatio: 1.0, turnDeg: 0, bladeErrorFrac: 0, seed: 5008, dustCount: 0, scratchCount: 0 },
  },
  'cooke-triplet-50': {
    id: 'cooke-triplet-50',
    name: '50 mm f/2.8 Cooke Triplet',
    nominalFocalLengthMm: 50,
    fNumberRange: [2.8, 22],
    sensorWidthMm: 36,
    sensorHeightMm: 24,
    surfaces: COOKE_TRIPLET_50_SURFACES,
    iris: { bladeCount: 7, bladeRadiusRatio: 5.5, turnDeg: 10, bladeErrorFrac: 0.018, seed: 5028, dustCount: 0, scratchCount: 0 },
  },
  'petzval-85': {
    id: 'petzval-85',
    name: '85 mm f/1.8 Petzval Portrait',
    nominalFocalLengthMm: 85,
    fNumberRange: [1.8, 16],
    sensorWidthMm: 36,
    sensorHeightMm: 24,
    surfaces: PETZVAL_85_SURFACES,
    iris: { bladeCount: 6, bladeRadiusRatio: Infinity, turnDeg: 15, bladeErrorFrac: 0.02, seed: 8518, dustCount: 0, scratchCount: 0 },
  },
};
