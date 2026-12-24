import { angularDistance, cohorts, census, maxFieldRadius } from './deep-field';

// Stable, equal-solid-angle sampling in latitude strips. A host-centred
// sphere at chi(z) - D0 intersects the reference line of sight at chi(z).
// Transform the observed counts by (chi/R)^2 to get counts per host
// solid angle. D0 is the fiducial survey baseline, never the moving eye.
const D0 = 101;
const arcsec = 648000 / Math.PI;
const pairProbability = 0.32;
const slices = new Map<number, number[]>();
cohorts.flat().forEach((s, i) => {
  // Independent cells for the bright extension preserve every deep ID.
  const key = s.wide ? -s.z : s.z;
  if (!slices.has(key)) slices.set(key, []);
  slices.get(key)!.push(4 + 2 * i);
});
const cone = Array.from(slices, ([key, indices]) => {
  const z = Math.abs(key);
  const chi = angularDistance(z) * (1 + z);
  const radius = chi - D0;
  const rate =
    (((1313400 * indices.length) / census) * (((180 / Math.PI) * chi) / radius) ** 2) /
    (1 + pairProbability);
  const strips = Math.ceil(Math.PI * Math.sqrt(rate));
  return { chi, radius, indices, rate, step: Math.PI / strips, strips };
});

function mix(x: number) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

// Where each source ends, in Re: discs of low index fall off as Gaussians, so
// under half a percent of the light lies beyond any of these.
const supports = cohorts.flat().map((s) => s.re * (s.n > 1.5 ? 5.5 : s.n > 0.8 ? 4.8 : 4));
const tile = 16;
export const coneBytes = 16 * 1024 * 1024;

export interface Pointing {
  width: number;
  height: number;
  focal: number;
  rotation: Float32Array | Float64Array;
  eye: number[];
  seed: number;
  density: number;
}

// The sky samples of a cell depend only on the seed and density, never on
// the camera. Keep their world positions, fixed tangents, catalogue index,
// phase and support so a moving camera only reprojects. Each latitude strip
// holds one padded run of cells, keyed by the unwrapped longitude index
// (which sets the sampled phi), so a slow pan reads them in place.
const stride = 9;
interface Run { first: number; last: number; offsets: Int32Array; samples: Float64Array }
const runs = cone.map(() => new Map<number, Run>());
const cellLimit = 1 << 18;
let cellSeed = NaN,
  cellDensity = NaN,
  cellCount = 0;
let sampled = new Float64Array(1024 * stride);

