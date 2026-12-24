// The dust density function: rho_dust(world; footprint), the one source of
// dust for every renderer. CPU twin of dust-density.wgsl (keep both in step).
//
//   rho_smooth   = sum_phase map_p(R, phi) * vertical_p(z - z0) * bubble  (diffuse dust)
//   clumped      = molecular cloud dust, its own mean, residual and s2 (dustClumped)
//   rho_residual = rho_smooth * (F - 1)
//   s2           = log-density variance the footprint leaves unresolved
//   gas emission   H-alpha of star formation and diffuse ionised gas, and
//                  the young-star weight, with the same smooth + residual split
//
// map_p is the face-on tau_V of phase p (gas-maps.ts); vertical_p a unit
// sech² profile of the phase's rms height (lifted dust: exponential). F is the
// unit-mean multi-octave field of field.ts, each octave's log contrast
// scaled so the field's total log variance is the local mass-weighted
// ln(1 + b^2 M^2) of the phases present: cold, molecular arm gas is
// clumpy, warm interarm gas smooth. Octaves the footprint does not resolve
// are left out of F and returned as s2 for the march's clumping closure.
// E[F] = 1, so the residual is unbiased about rho_smooth.
import { CHANNEL_SIGMA, DUST_OCTAVES, OCTAVE_OFFSETS, OCTAVE_ROTATIONS, DUST_TILE, TILE_SPAN, dustFrame, type DustFieldParams,
  type ShearFn, type TileSampler } from './field';
import { solarRows, CLOUD_ROWS, GAS_TABLE, type GasMaps } from './gas-maps';
import { GasParams } from './gas-rows';

/** Where the numbers of a galaxy's gas parameters stand (gas-rows.ts). */
const Q = {
  count: GasParams.float('clouds', 'count'),
  digHeight: GasParams.float('misc', 'digHeight'),
  digShare: GasParams.float('misc', 'digShare'),
  halpha: GasParams.float('clouds', 'halpha'),
  lifted: GasParams.float('misc', 'lifted'),
  lnSpan: GasParams.float('geom', 'lnSpan'),
  nPhi: GasParams.float('geom', 'nPhi'),
  nR: GasParams.float('geom', 'nR'),
  north: GasParams.float('bubble1', 'north'),
  on: GasParams.float('bubble1', 'on'),
  rMin: GasParams.float('geom', 'rMin'),
  radius: GasParams.float('bubble0', 'radius'),
  shell: GasParams.float('bubble1', 'shell'),
  south: GasParams.float('bubble1', 'south'),
  x: GasParams.float('bubble0', 'x'),
  y: GasParams.float('bubble0', 'y'),
  z: GasParams.float('bubble0', 'z'),
} as const;

/** Total log-density variance of the calibrated field at unit strength. */
export const FIELD_VARIANCE = DUST_OCTAVES.reduce((s, o) => s + o.sigma * o.sigma, 0);
/** Largest gain the baked tile can deliver: its strongest channel over the strongest octave. */
export const GAIN_MAX = CHANNEL_SIGMA[3] / Math.max(...DUST_OCTAVES.map(o => o.sigma));

function bilinear(m: GasMaps, data: Float32Array, u: number, v: number, c: number) {
  // u radial (clamped), v azimuth (wrapped); texel centres at i + .5.
  const nR = m.params[Q.nR]!, nPhi = m.params[Q.nPhi]!;
  const x = Math.min(Math.max(u * nR - .5, 0), nR - 1);
  const y = v * nPhi - .5;
  const i = Math.min(Math.floor(x), nR - 2), j = Math.floor(y);
  const fx = x - i, fy = y - j;
  const j0 = ((j % nPhi) + nPhi) % nPhi, j1 = (j0 + 1) % nPhi;
  const at = (a: number, b: number) => data[4 * (a * nPhi + b) + c]!;
  return (at(i, j0) * (1 - fy) + at(i, j1) * fy) * (1 - fx) + (at(i + 1, j0) * (1 - fy) + at(i + 1, j1) * fy) * fx;
}

