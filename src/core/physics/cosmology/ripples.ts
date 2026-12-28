import { exp, log, pow, sin, turn } from '../../math/det';
import type { CosmicNumbers } from './numbers';

function line(table: Float64Array, x: number) {
  const index = Math.max(0, Math.min(table.length - 1, x));
  const i = Math.min(table.length - 2, Math.floor(index));
  return table[i]! + (table[i + 1]! - table[i]!) * (index - i);
}

// source: Eisenstein & Hu 1998, ApJ 496, 605, eqs. 2–24, baryon oscillations included. k in inverse Mpc.
function transferOf(numbers: CosmicNumbers) {
  const { hubbleOver100: H, matterShare: OM, ordinaryMatterShare: OB, firstLightKelvin: T0 } = numbers;
  const t27 = T0 / 2.7, om = OM * H * H, ob = OB * H * H, t2 = t27 * t27;
  const zeq = 2.5e4 * om / (t2 * t2), keq = 0.0746 * om / t2;
  const b1 = 0.313 * pow(om, -0.419) * (1 + 0.607 * pow(om, 0.674)), b2 = 0.238 * pow(om, 0.223);
  const zd = 1291 * pow(om, 0.251) / (1 + 0.659 * pow(om, 0.828)) * (1 + b1 * pow(ob, b2));
  const Rz = (z: number) => 31.5 * ob / (t2 * t2) * (1e3 / z), rd = Rz(zd), rq = Rz(zeq);
  const s = 2 / (3 * keq) * Math.sqrt(6 / rq) * log((Math.sqrt(1 + rd) + Math.sqrt(rd + rq)) / (1 + Math.sqrt(rq)));
  const ks = 1.6 * pow(ob, 0.52) * pow(om, 0.73) * (1 + pow(10.4 * om, -0.95)), fb = OB / OM, fc = 1 - fb;
  const a1 = pow(46.9 * om, 0.670) * (1 + pow(32.1 * om, -0.532)), a2 = pow(12.0 * om, 0.424) * (1 + pow(45.0 * om, -0.582));
  const ac = pow(a1, -fb) * pow(a2, -fb * fb * fb), bb1 = 0.944 / (1 + pow(458 * om, -0.708)), bb2 = pow(0.395 * om, -0.0266);
  const bc = 1 / (1 + bb1 * (pow(fc, bb2) - 1));
  const y = (1 + zeq) / (1 + zd), sq = Math.sqrt(1 + y), G = y * (-6 * sq + (2 + 3 * y) * log((sq + 1) / (sq - 1)));
  const ab = 2.07 * keq * s * pow(1 + rd, -0.75) * G, node = 8.41 * pow(om, 0.435);
  const bbb = 0.5 + fb + (3 - 2 * fb) * Math.sqrt(295.84 * om * om + 1);
  return (k: number) => {
    if (k === 0) return 1;
    const q = k / (13.41 * keq);
    const tz = (a: number, b: number) => { const c = 14.2 / a + 386 / (1 + 69.9 * pow(q, 1.08)), l = log(2.718281828459045 + 1.8 * b * q); return l / (l + c * q * q); };
    const x4 = k * s / 5.4, f = 1 / (1 + x4 * x4 * x4 * x4), tc = f * tz(1, bc) + (1 - f) * tz(ac, bc);
    const n1 = node / (k * s), st = s / pow(1 + n1 * n1 * n1, 1 / 3);
    const x = k * st, n2 = bbb / (k * s), u = k * s / 5.2;
    const tb = (tz(1, 1) / (1 + u * u) + ab / (1 + n2 * n2 * n2) * exp(-pow(k / ks, 1.4))) * (x < 1e-6 ? 1 : sin(x) / x);
    return fb * tb + fc * tc;
  };
}

// source: catalogue spectrum and halo barrier calibration, 4096 log k samples and 200 comoving top-hat radii.
function spectrum(numbers: CosmicNumbers, transfer: (kPerMpc: number) => number) {
  const count = 4096, low = log(1e-5), step = (log(1e4) - low) / (count - 1);
  const waves = Float64Array.from({ length: count }, (_, i) => exp(low + i * step));
  const logPower = waves.map(k => {
    const t = transfer(k);
    return numbers.rippleTilt * log(k) + log(t * t);
  });
  const weights = waves.map((k, i) => exp(logPower[i]!) * k * k * k * step * (i === 0 || i === count - 1 ? 0.5 : 1));
  function rms(radiusMpc: number) {
    const wave = { s: 0, c: 0 };
    let sum = 0;
    for (let i = 0; i < count; i++) {
      const x = waves[i]! * radiusMpc;
      if (x >= 0.02) turn(x / (2 * Math.PI), wave);
      const window = x < 0.02 ? 1 - x * x / 10 : 3 * (wave.s - x * wave.c) / (x * x * x);
      sum += weights[i]! * window * window;
    }
    return Math.sqrt(sum / (2 * Math.PI * Math.PI));
  }
  const amplitude = log(numbers.rippleStrength / rms(8 / numbers.hubbleOver100));
  const powerMpc3 = (kPerMpc: number) => exp(2 * amplitude + line(logPower, (log(kPerMpc) - low) / step));
  const start = log(3e-3), stride = (log(200) - start) / 199;
  let sigma: Float64Array | undefined;
  function sigmaRadiusMpc(radiusMpc: number) {
    sigma ??= Float64Array.from({ length: 200 }, (_, i) => amplitude + log(rms(exp(start + i * stride))));
    return exp(line(sigma, (log(radiusMpc) - start) / stride));
  }
  return { powerMpc3, sigmaRadiusMpc };
}

export function ripplesOf(numbers: CosmicNumbers) {
  const transfer = transferOf(numbers);
  let table: ReturnType<typeof spectrum> | undefined;
  const values = () => table ??= spectrum(numbers, transfer);
  return { transfer, powerMpc3: (kPerMpc: number) => values().powerMpc3(kPerMpc),
    sigmaRadiusMpc: (radiusMpc: number) => values().sigmaRadiusMpc(radiusMpc) };
}