function sampleRun(slice: number, i: number, start: number, end: number, n: number, seed: number,
  expected: number, z0: number, dz: number, da: number) {
  const held = runs[slice]!.get(i);
  if (held && held.first <= start && end <= held.last) return held;
  // Pad only a run the view is sliding along; a jump pays the plain range.
  // Pad only the side it slides towards.
  const pad = held && held.first <= end + 1 && start <= held.last + 1 ? end - start + 1 : 0;
  const first = held && start < held.first ? start - pad : start,
    last = held && end > held.last ? end + pad : end;
  const { radius: R, chi, indices } = cone[slice]!;
  const offsets = new Int32Array(last - first + 2);
  // Carry the cells this run shares with the last one, in one block.
  const from = held ? Math.max(first, held.first) : 0, to = held ? Math.min(last, held.last) : -1;
  let at = 0;
  for (let j = first; j <= last; j++) {
    if (held && j === from && from <= to) {
      const begin = held.offsets[from - held.first]!, end = held.offsets[to - held.first + 1]!;
      while (at + end - begin > sampled.length) {
        const larger = new Float64Array(sampled.length * 2);
        larger.set(sampled);
        sampled = larger;
      }
      sampled.set(held.samples.subarray(begin, end), at);
      for (let k = from; k <= to; k++) offsets[k - first] = held.offsets[k - held.first]! - begin + at;
      at += end - begin;
      j = to;
      continue;
    }
    offsets[j - first] = at;
    let state = mix(
      seed ^
        Math.imul(i, 73856093) ^
        Math.imul((j + n) % n, 19349663) ^
        Math.imul(indices[0]!, 83492791),
    );
    const random = () => mix((state = (state + 0x9e3779b9) | 0)) / 4294967296;
    const count = Math.floor(expected + random());
    for (let k = 0; k < count; k++) {
      let u = z0 + dz * random(),
        phi = (j + random()) * da;
      const pair = random() < pairProbability;
      for (let member = 0; member <= (pair ? 1 : 0); member++) {
        // Correlated companions share the redshift slice. Uniform
        // orientation and projected separations of ~0.4–2 arcsec.
        if (member) {
          const angle = random() * 2 * Math.PI;
          const sep = ((0.4 + 1.6 * random()) * chi) / (R * arcsec);
          const cos = Math.sqrt(1 - u * u);
          phi += Math.atan2(
            Math.sin(sep) * Math.sin(angle),
            cos * Math.cos(sep) - u * Math.sin(sep) * Math.cos(angle),
          );
          u = u * Math.cos(sep) + cos * Math.sin(sep) * Math.cos(angle);
        }
        const idx = indices[Math.floor(random() * indices.length)]!;
        const pa = random() * Math.PI,
          phase = random() * 2 * Math.PI;
        const rho = R * Math.sqrt(Math.max(0, 1 - u * u));
        // Project a fixed tangent on the sphere, preserving position angle on roll.
        const east = Math.cos(pa),
          north = Math.sin(pa);
        if (at + stride > sampled.length) {
          const larger = new Float64Array(sampled.length * 2);
          larger.set(sampled);
          sampled = larger;
        }
        sampled[at++] = rho * Math.cos(phi);
        sampled[at++] = rho * Math.sin(phi);
        sampled[at++] = R * u;
        sampled[at++] = -Math.sin(phi) * east - u * Math.cos(phi) * north;
        sampled[at++] = Math.cos(phi) * east - u * Math.sin(phi) * north;
        sampled[at++] = (rho / R) * north;
        sampled[at++] = idx;
        sampled[at++] = phase;
        sampled[at++] = supports[(idx - 4) / 2]!;
      }
    }
  }
  offsets[last - first + 1] = at;
  const run = { first, last, offsets, samples: sampled.slice(0, at) };
  runs[slice]!.set(i, run);
  cellCount += last - first + 1 - (held ? held.last - held.first + 1 : 0);
  return run;
}

// Reuse projection storage across synchronous calls. The returned packed
// table owns its bytes, so a later pointing cannot mutate an earlier one.
let records = new Float32Array(65536);
let bounds = new Uint32Array(records.length); // two boxes a record: its whole light's bins and its sharp part's

/** Table entry of each population source: Re, axis ratio, Sersic index, irregular. */
const shapes = new Float32Array(cohorts.flat().flatMap(s => [s.re, s.q, s.n, +s.irregular]));
/**
 * At most how many pixels from a source's centre the light goes that the scene pass draws at
 * full resolution (the rest is drawn on cells of two pixels). The shader's own bound
 * (sky-layers.wgsl, sharp_reach) knows each knot; here they lie anywhere they may.
 */
export function sharpReach(re: number, q: number, n: number, irregular: boolean): number {
  const first = n > 1.5 ? 0 : n > .8 ? 1 : 2, last = n > .8 ? 4 : 3;
  let reach = 0;
  for (let k = first; k <= last; k++) if (widths[k]! * re * Math.min(1, q) < 2.0001) reach = 4.25 * (widths[k]! * re + .6);
  if (irregular && re > .8 && .045 * re < 2.0001) reach = Math.max(reach, 1.6 * re + 4.25 * 2.6);
  return reach;
}
const widths = [.09, .32, .68, 1.2, 2.3];

