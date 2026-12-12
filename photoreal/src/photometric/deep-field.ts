// Conditional light cone. HDF fixes the marginal N(m), the evolving Schechter
// prior fixes p(z,type,M | m). The same objects survive filter changes.
import { REGISTERED_BANDS } from './generated/config';
import sed from './default_sed_v2.json';

const filters = new Map(REGISTERED_BANDS.map((b) => [b.id, b.weights]));
type Spectrum = { z: number; passive: boolean; slope: number; av: number };
function response(s: Spectrum, band: string, fallback: number) {
  function fnu(lambda: number) {
    const l = lambda / (1 + s.z);
    if (l < 0.0912) return 0;
    const igm = l < 0.1216 ? Math.exp(-0.0036 * (lambda / 0.1216) ** 3.46) : 1;
    const dust = 10 ** (-0.4 * s.av * (0.55 / l) ** 0.85);
    const continuum = (Math.min(1.5, l) / 0.55) ** s.slope * Math.min(1, (1.5 / l) ** 1.7);
    const blue = Math.min(1, Math.max(0, (0.43 - l) / 0.07));
    const brk = s.passive ? 1 - 0.76 * blue : 1 - 0.28 * blue;
    return continuum * brk * dust * igm;
  }
  const weights = filters.get(band);
  if (!weights) return fnu(fallback);
  let sum = 0;
  for (const [i, w] of weights) sum += w * fnu(sed.scrubber.wavelength_um[i]!);
  return sum;
}

// van der Wel et al. 2014, Table 1, log10 Re at 5e10 Msun, slope, dex scatter.
const sizes = [
  [0.6, 0.75, 0.1, 0.86, 0.25, 0.16],
  [0.42, 0.71, 0.11, 0.78, 0.22, 0.16],
  [0.22, 0.76, 0.12, 0.7, 0.22, 0.17],
  [0.09, 0.76, 0.14, 0.65, 0.23, 0.18],
  [-0.05, 0.76, 0.14, 0.55, 0.22, 0.19],
  [-0.06, 0.79, 0.14, 0.51, 0.18, 0.19],
];
export function angularDistance(z: number) {
  let dc = 0;
  for (let i = 0; i < 64; i++)
    dc += (4282.75 * z) / 64 / Math.sqrt(0.3 * (1 + (z * (i + 0.5)) / 64) ** 3 + 0.7);
  return dc / (1 + z);
}
const ref = 'hst.acs.f606w';
function prior() {
  const rows = [];
  for (let i = 0; i < 52; i++) {
    const z = 0.075 + 0.1 * i,
      a = 1 + z,
      da = angularDistance(z);
    // DL = DA (1+z)^2 supplies Tolman dimming. AB fnu recovers one
    // factor of (1+z) from the observed bandwidth (Hogg 1999, eq. 22).
    const dm = 5 * Math.log10(da * a * a) + 25 - 2.5 * Math.log10(a);
    const volume = (da * a) ** 2 / Math.sqrt(0.3 * a ** 3 + 0.7);
    for (let j = 0; j < 12; j++) {
      const passive = j < 3;
      const s = {
        z,
        passive,
        slope: passive ? 1.35 + 0.35 * j : -0.63 + 0.75 * ((j - 3) % 3),
        av: passive ? 0.08 : 0.08 + 0.41 * Math.floor((j - 3) / 3),
      };
      const v = response(s, ref, 0.59);
      if (v < 1e-6) continue;
      const ml = passive ? 3 / a : 0.72 / a ** 1.15;
      const unit = 4.81 + dm + 2.5 * Math.log10(ml / v);
      // Smoothed single-Schechter approximation to the ZFOURGE trends
      // (Tomczak+ 2014); exponential continuation beyond z=3.
      const knee = passive ? 10.72 : 10.72 + 0.05 * Math.min(2, z);
      const alpha = passive ? -0.85 : -1.35 - 0.06 * Math.min(z, 3);
      const phi = passive ? 6 * Math.exp(-1.35 * z) : Math.exp(-0.85 * z);
      rows.push({
        ...s,
        v,
        da,
        unit,
        knee,
        alpha,
        template: 12 * i + j,
        weight: volume * phi * (passive ? 1 : Math.pow(1.55, (j - 3) % 3)),
      });
    }
  }
  return rows;
}

