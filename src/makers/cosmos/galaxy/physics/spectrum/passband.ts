import * as det from '../../../../../core/math/det';
import { megaparsecCm, solarLuminosityErgS } from '../../../../../core/physics/constants';
import { broken } from '../../../../../core/result';
import { C, EV, H, NU_MAX, NU_MIN, nuOfUm, umOfNu } from '../../../../../core/physics/light/spectrum/domain';
import { freeFreeEmissivity } from '../../../../../core/physics/light/gas/freefree';
import { H21, coFrequency } from '../../../../../core/physics/light/gas/lines';
import { DUST_BETA } from '../../../../../core/physics/light/spectrum/opacity';
import { dustTail, spinningDust } from './sources';
import { channelTransport, topHat, type Passband } from './band';

export const DEFAULT_BAND_SIGMA = 0.14;
export const TABLE_UM = [0.1, 1000] as const;
const LYMAN_UM = 0.0911267;

export function gaussianBand(centreUm: number, sigma = DEFAULT_BAND_SIGMA, n = 49): Passband {
  const lo = det.log(centreUm * (1 - 3 * sigma)), hi = det.log(centreUm * (1 + 3 * sigma));
  const um = Array.from({ length: n }, (_, i) => det.exp(lo + (hi - lo) * i / (n - 1)));
  const w = um.map((x) => det.exp(-0.5 * det.whole(((x / centreUm - 1) / sigma), 2)) / x), sum = w.reduce((a, b) => a + b, 0);
  return { nu: um.map(nuOfUm), weight: w.map((v) => v / sum) };
}

export function channelBand(centreUm: number, width?: number | null): Passband {
  if (width == null) {
    const b = gaussianBand(centreUm);
    if (!(b.nu[b.nu.length - 1]! >= NU_MIN && b.nu[0]! <= NU_MAX)) broken(`the filter at ${centreUm} um leaves 100 Hz to 1e20 eV; give it a width`, RangeError);
    return b;
  }
  if (!(width >= 0 && width <= 60)) broken(`band width ${width} is not a width in ln(wavelength)`, RangeError);
  return topHat(centreUm, width, width < 0.3 ? 48 : Math.ceil(width * 160));
}
export const CENTRE_UM = [umOfNu(NU_MAX) * 4, umOfNu(NU_MIN) / 1.8] as const;
export function wavelengthLabel(um: number) {
  const n = (v: number) => String(Number(v.toPrecision(3)));
  const eV = Number((1.23984198 / um).toPrecision(3));
  if (eV >= 30) {
    const k = Math.min(Math.floor(det.log10(eV) / 3 + 1e-9), 6);
    return `${n(eV / det.pow(1e3, k))} ${['', 'k', 'M', 'G', 'T', 'P', 'E'][k]}eV`;
  }
  if (um < 1e3) return `${um.toFixed(2)} µm`;
  if (um < 1e4) return `${n(um / 1e3)} mm`;
  return um < 1e6 ? `${n(um / 1e4)} cm` : um < 1e9 ? `${n(um / 1e6)} m` : `${n(um / 1e9)} km`;
}
export const inTable = (b: Passband) => b.nu.every((nu) => umOfNu(nu) >= TABLE_UM[0] && umOfNu(nu) <= TABLE_UM[1]);

/** Dust temperature at heating U (Draine & Li 2007 grains, 18 K at U = 1). */
const dustT = (log10U: number) => 18 * det.pow10((log10U / 5.7));
// source: Absorbed power per hydrogen at U = 1 divided by visual optical depth per hydrogen.
const P1_PER_TAU = 4.47e-24 / 4.88e-22;
const LSUN = solarLuminosityErgS, MPC = megaparsecCm, NMGY = 3.631e-29;
export const DUST_TABLE_UNIT = 1e6 * LSUN / (4 * Math.PI * MPC * MPC) / NMGY;

export function longWave(nu: number, log10U: readonly number[]) {
  const nu0 = nuOfUm(TABLE_UM[1]);
  return {
    star: det.whole((nu / nu0), 2),
    neb: freeFreeEmissivity(nu, 8000) / freeFreeEmissivity(nu0, 8000),
    dust: log10U.map((u) => dustTail(nu, nu0, dustT(u), DUST_BETA)),
    spin: log10U.map((u) => 4 * Math.PI * spinningDust(nu) / (P1_PER_TAU * det.pow10(u)) * DUST_TABLE_UNIT),
  };
}