/** Image widths that the sky of the middle slice crosses between two frames. */
export function skyTravel(a: Pointing, b: Pointing): number {
  const { radius } = cone[cone.length >> 1]!;
  const at = ({ rotation: r, eye: e }: Pointing) => {
    const f = [-r[6]!, -r[7]!, -r[8]!], along = e[0]! * f[0]! + e[1]! * f[1]! + e[2]! * f[2]!;
    const depth = Math.sqrt(Math.max(0, radius * radius - e[0]! ** 2 - e[1]! ** 2 - e[2]! ** 2 + along * along)) - along;
    return { depth, point: f.map((x, i) => e[i]! + depth * x) };
  };
  const p = at(a), q = at(b);
  return q.depth > 0 && p.depth > 0 ? Math.hypot(...q.point.map((x, i) => x - p.point[i]!)) * b.focal / q.depth / b.width : 0;
}
/**
 * Share of the field drawn as sources; the rest is its mean light. An exposure spreads a source along its path: over a
 * whole image a frame nothing of it is left but the mean. Handed over evenly in octaves, from an eighth of the image.
 */
export function sourceShare(widths: number): number {
  const t = Math.min(1, Math.max(0, Math.log2(Math.max(widths, 1e-9) * 8) / 3));
  return 1 - t * t * (3 - 2 * t);
}

// How much of each source the cone holds per square arcsecond of sky, whatever the eye: its strip's density of cells and
// pairs, at the distance they are drawn at.
const amounts = new Float64Array(supports.length);
for (const { chi, radius, rate, indices } of cone) for (const i of indices)
  amounts[(i - 4) / 2]! += rate * (1 + pairProbability) * (chi / radius) ** 2 / indices.length / arcsec ** 2;
/** Mean light of the sources drawn, from the table of their colours (deep-field.ts fieldTable). */
export function drawnMean(table: Float32Array): number[] {
  const sum = [0, 0, 0];
  amounts.forEach((n, i) => { for (let c = 0; c < 3; c++) sum[c]! += n * table[4 * (4 + 2 * i) + c]!; });
  return sum;
}
/**
 * The light that stands for all that is not drawn as sources, when wide views take `wide` (the table's own, without the rare
 * bright galaxies) and a racing sky the mean of what it would have drawn. The shader gives it the weight 1 - fade * share.
 */
export function unresolvedMean(wide: readonly number[], drawn: readonly number[], fade: number, share: number): number[] {
  const rest = 1 - fade * share;
  return wide.map((w, c) => rest > 0 ? (fade * (1 - share) * drawn[c]! + (1 - fade) * w) / rest : w);
}
/** Share of the field drawn as sources by the view's width: wide angles take the integrated extragalactic light. */
export function coneFade(width: number, height: number, focal: number, density: number): number {
  const pitch = arcsec / focal;
  // Bound work by solid angle as well as pixel sampling on large displays.
  const coverage = Math.max(
    pitch / 1.75,
    (Math.sqrt(width * height * Math.max(1, density)) * pitch) / 1250,
  );
  const fade = Math.min(1, Math.max(0, (1 - coverage) * 3.5));
  return fade * fade * (3 - 2 * fade);
}