function sample() {
  let seed = 873194;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed + 0.5) / 4294967296;
  }
  const rows = prior();
  const result = [];
  // Stratified importance resampling in narrow observed magnitude bins.
  // A sparse bright extension is independent of the 23.5–28.5 census.
  for (let k = 10; k < 80; k++) {
    const m = 20.5 + k / 10;
    const cdf: number[] = [];
    let total = 0;
    for (const r of rows) {
      const x = 10 ** ((r.unit - m - 0.05) / 2.5 - r.knee);
      total += r.weight * x ** (1 + r.alpha) * Math.exp(-x);
      cdf.push(total);
    }
    const count = Math.round(540 * 10 ** ((m - 28.4) * (k < 30 ? 0.36 : 0.27)));
    for (let j = 0; j < count; j++) {
      const mag = m + 0.1 * random();
      const draw = total * random();
      const r = rows[cdf.findIndex((x) => x >= draw)]!;
      const mass = (r.unit - mag) / 2.5;
      const bin = sizes[Math.min(5, Math.floor(2 * r.z))]!;
      const t = r.passive ? 0 : 3;
      const scatter = Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
      const logR = bin[t]! + bin[t + 1]! * (mass - 10.699) + bin[t + 2]! * scatter;
      const re = Math.min(1.65, Math.max(0.025, (206.265 * 10 ** logR) / r.da));
      const irregular = !r.passive && random() < Math.min(0.92, 0.1 + 0.32 * r.z);
      const thickness = r.passive ? 0.6 : irregular ? 0.32 : 0.15;
      const q = Math.sqrt(thickness ** 2 + (1 - thickness ** 2) * random() ** 2);
      // Massive, settled star-formers can be bulge dominated too.
      const discN = r.passive
        ? 3.8
        : irregular && random() < 0.58
          ? 0.65
          : random() < 0.22
            ? 1.8
            : 1;
      const n = !irregular && discN === 1.8 && mass > 9.25 ? 3.8 : discN;
      result.push({ ...r, mag, mass, re, q, n, irregular });
    }
  }
  return result;
}
export const fieldPopulation = sample();
const limits = [0.23, 0.55, 1.65];
const cohorts = limits.map((limit, i) =>
  fieldPopulation.filter((s) => s.re <= limit && s.re > (limits[i - 1] ?? 0)),
);
const census = fieldPopulation.filter((s) => s.mag >= 23.5).length;
export const fieldBytes = (4 + 2 * fieldPopulation.length) * 16;
export function fieldTable(ids: readonly string[], wavelengths: readonly number[]) {
  const data = new Float32Array(fieldBytes / 4);
  // Each redshift / SED grid point is shared by many masses.
  const colours = new Map<number, number[]>();
  let index = 4;
  for (const [i, group] of cohorts.entries()) {
    data.set([index, group.length, (1313400 * group.length) / census, limits[i]!], 4 * i);
    for (const s of group) {
      const flux = 10 ** (0.4 * (22.5 - s.mag));
      let colour = colours.get(s.template);
      if (!colour) {
        colour = [0, 1, 2].map((c) => response(s, ids[c] ?? '', wavelengths[c]!) / s.v);
        colours.set(s.template, colour);
      }
      for (let c = 0; c < 3; c++) {
        const f = flux * colour[c]!;
        data[4 * index + c] = f;
        data[12 + c]! += (f * 1313400) / census / 3600 ** 2;
      }
      data[4 * index + 3] = s.re;
      data.set([s.q, s.n, +s.irregular, s.z], 4 * index + 4);
      index += 2;
    }
  }
  return data;
}
