import * as det from '../../../../../core/math/det';
import { failed, succeeded, type Result } from '../../../../../core/result';
import { defaultCosmology } from '../../../../../core/physics/cosmology';
import { PC_PER_KPC } from '../../../../../core/physics/frames/coordinates';
import { atomicMassU, fromMetalsPerH, inventory, type Inventory } from '../../../../../universe/elements';
import { solarPerH } from '../../../../../universe/time/solar';
import { spacing, TIDE } from '../../../../../universe/address/field';
import type { Answer, AnswerFault, Face, PlaceAsked, Take } from '../../../../../universe/address/faces';
import { WHOLE_UNIVERSE } from '../../../../../universe/address/place-key';
import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import { ALL_ELEMENTS, elementIndex, mixture } from '../../physics/elements';
import { reading, type GalaxyVerbAsk, type GalaxyVerbFault } from '../../physics/reading';
import type { BetweenGalaxies } from '../gives';
import {
  KG_M3_PER_MSUN_PC3,
  M_S2_PER_KMS2_PER_KPC,
  type GalaxyLawsError,
  type Kelvin,
  type Megaparsecs,
  type MicroGauss,
  type SolarMasses,
  type Vec3Mpc,
} from '../types';

export type WebEnvironmentKind = 'void' | 'sheet' | 'filament' | 'knot';
export type WebCosmology = Pick<ReturnType<typeof defaultCosmology>, 'numbers' | 'baryonShare' | 'hubbleKmSPerMpc' | 'meanSolarPerMpc3' | 'expansion' | 'r200Kpc'>;

export interface WebClusterNeighbour {
  readonly haloMassMsun: SolarMasses;
  readonly distanceMpc: Megaparsecs;
}

export interface WebPlaceInput {
  readonly pointMpc: Vec3Mpc;
  readonly matterOverMean: number;
  readonly shape: WebEnvironmentKind | string;
  readonly redshiftZ: number;
  readonly linearGrowth: number;
  readonly firstOrderPullMpc: Vec3Mpc;
  readonly cosmology?: WebCosmology;
  readonly nearestCluster?: WebClusterNeighbour;
}

export interface WebGasState {
  readonly ionisedMsunMpc3: number;
  readonly atomicMsunMpc3: number;
  readonly molecularMsunMpc3: number;
  readonly totalMsunMpc3: number;
  readonly totalKgM3: number;
  readonly hydrogenCm3: number;
  readonly neutralFraction: number;
}

export interface WebLightState {
  readonly uvIonisingRatePerS: number;
  readonly uvPhotonFluxCm2S: number;
  readonly xrayCoolingErgSCm3: number;
  readonly lymanAlphaErgSCm3: number;
  readonly totalBolometricLsunMpc3: number;
}

export interface WebPlaceState {
  readonly pointMpc: Vec3Mpc;
  readonly redshiftZ: number;
  readonly matterOverMean: number;
  readonly environment: WebEnvironmentKind;
  readonly darkMatterMsunMpc3: number;
  readonly gas: WebGasState;
  readonly dustMsunMpc3: number;
  readonly warmthK: Kelvin;
  readonly pressurePa: number;
  readonly pressureKPerCm3: number;
  readonly metalsMassShare: number;
  readonly metallicitySolarRatio: number;
  readonly elements: Inventory;
  readonly magneticFieldMicroG: MicroGauss;
  readonly cosmicRayEvCm3: number;
  readonly peculiarGravityMPerS2: readonly [number, number, number];
  readonly peculiarGravityMagnitudeMPerS2: number;
  readonly peculiarPotentialKm2S2: number;
  readonly light: WebLightState;
}

const OTHER_ELEMENTS = ALL_ELEMENTS.filter(e => !(e in atomicMassU));
const OXYGEN_MASS_PER_H_SOLAR = (solarPerH('O') * atomicMassU.O) / atomicMassU.H;

function normaliseShape(raw: string, overdensity: number): WebEnvironmentKind {
  const clean = raw.toLowerCase();
  if (clean.includes('void')) return 'void';
  if (clean.includes('sheet') || clean.includes('wall')) return 'sheet';
  if (clean.includes('filament')) return 'filament';
  if (clean.includes('knot') || clean.includes('node') || clean.includes('cluster')) return 'knot';
  return overdensity < 0.7 ? 'void' : overdensity < 4 ? 'sheet' : overdensity < 80 ? 'filament' : 'knot';
}

