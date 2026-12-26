/**
 * Dust between the planets of a star system: its zodiacal light. One law for every star, the smooth cloud that the DIRBE instrument
 * measured round the Sun (Kelsall+1998 ApJ 508 44, table 1), moved to another star by its record: how much dust there is, where it
 * begins and ends, and which plane it lies in. The dust scatters the light of every star of the system and glows by its own heat.
 * engine/body/shaders/zodiac.wgsl is this file for the graphics card (tests/unit/zodiac.test.ts).
 *
 * Left out: the asteroid bands, the ring at 1 AU, the tilt and offset of the cloud's parts, shadows of planets, and the narrow forward
 * peak of the scattering (the glow within some 20 degrees of a star is too faint).
 */
import { Places } from '../visible';
import { AU_M, type BodyScene } from './scene';
import { radiance } from '../../core/planck';
import { fromEye, viewAxes, type BodyFrame, type Bands } from './frame';
import type { PartLayer, TracePart } from './parts';
import type { CameraState, FlightFrames } from '../../core/camera';
import type { V3 } from '../../core/sunlight';
import zodiacWgsl from './shaders/zodiac.wgsl?raw';

/** The record of one cloud. */
export interface SystemDust {
  /** The star it lies about: a sphere's id. A cloud round a pair names the brighter one and sets `centre`. */
  star: string;
  /** Dust against the Sun's cloud: the same share of the star's light is taken at 1. Known bright ones have about 1000. */
  level: number;
  /** Axis of its plane, on the system's axes. */
  pole: V3;
  /** Middle, m on the system's axes; unset: the star. */
  centre?: V3;
  /** Edges, in AU for a star like the Sun: they go with the root of the star's light, as heat does. */
  inner?: number; outer?: number;
}

/** Kelsall+1998, smooth cloud: cross-section per volume at 1 AU (per AU), its fall with radius, and its fan shape. */
export const ZODI = { n0: 1.13e-7, alpha: 1.34, beta: 4.14, gamma: .942, mu: .189, kelvin: 286, cooling: .467,
  /** Phase function at 1.25 um: C0 + C1 a + exp(C2 a), a the scattering angle in radians. */
  phase: [-.942, .121, -.165] as const,
  /** Where grains last (1500 K), and the outer edge of the model's integration. */
  inner: (286 / 1500) ** (1 / .467), outer: 5.2 };
export const ZODI_CLOUDS = 4, ZODI_HEAT = 32, ZODI_STEPS = 24, ZODI_HEAD = 5, ZODI_ROWS = ZODI_HEAD + ZODI_HEAT;
const SUN_L = (6.957e8) ** 2 * 5772 ** 4;

/**
 * Share of light scattered: .204, .255 and .210 at 1.25, 2.2 and 3.5 um (Kelsall+1998); shortward of that .19 [set by the sky's own V of
 * 23.3 mag per square second of arc at the pole of the ecliptic, 60 S10: Leinert+1998]. None in the heat.
 */
export function zodiAlbedo(um: number): number {
  const at = [[.55, .19], [1.25, .204], [2.2, .255], [3.5, .21], [4.9, .05], [6, 0]] as const;
  if (um <= at[0][0]) return at[0][1];
  for (let i = 1; i < at.length; i++) if (um <= at[i]![0]) return at[i - 1]![1] + (at[i]![1] - at[i - 1]![1]) * (um - at[i - 1]![0]) / (at[i]![0] - at[i - 1]![0]);
  return 0;
}
/** Grains some 30 um across send out less at longer waves [the DIRBE fit's emissivities, about .65 at 100 um, as a power law]. */
const emissivity = (um: number) => Math.min(1, (30 / um) ** .35);

