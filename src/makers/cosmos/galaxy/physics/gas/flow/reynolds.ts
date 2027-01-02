import * as det from '../../../../../../core/math/det';
import { galacticDirection, MILKY_WAY } from '../../../catalogue/milky-way';
import { evalYoungMidplaneZ } from '../../../subsystems/disc/warp';
import { sunScene } from '../../../subsystems/local-ism';
import { DIG_FRACTION, DIG_HEIGHT_KPC } from '../../dust/gas/grid/maps';
import { ALPHA_B, PC_CM, ABSORBED_PER_SFR } from '../light/ionisation';
import type { AnalyticDiscGas } from '../field';

interface Region {
  x: number; y: number; z: number;
  sigma: number; vertical: number;
  share: number;
  diffuse: boolean;
}

// Galactic l, b (deg), distance (pc), outer angular radius (deg), Q absorbed
// (10^49/s). McCallum+2025 §3 (arXiv:2503.14348), Purcell+2015 (Gum),
// Sahan & Haffner 2016 (lambda Ori). See tools/milky-way/ionising-sources.py.
const associations = [
  [5.8, 23.7, 135, 5, .08],
  [258, -6.6, 450, 22.7, 8],
  [85, -.5, 800, 3, 5.1 * .64], // source: Sh 2-117, Bajamar
  [195, -12, 400, 5, .72],
  [209, -19, 400, 2, .4],
  [190, -30, 400, 20, 1.2],
] as const;

export function reynoldsLayer(gas: AnalyticDiscGas): Region[] {
  const k = gas.kpcPerUnit, step = 2.5;
  const sigma = step / (k * Math.sqrt(8 * Math.LN2));
  const vertical = Math.sqrt(2 / Math.PI) * DIG_HEIGHT_KPC / k;
  const regions: Region[] = [];
  for (let i = 0; i < 6; ++i) {
    const r = step * (i + .5), n = Math.ceil(2 * Math.PI * r / step);
    const mass = gas.annulusMass('H2', i * step, (i + 1) * step);
    for (let j = 0; j < n; ++j) {
      const phi = 2 * Math.PI * (j + .5 * (i % 2)) / n;
      regions.push({ x: r * det.cos(phi) / k, y: r * det.sin(phi) / k,
        z: evalYoungMidplaneZ(gas.frame, r / k, phi), sigma, vertical,
        share: mass / n / gas.tables.mH2, diffuse: true });
    }
  }
  // WHAM diffuse EM sin|b| (Hill+2008, arXiv:0805.0155), geometric
  // mean 10^0.146 pc cm^-6 per hemisphere. Q/A = 2 alpha_B EM.
  const meanEm = det.pow10(.146) * det.exp(.5 * det.whole((.190 * Math.LN10), 2));
  const column = 2 * ALPHA_B * meanEm * PC_CM * det.whole((1000 * PC_CM), 2);
  const qMW = ABSORBED_PER_SFR * MILKY_WAY.sfrMsunPerYr;
  const solar = gas.tables.profiles.sigmaH2(MILKY_WAY.r0Kpc) * 1e6 / gas.tables.mH2;
  const fraction = Math.min(DIG_FRACTION, column / (solar * qMW));
  for (const r of regions) r.share *= fraction;

  const sun = sunScene(k);
  const local = Math.min(1, gas.frame.params.localIsm ?? 0);
  if (local > 0) for (const [l, b, distance, radius, q] of associations) {
    const [x, y, z] = galacticDirection(l, b);
    const d = distance / (1000 * k);
    const size = d * det.sin(radius * Math.PI / 180) / Math.sqrt(radius >= 20 ? 3 : 5);
    regions.push({ x: sun[0] + d * x, y: sun[1] + d * y, z: sun[2] + d * z,
      sigma: size, vertical: size, share: local * q * 1e49 / qMW, diffuse: false });
  }
  return regions;
}