/** `share`: of the field drawn as sources (sourceShare). */
export function projectCone({ width, height, focal, rotation: r, eye, seed, density }: Pointing, share = 1) {
  const pitch = arcsec / focal, resolved = share * coneFade(width, height, focal, density);
  if (resolved <= 0 || density <= 0) return new Float32Array(4);
  const nx = Math.ceil(width / tile),
    ny = Math.ceil(height / tile);
  const first = 1 + nx * ny;
  let words = 4 * first;
  if (words > coneBytes / 4) return new Float32Array(4);
  const counts = new Uint32Array(nx * ny), sharps = new Uint32Array(nx * ny);
  let used = 0;
  const ex = eye[0]!,
    ey = eye[1]!,
    ez = eye[2]!;
  const fx = -r[6]!,
    fy = -r[7]!,
    fz = -r[8]!;
  const r0 = r[0]!, r1 = r[1]!, r2 = r[2]!, r3 = r[3]!, r4 = r[4]!, r5 = r[5]!;
  const b = ex * fx + ey * fy + ez * fz,
    e2 = ex * ex + ey * ey + ez * ez;
  const half = (Math.hypot(width, height) * 0.5) / focal;
  if (seed !== cellSeed || density !== cellDensity || cellCount > cellLimit) {
    runs.forEach(m => m.clear());
    cellSeed = seed;
    cellDensity = density;
    cellCount = 0;
  }
  for (let slice = 0; slice < cone.length; slice++) {
    const { radius: R, chi, rate, step, strips } = cone[slice]!;
    // Enclose the view cone on this sphere, including profile and pair
    // support. The observer normally lies well inside all slices.
    const disc = R * R - e2 + b * b;
    if (disc <= 0) continue;
    const d = Math.sqrt(disc) - b;
    if (d <= 0) continue;
    const lon = Math.atan2(ey + d * fy, ex + d * fx);
    const lat = Math.asin(Math.max(-1, Math.min(1, (ez + d * fz) / R)));
    const span =
      ((half + (3.25 * pitch + 5.5 * maxFieldRadius + 2.5) / arcsec) * (1 + Math.sqrt(e2) / R) * R) / Math.sqrt(disc);
    // A grazing intersection from outside a shell is singular in this
    // thin-slice approximation. Never enumerate a hemisphere of faint objects.
    if (span > 0.025) continue;
    const low = Math.max(0, Math.floor((lat - span + Math.PI / 2) / step));
    const high = Math.min(strips - 1, Math.floor((lat + span + Math.PI / 2) / step));
    const dl =
      Math.abs(lat) + span >= Math.PI / 2
        ? Math.PI
        : Math.asin(Math.min(1, Math.sin(span) / Math.cos(lat)));
    const cl = Math.cos(lon), sl = Math.sin(lon);
    for (let i = low; i <= high; i++) {
      const south = i * step - Math.PI / 2;
      const z0 = Math.sin(south),
        dz = Math.sin(south + step) - z0;
      const n = Math.max(1, Math.round((2 * Math.PI * dz) / (step * step)));
      const da = (2 * Math.PI) / n;
      let start = Math.floor((lon - dl) / da),
        end = Math.min(start + n - 1, Math.floor((lon + dl) / da));
      // Clip each latitude strip against both image axes before drawing
      // random samples. Linearise longitude about the central meridian.
      // Bound the remainder by R*delta²/2, plus half a strip in latitude.
      // Near a pole keep the original full range (including seam wrapping).
      if (dl + da < .05) {
        const delta = dl + da;
        const mid = south + step / 2;
        const rho = R * Math.cos(mid);
        const x = rho * cl - ex, y = rho * sl - ey, z = R * Math.sin(mid) - ez;
        const pair = 2 * chi / arcsec;
        const depth = d + R * (span + step + delta) + pair;
        // Include the largest 5.5 Re profile, the pixel kernel and a
        // possible companion. Pad for float32 camera basis rounding.
        const margin = R * (step + delta * delta) * .51 + pair +
          Math.max(3.25 * depth / focal, 5.5 * maxFieldRadius * chi / arcsec) + 1e-6 * R;
        for (let axis = 0; axis <= 3; axis += 3) {
          const a = r[axis]!, b = r[axis + 1]!;
          const centre = a * x + b * y + r[axis + 2]! * z;
          const slope = rho * (b * cl - a * sl);
          const limit = margin + (axis === 0 ? width : height) * depth / (2 * focal);
          if (Math.abs(slope) < 1e-10) {
            if (Math.abs(centre) > limit) end = start - 1;
            continue;
          }
          const origin = lon - centre / slope;
          const reach = limit / Math.abs(slope);
          start = Math.max(start, Math.floor((origin - reach) / da));
          end = Math.min(end, Math.floor((origin + reach) / da));
        }
      }
      const expected = rate * dz * da * density;
      if (start <= end) {
        const { first, offsets, samples: c } = sampleRun(slice, i, start, end, n, seed, expected, z0, dz, da);
        for (let o = offsets[start - first]!, stop = offsets[end - first + 1]!; o < stop; o += stride) {
          const x = c[o]! - ex,
            y = c[o + 1]! - ey,
            z = c[o + 2]! - ez;
          const depth = x * fx + y * fy + z * fz;
          if (depth <= 0) continue;
          const scale = chi / depth;
          const px = width / 2 + (focal * (x * r0 + y * r1 + z * r2)) / depth;
          const py = height / 2 + (focal * (x * r3 + y * r4 + z * r5)) / depth;
          const support = Math.max(3.25, (c[o + 8]! * scale) / pitch);
          if (
            px + support < 0 ||
            py + support < 0 ||
            px - support >= width ||
            py - support >= height
          )
            continue;
          const idx = c[o + 6]!,
            phase = c[o + 7]!;
          const ax = c[o + 3]!,
            ay = c[o + 4]!,
            az = c[o + 5]!;
          const tx = ax * r0 + ay * r1 + az * r2;
          const ty = ax * r3 + ay * r4 + az * r5;
          const length = Math.sqrt(tx * tx + ty * ty);
          const left = Math.max(0, Math.floor((px - support) / tile));
          const right = Math.min(nx - 1, Math.floor((px + support) / tile));
          const top = Math.max(0, Math.floor((py - support) / tile));
          const bottom = Math.min(ny - 1, Math.floor((py + support) / tile));
          words += 8 + (right - left + 1) * (bottom - top + 1);
          if (words > coneBytes / 4) return new Float32Array(4);
          if (used === records.length) {
            const larger = new Float32Array(used * 2);
            larger.set(records);
            records = larger;
            const boxes = new Uint32Array(used * 2);
            boxes.set(bounds);
            bounds = boxes;
          }
          // Keep the original double-precision bin decisions even when
          // a projected coordinate rounds across an edge in float32.
          const box = used;
          // The scene pass tests in float32: a hundredth of a pixel to spare.
          const shape = 2 * idx - 8;
          const sharp = Math.min(support, sharpReach((shapes[shape]! * scale) / pitch, shapes[shape + 1]!, shapes[shape + 2]!, shapes[shape + 3]! > 0) + .01);
          // Unsigned boxes: a sharp part wholly off the image gets an empty one.
          const drawn = sharp > .01 && px + sharp >= 0 && py + sharp >= 0 && px - sharp < width && py - sharp < height;
          const x0 = bounds[box + 4] = drawn ? Math.max(0, Math.floor((px - sharp) / tile)) : 1;
          const x1 = bounds[box + 5] = drawn ? Math.min(nx - 1, Math.floor((px + sharp) / tile)) : 0;
          const y0 = bounds[box + 6] = drawn ? Math.max(0, Math.floor((py - sharp) / tile)) : 1;
          const y1 = bounds[box + 7] = drawn ? Math.min(ny - 1, Math.floor((py + sharp) / tile)) : 0;
          for (let v = y0; v <= y1; v++)
            for (let h = x0; h <= x1; h++) sharps[v * nx + h]!++, words++;
          bounds[box] = left;
          bounds[box + 1] = right;
          bounds[box + 2] = top;
          bounds[box + 3] = bottom;
          records[used++] = px;
          records[used++] = py;
          records[used++] = scale;
          records[used++] = idx;
          records[used++] = length ? tx / length : 1;
          records[used++] = length ? ty / length : 0;
          records[used++] = phase;
          records[used++] = support;
          for (let v = top; v <= bottom; v++)
            for (let h = left; h <= right; h++) counts[v * nx + h]!++;
        }
      }
    }
  }
  // Prefix counts into write cursors, then scatter in catalogue order.
  let at = 4 * first + used;
  const data = new Float32Array(words);
  data.set([nx, ny, first, resolved]);
  data.set(records.subarray(0, used), 4 * first);
  for (let i = 0; i < counts.length; i++) {
    const size = counts[i]!;
    data[4 + 4 * i] = counts[i] = at;
    data[5 + 4 * i] = size;
    at += size;
  }
  for (let i = 0; i < sharps.length; i++) {
    const size = sharps[i]!;
    data[6 + 4 * i] = sharps[i] = at;
    data[7 + 4 * i] = size;
    at += size;
  }
  for (let box = 0; box < used; box += 8) {
    for (let v = bounds[box + 2]!; v <= bounds[box + 3]!; v++)
      for (let h = bounds[box]!; h <= bounds[box + 1]!; h++)
        data[counts[v * nx + h]!++] = box / 4;
    for (let v = bounds[box + 6]!; v <= bounds[box + 7]!; v++)
      for (let h = bounds[box + 4]!; h <= bounds[box + 5]!; h++)
        data[sharps[v * nx + h]!++] = box / 4;
  }
  return data;
}