/** Whole of the phase function over the sphere. */
const PHASE_SUM = (() => { let s = 0; const n = 2000; for (let i = 0; i < n; i++) { const a = Math.PI * (i + .5) / n; s += phaseRaw(a) * 2 * Math.PI * Math.sin(a) * Math.PI / n; } return s; })();
function phaseRaw(a: number) { const [c0, c1, c2] = ZODI.phase; return Math.max(0, c0 + c1 * a + Math.exp(c2 * a)); }
export const zodiWgsl = () => zodiacWgsl.replace(/ZODI_PHASE_SUM = 0\.0;/, `ZODI_PHASE_SUM = ${PHASE_SUM.toFixed(8)};`);
export const zodiPhase = (cos: number) => phaseRaw(Math.acos(Math.min(1, Math.max(-1, cos)))) / PHASE_SUM;
/** Cross-section per AU at height z and in-plane radius, in units of the star's own distance scale; level 1. */
export function zodiDensity(r: number, z: number) {
  const zeta = Math.abs(z) / Math.max(r, 1e-9), g = zeta < ZODI.mu ? zeta * zeta / (2 * ZODI.mu) : zeta - ZODI.mu / 2;
  return ZODI.n0 * r ** -ZODI.alpha * Math.exp(-ZODI.beta * g ** ZODI.gamma);
}

/**
 * The shader's table: a row with the number of clouds and of stars, then for each cloud its middle (AU from the eye, view axes) and
 * level, pole and size (AU at which it is as warm as the Sun's at 1), edges, the bands' albedo, one spare; then the heat it sends out
 * (nMgy per steradian) at ZODI_HEAT distances, even in logarithm from the inner edge to the outer.
 */
export function zodiTable(scene: BodyScene, f: BodyFrame, bands: Bands, view: (v: V3) => V3, fromEyeKm: (p: V3) => V3, places = new Places()): Float32Array<ArrayBuffer> {
  const stars = scene.spheres.filter(s => s.albedo === undefined);
  const candidates = (scene.dust ?? []).flatMap(c => {
    const star = stars.find(s => s.id === c.star);
    if (!star || !(c.level > 0)) return [];
    const middle = c.centre ?? star.position;
    const light = stars.reduce((s, x) => s + (x === star || Math.hypot(...x.position.map((v, i) => v - middle[i]!)) < .5 * AU_M ? x.radiusM ** 2 * x.temperatureK ** 4 : 0), 0);
    const size = Math.sqrt(light / SUN_L), inner = Math.max(c.inner ?? ZODI.inner, ZODI.inner);
    const outer = Math.max(c.outer ?? ZODI.outer, 1.01 * inner);
    const eyeAu = fromEyeKm(middle).map(x => x * 1e3 / AU_M);
    return [{ c, size, inner, outer, eyeAu }];
  });
  const clouds = places.take(candidates, ZODI_CLOUDS, ({ c, size, outer, eyeAu }) => ({
    key: JSON.stringify([c.star, c.pole, c.inner, c.outer]), radiusPx: f.focal * outer * size / Math.hypot(...eyeAu),
  }));
  const out = new Float32Array(4 * (1 + ZODI_CLOUDS * ZODI_ROWS));
  new Uint32Array(out.buffer).set([clouds.length, f.sourceRow.length]);
  clouds.forEach(({ c, size, inner, outer, eyeAu }, k) => {
    const o = 4 * (1 + k * ZODI_ROWS), pole = view(c.pole), l = Math.hypot(...pole) || 1;
    out.set([...eyeAu, c.level, ...pole.map(x => x / l), size, inner, outer, Math.log(outer / inner), 0], o);
    const albedo = [0, 1, 2].map(b => { let a = 0, w = 0; for (const [um, x] of bands.channels[b]!) { a += x * zodiAlbedo(um / (1 + bands.z)); w += x; } return w > 0 ? a / w : 0; });
    out.set(albedo, o + 12);
    for (let i = 0; i < ZODI_HEAT; i++) {
      const T = ZODI.kelvin * (inner * (outer / inner) ** (i / (ZODI_HEAT - 1))) ** -ZODI.cooling;
      out.set([0, 1, 2].map(b => bands.channels[b]!.reduce((s, [um, w]) => { const rest = um / (1 + bands.z); return s + w * (1 - zodiAlbedo(rest)) * emissivity(rest) * radiance(T, um, bands.z); }, 0)), o + 4 * (ZODI_HEAD + i));
    }
  });
  return out;
}

