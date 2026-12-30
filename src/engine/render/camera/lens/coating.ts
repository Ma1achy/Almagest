import { coatingLayersForSurface, glassIndexAtNm, type LensSurface, type ThinFilmLayer } from './prescription';

// source: Macleod, Thin-Film Optical Filters, §2.2 characteristic matrix method for oblique incidence
function stackReflectanceForPolarization(
  nInc: number,
  nSub: number,
  sinInc: number,
  wavelengthNm: number,
  layers: readonly ThinFilmLayer[],
  reverse: boolean,
  isP: boolean,
): number {
  const cosInc2 = 1 - sinInc * sinInc;
  if (!(cosInc2 > 0)) return 1;
  const cosInc = Math.sqrt(cosInc2);
  const sinSub = (nInc * sinInc) / nSub;
  if (sinSub >= 1) return 1;
  const cosSub = Math.sqrt(1 - sinSub * sinSub);

  const etaInc = isP ? nInc / cosInc : nInc * cosInc;
  const etaSub = isP ? nSub / cosSub : nSub * cosSub;

  const count = layers.length;
  if (count === 0) {
    const r = (etaInc - etaSub) / (etaInc + etaSub);
    return r * r;
  }

  let m00r = 1;
  let m00i = 0;
  let m01r = 0;
  let m01i = 0;
  let m10r = 0;
  let m10i = 0;
  let m11r = 1;
  let m11i = 0;

  const invLam = (2 * Math.PI) / Math.max(200, wavelengthNm);
  for (let k = 0; k < count; k++) {
    const layer = layers[reverse ? count - 1 - k : k]!;
    const nL = Math.max(1.01, layer.index);
    const sinL = (nInc * sinInc) / nL;
    if (sinL >= 1) return 1;
    const cosL = Math.sqrt(1 - sinL * sinL);
    const etaL = isP ? nL / cosL : nL * cosL;
    const delta = invLam * layer.opticalThicknessNm * cosL;
    const cosD = Math.cos(delta);
    const sinD = Math.sin(delta);
    const sOverEta = sinD / etaL;
    const sTimesEta = sinD * etaL;

    const n00r = m00r * cosD - m01i * sTimesEta;
    const n00i = m00i * cosD + m01r * sTimesEta;
    const n01r = -m00i * sOverEta + m01r * cosD;
    const n01i = m00r * sOverEta + m01i * cosD;
    const n10r = m10r * cosD - m11i * sTimesEta;
    const n10i = m10i * cosD + m11r * sTimesEta;
    const n11r = -m10i * sOverEta + m11r * cosD;
    const n11i = m10r * sOverEta + m11i * cosD;

    m00r = n00r;
    m00i = n00i;
    m01r = n01r;
    m01i = n01i;
    m10r = n10r;
    m10i = n10i;
    m11r = n11r;
    m11i = n11i;
  }

  const br = m00r + m01r * etaSub;
  const bi = m00i + m01i * etaSub;
  const cr = m10r + m11r * etaSub;
  const ci = m10i + m11i * etaSub;
  const nr = etaInc * br - cr;
  const ni = etaInc * bi - ci;
  const dr = etaInc * br + cr;
  const di = etaInc * bi + ci;
  const den = dr * dr + di * di;
  return den > 1e-30 ? Math.max(0, Math.min(1, (nr * nr + ni * ni) / den)) : 1;
}

export function thinFilmReflectance(
  nIncident: number,
  nSubstrate: number,
  thetaIncRad: number,
  wavelengthNm: number,
  layers: readonly ThinFilmLayer[],
  reverse = false,
): number {
  const n1 = Math.max(1.0, nIncident);
  const n2 = Math.max(1.0, nSubstrate);
  const sinInc = Math.min(0.999999, Math.abs(Math.sin(thetaIncRad)));
  const rS = stackReflectanceForPolarization(n1, n2, sinInc, wavelengthNm, layers, reverse, false);
  const rP = stackReflectanceForPolarization(n1, n2, sinInc, wavelengthNm, layers, reverse, true);
  return 0.5 * (rS + rP);
}

export function interfaceReflectanceFromCos(
  nBefore: number,
  nAfter: number,
  cosInc: number,
  wavelengthNm: number,
  surface: LensSurface,
  precomputedLayers?: readonly ThinFilmLayer[],
): number {
  if (surface.isStop) return 0;
  if (surface.isMirror) return Math.max(0, Math.min(1, surface.mirrorReflectance ?? 0.94));
  if (surface.coating === 'ideal') return 0;
  const sinInc = Math.sqrt(Math.max(0, 1 - cosInc * cosInc));
  const cemented = nBefore > 1.05 && nAfter > 1.05;
  if (cemented) {
    const rS = stackReflectanceForPolarization(nBefore, nAfter, sinInc, wavelengthNm, EMPTY_LAYERS, false, false);
    const rP = stackReflectanceForPolarization(nBefore, nAfter, sinInc, wavelengthNm, EMPTY_LAYERS, false, true);
    return 0.5 * (rS + rP);
  }
  const layers = precomputedLayers ?? coatingLayersForSurface(surface);
  const reverse = nBefore > nAfter;
  const rS = stackReflectanceForPolarization(nBefore, nAfter, sinInc, wavelengthNm, layers, reverse, false);
  const rP = stackReflectanceForPolarization(nBefore, nAfter, sinInc, wavelengthNm, layers, reverse, true);
  return 0.5 * (rS + rP);
}

const EMPTY_LAYERS: readonly ThinFilmLayer[] = [];

export function interfaceReflectance(
  nBefore: number,
  nAfter: number,
  thetaIncRad: number,
  wavelengthNm: number,
  surface: LensSurface,
): number {
  return interfaceReflectanceFromCos(nBefore, nAfter, Math.cos(thetaIncRad), wavelengthNm, surface);
}

export function lensAxialTransmission(surfaces: readonly LensSurface[], wavelengthNm = 550): number {
  if (!surfaces.length) return 1;
  let trans = 1;
  let nPrev = 1.0;
  for (let k = 0; k < surfaces.length; k++) {
    const s = surfaces[k]!;
    const nCurr = s.isStop ? nPrev : s.isMirror ? nPrev : glassIndexAtNm(s.glassIndex, s.abbeNumber, wavelengthNm);
    if (s.isMirror) {
      trans *= s.mirrorReflectance ?? 0.94;
    } else if (!s.isStop) {
      const refl = interfaceReflectanceFromCos(nPrev, nCurr, 1, wavelengthNm, s);
      trans *= 1 - refl;
      if (nCurr > 1.05 && s.thicknessMm > 0) {
        // source: Schott optical glass internal transmittance ~0.996 per 10 mm at 550 nm
        trans *= Math.exp(-0.0004 * Math.abs(s.thicknessMm));
      }
      nPrev = nCurr;
    }
  }
  return Math.max(0.05, Math.min(1, trans));
}