function row(m: GasMaps, u: number, k: number) {
  const x = Math.min(Math.max(u * GAS_TABLE - .5, 0), GAS_TABLE - 1);
  const i = Math.min(Math.floor(x), GAS_TABLE - 2), f = x - i;
  const a = 4 * (4 + 2 * i + k), b = 4 * (4 + 2 * (i + 1) + k), q = m.params;
  return [0, 1, 2, 3].map(c => q[a + c]! + f * (q[b + c]! - q[a + c]!));
}

/** Local plane-parallel approximation inside the solar neighbourhood.
 * Pack midplane densities, inverse scale heights and vertical origin.
 * The march applies the cavity once, after blending with the packets. */
export function solarLayer(gas: Parameters<typeof solarRows>[0]) {
  const { maps, u, localU } = solarRows(gas);
  const h = row(maps, u, 0);
  const v = -h[3]! / (2 * Math.PI);
  h[3] = maps.params[Q.lifted]!;
  const rho = h.map((s, i) => bilinear(maps, maps.map, localU, v, i) /
    (s * (i === 3 ? 2 : 4 * Math.sqrt(3) / Math.PI)));
  return Float32Array.of(...rho, ...h.map(s => 1 / s), bilinear(maps, maps.aux, localU, v, 0), 1, 0, 0);
}

/** Per-phase smooth density (tau_V per scene unit), Mach log variances and emission inputs at a point. */
export function dustPhases(m: GasMaps, world: readonly [number, number, number]) {
  const [x, y, z] = world, q = m.params;
  const r = Math.hypot(x, y);
  const u = Math.log(Math.max(r, 1e-9) / q[Q.rMin]!) / q[Q.lnSpan]!;
  // Rows are stored in the arm's frame (gas-maps.ts): h[3] is the arm phase.
  const h = row(m, u, 0), variance = row(m, u, 1);
  const turns = (Math.atan2(y, x) - h[3]!) / (2 * Math.PI);
  const v = turns - Math.floor(turns);
  const dz = z - bilinear(m, m.aux, u, v, 0);
  // Nothing beyond the outermost row.
  const edge = Math.min(1, Math.max(0, (1 - u) * m.params[Q.nR]!));
  const layer = (c: number) => {
    const s = Math.max(h[c]!, 1e-9);
    // Normalised logistic derivative, rms s. Evaluate with a negative
    // exponent even far outside the layer.
    const rate = Math.PI / (Math.sqrt(3) * s);
    const e = Math.exp(-Math.abs(dz) * rate);
    return rate * e / (1 + e) ** 2;
  };
  const he = q[Q.lifted]!;
  const b = bubble(m, x, y, z) * edge;
  const rho = [0, 1, 2].map(c => bilinear(m, m.map, u, v, c) * layer(c) * b);
  rho.push(bilinear(m, m.map, u, v, 3) * Math.exp(-Math.abs(dz) / he) / (2 * he) * b);
  const hd = q[Q.digHeight]!, dig = q[Q.digShare]!;
  const s = Math.max(h[0]!, 1e-9);
  const thin = Math.exp(-.5 * (dz / s) ** 2) / (Math.sqrt(2 * Math.PI) * s) * edge, ha = q[Q.halpha]!, young = bilinear(m, m.aux, u, v, 2);
  return {
    rho, variance,
    clumped: bilinear(m, m.aux, u, v, 3) * layer(0) * b,
    hii: young * ha * (1 - dig) * thin,
    dig: bilinear(m, m.aux, u, v, 1) * ha * dig * edge * Math.exp(-Math.abs(dz) / hd) / (2 * hd),
    young: young * thin,
  };
}