/** Light of one cloud along a ray from the eye, nMgy per steradian a band: zodi_light of the shader, on its table. `sources` as in the body frame: flux at 1 AU, and where each star is (AU from the eye). */
export function zodiLight(table: Float32Array, d: V3, farAu: number, sources: readonly { flux: V3; at: V3 }[], steps = ZODI_STEPS): V3 {
  const n = new Uint32Array(table.buffer)[0]!, sum: V3 = [0, 0, 0], dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  for (let k = 0; k < n; k++) {
    const row = (i: number) => table.subarray(4 * (1 + k * ZODI_ROWS + i), 4 * (2 + k * ZODI_ROWS + i)), c = row(0), pole = row(1), edge = row(2), albedo = row(3), size = pole[3]!;
    const mid = dot(c, d), b2 = Math.max(dot(c, c) - mid * mid, 0), R = edge[1]! * size, half2 = R * R - b2;
    if (half2 <= 0) continue;
    const from = Math.max(0, mid - Math.sqrt(half2)), to = Math.min(farAu, mid + Math.sqrt(half2));
    if (to <= from) continue;
    const w = Math.max(Math.sqrt(b2), edge[0]! * size), u0 = Math.asinh((from - mid) / w), u1 = Math.asinh((to - mid) / w), du = (u1 - u0) / steps;
    for (let i = 0; i < steps; i++) {
      const u = u0 + (i + .5) * du, t = mid + w * Math.sinh(u), dt = w * Math.cosh(u) * du, p: V3 = [0, 1, 2].map(j => (t * d[j]! - c[j]!) / size) as V3, r = Math.hypot(...p);
      if (r < edge[0]! || r > edge[1]!) continue;
      const z = dot(p, pole), rho = Math.sqrt(Math.max(r * r - z * z, 0)), tau = c[3]! * zodiDensity(Math.max(rho, .05 * r), z) / size * dt;
      const x = Math.min(ZODI_HEAT - 1.001, Math.max(0, Math.log(r / edge[0]!) / edge[2]! * (ZODI_HEAT - 1))), h = Math.floor(x), a = row(ZODI_HEAD + h), b = row(ZODI_HEAD + h + 1);
      for (let j = 0; j < 3; j++) sum[j]! += tau * (a[j]! + (x - h) * (b[j]! - a[j]!));
      for (const s of sources) {
        const v = [0, 1, 2].map(j => t * d[j]! - s.at[j]!), q = Math.hypot(...v), ph = zodiPhase(-dot(v, d) / q);
        for (let j = 0; j < 3; j++) sum[j]! += tau * albedo[j]! * s.flux[j]! / (q * q) * ph;
      }
    }
  }
  return sum;
}

/** The light in the trace, all along the ray: before what the ray ends on, and past it where some light gets through. */
export const zodiacPart: TracePart = { id: 'zodiac', module: zodiWgsl(), at: { end: `let free = clamp(dot(through, vec3f(1.0 / 3.0)), 0.0, 1.0);
if (free > 0.0) { light += free * zodi_light(d, 1e30); }
if (free < 1.0) { light += (1.0 - free) * zodi_light(d, select(1e30, dist, dist > 0.0)); }` } };
/** The part with its table, for systems that have a record of dust. */
export class ZodiacLayer implements PartLayer {
  readonly part = zodiacPart;
  count = 0;
  private readonly places = new Places();
  get omitted() { return this.places.dropped; }
  private readonly data: GPUBuffer;
  constructor(private readonly device: GPUDevice) { this.data = device.createBuffer({ label: 'dust between planets', size: 16 * (1 + ZODI_CLOUDS * ZODI_ROWS), usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); }
  static wanted(scene: BodyScene) { return !!scene.dust?.some(d => d.level > 0); }
  wanted(scene: BodyScene) { return ZodiacLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 24, resource: { buffer: this.data } }]; }
  write(f: BodyFrame, bands: Bands, scene: BodyScene, from: { camera: CameraState; frames: FlightFrames }): void {
    const axes = viewAxes(from.camera, from.frames, scene.frame), view = (v: V3) => axes.map(a => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) as V3;
    const table = zodiTable(scene, f, bands, view, fromEye(scene, from.camera, from.frames), this.places);
    this.count = new Uint32Array(table.buffer)[0]!;
    this.device.queue.writeBuffer(this.data, 0, table);
  }
  destroy(): void { this.data.destroy(); }
}