function buildWebInventory(metallicitySolar: number, iaOverCc: number): { inventory: Inventory; metalsShare: number } {
  const cc = Math.max(1e-6, metallicitySolar);
  const weights = mixture({ cc, ia: cc * iaOverCc, agb: 0.65 * cc, r: 0.85 * cc });
  const scale = (OXYGEN_MASS_PER_H_SOLAR * cc) / Math.max(1e-30, weights[elementIndex('O')]!);
  const raw = inventory(() => 0);
  for (const key of Object.keys(atomicMassU) as (keyof typeof atomicMassU)[]) {
    if (key === 'H' || key === 'He') continue;
    raw[key] = key === 'Li'
      ? (solarPerH('Li') * cc * atomicMassU.Li) / atomicMassU.H
      : weights[elementIndex(key)]! * scale;
  }
  raw.rest = OTHER_ELEMENTS.reduce((sum, e) => sum + weights[elementIndex(e)]!, 0) * scale;
  const inv = fromMetalsPerH(raw);
  const metalsShare = Math.max(0, 1 - inv.H - inv.He);
  return { inventory: inv, metalsShare };
}

// source: Haardt & Madau 2012 ApJ 746 125 metagalactic HI photoionisation rate Gamma_HI(z) in s^-1
export function extragalacticUvIonisingRatePerS(redshiftZ: number): number {
  const z = Math.max(0, redshiftZ);
  if (z > 12) return 1e-18;
  const rise = det.pow((1 + z), 3.4);
  const cut = 1 + det.pow((Math.max(0, 1 + z) / 2.9), 5.2);
  const reionTail = z > 5.5 ? det.exp(-1.6 * (z - 5.5)) : 1;
  return 2.3e-14 * (rise / cut) * 1.42 * reionTail;
}

