import { expExact, lnExact, sqrtExact } from './random';

// credit: Andy Weir, Project Hail Mary (Astrophage, Taumoeba, Petrova line); plasma-origin variant by the owner.
export const INVENTED = [
  'energy kept as neutrino mass',
  'a plasma that holds itself together inside a cool shell',
  'heat turned into one narrow line at 25.984 um, given off by one face',
] as const;

// source: CODATA 2018 / IAU 2015 nominal solar and SI constants.
export const PHYSICS = {
  speedOfLightMps: 299792458,
  planckConstantJs: 6.62607015e-34,
  boltzmannConstantJK: 1.380649e-23,
  stefanBoltzmannWm2K4: 5.670374419e-8,
  gravitationM3KgS2: 6.6743e-11,
  astronomicalUnitM: 1.495978707e11,
  parsecM: 3.0856775814913673e16,
  lightYearM: 9.4607304725808e15,
  julianYearS: 31557600,
  dayS: 86400,
  barPa: 1e5,
  petrovaWavelengthM: 25.984e-6,
  firstPassLineWavelengthM: 26e-6,
  co2BandShortUm: 4.26,
  co2BandLongUm: 15.0,
} as const;

// source: IAU 2015 Resolution B3 nominal solar conversion constants.
export const SOLAR = {
  luminosityW: 3.828e26,
  massKg: 1.98841e30,
  radiusM: 6.957e8,
  temperatureK: 5772,
} as const;

export interface CellKind {
  readonly radiusM: number;
  readonly coatThicknessM: number;
  readonly leaves: number;
  readonly leafGapM: number;
  readonly shellTemperatureK: number;
  readonly driveLineWavelengthM: number;
  readonly driveLineWidthRatio: number;
  readonly storeMassOverShell: number;
  readonly driveShare: number;
}

// source: cloud/star-life first-pass reference cell (store = 1 coat mass) kept for numerical parity with petrova-old.json.
export const FIRST_PASS_CELL: CellKind = {
  radiusM: 5e-6,
  coatThicknessM: 1e-7,
  leaves: 4,
  leafGapM: 2.5e-7,
  shellTemperatureK: 370,
  driveLineWavelengthM: PHYSICS.firstPassLineWavelengthM,
  driveLineWidthRatio: 1 / 300,
  storeMassOverShell: 1,
  driveShare: 1,
};

// source: owner's brief part 3: 10 um carbon-onion shell (~0.06 ng, 370 K), 1.5 MJ neutrino store (~16.69 ng, ~16.75 ng full), 25.984 um Petrova line.
const GRAPHITE_ONION_DENSITY_KG_M3 = 1910;
const BASE_COAT_MASS_KG = 4 * Math.PI * 5e-6 * 5e-6 * 1e-7 * GRAPHITE_ONION_DENSITY_KG_M3;
const OWNER_STORE_CAPACITY_J = 1.5e6;
const OWNER_STORE_MASS_RATIO = OWNER_STORE_CAPACITY_J / (BASE_COAT_MASS_KG * PHYSICS.speedOfLightMps ** 2);

export const ASTROPHAGE_CELL: CellKind = {
  radiusM: 5e-6,
  coatThicknessM: 1e-7,
  leaves: 4,
  leafGapM: 2.5e-7,
  shellTemperatureK: 370,
  driveLineWavelengthM: PHYSICS.petrovaWavelengthM,
  driveLineWidthRatio: 1 / 300,
  storeMassOverShell: OWNER_STORE_MASS_RATIO,
  driveShare: 1,
};

export const cellShadowM2 = (cell: CellKind = ASTROPHAGE_CELL): number => Math.PI * cell.radiusM * cell.radiusM;

// source: turbostratic carbon-onion density ~1910 kg/m3 (graphite 2200 kg/m3 less interlayer curvature folds), giving 6.00e-14 kg (0.06 ng).
export const coatMassKg = (cell: CellKind = ASTROPHAGE_CELL): number =>
  4 * Math.PI * cell.radiusM * cell.radiusM * cell.coatThicknessM * GRAPHITE_ONION_DENSITY_KG_M3;

