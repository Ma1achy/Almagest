import { angularDistance, cohorts, census } from './deep-field';

// Stable, equal-solid-angle sampling in latitude strips. A host-centred
// sphere at chi(z) - D0 intersects the reference line of sight at chi(z).
// Transform the observed counts by (chi/R)^2 to get counts per host
// solid angle. D0 is the fiducial survey baseline, never the moving eye.
const D0 = 101;
const arcsec = 648000 / Math.PI;
const pairProbability = 0.32;
const slices = new Map<number, number[]>();
cohorts.flat().forEach((s, i) => {
  if (!slices.has(s.z)) slices.set(s.z, []);
  slices.get(s.z)!.push(4 + 2 * i);
});
const cone = Array.from(slices, ([z, indices]) => {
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

const tile = 16;
export const coneBytes = 16 * 1024 * 1024;

export interface Pointing {
  width: number;
  height: number;
  focal: number;
  rotation: Float32Array;
  eye: number[];
  seed: number;
  density: number;
}

export function projectCone({ width, height, focal, rotation: r, eye, seed, density }: Pointing) {
  const pitch = arcsec / focal;
  // Transition to the integrated extragalactic light for wide angles.
  // Bound work by solid angle as well as pixel sampling on large displays.
  const coverage = Math.max(
    pitch / 1.75,
    (Math.sqrt(width * height * Math.max(1, density)) * pitch) / 1250,
  );
  const fade = Math.min(1, Math.max(0, (1 - coverage) * 3.5));
  if (fade === 0 || density <= 0) return new Float32Array(4);
  const nx = Math.ceil(width / tile),
    ny = Math.ceil(height / tile);
  const bins: number[][] = Array.from({ length: nx * ny }, () => []);
  const objects: number[] = [];
  let words = 4 * (1 + bins.length);
  const ex = eye[0]!,
    ey = eye[1]!,
    ez = eye[2]!;
  const fx = -r[6]!,
    fy = -r[7]!,
    fz = -r[8]!;
  const b = ex * fx + ey * fy + ez * fz,
    e2 = ex * ex + ey * ey + ez * ez;
  const half = (Math.hypot(width, height) * 0.5) / focal;
  for (const { radius: R, chi, indices, rate, step, strips } of cone) {
    // Enclose the view cone on this sphere, including profile and pair
    // support. The observer normally lies well inside all slices.
    const disc = R * R - e2 + b * b;
    if (disc <= 0) continue;
    const d = Math.sqrt(disc) - b;
    if (d <= 0) continue;
    const lon = Math.atan2(ey + d * fy, ex + d * fx);
    const lat = Math.asin(Math.max(-1, Math.min(1, (ez + d * fz) / R)));
    const span =
      ((half + (3.25 * pitch + 12) / arcsec) * (1 + Math.sqrt(e2) / R) * R) / Math.sqrt(disc);
    // A grazing intersection from outside a shell is singular in this
    // thin-slice approximation. Never enumerate a hemisphere of faint objects.
    if (span > 0.025) continue;
    const low = Math.max(0, Math.floor((lat - span + Math.PI / 2) / step));
    const high = Math.min(strips - 1, Math.floor((lat + span + Math.PI / 2) / step));
    const dl =
      Math.abs(lat) + span >= Math.PI / 2
        ? Math.PI
        : Math.asin(Math.min(1, Math.sin(span) / Math.cos(lat)));
    for (let i = low; i <= high; i++) {
      const south = i * step - Math.PI / 2;
      const z0 = Math.sin(south),
        dz = Math.sin(south + step) - z0;
      const n = Math.max(1, Math.round((2 * Math.PI * dz) / (step * step)));
      const da = (2 * Math.PI) / n;
      const start = Math.floor((lon - dl) / da),
        end = Math.min(start + n - 1, Math.floor((lon + dl) / da));
      const expected = rate * dz * da * density;
      for (let j = start; j <= end; j++) {
        const cell = mix(
          seed ^
            Math.imul(i, 73856093) ^
            Math.imul((j + n) % n, 19349663) ^
            Math.imul(indices[0]!, 83492791),
        );
        let state = cell;
        const random = () => mix((state += 0x9e3779b9)) / 4294967296;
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
            const x = rho * Math.cos(phi) - ex,
              y = rho * Math.sin(phi) - ey,
              z = R * u - ez;
            const depth = x * fx + y * fy + z * fz;
            if (depth <= 0) continue;
            const scale = chi / depth;
            const px = width / 2 + (focal * (x * r[0]! + y * r[1]! + z * r[2]!)) / depth;
            const py = height / 2 + (focal * (x * r[3]! + y * r[4]! + z * r[5]!)) / depth;
            const support = Math.max(3.25, (5.5 * radii[(idx - 4) / 2]! * scale) / pitch);
            if (
              px + support < 0 ||
              py + support < 0 ||
              px - support >= width ||
              py - support >= height
            )
              continue;
            // Project a fixed tangent on the sphere, preserving position angle on roll.
            const east = Math.cos(pa),
              north = Math.sin(pa);
            const ax = -Math.sin(phi) * east - u * Math.cos(phi) * north;
            const ay = Math.cos(phi) * east - u * Math.sin(phi) * north;
            const az = (rho / R) * north;
            const theta = Math.atan2(
              ax * r[3]! + ay * r[4]! + az * r[5]!,
              ax * r[0]! + ay * r[1]! + az * r[2]!,
            );
            const id = objects.length / 4;
            objects.push(px, py, scale, idx, Math.cos(theta), Math.sin(theta), phase, support);
            words += 8;
            for (
              let v = Math.max(0, Math.floor((py - support) / tile));
              v <= Math.min(ny - 1, Math.floor((py + support) / tile));
              v++
            )
              for (
                let h = Math.max(0, Math.floor((px - support) / tile));
                h <= Math.min(nx - 1, Math.floor((px + support) / tile));
                h++
              ) {
                if (++words > coneBytes / 4) return new Float32Array(4);
                bins[v * nx + h]!.push(id);
              }
          }
        }
      }
    }
  }
  const first = 1 + bins.length;
  let at = 4 * first + objects.length;
  const data = new Float32Array(words);
  data.set([nx, ny, first, fade * fade * (3 - 2 * fade)]);
  data.set(objects, 4 * first);
  bins.forEach((bin, i) => {
    data.set([at, bin.length], 4 + 4 * i);
    data.set(bin, at);
    at += bin.length;
  });
  return data;
}
const radii = cohorts.flat().map((s) => s.re);
