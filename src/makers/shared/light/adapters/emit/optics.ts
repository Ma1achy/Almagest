import { atomicMassG } from '../../../../../core/physics/constants';
import { interpolateAt } from '../../../../../core/physics/light/emission/bands';
import { absorbingShare, normalShare } from '../../../../../core/physics/light/front.twin';
import { slab, type Pigment } from '../../../../../core/physics/light/colour/pigment';
import { freeFreeEmissivity } from '../../../../../core/physics/light/gas/freefree';
import {
  WATTS_PER_ERG_S,
  integrateBandWatts,
  narrowLineShare,
  type SpectralBand,
} from '../../../../../core/physics/light/spectrum/bands';
import { boltzmannErgK } from '../../../../../core/physics/constants';
import { H, evOfNu, nuOfUm, umOfNu, type Basis } from '../../../../../core/physics/light/spectrum/domain';
import { kleinNishina, pairOnAtom } from '../../../../../core/physics/light/spectrum/opacity';
import { SUBSTANCES, hasSubstance, substance } from '../../../../../core/physics/matter/substances/index';
import type { Substance } from '../../../../../core/physics/matter/types';
import { unhandled } from '../../../../../core/result';
import { surfaceReflectanceAtNu } from '../../material-law';
import type { ExcitedSpectrum, SurfaceOptics, VolumeOptics } from './record';

export interface SurfaceOpticalSample {
  readonly reflected: number;
  readonly letThrough: number;
  readonly swallowed: number;
  readonly spread: number;
  readonly emissivity: number;
  readonly basis: Basis;
}

export interface VolumeOpticalSample {
  readonly kappaAbsPerM: number;
  readonly kappaScaPerM: number;
  readonly asymmetryG: number;
  readonly basis: Basis;
}

// source: Pure liquid water absorption 1/m (Pope & Fry 1997, Appl. Opt. 36, 8710; makers/land/planet-sites/living/water.ts).
const PURE_WATER_NM_ABS: readonly [number, number][] = [
  [200, 3.0], [250, 0.08], [300, 0.00467], [350, 0.00089], [400, 0.0045],
  [440, 0.00635], [480, 0.0127], [520, 0.0409], [560, 0.0619], [600, 0.2224],
  [650, 0.340], [700, 0.624], [750, 2.5], [800, 2.1], [900, 6.8], [950, 39],
  [1200, 110], [1450, 3100], [1940, 11500], [2950, 1.2e6], [6100, 2.6e5], [10000, 6.4e4],
  [20000, 2.4e5], [100000, 6.3e4], [1e6, 1.1e4],
];

export function pureWaterAbsorptionPerM(
  um: number,
  chlorophyllMgM3 = 0.15,
  cdomPerM = 0.01,
  siltGM3 = 0.05,
): number {
  const nm = um * 1000;
  let pure = PURE_WATER_NM_ABS[PURE_WATER_NM_ABS.length - 1]![1];
  if (nm <= PURE_WATER_NM_ABS[0]![0]) {
    pure = PURE_WATER_NM_ABS[0]![1] * (PURE_WATER_NM_ABS[0]![0] / Math.max(nm, 10)) ** 2;
  } else {
    for (let i = 1; i < PURE_WATER_NM_ABS.length; i++) {
      const [x0, y0] = PURE_WATER_NM_ABS[i - 1]!;
      const [x1, y1] = PURE_WATER_NM_ABS[i]!;
      if (nm <= x1) {
        const t = Math.log(nm / x0) / Math.log(x1 / x0);
        pure = Math.exp(Math.log(y0) + t * Math.log(y1 / y0));
        break;
      }
    }
  }
  // source: Phytoplankton chlorophyll & CDOM absorption (Bricaud et al. 1995, JGR 100, 13321).
  const chl = Math.max(0, chlorophyllMgM3);
  const cdom = Math.max(0, cdomPerM);
  const silt = Math.max(0, siltGM3);
  const chlAbs =
    nm >= 380 && nm <= 710
      ? 0.04 * Math.pow(chl, 0.68) * (Math.exp(-(((nm - 440) / 45) ** 2)) + 0.45 * Math.exp(-(((nm - 675) / 18) ** 2)))
      : 0;
  const cdomAbs = nm <= 800 ? (cdom + 0.012 * Math.pow(chl, 0.65)) * Math.min(20, Math.exp(-0.014 * (nm - 440))) : 0;
  const siltAbs = nm <= 1000 ? silt * 0.036 * Math.min(20, Math.exp(-0.0115 * (nm - 440))) : 0;
  return pure + chlAbs + cdomAbs + siltAbs;
}