export const storeCapacityJ = (cell: CellKind = ASTROPHAGE_CELL): number =>
  cell.storeMassOverShell * coatMassKg(cell) * PHYSICS.speedOfLightMps ** 2;

export const cellMassKg = (fullness01: number, cell: CellKind = ASTROPHAGE_CELL): number => {
  const clamped = Math.min(1, Math.max(0, fullness01));
  return coatMassKg(cell) * (1 + clamped * cell.storeMassOverShell);
};

// source: Planck spectral radiance B_lambda(T) = 2 h c^2 / (lambda^5 (exp(h c / (lambda k_B T)) - 1)), W m-2 sr-1 m-1.
export function planckRadiance(wavelengthM: number, temperatureK: number): number {
  if (!(wavelengthM > 0) || !(temperatureK > 0)) return 0;
  const exponent = PHYSICS.planckConstantJs * PHYSICS.speedOfLightMps / (wavelengthM * PHYSICS.boltzmannConstantJK * temperatureK);
  if (exponent > 600) return 0;
  return 2 * PHYSICS.planckConstantJs * PHYSICS.speedOfLightMps ** 2 / (wavelengthM ** 5 * (expExact(exponent) - 1));
}

// source: Stefan-Boltzmann law over spherical shell 4 pi r^2 sigma T^4.
export const shellHeatW = (cell: CellKind = ASTROPHAGE_CELL): number =>
  4 * Math.PI * cell.radiusM * cell.radiusM * PHYSICS.stefanBoltzmannWm2K4 * cell.shellTemperatureK ** 4;

// source: solid-angle dilution factor 2 (1 - cos alpha) / sin^2 alpha for a spherical absorber at distance dM from star of radius starRadiusM.
export function starIntakeW(starLuminosityW: number, starRadiusM: number, distanceM: number, cell: CellKind = ASTROPHAGE_CELL): number {
  const ratio = Math.min(1, starRadiusM / Math.max(distanceM, starRadiusM));
  const surfaceFluxWm2 = starLuminosityW / (4 * Math.PI * starRadiusM * starRadiusM);
  return cellShadowM2(cell) * surfaceFluxWm2 * 2 * (1 - sqrtExact(1 - ratio * ratio));
}

// source: radiation pressure force on a totally absorbing sphere L pi r^2 / (4 pi d^2 c) divided by mass.
export function radiationPushMps2(
  starLuminosityW: number,
  distanceM: number,
  fullness01 = 0,
  cell: CellKind = ASTROPHAGE_CELL,
): number {
  const fluxWm2 = starLuminosityW / (4 * Math.PI * distanceM * distanceM);
  const forceN = fluxWm2 * cellShadowM2(cell) / PHYSICS.speedOfLightMps;
  return forceN / cellMassKg(fullness01, cell);
}

export const gravityAtDistanceMps2 = (starMassKg: number, distanceM: number): number =>
  PHYSICS.gravitationM3KgS2 * starMassKg / (distanceM * distanceM);

// source: radiation force over gravitational pull, independent of distance d.
export function liftRatio(
  starLuminosityW: number,
  starMassKg: number,
  fullness01 = 0,
  cell: CellKind = ASTROPHAGE_CELL,
): number {
  return (starLuminosityW * cell.radiusM * cell.radiusM) /
    (4 * PHYSICS.gravitationM3KgS2 * starMassKg * PHYSICS.speedOfLightMps * cellMassKg(fullness01, cell));
}

export const feastRadiusM = (starLuminosityW: number, cell: CellKind = ASTROPHAGE_CELL): number =>
  sqrtExact(starLuminosityW * cellShadowM2(cell) / (4 * Math.PI * shellHeatW(cell)));

