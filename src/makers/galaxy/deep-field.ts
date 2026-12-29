// Conditional light cone. HDF fixes the marginal N(m), the evolving Schechter
// prior fixes p(z,type,M | m). The same objects survive filter changes.
import { REGISTERED_BANDS } from '../../engine/config';
import { coneBands } from './physics/cones';
import sed from '../../generated/default_sed_v2.json' with { type: 'json' };

const known = [...REGISTERED_BANDS, ...coneBands(sed.scrubber.wavelength_um)];
const bandWaves = new Map(known.map(b => [b.id, b.effectiveWavelengthUm]));
const filters = new Map(known.map((b) => [b.id, b.weights as [number, number][]]));
type Spectrum = {
  z: number;
  passive: boolean;
  slope: number;
  av: number;
  ew: number;
  bump: number;
  oxygen: number;
};
// Rest wavelengths (micron) and equivalent widths relative to H alpha.
// Deposit unresolved lines between adjacent log-lambda samples so their
// integrated equivalent width survives the coarse filter quadrature.
const lines = [
  [0.3727, 0.45],
  [0.4861, 0.32],
  [0.4959, 0.35],
  [0.5007, 1.05],
  [0.6563, 1],
] as const;
function response(s: Spectrum, band: string, fallback: number) {
  function fnu(lambda: number) {
    const l = lambda / (1 + s.z);
    if (l < 0.0912) return 0;
    const igm = l < 0.1216 ? Math.exp(-0.0036 * (lambda / 0.1216) ** 3.46) : 1;
    // Broad 2175 Angstrom absorption feature in the rest-frame UV.
    const bump = s.bump / (1 + ((l - 0.2175) / 0.025) ** 2);
    const dust = 10 ** (-0.4 * (s.av * (0.55 / l) ** 0.85 + bump));
    const uv = Math.min(1, l / 0.32) ** (s.passive ? 0 : s.av * 0.65);
    const continuum = uv * (Math.min(0.8, l) / 0.55) ** s.slope * Math.min(1, (1.5 / l) ** 1.7);
    const blue = Math.min(1, Math.max(0, (0.43 - l) / 0.07));
    const brk = s.passive ? 1 - 0.76 * blue : 1 - 0.28 * blue;
    return continuum * brk * dust * igm;
  }
  const weights = filters.get(band);
  if (!weights) return fnu(fallback);
  let sum = 0;
  for (const [i, w] of weights) sum += w * fnu(sed.scrubber.wavelength_um[i]!);
  if (s.ew) {
    const grid = sed.scrubber.wavelength_um;
    for (const [rest, ratio] of lines) {
      const lambda = rest * (1 + s.z);
      const i = grid.findIndex((x) => x >= lambda);
      if (i <= 0) continue;
      const dx = grid[i]! - grid[i - 1]!;
      const t = (lambda - grid[i - 1]!) / dx;
      const w = (k: number) => weights.find(([j]) => j === k)?.[1] ?? 0;
      sum +=
        ((fnu(lambda) * s.ew * ratio * (rest >= 0.495 && rest < 0.51 ? s.oxygen : 1) * (1 + s.z)) /
          dx) *
        ((1 - t) * w(i - 1) + t * w(i));
    }
  }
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
  for (let i = 0; i < 88; i++) {
    const z = 0.075 + 0.1 * i,
      a = 1 + z,
      da = angularDistance(z);
    // DL = DA (1+z)^2 supplies Tolman dimming. AB fnu recovers one
    // factor of (1+z) from the observed bandwidth (Hogg 1999, eq. 22).
    const dm = 5 * Math.log10(da * a * a) + 25 - 2.5 * Math.log10(a);
    const volume = (da * a) ** 2 / Math.sqrt(0.3 * a ** 3 + 0.7);
    for (let j = 0; j < 12; j++) {
      const passive = j < 3;
      const variant = (i + j) % 3;
      const s = {
        bump: passive ? 0 : [0, 0.25, 0.9][variant]!,
        oxygen: [0.35, 1, 2.35][variant]!,
        z,
        passive,
        ew: passive ? 0 : Math.min(0.08, 0.011 * a ** 1.55) * 0.4 ** ((i + 2 * j) % 3),
        slope: passive ? 1.35 + 0.35 * j : -0.98 + 0.82 * ((j - 3) % 3),
        av: passive ? 0.08 : 0.05 + 0.35 * Math.floor((j - 3) / 3),
      };
      const v = response(s, ref, 0.59);
      const ir = response(s, 'jwst.nircam.f150w', 1.5);
      const ml = passive ? 3 / a : 0.72 / a ** 1.15;
      const unit = 4.81 + dm + 2.5 * Math.log10(ml);
      // Smoothed single-Schechter approximation to the ZFOURGE trends
      // (Tomczak+ 2014); exponential continuation beyond z=3.
      const knee = passive ? 10.72 : 10.72 + 0.05 * Math.min(2, z);
      const alpha = passive ? -0.85 : -1.35 - 0.06 * Math.min(z, 3);
      const phi = passive ? 6 * Math.exp(-1.35 * z) : Math.exp(-0.85 * z);
      rows.push({
        ...s,
        v,
        ir,
        da,
        unit,
        knee,
        alpha,
        template: 12 * i + j,
        weight: volume * phi * (passive ? 1 : Math.pow(1.3, (j - 3) % 3)),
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
  // Union of two detection catalogues. Normalise the luminosity function
  // in each bin against ACS counts. Only draw F150W sources missing from
  // ACS, retaining fixed sky positions through arbitrary filter changes.
  const limit = 29.8;
  // Preserve the original draws, including the sparse bright tail.
  // Add the deficit on a separate stream, carrying fractional counts
  // across bins where even one template represents ~153 per deg².
  let remainder = 0.5;
  const bins = [
    ...Array.from({ length: 83 }, (_, i) => ({ k: i + 10, wide: false })),
    ...Array.from({ length: 60 }, (_, i) => ({ k: i - 30, wide: true })),
  ];
  for (const { k, wide } of bins) {
    const m = 20.5 + k / 10;
    const base = 540 * 10 ** (Math.min(0, m - 28.4) * 0.27 +
      Math.min(0, m - 23.5) * 0.5 + Math.max(0, m - 28.4) * 0.21);
    // Approximate d log10 N / dm in the transition to the bright,
    // Euclidean regime. Anchor continuously to the measured HDF bins.
    const bright = 540 * 10 ** (-4.9 * 0.27 + (m - 23.5) * 0.45 + Math.min(0, m - 20.5) * 0.13);
    let optical = 0;
    for (const band of ['v', 'ir'] as const) {
      const cdf: number[] = [];
      let total = 0;
      for (const r of rows) {
        const response = r[band];
        if (
          response > 1e-6 &&
          (band === 'v' || m + 0.05 - 2.5 * Math.log10(r.v / response) >= limit)
        ) {
          const x = 10 ** ((r.unit - m - 0.05) / 2.5 - r.knee) / response;
          // Dustier spectra become more likely above log M ~ 9.
          const dusty = Math.min(1, Math.max(0, Math.log10(x) + r.knee - 8.25));
          const mix = r.passive ? 1 : Math.exp((dusty - 0.55) * 3 * (r.av - 0.4));
          total += mix * r.weight * x ** (1 + r.alpha) * Math.exp(-x);
        }
        cdf.push(total);
      }
      if (band === 'v') optical = total;
      const expected = base * total / optical;
      let number = Math.round(expected);
      if (wide) {
        remainder += Math.max(0, bright * total / optical - (k >= 10 ? number : 0));
        number = Math.floor(remainder);
        remainder -= number;
      }
      for (let j = 0; j < number; j++) {
        const mag = m + 0.1 * random();
        const draw = total * random();
        const r = rows[cdf.findIndex((x) => x >= draw)]!;
        if (band === 'ir' && mag - 2.5 * Math.log10(r.v / r.ir) < limit) continue;
        const mass = (r.unit - mag) / 2.5 - Math.log10(r[band]);
        const bin = sizes[Math.min(5, Math.floor(2 * r.z))]!;
        const t = r.passive ? 0 : 3;
        const scatter = Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
        // Extrapolate the high-z size evolution and allow compact
        // starbursts among the low-mass star forming population.
        const compact = !r.passive && random() < 0.115;
        const irregular = !r.passive && random() < Math.min(0.92, 0.2 + 0.36 * r.z);
        const logR =
          -Math.log10(Math.max(1, (1 + r.z) / 3.75)) -
          (compact ? 0.27 : 0) +
          (irregular ? 0.065 : 0) +
          (r.passive || compact ? 0 : 0.12 * Math.min(1, Math.max(0, 27 - mag))) +
          bin[t]! +
          bin[t + 1]! * (mass - 10.699) +
          bin[t + 2]! * scatter;
        const radius = (206.265 * 10 ** logR) / r.da;
        // Preserve the original sampling strata independently of the
        // profile. Bright discs include a tail of large low-SB objects.
        const disc = r.passive || compact ? 0 : Math.min(1, Math.max(0, 27 - mag));
        const re = Math.min(maxFieldRadius, Math.max(.025, radius * 10 ** (disc * (.105 + .045 * scatter))));
        const thickness = r.passive || compact ? 0.54 : irregular ? 0.38 : mass < 9.5 ? 0.33 : 0.14;
        const q = Math.sqrt(thickness ** 2 + (1 - thickness ** 2) * random() ** 2);
        const bulge = r.passive || compact || (!irregular && mass > 9.25 && random() < 0.35);
        const n = bulge ? 3.8 : irregular && random() < 0.44 ? 0.65 : random() < 0.36 ? 1.8 : 1;
        result.push({ ...r, band, mag, mass, re, q, n, irregular, radius, wide, disc });
      }
    }
  }
  return result;
}
export const maxFieldRadius = 3;
export const fieldPopulation = sample();
const limits = [0.23, 0.55, 1.65];
export const cohorts = limits.map((limit, i) =>
  fieldPopulation.filter((s) => {
    if (s.wide) return i === limits.length - 1;
    const size = Math.min(1.65, s.radius);
    return size <= limit && size > (limits[i - 1] ?? 0);
  }),
);
export const census = fieldPopulation.filter(
  (s) => s.band === 'v' && s.mag >= 23.5 && s.mag < 28.5,
).length;
export const fieldBytes = (4 + 2 * fieldPopulation.length) * 16;

export function neighbours(seed: number) {
  // A sparse MW-like environment. Inverse CDF of the faint part of
  // a Schechter LF (alpha -1.3), no conditioning on the camera.
  let state = seed ^ 0x762314ab;
  const uniform = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state + 0.5) / 4294967296;
  };
  const members = [];
  const satellites = Math.floor(8 + 16 * uniform());
  for (let i = 0; i < satellites + 10; i++) {
    const satellite = i < satellites;
    const r = satellite
      ? 22 + 278 * uniform()
      : Math.cbrt(0.3 ** 3 + (2 ** 3 - 0.3 ** 3) * uniform());
    const kpc = satellite ? r : 1000 * r;
    const mu = 2 * uniform() - 1,
      phi = 2 * Math.PI * uniform(),
      rho = kpc * Math.sqrt(1 - mu * mu);
    const bright = satellite ? -18 : -21,
      faint = satellite ? -10 : -13;
    const mr = bright + Math.log10(1 + uniform() * (10 ** (0.12 * (faint - bright)) - 1)) / 0.12;
    const re = 0.65 * 10 ** (-0.115 * (mr + 15) + 0.42 * (uniform() - 0.5));
    members.push({
      x: rho * Math.cos(phi),
      y: rho * Math.sin(phi),
      z: kpc * mu,
      mr,
      re,
      mu: uniform(),
      angle: 2 * Math.PI * uniform(),
      passive: uniform() < (satellite ? 0.6 : 0.25),
    });
  }
  return members;
}

export const localBytes = 16 * (1 + 3 * 64);
export function localTable(
  seed: number,
  scale: number,
  z: number,
  ids: readonly string[],
  waves: readonly number[],
  members: ReturnType<typeof neighbours> = neighbours(seed),
) {
  const data = new Float32Array(localBytes / 4);
  data.set([members.length, scale, z, localBytes / 16]);
  members.forEach((m, i) => {
    const spectrum = {
      z,
      passive: m.passive,
      slope: m.passive ? 1.55 : 0.35,
      av: 0.16,
      bump: 0,
      oxygen: 1,
      ew: m.passive ? 0 : 0.004,
    };
    const f = 10 ** (-0.4 * (m.mr + 25 - 22.5)) / response(spectrum, '', 0.62 * (1 + z));
    const sin = Math.sqrt(1-m.mu*m.mu);
    const colour = waves.map((w, j) => f * response(spectrum, ids[j] ?? '', w));
    data.set(
      [
        m.x,
        m.y,
        m.z,
        m.re,
        ...colour,
        m.passive ? 0.48 : 0.2,
        sin * Math.cos(m.angle),
        sin * Math.sin(m.angle),
        m.mu,
        m.passive ? 1.8 : 1,
      ],
      4 + 12 * i,
    );
  });
  return data;
}
export function fieldTable(ids: readonly string[], wavelengths: readonly number[]) {
  const data = new Float32Array(fieldBytes / 4);
  // Each redshift / SED grid point is shared by many masses.
  const colours = new Map<number, number[]>();
  const waves = [0, 1, 2].map(c => {
    const id = ids[c];
    if (id === ref) return .59;
    if (id === 'jwst.nircam.f150w') return 1.5;
    return bandWaves.get(id ?? '') ?? wavelengths[c];
  });
  let index = 4;
  for (const [i, group] of cohorts.entries()) {
    const largest = group.reduce((r, s) => Math.max(r, s.re), 0);
    data.set([index, group.length, (1313400 * group.length) / census, largest], 4 * i);
    for (const s of group) {
      const flux = 10 ** (0.4 * (22.5 - s.mag)) / s[s.band];
      let colour = colours.get(s.template);
      if (!colour) {
        colour = [0, 1, 2].map((c) => response(s, ids[c] ?? '', wavelengths[c]!));
        colours.set(s.template, colour);
      }
      // Longer dust columns redden inclined bright discs. Keep the
      // selection magnitude fixed and use wavelength, never RGB slot.
      const tilt = s.disc * (.18 + .75 * (1 - s.q));
      const anchor = s.band === 'v' ? .59 : 1.5;
      for (let c = 0; c < 3; c++) {
        const wave = Math.min(1.8, waves[c] ?? anchor);
        const f = flux * colour[c]!;
        data[4 * index + c] = f * (wave / anchor) ** tilt;
        // Wide-angle fallback is the unresolved background. Smearing
        // the resolved bright extension over the entire sphere lifts
        // the sky even in a dark foreground dust lane. Keep the original
        // orientation-averaged integrated light for this term.
        if (!s.wide) data[12 + c]! += (f * 1313400) / census / 3600 ** 2;
      }
      data[4 * index + 3] = s.re;
      data.set([s.q, s.n, +s.irregular, s.z], 4 * index + 4);
      index += 2;
    }
  }
  data[15] = fieldBytes / 16;
  return data;
}