/** Face-on tau_V of all dust, diffuse and clumped, at a point of the plane (no bubble). */
export function mapColumn(m: GasMaps, x: number, y: number) {
  const q = m.params, u = Math.log(Math.max(Math.hypot(x, y), 1e-9) / q[Q.rMin]!) / q[Q.lnSpan]!;
  const turns = (Math.atan2(y, x) - row(m, u, 0)[3]!) / (2 * Math.PI), v = turns - Math.floor(turns);
  const edge = Math.min(1, Math.max(0, (1 - u) * m.params[Q.nR]!));
  return ([0, 1, 2, 3].reduce((s, c) => s + bilinear(m, m.map, u, v, c), 0) + bilinear(m, m.aux, u, v, 3)) * edge
    + cloudColumn(m, x, y);
}

/** Number of named clouds in the maps. */
export function cloudCount(m: GasMaps) {
  return m.params[Q.count]!;
}

/**
 * Named-cloud dust density (tau_V per scene unit) at a point, each cloud's
 * Gaussian broadened by the footprint (the sample kernel's sigma), so an
 * unresolved cloud keeps its mass as a smooth blob.
 */
export function cloudDensity(m: GasMaps, world: readonly [number, number, number], footprint: number) {
  const c = m.clouds, f2 = footprint * footprint;
  let rho = 0;
  for (let k = 0; k < cloudCount(m); k++) {
    const o = 4 * CLOUD_ROWS * k;
    const d = [world[0] - c[o]!, world[1] - c[o + 1]!, world[2] - c[o + 2]!];
    if (d[0]! * d[0]! + d[1]! * d[1]! + d[2]! * d[2]! > 25 * (c[o + 7]! * c[o + 7]! + f2)) continue;
    let q = 0, norm = 15.749609945;  // (2 pi)^1.5
    for (let a = 1; a <= 3; a++) {
      const b = o + 4 * a, s2 = c[b + 3]! * c[b + 3]! + f2;
      const x = d[0]! * c[b]! + d[1]! * c[b + 1]! + d[2]! * c[b + 2]!;
      q += x * x / s2;
      norm *= Math.sqrt(s2);
    }
    rho += c[o + 3]! * Math.exp(-.5 * q) / norm;
  }
  return rho;
}

/** Face-on column (tau_V) of the named clouds at a point of the plane. */
export function cloudColumn(m: GasMaps, x: number, y: number) {
  const c = m.clouds;
  let tau = 0;
  for (let k = 0; k < cloudCount(m); k++) {
    const o = 4 * CLOUD_ROWS * k;
    // Covariance projected on the plane: sum_a s_a^2 a_xy a_xy^T.
    let cxx = 0, cxy = 0, cyy = 0;
    for (let a = 1; a <= 3; a++) {
      const b = o + 4 * a, s2 = c[b + 3]! * c[b + 3]!;
      cxx += s2 * c[b]! * c[b]!; cxy += s2 * c[b]! * c[b + 1]!; cyy += s2 * c[b + 1]! * c[b + 1]!;
    }
    const det = cxx * cyy - cxy * cxy, dx = x - c[o]!, dy = y - c[o + 1]!;
    if (!(det > 0)) continue;
    tau += c[o + 3]! * Math.exp(-.5 * (cyy * dx * dx - 2 * cxy * dx * dy + cxx * dy * dy) / det) / (2 * Math.PI * Math.sqrt(det));
  }
  return tau;
}

/** Local Bubble multiplier: empty inside, full beyond the shell. */
export function bubble(m: GasMaps, x: number, y: number, z: number) {
  const q = m.params;
  if (!(q[Q.on]! > 0)) return 1;
  const dz = z - q[Q.z]!;
  const d = Math.hypot(Math.hypot(x - q[Q.x]!, y - q[Q.y]!) / q[Q.radius]!, dz / (dz > 0 ? q[Q.north]! : q[Q.south]!));
  // The measured wall is the centre of a shell of fixed physical
  // thickness. Convert the fractional ellipsoid radius to radial offset.
  if (!d) return 0;
  const offset = Math.hypot(x - q[Q.x]!, y - q[Q.y]!, dz) * (1 - 1 / d);
  const t = Math.min(1, Math.max(0, .5 + offset / q[Q.shell]!));
  return t * t * (3 - 2 * t);
}