export function feedDays(
  starLuminosityW: number,
  starRadiusM: number,
  coverShare = 0,
  cell: CellKind = ASTROPHAGE_CELL,
): number {
  const netGainW = Math.max(1e-12, starIntakeW(starLuminosityW, starRadiusM, starRadiusM, cell) - shellHeatW(cell));
  return storeCapacityJ(cell) / netGainW / PHYSICS.dayS / Math.max(0.05, 1 - coverShare);
}

export const warmYears = (cell: CellKind = ASTROPHAGE_CELL): number =>
  storeCapacityJ(cell) / shellHeatW(cell) / PHYSICS.julianYearS;

// source: Huygens obliquity pattern 3 / (16 pi) (1 + cos theta)^2 for sub-wavelength 10 um emitter at 26 um; integral over 4 pi sr is 1, mean cosine is 1/2.
export const DRIVE_GRIP = 0.5;
export const driveLobePerSr = (directionCosine: number): number =>
  3 / (16 * Math.PI) * (1 + directionCosine) ** 2;

export const drivePowerW = (accelerationMps2: number, massKg: number): number =>
  accelerationMps2 * massKg * PHYSICS.speedOfLightMps / DRIVE_GRIP;

export const driveThrustN = (powerW: number): number =>
  DRIVE_GRIP * powerW / PHYSICS.speedOfLightMps;

export const velocityReachOverC = (massStoreShare: number): number =>
  DRIVE_GRIP * lnExact(1 + massStoreShare);

export function crossingFlight(distanceM: number, accelerationMps2: number): {
  readonly durationS: number;
  readonly peakSpeedMps: number;
  readonly massShareSpent: number;
} {
  const durationS = 2 * sqrtExact(distanceM / accelerationMps2);
  const peakSpeedMps = 0.5 * accelerationMps2 * durationS;
  const massShareSpent = expExact(2 * peakSpeedMps / (DRIVE_GRIP * PHYSICS.speedOfLightMps)) - 1;
  return { durationS, peakSpeedMps, massShareSpent };
}

export const cellCountForCover = (coverShare: number, starRadiusM: number, cell: CellKind = ASTROPHAGE_CELL): number =>
  coverShare * 4 * starRadiusM * starRadiusM / (cell.radiusM * cell.radiusM);

export const dimmedLuminosity = (luminosity: number, coverShare: number): number =>
  luminosity * (1 - Math.min(1, Math.max(0, coverShare)));

// source: neutral broadband absorber transmits (1 - coverShare) equally at every wavelength.
export const transmittedAtWavelength = (incidentFlux: number, _wavelengthUm: number, coverShare: number): number =>
  incidentFlux * (1 - Math.min(1, Math.max(0, coverShare)));

// source: radiative-equilibrium bare reference T * (1 - (1 - cover)^(1/4)); climate maps receive dimmed light directly instead.
export const bareCoolingReferenceK = (equilibriumK: number, coverShare: number): number =>
  equilibriumK * (1 - sqrtExact(sqrtExact(1 - Math.min(1, Math.max(0, coverShare)))));

// source: chromospheric buoyancy sorting: empty shells have lift ~1 and ride in the upper canopy deck (1.010 R_star), fed cells sink to the lower photospheric deck (1.0005..1.004 R_star), boosted where horizontal magnetic pressure B_t^2 / (2 mu_0) supports charged cells.
export function hungerFloatHeightRadii(
  starLuminosityW: number,
  starMassKg: number,
  fullness01: number,
  horizontalFieldG = 30,
  cell: CellKind = ASTROPHAGE_CELL,
): number {
  const lift = liftRatio(starLuminosityW, starMassKg, fullness01, cell);
  const buoyancyShare = Math.min(1, Math.max(0, lift / (lift + 0.35 * (1 - Math.min(1, lift)))));
  const canopySupport = Math.min(1, Math.max(0, horizontalFieldG) / (Math.max(0, horizontalFieldG) + 45));
  const baseAbovePhotosphere = 0.0008 + 0.0092 * buoyancyShare * (0.65 + 0.35 * canopySupport);
  return 1 + baseAbovePhotosphere;
}