interface Gap { name: string; from: number; to: number; line?: true; drawn?: true }
const ev = (e: number) => e * EV / H;
const EMISSION: Gap[] = [
  { name: 'synchrotron light of cosmic-ray electrons', from: 0, to: 3e11 },
  { name: '21 cm hydrogen line', from: H21.nu * 0.999, to: H21.nu * 1.001, line: true, drawn: true },
  ...[1, 2, 3, 4, 5, 6, 7].map((j) => ({ name: `CO(${j}-${j - 1}) line`, from: coFrequency(j) * 0.999, to: coFrequency(j) * 1.001, line: true as const })),
  { name: 'cosmic microwave background', from: 1e8, to: 1e12 },
  { name: 'hot stars below 912 A', from: ev(13.6), to: ev(200) },
  { name: 'hot gas', from: ev(13.6), to: ev(2e4) },
  { name: 'X-ray binaries', from: ev(100), to: ev(3e5) },
  { name: 'supernova remnants and the nucleus', from: ev(100), to: ev(1e14) },
  { name: 'inverse Compton', from: ev(1e4), to: ev(1e16) },
  { name: 'bremsstrahlung of cosmic-ray electrons', from: ev(1e5), to: ev(1e13) },
  { name: '511 keV and 26Al lines', from: ev(5e5), to: ev(1.82e6) },
  { name: 'pulsars', from: ev(3e7), to: ev(1e12) },
  { name: 'pion decay', from: ev(1e7), to: ev(1e17) },
];
const ABSORPTION: Gap[] = [
  { name: '21 cm self-absorption by cold hydrogen', from: H21.nu * 0.999, to: H21.nu * 1.001, line: true },
  { name: 'free-free absorption by ionised gas', from: 0, to: 3e9 },
  { name: 'the plasma cutoff', from: 0, to: 1e4 },
  { name: 'gas-to-dust changes with radius (gas absorption assumes the solar ratio)', from: ev(13.6), to: ev(1e13) },
  { name: 'pair production on background light', from: ev(1e14), to: ev(1e20) },
];

export function noteText(label: string, n: ChannelNote) {
  const s: string[] = [];
  if (!n.drawn) s.push('nothing is drawn yet, so black here is missing physics');
  if (n.missingEmission.length) s.push(`not drawn: ${n.missingEmission.join(', ')}`);
  if (n.missingAbsorption.length) s.push(`not modelled: ${n.missingAbsorption.join(', ')}`);
  if (n.split > 1) s.push(`band too wide for one colour (extinction varies ${n.spread < 1000 ? n.spread.toFixed(1) : n.spread.toExponential(0)} times across it): split it in ${n.split}`);
  return s.length ? `${label}: ${s.join('; ')}.` : '';
}

export interface ChannelNote {
  drawn: boolean;
  missingEmission: string[];
  missingAbsorption: string[];
  spread: number;
  split: number;
  basis: 'measured' | 'theory' | 'extrapolated';
}
export const MAX_SPREAD = 2;

export function channelNote(b: Passband, z = 0): ChannelNote {
  const lo = Math.min(...b.nu), hi = Math.max(...b.nu);
  const hit = (g: Gap[]) => g.flatMap((x) => {
    if (hi >= x.from && lo <= x.to) return x.drawn ? [] : [x.name];
    return x.line && hi / (1 + z) >= x.from && lo / (1 + z) <= x.to ? [`${x.name} (which redshift ${z.toFixed(3)} also moves out of this filter)`] : [];
  });
  const top = Math.max(...b.weight), half = b.nu.map((nu, i) => [nu, b.weight[i]!] as const).filter(([, w]) => w >= top / 2);
  const t = channelTransport({ nu: half.map((x) => x[0]), weight: half.map((x) => x[1]) });
  return {
    drawn: lo < C / (LYMAN_UM * 1e-4),
    missingEmission: hit(EMISSION), missingAbsorption: hit(ABSORPTION),
    spread: t.spread, split: t.spread > MAX_SPREAD ? splitCount(b) : 1, basis: t.basis,
  };
}

function splitCount(b: Passband) {
  const lo = det.log(Math.min(...b.nu)), hi = det.log(Math.max(...b.nu));
  for (let n = 2; n < 64; n *= 2) {
    let bad = 0;
    for (let i = 0; i < n; i++) {
      const x = lo + (i + 0.5) / n * (hi - lo);
      if (channelTransport(topHat(umOfNu(det.exp(x)), (hi - lo) / n, 12)).spread > MAX_SPREAD) bad++;
    }
    if (bad <= 1) return n;
  }
  return 64;
}