// source: Modest 2013, Radiative Heat Transfer ch. 12: Rayleigh-limit carbonaceous soot absorption tau(um) = tau_V * (0.55 / um)^alpha.
export function sootOpticalDepthAtNu(nuHz: number, tauV: number, angstromExponent = 1.22): number {
  if (!(tauV > 0)) return 0;
  const um = umOfNu(nuHz);
  const eV = evOfNu(nuHz);
  if (eV >= 13.6) return tauV * 0.05 * Math.max(eV / 100, 0.2) ** -2.5;
  if (um > 500) return tauV * (0.55 / 500) ** angstromExponent * (500 / um) ** 1.5;
  return tauV * Math.pow(0.55 / Math.max(um, 0.08), angstromExponent);
}

// source: Full gamma-to-radio reflectance & thin-slab transmittance of a core Substance (core/physics/matter/substances).
export function substanceOpticsAtNu(sub: Substance, nuHz: number, thicknessM = 0): SurfaceOpticalSample {
  const um = umOfNu(nuHz);
  const eV = evOfNu(nuHz);
  const basis: Basis = sub.measured ? 'measured' : 'extrapolated';

  if (eV >= 13.6) {
    const isMetal = !!sub.metal;
    const zEff = isMetal ? (sub.id === 'gold' ? 79 : sub.id === 'copper' ? 29 : sub.id === 'iron' || sub.id === 'steel' ? 26 : 13) : 10;
    const keV = Math.max(0.0136, eV / 1e3);
    const sigmaPe = 2.2e-22 * (zEff / 10) ** 4 * keV ** -3;
    const sigmaKn = zEff * kleinNishina(eV);
    const sigmaPair = eV > 1.022e6 ? zEff * zEff * pairOnAtom(eV, 'H') : 0;
    const sigmaTot = sigmaPe + sigmaKn + sigmaPair;
    if (thicknessM > 0) {
      const atomsPerCm3 = (sub.body.densityKgM3 * 1e-3) / (2 * zEff * atomicMassG);
      const tau = atomsPerCm3 * (thicknessM * 100) * sigmaTot;
      const letThrough = tau > 700 ? 0 : Math.exp(-tau);
      const interacted = 1 - letThrough;
      const alb = sigmaTot > 0 ? sigmaKn / sigmaTot : 0;
      const swallowed = (1 - alb) * interacted;
      return { reflected: 0.3 * alb * interacted, letThrough, swallowed, spread: 0.7 * alb * interacted, emissivity: swallowed, basis: 'theory' };
    }
    const backAlbedo = 0.25 * (sigmaKn / (sigmaTot + 1e-35));
    return { reflected: backAlbedo, letThrough: 0, swallowed: 1 - backAlbedo, spread: 0, emissivity: 1 - backAlbedo, basis: 'theory' };
  }

  if (sub.metal) {
    const nVal = interpolateAt(sub.um, sub.metal.n, Math.min(um, 10.6));
    const kVal = interpolateAt(sub.um, sub.metal.k, Math.min(um, 10.6));
    const baseR = absorbingShare(nVal, kVal);
    const longR = um > 10.6 ? 1 - (1 - baseR) * Math.sqrt(10.6 / um) : baseR;
    const rClamped = Math.min(0.9999, Math.max(0.02, longR));
    return { reflected: rClamped, letThrough: 0, swallowed: 1 - rClamped, spread: 0, emissivity: 1 - rClamped, basis };
  }

  const maxTableUm = sub.um[sub.um.length - 1] ?? 5;
  let thickRefl = interpolateAt(sub.um, sub.sent, um);
  if (um < (sub.um[0] ?? 0.35)) {
    thickRefl = Math.max(0.015, thickRefl * Math.max(0.25, um / (sub.um[0] ?? 0.35)));
  } else if (um > maxTableUm && um > 500) {
    const fresnelRadio = normalShare(sub.index);
    thickRefl = Math.max(fresnelRadio, 0.5 * thickRefl + 0.5 * fresnelRadio);
  }
  thickRefl = Math.min(0.99, Math.max(0, thickRefl));

  if (thicknessM > 0 && (sub.lossPerM || (sub.scatterPerM ?? 0) > 0)) {
    const kLoss = sub.lossPerM ? interpolateAt(sub.um, sub.lossPerM, um) : 200;
    const sScat = Math.max(sub.scatterPerM ?? 0, 1e-3);
    const a = 1 + kLoss / sScat;
    const b = Math.max(0.01, Math.sqrt(Math.max(0, a * a - 1)));
    const prod = Math.min(350, b * sScat * thicknessM);
    const e = Math.exp(-prod);
    const denom = a + b - (a - b) * e * e;
    const kmBack = Math.min(1, Math.max(0, (1 - e * e) / denom));
    const kmThrough = Math.min(1 - kmBack, Math.max(0, (2 * b * e) / denom));
    const directBeam = Math.min(kmThrough, Math.exp(-Math.min(700, (kLoss + sScat) * thicknessM)));
    const diffuseSpread = Math.max(0, kmThrough - directBeam);
    const swallowed = Math.max(0, 1 - kmBack - directBeam - diffuseSpread);
    return { reflected: kmBack, letThrough: directBeam, swallowed, spread: diffuseSpread, emissivity: swallowed, basis };
  }

  return { reflected: thickRefl, letThrough: 0, swallowed: 1 - thickRefl, spread: 0, emissivity: 1 - thickRefl, basis };
}