export function webBetweenAt(input: WebPlaceInput): Result<WebPlaceState, GalaxyLawsError> {
  if (
    !input.pointMpc.every(Number.isFinite) ||
    !input.firstOrderPullMpc.every(Number.isFinite) ||
    !Number.isFinite(input.matterOverMean) ||
    !Number.isFinite(input.redshiftZ) ||
    !Number.isFinite(input.linearGrowth)
  ) {
    return failed({ kind: 'bad-coordinates', where: 'web', values: [...input.pointMpc] });
  }

  const z = Math.max(0, input.redshiftZ);
  const aInv = 1 + z;
  const overdensity = Math.max(0.02, input.matterOverMean);
  const env = normaliseShape(input.shape, overdensity);
  const cosmos = input.cosmology ?? defaultCosmology();
  const { baryonShare, hubbleKmSPerMpc, numbers: { matterShare } } = cosmos;

  // source: comoving matter density times (1 + z)^3 gives proper density.
  const meanMatterProperMsunMpc3 = cosmos.meanSolarPerMpc3 * det.whole(aInv, 3);
  let totalMatterMsunMpc3 = meanMatterProperMsunMpc3 * overdensity;
  let icmBaryonAddMsunMpc3 = 0;
  let icmTempK = 0;

  if (input.nearestCluster && input.nearestCluster.haloMassMsun >= 3e12 && input.nearestCluster.distanceMpc >= 0) {
    const m200 = input.nearestCluster.haloMassMsun;
    const hz = cosmos.expansion(z);
    const r200Mpc = cosmos.r200Kpc(m200, z) / PC_PER_KPC;
    const rCoreMpc = 0.12 * r200Mpc;
    const x = input.nearestCluster.distanceMpc / Math.max(1e-4, rCoreMpc);
    if (input.nearestCluster.distanceMpc < 2.2 * r200Mpc) {
      // source: Pratt et al. 2009 A&A 498 361 beta = 2/3 intracluster gas profile with f_gas ~ 0.125
      const fGasIcm = 0.125 * Math.min(1, det.pow((m200 / 1e14), 0.12));
      const norm = 4 * Math.PI * det.whole(rCoreMpc, 3) * 3.85;
      icmBaryonAddMsunMpc3 = ((fGasIcm * m200) / norm) * det.whole((1 + x * x), -1) * det.exp(-(det.whole((input.nearestCluster.distanceMpc / (1.5 * r200Mpc)), 3)));
      totalMatterMsunMpc3 += icmBaryonAddMsunMpc3 / baryonShare;
      // source: Arnaud, Pointecouteau & Pratt 2005 A&A 441 893 M-T relation kT ~ 4.2 keV (M / 3e14)^(2/3) E(z)^(2/3)
      icmTempK = 4.87e7 * det.pow(((m200 * hz) / 3e14), (2 / 3)) * det.pow((1 + det.whole((input.nearestCluster.distanceMpc / r200Mpc), 2)), -0.32);
    }
  }

  const darkMatterMsunMpc3 = totalMatterMsunMpc3 * (1 - baryonShare);
  const totalGasMsunMpc3 = totalMatterMsunMpc3 * baryonShare;
  const totalGasMsunPc3 = totalGasMsunMpc3 * 1e-18;
  const totalKgM3 = totalGasMsunPc3 * KG_M3_PER_MSUN_PC3;
  // source: primordial + slightly enriched IGM hydrogen mass fraction X_H ~ 0.75 -> n_H = rho_gas * X_H / m_p
  const hydrogenCm3 = Math.max(1e-10, totalGasMsunPc3 * 30.38);

  // source: Hui & Gnedin 1997 MNRAS 292 27 photoionised IGM temperature-density relation T = T0 (1+delta)^(gamma-1), plus Martizzi et al. 2019 WHIM/ICM shock heating
  const t0IgmK = 5200 * (1 + 0.9 * det.exp(-(det.whole(((z - 2.2) / 1.4), 2))));
  const photoIgmK = t0IgmK * det.pow(Math.min(overdensity, 20), 0.55);
  const whimWeight = overdensity > 3 ? 1 - det.exp(-(det.pow(((overdensity - 3) / 14), 1.2))) : 0;
  const whimShockK = 4.5e4 * det.pow(overdensity, 0.68);
  const webShockedK = photoIgmK * (1 - whimWeight) + Math.max(photoIgmK, whimShockK) * whimWeight;
  const warmthK = Math.max(webShockedK, icmTempK);

  // source: case-A hydrogen recombination alpha_A(T) ~ 4.2e-13 (T / 1e4)^-0.72 cm^3/s vs Haardt & Madau 2012 UVB + collisional ionisation
  const gammaUv = extragalacticUvIonisingRatePerS(z);
  const alphaRecomb = 4.2e-13 * det.pow((Math.max(100, warmthK) / 1e4), -0.72);
  const collisionalRate = warmthK > 1.5e4 ? 5.85e-11 * Math.sqrt(warmthK) * det.exp(-157809 / warmthK) * hydrogenCm3 : 0;
  const selfShield = hydrogenCm3 > 3e-3 ? det.exp(-(det.pow((hydrogenCm3 / 1e-2), 0.6))) : 1;
  const neutralRatio = (alphaRecomb * hydrogenCm3) / Math.max(1e-22, gammaUv * selfShield + collisionalRate + alphaRecomb * hydrogenCm3);
  const neutralFraction = Math.min(0.95, Math.max(1e-9, neutralRatio));
  const molecularFraction = hydrogenCm3 > 0.1 && warmthK < 300 ? Math.min(0.2, det.pow((hydrogenCm3 / 10), 1.5)) : 0;
  const atomicFraction = Math.max(0, neutralFraction * (1 - molecularFraction));
  const ionisedFraction = Math.max(0, 1 - atomicFraction - molecularFraction);

  const gas: WebGasState = {
    ionisedMsunMpc3: totalGasMsunMpc3 * ionisedFraction,
    atomicMsunMpc3: totalGasMsunMpc3 * atomicFraction,
    molecularMsunMpc3: totalGasMsunMpc3 * molecularFraction,
    totalMsunMpc3: totalGasMsunMpc3,
    totalKgM3,
    hydrogenCm3,
    neutralFraction,
  };

  // source: Simcoe et al. 2004 ApJ 606 92 IGM metallicity vs overdensity & Urban et al. 2017 MNRAS 470 4583 uniform ~0.3 Z_sun ICM floor
  const webMetallicitySolar = Math.min(0.32, 3.2e-4 * det.pow(overdensity, 0.78));
  const icmShare = icmBaryonAddMsunMpc3 / Math.max(1e-12, totalGasMsunMpc3);
  const metallicitySolarRatio = Math.max(1e-4, webMetallicitySolar * (1 - icmShare) + 0.3 * icmShare);
  const iaRatio = 0.35 + 0.55 * icmShare;
  const { inventory: elemInventory, metalsShare } = buildWebInventory(metallicitySolarRatio, iaRatio);

  // source: Menard et al. 2010 MNRAS 405 1025 intergalactic dust Omega_dust ~ 1e-6, thermally sputtered above 1e6 K (Draine & Salpeter 1979)
  const sputteringSurvival = det.exp(-(det.whole((warmthK / 9e5), 2)));
  const dustMsunMpc3 = totalGasMsunMpc3 * metalsShare * 0.28 * sputteringSurvival;

  // source: fully ionised primordial+metal plasma mean molecular weight mu ~ 0.59 -> n_tot ~ 2.27 * n_H
  const totalParticlesCm3 = hydrogenCm3 * (1.08 + 1.19 * ionisedFraction);
  const pressureKPerCm3 = totalParticlesCm3 * warmthK;
  // source: Boltzmann constant k_B = 1.380649e-23 J/K and 1 cm^-3 = 1e6 m^-3 -> P(Pa) = 1.380649e-17 * (P/k_B in K/cm^3)
  const pressurePa = 1.380649e-17 * pressureKPerCm3;

  // source: Vernstrom et al. 2021 MNRAS 505 4178 filament fields ~0.03 uG and Bonafede et al. 2010 A&A 513 A30 Coma ICM B ~ B0 (n_e / 3e-3)^(2/3)
  const electronCm3 = hydrogenCm3 * ionisedFraction * 1.16;
  const magneticFieldMicroG = 4.7 * det.pow((Math.max(1e-9, electronCm3) / 3e-3), (2 / 3));

  // source: accretion shock & cluster cosmic-ray energy density ~1.5% of WHIM/ICM thermal energy density (Brunetti & Jones 2014 IJMPD 23 1430007)
  const thermalEvCm3 = 1.5 * pressureKPerCm3 * 8.617333e-5;
  const shockEfficiency = overdensity > 2 ? 0.015 * Math.min(1, det.pow((overdensity / 25), 0.4)) : 4e-4;
  const cosmicRayEvCm3 = Math.max(1e-7, thermalEvCm3 * shockEfficiency);

  // source: Peebles 1980 §14 linear cosmological Poisson-Zel'dovich relation g_pec = (3/2) Omega_m0 H0^2 (1+z)^2 D(z) Psi^(1)
  const accelFactorKms2PerKpcPerMpc = 1.5 * matterShare * ((hubbleKmSPerMpc * hubbleKmSPerMpc) / PC_PER_KPC) * aInv * aInv * input.linearGrowth;
  const accelFactorMPerS2PerMpc = accelFactorKms2PerKpcPerMpc * M_S2_PER_KMS2_PER_KPC;
  const gx = accelFactorMPerS2PerMpc * input.firstOrderPullMpc[0];
  const gy = accelFactorMPerS2PerMpc * input.firstOrderPullMpc[1];
  const gz = accelFactorMPerS2PerMpc * input.firstOrderPullMpc[2];
  const gMag = det.hypot(gx, gy, gz);
  const dispMagMpc = det.hypot(...input.firstOrderPullMpc);
  const peculiarPotentialKm2S2 = -1.5 * matterShare * hubbleKmSPerMpc * hubbleKmSPerMpc * aInv * input.linearGrowth * dispMagMpc * Math.max(0.5, dispMagMpc);

  // source: Sutherland & Dopita 1993 ApJS 88 253 thermal bremsstrahlung + Fe/O X-ray line cooling above 3e5 K
  const xrayCoolingCoeff = warmthK > 2e5
    ? (1.42e-27 * Math.sqrt(warmthK) + 1.8e-23 * metallicitySolarRatio * det.pow((warmthK / 1e6), -0.65)) * det.exp(-2e5 / warmthK)
    : 0;
  const xrayCoolingErgSCm3 = electronCm3 * hydrogenCm3 * xrayCoolingCoeff;
  const lymanAlphaErgSCm3 = electronCm3 * hydrogenCm3 * ionisedFraction * alphaRecomb * 1.63e-11 * 0.68;
  // source: 1 Mpc^3 = 2.937999e73 cm^3 and L_sun = 3.828e33 erg/s -> (erg/s/cm^3) to (L_sun/Mpc^3) = 7.675023e39
  const totalBolometricLsunMpc3 = (xrayCoolingErgSCm3 + lymanAlphaErgSCm3) * 7.675023e39;
  // source: mean HI photoionisation cross-section near threshold ~ 2.1e-18 cm^2
  const uvPhotonFluxCm2S = gammaUv / 2.1e-18;

  return succeeded({
    pointMpc: input.pointMpc,
    redshiftZ: z,
    matterOverMean: overdensity,
    environment: env,
    darkMatterMsunMpc3,
    gas,
    dustMsunMpc3,
    warmthK,
    pressurePa,
    pressureKPerCm3,
    metalsMassShare: metalsShare,
    metallicitySolarRatio,
    elements: elemInventory,
    magneticFieldMicroG,
    cosmicRayEvCm3,
    peculiarGravityMPerS2: [gx, gy, gz],
    peculiarGravityMagnitudeMPerS2: gMag,
    peculiarPotentialKm2S2,
    light: {
      uvIonisingRatePerS: gammaUv,
      uvPhotonFluxCm2S,
      xrayCoolingErgSCm3,
      lymanAlphaErgSCm3,
      totalBolometricLsunMpc3,
    },
  });
}

