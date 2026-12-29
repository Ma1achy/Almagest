// The galaxies near a scene's own, as its surroundings in the dark matter view: their places, colours and table for the sky pass.
// Far galaxies are the catalogue's (universe/sky.ts).
import { REGISTERED_BANDS } from './generated/config';
import { coneBands } from './physics/cones';
import sed from './default_sed_v2.json' with { type: 'json' };

const known = [...REGISTERED_BANDS, ...coneBands(sed.scrubber.wavelength_um)];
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

/** Rows of the sky's header: the light of galaxies too faint to be listed, and where the near ones' table begins. */
export const HEADER_BYTES = 64;
export const headerTable = () => { const h = new Float32Array(HEADER_BYTES / 4); h[15] = HEADER_BYTES / 16; return h; };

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

export type Neighbour = ReturnType<typeof neighbours>[number];
export const localBytes = 16 * (1 + 3 * 64);
export function localTable(
  scale: number,
  z: number,
  ids: readonly string[],
  waves: readonly number[],
  members: readonly Neighbour[],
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