function leafSlabOpticsAtNu(nuHz: number, pigment: Pigment, layers: number): SurfaceOpticalSample {
  const um = umOfNu(nuHz);
  const eV = evOfNu(nuHz);
  const nLayers = Math.max(0.5, layers);

  if (eV >= 13.6) {
    const keV = eV / 1e3;
    const thicknessCm = 0.02 * nLayers;
    // source: Wet tissue mass attenuation mu/rho ~ 5 * (keV)^-3 cm^2/g + Compton (ICRU 44 soft tissue).
    const muPe = 5.0 * Math.max(keV, 0.05) ** -3;
    const muKn = 0.33 * (kleinNishina(eV) / 6.6524587e-25);
    const tauTot = 0.85 * thicknessCm * (muPe + muKn);
    const letThrough = tauTot > 700 ? 0 : Math.exp(-tauTot);
    const interacted = 1 - letThrough;
    const albedo = tauTot > 0 ? muKn / (muPe + muKn) : 0;
    const swallowed = (1 - albedo) * interacted;
    return { reflected: 0.35 * albedo * interacted, letThrough, swallowed, spread: 0.65 * albedo * interacted, emissivity: swallowed, basis: 'measured' };
  }

  if (um >= 0.35 && um <= 2.5) {
    let oneRefl: number;
    let oneTrans: number;
    if (um <= 0.75) {
      const [r1, t1] = slab(pigment, um * 1000);
      oneRefl = r1;
      oneTrans = t1;
    } else {
      // source: Red-edge spongy mesophyll scattering plateau (0.75-1.3 um) with liquid water bands at 1.45 & 1.94 um (Jacquemoud & Baret 1990 PROSPECT).
      const waterK =
        0.02 +
        0.85 * Math.exp(-(((um - 1.45) / 0.09) ** 2)) +
        2.4 * Math.exp(-(((um - 1.94) / 0.11) ** 2)) +
        1.8 * Math.max(0, (um - 2.1) / 0.4);
      const scatterS = pigment.body ?? 0.65;
      const a = 1 + waterK / scatterS;
      const b = Math.sqrt(Math.max(0, a * a - 1));
      const x = b * scatterS;
      if (x < 1e-5) {
        oneRefl = scatterS / (1 + scatterS);
        oneTrans = 1 / (1 + scatterS);
      } else {
        const sh = Math.sinh(x);
        const ch = Math.cosh(x);
        const den = a * sh + b * ch;
        oneRefl = sh / den;
        oneTrans = b / den;
      }
    }
    const canopyTrans = Math.pow(oneTrans, nLayers);
    const canopyRefl = Math.min(1 - canopyTrans, oneRefl * (1 + oneTrans * (1 - canopyTrans)));
    const directUnscattered = Math.exp(-4.5 * nLayers);
    const directThrough = Math.min(canopyTrans, directUnscattered);
    const diffuseSpread = Math.max(0, canopyTrans - directThrough);
    const swallowed = Math.max(0, 1 - canopyRefl - directThrough - diffuseSpread);
    return { reflected: canopyRefl, letThrough: directThrough, swallowed, spread: diffuseSpread, emissivity: swallowed, basis: 'measured' };
  }

  if (um > 2.5 && um <= 1000) {
    // source: Liquid water dominates leaf thermal IR (emissivity 0.96-0.98, Salisbury & D'Aria 1992).
    return { reflected: 0.03, letThrough: 0, swallowed: 0.97, spread: 0, emissivity: 0.97, basis: 'measured' };
  }

  if (um > 1000) {
    // source: Vegetation canopy L-band / metre-wave partial transparency (tau ~ 0.18 * layers, Ulaby et al. 1982).
    const tauRadio = (0.18 * nLayers) / Math.max(1, Math.log10(um / 100));
    const letThrough = Math.exp(-tauRadio);
    const interacted = 1 - letThrough;
    return { reflected: 0.25 * interacted, letThrough, swallowed: 0.55 * interacted, spread: 0.20 * interacted, emissivity: 0.55 * interacted, basis: 'measured' };
  }

  return { reflected: 0.03, letThrough: 0, swallowed: 0.97, spread: 0, emissivity: 0.97, basis: 'measured' };
}