const pitchMpc = spacing(TIDE);

export function betweenGalaxies(take: Take): Face<BetweenGalaxies> {
  return { async of(asked): Promise<Answer<BetweenGalaxies>> {
    const web = await take('web');
    if (!web.ok) return web;
    const around = await web.value.of(asked);
    if (!around.ok) return around;
    const environment = around.value.environment?.bind(around.value);
    if (!environment) return failed({ kind: 'part-not-in-yet', what: 'dated conditions between galaxies' });
    return succeeded({ gas(pointMpc): Answer<WebPlaceState> {
      if (!pointMpc.every(Number.isFinite)) return reading(failed({ kind: 'bad-coordinates', where: 'web', values: pointMpc }));
      const input = environment(pointMpc, pitchMpc);
      return input.ok ? reading(webBetweenAt({ ...input.value, pointMpc })) : input;
    } });
  } };
}

type BetweenSample = (site: { readonly point: { readonly webMpc?: Vec3 } }) => number | string;

export function betweenFields(sayFault: (fault: AnswerFault) => string) {
  function mapped(family: 'chemistry' | 'physics', key: string, name: string, unit: string, read: (state: WebPlaceState) => number) {
    return {
      id: 'universe.' + key, name, unit, family, scale: 'universe', shape: 'web', colour: 'powers of ten',
      range: 'sample', state: 'used', finest: `${pitchMpc} Mpc`, cost: 'one web sample', source: 'Between galaxies',
      reads: [], faces: ['between-galaxies'], async from(asked: PlaceAsked, take: Take): Promise<Answer<BetweenSample>> {
        const face = await take('between-galaxies');
        if (!face.ok) return face;
        const place = await face.value.of(asked);
        if (!place.ok) return place;
        return succeeded(site => {
          if (!site.point.webMpc) return 'Choose a point in the cosmic web.';
          const state = place.value.gas(site.point.webMpc);
          return state.ok ? read(state.value) : sayFault(state.error);
        });
      },
    } as const;
  }
  return [
    mapped('chemistry', 'gas', 'Gas density', 'kg/m³', state => state.gas.totalKgM3),
    mapped('physics', 'heat', 'Gas temperature', 'K', state => state.warmthK),
    mapped('chemistry', 'elements', 'Share of elements heavier than helium', 'mass share', state => state.metalsMassShare),
  ];
}

export const betweenVerb = {
  name: 'between-galaxies', calculates: true, inputs: 'x:number:Mpc y:number:Mpc z:number:Mpc',
  example: 'between-galaxies 0 0 0', help: 'Read gas, temperature and elements at X Y Z in universe megaparsecs.',
  async answer({ args, moment, take }: GalaxyVerbAsk): Promise<Result<WebPlaceState, GalaxyVerbFault>> {
    const [xMpc, yMpc, zMpc] = args.map(Number);
    if (args.length !== 3 || args.some(word => !word.trim()) || ![xMpc, yMpc, zMpc].every(Number.isFinite)) {
      return failed({ kind: 'usage', say: 'Give three finite coordinates in megaparsecs.' });
    }
    const face = await take('between-galaxies');
    if (!face.ok) return face;
    const at = await face.value.of({ address: WHOLE_UNIVERSE, moment });
    return at.ok ? at.value.gas([xMpc!, yMpc!, zMpc!]) : at;
  },
};