export function dustSmooth(m: GasMaps, world: readonly [number, number, number]) {
  return dustPhases(m, world).rho.reduce((s, d) => s + d, 0);
}

/** Field gain: the octaves' log contrast scale giving the local mass-weighted ln(1 + b^2 M^2). */
export function dustGain(m: GasMaps, p: DustFieldParams, world: readonly [number, number, number]) {
  const { rho, variance } = dustPhases(m, world);
  const total = rho.reduce((s, d) => s + d, 0);
  if (!(total > 0)) return 0;
  return Math.min(GAIN_MAX, Math.sqrt(rho.reduce((s, d, c) => s + d * variance[c]!, 0) / total / FIELD_VARIANCE)) * p.strength;
}

// Octave k is resolved at filter scale f when its filtered width is under
// half a period (the dust_field cut). A band [fine, coarse) holds the
// octaves resolved at `fine` but not at `coarse`.
function octaveWidth(p: DustFieldParams, stretch: number, k: number, f: number, frequency: number) {
  return f * Math.max(stretch, p.vertical * DUST_OCTAVES[k]!.vertical) * frequency / p.topPeriod;
}

/**
 * Product of the field octaves in the band [fine, coarse) (scene units;
 * coarse = Infinity for the top), at gain `gain`. Unit mean per band, so
 * F(fp) = band(fp, l) * band(l, Infinity) for any l.
 */
export function dustFieldBand(p: DustFieldParams, tile: TileSampler, world: readonly [number, number, number], gain: number,
  fine: number, coarse: number, shear?: ShearFn) {
  if (!(gain > 0)) return 1;
  const { q, stretch } = dustFrame(p, world, shear);
  const x = q[0] / p.topPeriod, y = q[1] / p.topPeriod;
  const u = 0.5 * x, w = 0.5 * y;
  const dx = 0.33 * (Math.sin(1.73 * w + 0.51 * u) + Math.sin(2.31 * w - 1.13 * u) + Math.sin(1.06 * w + 1.67 * u));
  const dy = 0.33 * (Math.sin(1.87 * u - 0.43 * w) + Math.sin(2.17 * u + 1.37 * w) + Math.sin(0.79 * u - 1.89 * w));
  const dzw = 0.33 * (Math.sin(1.32 * u + 1.47 * w) + Math.sin(1.57 * u - 1.11 * w) + Math.sin(0.53 * u + 2.07 * w));
  let density = 1, frequency = 1;
  for (let k = 0; k < DUST_OCTAVES.length; k++) {
    const oc = DUST_OCTAVES[k]!;
    const width = octaveWidth(p, stretch, k, fine, frequency);
    if (width < .5 && !(octaveWidth(p, stretch, k, coarse, frequency) < .5)) {
      const sigma = oc.sigma * gain;
      const R = OCTAVE_ROTATIONS[k]!, o = OCTAVE_OFFSETS[k]!;
      const zz = dzw / frequency + q[2] * oc.vertical / p.topPeriod;
      const coord = (r: number) => (R[3 * r]! * (x + dx / frequency) + R[3 * r + 1]! * (y + dy / frequency) + R[3 * r + 2]! * zz) * (frequency / TILE_SPAN) + o[r]! + p.phase[r]!;
      const lod = Math.log2(width * DUST_TILE / TILE_SPAN);
      const t = tile([coord(0), coord(1), coord(2)], Math.max(0, lod, 3 * lod - 6));
      const mix = Math.min(2, Math.max(0, (sigma - 0.36) * 5));
      const fine2 = t[2] + Math.min(1, Math.max(0, p.regime - 1)) * (t[3] - t[2]);
      const d = mix < 1 ? t[0] + mix * (t[1] - t[0]) : t[1] + (mix - 1) * (fine2 - t[1]);
      density *= 1 + Math.min(sigma / 0.36, 1) * (d - 1);
    }
    frequency *= p.ratio * oc.ratioScale;
  }
  return density;
}