function coatOpticsAtNu(nuHz: number, visCoatR: number): SurfaceOpticalSample {
  const um = umOfNu(nuHz);
  const eV = evOfNu(nuHz);
  let reflected: number;
  if (eV >= 13.6) {
    const keV = eV / 1e3;
    const muPe = 5.0 * Math.max(keV, 0.05) ** -3;
    const muKn = 0.33 * (kleinNishina(eV) / 6.6524587e-25);
    reflected = 0.22 * (muKn / (muPe + muKn));
  } else if (um < 0.38) {
    reflected = Math.max(0.02, 0.4 * visCoatR);
  } else if (um <= 0.75) {
    reflected = visCoatR;
  } else if (um <= 1.35) {
    reflected = Math.min(0.45, visCoatR + 0.18);
  } else if (um <= 250) {
    // source: Fur/hide thermal IR emissivity 0.96-0.98 around 8-14 um (Hammel 1956, Am. J. Physiol. 184, 523).
    reflected = 0.025;
  } else {
    reflected = 0.48;
  }
  return { reflected, letThrough: 0, swallowed: 1 - reflected, spread: 0, emissivity: 1 - reflected, basis: 'measured' };
}

function dielectricLiquidOpticsAtNu(
  nuHz: number,
  opt: Extract<SurfaceOptics, { readonly form: 'dielectric-liquid' }>,
): SurfaceOpticalSample {
  const um = umOfNu(nuHz);
  const eV = evOfNu(nuHz);
  const depthM = Math.max(0, opt.depthM);
  let surfaceReflect = 0.05;
  let volumeBackscatter = 0;
  let absorptancePerM = 1e5;

  if (eV >= 13.6) {
    const keV = eV / 1e3;
    const sigmaPe = 2.1e-22 * (7.5 / 10) ** 4 * Math.max(keV, 0.02) ** -3;
    const sigmaKn = 10 * kleinNishina(eV);
    surfaceReflect = 0.2 * (sigmaKn / (sigmaPe + sigmaKn));
    absorptancePerM = 3e3 * (sigmaPe / 1e-22 + 0.02);
  } else if (!opt.waterLike && !opt.methaneLike) {
    surfaceReflect = normalShare(opt.refractiveIndexVis);
    absorptancePerM = 1e5;
  } else if (opt.methaneLike) {
    // source: Liquid methane/ethane (Titan mares): clear in radar (2.2 cm loss tangent ~ 1e-4, Mitchell et al. 2015 GRL 42, 1340).
    const nEff = um > 1000 ? opt.refractiveIndexRadio : opt.refractiveIndexVis;
    surfaceReflect = normalShare(nEff);
    volumeBackscatter = 0.005;
    absorptancePerM = um > 2000 ? 0.015 : um > 1.1 && um < 15 ? 40 : 0.08;
  } else if (um > 500) {
    // source: Klein & Swift 1977 (IEEE J. Ocean. Eng. OE-2, 104) seawater microwave/radio Debye permittivity.
    const fGhz = nuHz / 1e9;
    const epsInf = 4.9;
    const epsStatic = 81;
    const fRelaxGhz = 17.0;
    const epsReal = epsInf + (epsStatic - epsInf) / (1 + (fGhz / fRelaxGhz) ** 2);
    const salinity = Math.max(0, opt.salinityPsu ?? 35);
    const sigmaCond = (salinity / 35) * 4.2;
    const epsImag =
      ((epsStatic - epsInf) * (fGhz / fRelaxGhz)) / (1 + (fGhz / fRelaxGhz) ** 2) +
      (17.98 * sigmaCond) / Math.max(fGhz, 1e-7);
    const mag = Math.hypot(epsReal, epsImag);
    const nReal = Math.sqrt(0.5 * (mag + epsReal));
    const kImag = Math.sqrt(Math.max(0, 0.5 * (mag - epsReal)));
    surfaceReflect = Math.min(0.995, absorbingShare(nReal, kImag));
    absorptancePerM = Math.max(0.5, (4 * Math.PI * kImag) / (um * 1e-6));
  } else {
    // source: Masuda et al. 1988 IR sea emissivity minimum near 11 um + Pope & Fry 1997 pure water optics.
    const nEff = um >= 8 && um <= 14 ? opt.refractiveIndexIr : opt.refractiveIndexVis;
    surfaceReflect = normalShare(nEff);
    absorptancePerM = pureWaterAbsorptionPerM(um, opt.chlorophyllMgM3, opt.cdomPerM, opt.siltGM3);
    const chl = Math.max(0, opt.chlorophyllMgM3 ?? 0.15);
    const silt = Math.max(0, opt.siltGM3 ?? 0.05);
    const chalk = Math.max(0, opt.chalkPerM ?? 0);
    const backScaPerM =
      um <= 1.2
        ? 0.5 * 1.93e-3 * (0.55 / Math.max(um, 0.2)) ** 4.32 +
          0.018 * (0.3 * Math.pow(chl, 0.62) * (0.55 / Math.max(um, 0.2)) + 0.5 * silt + chalk)
        : 0;
    volumeBackscatter = backScaPerM > 0
      ? Math.min(0.35, (1 - surfaceReflect) ** 2 * (backScaPerM / (2 * (absorptancePerM + backScaPerM))))
      : 0;
  }

  const tau = absorptancePerM * depthM;
  const opaqueShare = 1 - Math.exp(-Math.min(700, tau));
  const reflTotal = Math.min(0.999, surfaceReflect + volumeBackscatter * (1 - Math.exp(-Math.min(700, 2 * tau))));
  const intoLiquid = Math.max(0, 1 - surfaceReflect - volumeBackscatter);
  const rawTrans = tau > 700 ? 0 : intoLiquid * Math.exp(-tau);
  const spread = um >= 0.3 && um <= 0.8 && rawTrans > 0 ? 0.25 * rawTrans : 0;
  const letThrough = rawTrans - spread;
  const swallowed = Math.max(0, 1 - reflTotal - letThrough - spread);
  const emissivity = Math.max(0, intoLiquid * opaqueShare);
  return { reflected: reflTotal, letThrough, swallowed, spread, emissivity, basis: 'measured' };
}

