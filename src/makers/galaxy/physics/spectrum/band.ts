import { broken } from '../../../../core/result';
import { nuOfUm, NU_MAX, NU_MIN, type Basis } from '../../../../core/light/spectrum-domain';
import { freeFreeOpacity } from './freefree';
import { CMB, dustOptics, gasCrossSection, photonPairOpacity, type GasState } from './opacity';


export interface Passband { nu: number[]; weight: number[] }

export function topHat(centreUm: number, dLn = 0, n = 48): Passband {
  const c = nuOfUm(centreUm);
  const lo = c * Math.exp(-dLn / 2), hi = c * Math.exp(dLn / 2);
  if (!(lo >= NU_MIN && hi <= NU_MAX)) broken(`passband ${centreUm} um leaves the domain (${NU_MIN} Hz to 1e20 eV)`, RangeError);
  if (dLn === 0) return { nu: [c], weight: [1] };
  return { nu: Array.from({ length: n }, (_, i) => lo * Math.exp((i + 0.5) / n * dLn)), weight: Array(n).fill(1 / n) };
}

export interface ChannelTransport {
  dust: { k: number; albedo: number; g: number };
  /** Gas extinction, cm^2 per hydrogen nucleus, in atomic, molecular and ionised gas. */
  gas: { atomic: number; molecular: number; ionised: number };
  /** Free-free opacity per n_e n_i, cm^5, at 8000 K. */
  freeFree: number;
  /** Extinction per cm that needs no matter: pair production on the CMB. */
  vacuum: number;
  spread: number;
  basis: Basis;
}

/** Column at which a band's gas opacity is matched, H cm^-2: a few times a face-on disc's, tau_V about 0.5. */
const MATCH_COLUMN = 1e21;
export function channelTransport(b: Passband, oh = 8.69, rV = 3.1, Te = 8000): ChannelTransport {
  const state = (h2: number, hii: number): GasState => ({ h2, hii, oh });
  const s = { w: 0, k: 0, a: 0, g: 0, ff: 0, vac: 0, lo: Infinity, hi: 0 };
  const atomic: number[] = [], molecular: number[] = [], ionised: number[] = [];
  const rank: Basis[] = ['measured', 'theory', 'extrapolated'];
  let worst = 0;
  b.nu.forEach((nu, i) => {
    const w = b.weight[i]!, d = dustOptics(nu, rV);
    const gas = gasCrossSection(nu, state(0, 0)), at = gas.total;
    s.w += w; s.k += w * d.k; s.a += w * d.k * d.albedo; s.g += w * d.k * d.albedo * d.g;
    atomic.push(at); molecular.push(gasCrossSection(nu, state(1, 0)).total); ionised.push(gasCrossSection(nu, state(0, 1)).total);
    s.ff += w * freeFreeOpacity(nu, Te); s.vac += w * photonPairOpacity(nu, CMB);
    const total = at * 1e21 + d.k * 0.483;
    if (d.k * 0.483 > 0.01 * total) worst = Math.max(worst, rank.indexOf(d.basis));
    if (at * 1e21 > 0.01 * total) worst = Math.max(worst, rank.indexOf(gas.basis));
    s.lo = Math.min(s.lo, total); s.hi = Math.max(s.hi, total);
  });
  const matched = (x: number[]) => {
    const low = Math.min(...x), lost = x.reduce((q, v, i) => q - b.weight[i]! / s.w * Math.expm1((low - v) * MATCH_COLUMN), 0);
    return low - Math.log1p(-lost) / MATCH_COLUMN;
  };
  return {
    dust: { k: s.k / s.w, albedo: s.k > 0 ? s.a / s.k : 0, g: s.a > 0 ? s.g / s.a : 0 },
    gas: { atomic: matched(atomic), molecular: matched(molecular), ionised: matched(ionised) },
    freeFree: s.ff / s.w, vacuum: s.vac / s.w, spread: s.lo > 0 ? s.hi / s.lo : Infinity, basis: rank[worst]!,
  };
}

/** Aperture (m) whose diffraction limit 1.22 lambda / D is `arcsec` at a wavelength. */
export const apertureFor = (um: number, arcsec: number) => 1.22 * um * 1e-6 / (arcsec / 206264.806);