/** Log-density variance of the octaves in the band [fine, coarse) at gain `gain`. */
export function dustS2Band(p: DustFieldParams, world: readonly [number, number, number], gain: number, fine: number, coarse: number,
  shear?: ShearFn) {
  const { stretch } = dustFrame(p, world, shear);
  let s2 = 0, frequency = 1;
  for (let k = 0; k < DUST_OCTAVES.length; k++) {
    if (octaveWidth(p, stretch, k, fine, frequency) < .5 && !(octaveWidth(p, stretch, k, coarse, frequency) < .5)) {
      s2 += (DUST_OCTAVES[k]!.sigma * gain) ** 2;
    }
    frequency *= p.ratio * DUST_OCTAVES[k]!.ratioScale;
  }
  return s2;
}

/** [rho_smooth, rho_residual, s2] for a filter footprint (scene units). */
export function dustDensity(m: GasMaps, p: DustFieldParams, tile: TileSampler, world: readonly [number, number, number],
  footprint: number, shear?: ShearFn): [number, number, number] {
  const smooth = dustSmooth(m, world);
  if (!(smooth > 0)) return [0, 0, 0];
  const gain = dustGain(m, p, world);
  const f = dustFieldBand(p, tile, world, gain, footprint, Infinity, shear);
  return [smooth, smooth * (f - 1), dustS2Band(p, world, gain, 0, footprint, shear)];
}

/**
 * Clumped molecular dust: [mean, resolved residual, s2] for a footprint.
 * Its log variance is ln(1 + b^2 M^2) of the molecular gas; the octaves
 * resolved at the footprint carry what the tile can (gain up to
 * GAIN_MAX), and s2 is everything finer plus the excess the tile cannot
 * carry, which the march's clumping closure applies.
 */
export function dustClumped(m: GasMaps, p: DustFieldParams, tile: TileSampler, world: readonly [number, number, number],
  footprint: number, shear?: ShearFn): [number, number, number] {
  const e = dustPhases(m, world);
  const mean = e.clumped + cloudDensity(m, world, footprint);
  if (!(mean > 0)) return [0, 0, 0];
  const want = e.variance[0]!, gain = Math.min(GAIN_MAX, Math.sqrt(want / FIELD_VARIANCE)) * p.strength;
  const f = dustFieldBand(p, tile, world, gain, footprint, Infinity, shear);
  const excess = Math.max(0, want - gain * gain * FIELD_VARIANCE);
  return [mean, mean * (f - 1), dustS2Band(p, world, gain, 0, footprint, shear) + excess];
}

/**
 * [j_gas smooth, j_gas residual, j_young smooth, j_young residual] for a footprint.
 * j_gas: H-alpha emissivity (10^41 erg/s per scene unit^3) of H II regions (in the
 * molecular layer, clumped by the field) plus diffuse ionised gas (smooth).
 * j_young: young-star weight per scene unit^3 (unit integral over the
 * galaxy), clumped by the same field. Band conversion belongs to the optics.
 */
export function gasEmission(m: GasMaps, p: DustFieldParams, tile: TileSampler, world: readonly [number, number, number],
  footprint: number, shear?: ShearFn): [number, number, number, number] {
  const e = dustPhases(m, world);
  const gain = dustGain(m, p, world);
  const f = dustFieldBand(p, tile, world, gain, footprint, Infinity, shear) - 1;
  return [e.hii + e.dig, e.hii * f, e.young, e.young * f];
}