function worldSurfaceOpticsAtNu(
  nuHz: number,
  opt: Extract<SurfaceOptics, { readonly form: 'world-surface' }>,
): SurfaceOpticalSample {
  const um = umOfNu(nuHz);
  const eV = evOfNu(nuHz);
  let reflected: number;
  if (eV >= 13.6) {
    // source: Solar-X-ray scattering & K-shell fluorescence albedo ~1.5e-5 (Schmitt et al. 1991; Bhardwaj et al. 2007).
    reflected = eV <= 1e4 ? 1.5e-5 : 1e-4;
  } else if (opt.giantLike) {
    if (um < 0.35) reflected = 0.45;
    else if (um <= 0.75) reflected = opt.cloudReflectance ?? 0.50;
    else if (um <= 2.5) reflected = 0.35 * (opt.ch4Dip ?? 0.45);
    else if (um <= 250) reflected = 0.03;
    else reflected = 0.08;
  } else {
    const seaShare = opt.seaShare ?? 0;
    const surfR = opt.ground ? surfaceOpticsAtNu(opt.ground, nuHz).reflected : surfaceReflectanceAtNu(opt.baseMaterial, nuHz, seaShare > 0 ? 0.8 : 0, 0.35).reflectance;
    if (seaShare > 0 && um >= 0.35 && um <= 25) {
      const waterR = um > 2.5 ? 0.02 : um < 0.55 ? 0.08 : 0.04;
      const cloudShare = opt.pressurePa > 10000 ? 0.45 : 0;
      const clearR = seaShare * waterR + (1 - seaShare) * surfR;
      reflected = cloudShare * (um <= 2.5 ? 0.6 : 0.03) + (1 - cloudShare) * clearR;
    } else {
      reflected = surfR;
    }
  }
  const emissivity = Math.max(0.02, 1 - reflected);
  return { reflected, letThrough: 0, swallowed: 1 - reflected, spread: 0, emissivity, basis: 'theory' };
}

export function surfaceOpticsAtNu(optics: SurfaceOptics, nuHz: number): SurfaceOpticalSample {
  switch (optics.form) {
    case 'constant': {
      const r = Math.min(1, Math.max(0, optics.reflectance));
      return { reflected: r, letThrough: 0, swallowed: 1 - r, spread: 0, emissivity: 1 - r, basis: optics.basis ?? 'theory' };
    }
    case 'two-band': {
      const um = umOfNu(nuHz);
      const [loUm, hiUm] = optics.transitionUm ?? [2.2, 5.0];
      const visR = Math.min(0.99, Math.max(0, optics.visibleReflectance));
      const irR = Math.min(0.99, Math.max(0, 1 - optics.irEmissivity));
      let r: number;
      if (um <= loUm) r = visR;
      else if (um >= hiUm) r = irR;
      else {
        const t = Math.log(um / loUm) / Math.log(hiUm / loUm);
        r = visR * (1 - t) + irR * t;
      }
      return { reflected: r, letThrough: 0, swallowed: 1 - r, spread: 0, emissivity: 1 - r, basis: optics.basis ?? 'theory' };
    }
    case 'material': {
      const res = surfaceReflectanceAtNu(optics.material, nuHz, optics.wetness ?? 0, optics.roughness ?? 0.35);
      const r = Math.min(1, Math.max(0, res.reflectance));
      return { reflected: r, letThrough: 0, swallowed: 1 - r, spread: 0, emissivity: 1 - r, basis: res.basis };
    }
    case 'substance': {
      if (!hasSubstance(optics.substanceId)) {
        return { reflected: 0.08, letThrough: 0, swallowed: 0.92, spread: 0, emissivity: 0.92, basis: 'extrapolated' };
      }
      return substanceOpticsAtNu(SUBSTANCES[substance(optics.substanceId)]!, nuHz, optics.thicknessM ?? 0);
    }
    case 'leaf-slab':
      return leafSlabOpticsAtNu(nuHz, optics.pigment, optics.layers);
    case 'coat':
      return coatOpticsAtNu(nuHz, optics.visibleReflectance);
    case 'dielectric-liquid':
      return dielectricLiquidOpticsAtNu(nuHz, optics);
    case 'world-surface':
      return worldSurfaceOpticsAtNu(nuHz, optics);
    case 'screen': {
      const f = Math.min(1, Math.max(0, optics.coverageShare));
      const p = surfaceOpticsAtNu(optics.panel, nuHz);
      const letThrough = (1 - f) + f * p.letThrough;
      const reflected = f * p.reflected;
      const spread = f * p.spread;
      const swallowed = f * p.swallowed;
      return { reflected, letThrough, swallowed, spread, emissivity: f * p.emissivity, basis: p.basis };
    }
    case 'blend': {
      let wSum = 0;
      let reflected = 0;
      let letThrough = 0;
      let swallowed = 0;
      let spread = 0;
      let emissivity = 0;
      for (const item of optics.parts) {
        if (!(item.weight > 0)) continue;
        const s = surfaceOpticsAtNu(item.optics, nuHz);
        wSum += item.weight;
        reflected += item.weight * s.reflected;
        letThrough += item.weight * s.letThrough;
        swallowed += item.weight * s.swallowed;
        spread += item.weight * s.spread;
        emissivity += item.weight * s.emissivity;
      }
      const inv = wSum > 0 ? 1 / wSum : 1;
      return {
        reflected: reflected * inv,
        letThrough: letThrough * inv,
        swallowed: swallowed * inv,
        spread: spread * inv,
        emissivity: emissivity * inv,
        basis: optics.basis ?? 'extrapolated',
      };
    }
    default:
      return unhandled(optics);
  }
}

export function volumeOpticsAtNu(optics: VolumeOptics, nuHz: number, thicknessM: number): VolumeOpticalSample {
  const depth = Math.max(1e-6, thicknessM);
  switch (optics.form) {
    case 'soot-power': {
      const tau = sootOpticalDepthAtNu(nuHz, optics.tauV, optics.angstromExponent ?? 1.22);
      const um = umOfNu(nuHz);
      const alb = um <= 2.5 ? (optics.visibleSingleAlbedo ?? 0.24) : (optics.irSingleAlbedo ?? 0.02);
      const kTot = tau / depth;
      return {
        kappaAbsPerM: kTot * (1 - alb),
        kappaScaPerM: kTot * alb,
        asymmetryG: optics.asymmetryG ?? 0.55,
        basis: 'measured',
      };
    }
    case 'constant-slab':
      return {
        kappaAbsPerM: Math.max(0, optics.kappaAbsPerM),
        kappaScaPerM: Math.max(0, optics.kappaScaPerM),
        asymmetryG: optics.asymmetryG ?? 0,
        basis: optics.basis ?? 'theory',
      };
    case 'water-column': {
      const um = umOfNu(nuHz);
      const absPerM = pureWaterAbsorptionPerM(um, optics.chlorophyllMgM3, optics.cdomPerM, optics.siltGM3);
      const chl = Math.max(0, optics.chlorophyllMgM3 ?? 0.15);
      const silt = Math.max(0, optics.siltGM3 ?? 0.05);
      const chalk = Math.max(0, optics.chalkPerM ?? 0);
      const scaPerM =
        um <= 1.2
          ? 1.93e-3 * (0.55 / Math.max(um, 0.2)) ** 4.32 +
            0.036 * (0.3 * Math.pow(chl, 0.62) * (0.55 / Math.max(um, 0.2)) + 0.5 * silt + chalk)
          : 0;
      return { kappaAbsPerM: absPerM, kappaScaPerM: scaPerM, asymmetryG: optics.asymmetryG ?? 0.85, basis: 'measured' };
    }
    case 'clear-gas':
      return { kappaAbsPerM: 0, kappaScaPerM: 0, asymmetryG: 0, basis: 'theory' };
    default:
      return unhandled(optics);
  }
}

export function excitedTotalWatts(
  spec: ExcitedSpectrum,
  areaM2: number,
  thicknessM: number,
  inputPowerW: number,
): number {
  if (spec.watts !== undefined) return Math.max(0, spec.watts);
  if (spec.yieldOfInput !== undefined) return Math.max(0, spec.yieldOfInput * inputPowerW);
  if ('wattsPerM3' in spec && spec.wattsPerM3 !== undefined) return Math.max(0, spec.wattsPerM3 * areaM2 * thicknessM);
  if ('wattsPerM2' in spec && spec.wattsPerM2 !== undefined) return Math.max(0, spec.wattsPerM2 * areaM2);
  return 0;
}

export function excitedBandWatts(
  spec: ExcitedSpectrum,
  band: SpectralBand,
  totalWatts: number,
  transmissionAtNu?: (nuHz: number) => number,
): number {
  if (!(totalWatts > 0)) return 0;
  const trans = transmissionAtNu ?? (() => 1);
  switch (spec.form) {
    case 'line':
      return totalWatts * narrowLineShare(band, spec.nuCenterHz, spec.sigmaHz) * trans(spec.nuCenterHz);
    case 'flat-ev': {
      const spanHz = (spec.evHi - spec.evLo) * 2.417989e14;
      if (!(spanHz > 0)) return 0;
      return integrateBandWatts(band, nuHz => {
        const eV = evOfNu(nuHz);
        if (eV < spec.evLo || eV > spec.evHi) return 0;
        return (totalWatts / spanHz) * trans(nuHz);
      }).watts;
    }
    case 'exp-ev': {
      const norm = spec.scaleEv * 2.417989e14 * (Math.exp(-spec.evLo / spec.scaleEv) - Math.exp(-spec.evHi / spec.scaleEv));
      if (!(norm > 0)) return 0;
      return integrateBandWatts(band, nuHz => {
        const eV = evOfNu(nuHz);
        if (eV < spec.evLo || eV > spec.evHi) return 0;
        return ((totalWatts * Math.exp(-eV / spec.scaleEv)) / norm) * trans(nuHz);
      }).watts;
    }
    case 'log-flat-hz': {
      const lnSpan = Math.log(spec.nuHiHz / spec.nuLoHz);
      if (!(lnSpan > 0)) return 0;
      return integrateBandWatts(band, nuHz => {
        if (nuHz < spec.nuLoHz || nuHz > spec.nuHiHz) return 0;
        return (totalWatts / (nuHz * lnSpan)) * trans(nuHz);
      }).watts;
    }
    case 'log-normal-ev': {
      const denom = Math.sqrt(2 * Math.PI) * spec.widthLn;
      if (!(denom > 0)) return 0;
      return integrateBandWatts(band, nuHz => {
        const eV = evOfNu(nuHz);
        if (eV < spec.evLo || eV > spec.evHi) return 0;
        const shape = Math.exp(-0.5 * (Math.log(eV / spec.peakEv) / spec.widthLn) ** 2);
        return ((totalWatts * shape) / (nuHz * denom)) * trans(nuHz);
      }).watts;
    }
    case 'cerenkov': {
      // source: Frank & Tamm 1937: Cherenkov radiation power per unit frequency dP/dnu ~ nu * (1 - 1/(n*beta)^2) when n*beta > 1.
      const factor = 1 - 1 / (spec.refractiveIndex * spec.beta) ** 2;
      if (!(factor > 0)) return 0;
      const nuLo = nuOfUm(spec.umHi);
      const nuHi = nuOfUm(spec.umLo);
      const norm = 0.5 * (nuHi * nuHi - nuLo * nuLo);
      if (!(norm > 0)) return 0;
      return integrateBandWatts(band, nuHz => {
        if (nuHz < nuLo || nuHz > nuHi) return 0;
        return ((totalWatts * nuHz) / norm) * trans(nuHz);
      }).watts;
    }
    case 'free-free': {
      const plasmaK = Math.max(1e4, spec.temperatureK);
      const normCgs = ((2 * boltzmannErgK * plasmaK) / H) * freeFreeEmissivity((boltzmannErgK * plasmaK) / H, plasmaK);
      const emCm3 = normCgs > 0 ? totalWatts / WATTS_PER_ERG_S / normCgs : 0;
      return integrateBandWatts(band, nuHz => WATTS_PER_ERG_S * emCm3 * freeFreeEmissivity(nuHz, plasmaK) * trans(nuHz)).watts;
    }
    default:
      return unhandled(spec);
  }
}

export function excitedSpectralPowerWPerHz(spec: ExcitedSpectrum, nuHz: number, totalWatts: number): number {
  if (!(totalWatts > 0)) return 0;
  switch (spec.form) {
    case 'line': {
      const s = Math.max(spec.sigmaHz, spec.nuCenterHz * 1e-9);
      const z = (nuHz - spec.nuCenterHz) / s;
      if (Math.abs(z) > 12) return 0;
      return (totalWatts / (Math.sqrt(2 * Math.PI) * s)) * Math.exp(-0.5 * z * z);
    }
    case 'flat-ev': {
      const eV = evOfNu(nuHz);
      if (eV < spec.evLo || eV > spec.evHi) return 0;
      return totalWatts / ((spec.evHi - spec.evLo) * 2.417989e14);
    }
    case 'exp-ev': {
      const eV = evOfNu(nuHz);
      if (eV < spec.evLo || eV > spec.evHi) return 0;
      const norm = spec.scaleEv * 2.417989e14 * (Math.exp(-spec.evLo / spec.scaleEv) - Math.exp(-spec.evHi / spec.scaleEv));
      return norm > 0 ? (totalWatts * Math.exp(-eV / spec.scaleEv)) / norm : 0;
    }
    case 'log-flat-hz': {
      if (nuHz < spec.nuLoHz || nuHz > spec.nuHiHz) return 0;
      const lnSpan = Math.log(spec.nuHiHz / spec.nuLoHz);
      return lnSpan > 0 ? totalWatts / (nuHz * lnSpan) : 0;
    }
    case 'log-normal-ev': {
      const eV = evOfNu(nuHz);
      if (eV < spec.evLo || eV > spec.evHi) return 0;
      const shape = Math.exp(-0.5 * (Math.log(eV / spec.peakEv) / spec.widthLn) ** 2);
      return (totalWatts * shape) / (nuHz * Math.sqrt(2 * Math.PI) * spec.widthLn);
    }
    case 'cerenkov': {
      const factor = 1 - 1 / (spec.refractiveIndex * spec.beta) ** 2;
      if (!(factor > 0)) return 0;
      const nuLo = nuOfUm(spec.umHi);
      const nuHi = nuOfUm(spec.umLo);
      if (nuHz < nuLo || nuHz > nuHi) return 0;
      const norm = 0.5 * (nuHi * nuHi - nuLo * nuLo);
      return norm > 0 ? (totalWatts * nuHz) / norm : 0;
    }
    case 'free-free': {
      const plasmaK = Math.max(1e4, spec.temperatureK);
      const normCgs = ((2 * boltzmannErgK * plasmaK) / H) * freeFreeEmissivity((boltzmannErgK * plasmaK) / H, plasmaK);
      const emCm3 = normCgs > 0 ? totalWatts / WATTS_PER_ERG_S / normCgs : 0;
      return WATTS_PER_ERG_S * emCm3 * freeFreeEmissivity(nuHz, plasmaK);
    }
    default:
      return unhandled(spec);
  }
}
