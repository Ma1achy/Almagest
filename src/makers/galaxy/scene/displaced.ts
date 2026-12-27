/**
 * Galaxies whose gas, or gas and stars, stand away from a flat disc: a ring a passing galaxy sent outwards (Cartwheel), a second
 * disc at a tilt (polar ring), gas swept off by the wind of a cluster (jellyfish). Each is an ordinary galaxy of the one model and
 * a map that takes its disc to where it is now, as in a merger. No kind has gas, dust, stars or shaders of its own: the map is
 * read forward by engine/volume/carried.ts, and the points go through it like every other placed point.
 *
 * Maps are closed forms in time, so any moment can be asked for. Canonical units (disc scale length .55), Myr, km/s.
 */
import type { ProceduralGalaxyParams } from '../types';
import type { VtPlace } from './placement';
import { SCENE_RD } from '../../../core/math/dynamics-units';
import { randF32 } from '../../../core/random/rng';
import { STREAM_PHOTO_VARIATION } from '../../../core/stream/names';
import type { DeformationMap, MapSample, RelaxRole, Vec3 } from './deformation';

/** kpc a km/s covers in a Myr. */
const KPC_PER_KMS_MYR = 1.0227e-3;
const TURN = 2 * Math.PI;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** A smooth random field on the plane, about -1 to 1, unit cells. */
function ripple(x: number, y: number, seed: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, s = u * u * u * (u * (6 * u - 15) + 10), t = v * v * v * (v * (6 * v - 15) + 10);
  const at = (a: number, b: number) => {
    let h = Math.imul(a, 0x8da6b343) ^ Math.imul(b, 0xd8163841) ^ Math.imul(seed, 0xcb1ab31f);
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d); h = Math.imul(h ^ (h >>> 15), 0x846ca68b); h ^= h >>> 16;
    const f = TURN * (h >>> 0) / 4294967296;
    return Math.cos(f) * (x - a) + Math.sin(f) * (y - b);
  };
  const a = at(i, j) + s * (at(i + 1, j) - at(i, j)), b = at(i, j + 1) + s * (at(i + 1, j + 1) - at(i, j + 1));
  return 1.6 * (a + t * (b - a));
}

/** A map given as a place in the galaxy's own frame, and where that frame stands. Its derivatives are taken from the places. */
abstract class PlaceMap implements DeformationMap {
  readonly kind = 'tidal' as const;
  readonly smooth = true;
  readonly scale: number;
  readonly tailAgeYr: number = 0;
  constructor(readonly place: VtPlace) { this.scale = place.scale; }
  /** Where the point is now, in the galaxy's own frame. `star`: an old star, which wind does not move. */
  protected abstract at(x: number, y: number, z: number, star: boolean, out: Vec3): void;
  private readonly a: Vec3 = [0, 0, 0];
  private readonly b: Vec3 = [0, 0, 0];
  private world(v: Vec3, out: Vec3) {
    const R = this.place.rotation, c = this.place.centre;
    for (let k = 0; k < 3; k++) out[k] = c[k]! + this.scale * (R[k]! * v[0] + R[3 + k]! * v[1] + R[6 + k]! * v[2]);
  }
  flowPoint(px: number, py: number, pz: number, out: Vec3): void { this.at(px, py, pz, false, this.a); this.world(this.a, out); }
  cellSize(): number { return .1; }
  map(px: number, py: number, pz: number, hot: boolean, out: MapSample, positionOnly = false, role: RelaxRole = 'gas'): void {
    const p: Vec3 = [px, py, pz], star = role === 'star', a = this.a, b = this.b, R = this.place.rotation, s = this.scale, e = 2e-3;
    if (hot) { a[0] = px; a[1] = py; a[2] = pz; } else this.at(px, py, pz, star, a);
    this.world(a, out.x);
    out.stretch = 1; out.unbound = false; out.tidal = 0; out.relax = 0;
    if (positionOnly) return;
    if (hot) { for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) out.J[3 * k + j] = s * R[3 * j + k]!; return; }
    const from: Vec3 = [a[0], a[1], a[2]];
    for (let j = 0; j < 3; j++) {
      p[j] = p[j]! + e; this.at(p[0], p[1], p[2], star, b); p[j] = p[j]! - e;
      const d = [0, 1, 2].map(k => (b[k]! - from[k]!) / e);
      for (let k = 0; k < 3; k++) out.J[3 * k + j] = s * (R[k]! * d[0]! + R[3 + k]! * d[1]! + R[6 + k]! * d[2]!);
    }
    out.stretch = Math.hypot(...from) / Math.max(Math.hypot(px, py, pz), .05);
  }
}

/**
 * A galaxy passed through the disc, nearly along its axis, `time` Myr ago. In the impulse approximation it leaves every orbit with
 * a speed towards the place it crossed, 2 G M / (V r) softened at its own size; each orbit then swings about its old radius at its
 * epicyclic rate (Lynds & Toomre 1976; Struck-Marcell & Lotan 1990 [recalled]). Where neighbours crowd, a ring stands, and it
 * runs outwards because outer orbits swing more slowly. Rotation is taken as flat outside `core`.
 */
export class RingMap extends PlaceMap {
  constructor(place: VtPlace, readonly o: { /** Kick over the rotation speed at its largest. */ kick: number; size: number; at: readonly [number, number]; time: number; speed: number; kpcPerUnit: number; core: number }) { super(place); }
  protected at(x: number, y: number, z: number, _star: boolean, out: Vec3) {
    const { kick, size, at: c, time, speed, kpcPerUnit, core } = this.o, dx = x - c[0], dy = y - c[1], q = Math.hypot(dx, dy) / size;
    const kappa = Math.SQRT2 / Math.hypot(Math.hypot(x, y), core), phase = kappa * time * speed * KPC_PER_KMS_MYR / kpcPerUnit;
    // Gas that has swung in and out more than once has met its neighbours and lost the motion.
    const swing = Math.sin(phase) * Math.exp(-((phase / 7.5) ** 2));
    const move = kick * 2 / (1 + q * q) / size * swing / kappa;
    out[0] = x - dx * move; out[1] = y - dy * move; out[2] = z;
  }
}

/** Gas that came in on a wide orbit settles in a ring: the disc's middle opened to `inner`, its own order and mass kept, with a slight warp. */
export class OpenMap extends PlaceMap {
  constructor(place: VtPlace, readonly o: { inner: number; share: number; warp: number; node: number }) { super(place); }
  protected at(x: number, y: number, z: number, _star: boolean, out: Vec3) {
    const { inner, share, warp, node } = this.o, r = Math.max(Math.hypot(x, y), 1e-6), to = inner + share * r, k = to / r;
    out[0] = x * k; out[1] = y * k;
    out[2] = z + warp * (to - inner) * Math.sin(Math.atan2(y, x) - node);
  }
}

/**
 * Wind of the gas between galaxies. It takes what the disc's gravity cannot hold (Gunn & Gott 1972: gas outside a radius that
 * shrinks with the wind's pressure), the thin outer gas first, so that the longest way is behind the outermost gas; clumps are
 * denser and lag, which draws the wake into strands. Stars feel no wind.
 */
export class WindMap extends PlaceMap {
  readonly starsStay = true;
  // The wind presses ten to twenty times as hard as an outer disc's own weight, and gas turns molecular as the pressure rises (Blitz & Rosolowsky 2006).
  readonly molecularAt = 5;
  private readonly to: Vec3;
  constructor(place: VtPlace, readonly o: { strength: number; angle: number; dip: number; reach: number; seed: number; winding: 1 | -1 }) {
    super(place);
    this.to = [Math.cos(o.dip) * Math.cos(o.angle), Math.cos(o.dip) * Math.sin(o.angle), -Math.sin(o.dip)];
  }
  /** Radius outside which gas is lost. */
  get hold(): number { return SCENE_RD * (5.6 - 4.6 * Math.min(1, this.o.strength)); }
  protected at(x: number, y: number, z: number, star: boolean, out: Vec3) {
    out[0] = x; out[1] = y; out[2] = z;
    if (star) return;
    const { reach, seed, angle, winding } = this.o, r = Math.hypot(x, y), f = Math.atan2(y, x), to = this.to;
    // The side that meets the wind goes first; what the wind has pushed across the disc is behind it.
    const lost = Math.max(0, (r - this.hold * (1 + .18 * Math.cos(f - angle))) / SCENE_RD);
    // What stays is pressed a little against the lee side.
    const press = .05 * this.o.strength * smooth(.2, 1.4, r);
    if (lost <= 0) { for (let k = 0; k < 3; k++) out[k] = out[k]! + press * to[k]!; return; }
    const clump = ripple(3.2 * Math.cos(f), 3.2 * Math.sin(f), seed) + .7 * ripple(1.9 * x, 1.9 * y, seed + 1);
    const way = reach * (1 - Math.exp(-.33 * lost * lost / (1 + .5 * lost))) * Math.exp(.55 * clump);
    // It leaves with its orbital speed and mixes sideways as it goes.
    const drift = .07 * way, wide = .07 * Math.sqrt(Math.max(way, 0) * reach) * smooth(0, .4, way);
    // Pressed from the sides by the wind it lies in, the wake is narrower than the disc it left.
    const narrow = 1 - .55 * smooth(0, .6 * reach, way), across = x * -Math.sin(angle) + y * Math.cos(angle), pull = (narrow - 1) * across;
    out[0] += pull * -Math.sin(angle); out[1] += pull * Math.cos(angle);
    out[0] += (press + way) * to[0] - winding * -Math.sin(f) * drift + wide * ripple(1.4 * x + .5 * way, 1.4 * y, seed + 2);
    out[1] += (press + way) * to[1] - winding * Math.cos(f) * drift + wide * ripple(1.4 * x, 1.4 * y + .5 * way, seed + 3);
    out[2] += (press + way) * to[2] + wide * ripple(1.4 * x + 7, 1.4 * y + .5 * way, seed + 4);
  }
}

const REST: VtPlace = { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, centre: [0, 0, 0], tidal: false };
/** Is this scene one of them? */
export const isDisplaced = (p: ProceduralGalaxyParams) => !p.mergerActive && ((p.collisionalRing ?? 0) > 1e-3 || (p.polarRing ?? 0) > 1e-3 || (p.ramPressure ?? 0) > 1e-3);
/** Myr since the passage a ring is shown at when none is given. */
export const RING_MYR = 170;
/** ... and the last moment of its playing: by then the ring has left the disc. */
export const RING_LAST_MYR = 500;

export interface DisplacedPart { key: number; params: ProceduralGalaxyParams; map: DeformationMap | null; share: number }
/** The scene's discs, each with its share of the light and its map. `kpc`: kpc a unit of the scene. */
export function displacedParts(p: ProceduralGalaxyParams, kpc: number): DisplacedPart[] {
  // A disc that was hit or blown on is not even, unless that is asked for.
  const plain: ProceduralGalaxyParams = { ...p, collisionalRing: 0, polarRing: 0, ramPressure: 0, kpcPerUnit: kpc, uneven: p.uneven ?? (p.collisionalRing || p.ramPressure ? 1 : 0) };
  // Where the other galaxy crossed the disc: .75 of a scale length off its middle, on any side.
  const way = TURN * randF32(p.seed >>> 0, STREAM_PHOTO_VARIATION, 15300, 0);
  const ring = Math.min(1, p.collisionalRing ?? 0), polar = Math.min(1, p.polarRing ?? 0), ram = Math.min(1, p.ramPressure ?? 0), winding = (p.winding ?? 1) < 0 ? -1 : 1;
  // Tully & Fisher: speed as the fourth root of the light, 200 km/s at 2e10 suns.
  const speed = 200 * (p.intrinsicLum1e6LsunR / 20000) ** .25;
  let map: DeformationMap | null = null;
  const parts: DisplacedPart[] = [];
  if (ram > 1e-3) map = new WindMap(REST, { strength: ram, angle: (p.ramAngleDeg ?? 32) * Math.PI / 180, dip: .5, reach: 6 * ram, seed: p.seed >>> 0, winding });
  else if (ring > 1e-3) {
    map = new RingMap(REST, { kick: .7 * ring, size: 1.5, at: [.42 * ring * Math.cos(way), .42 * ring * Math.sin(way)], time: p.encounterMyr ?? RING_MYR, speed, kpcPerUnit: kpc, core: .2 });
    parts.push({ key: 1, share: .08 * ring, map: null, params: { ...plain, bulge: .86, bulgeSize: .4, bulgeFlat: .78, sersicN: 3, arms: 0, armStrength: 0, flocc: 0, bar: 0, ring: 0, dust: 0, knots: 0, gasFraction: 0 } });
  }
  if (polar > 1e-3) {
    const tilt = (p.polarTiltDeg ?? 84) * Math.PI / 180, c = Math.cos(tilt), s = Math.sin(tilt);
    // Own frame of the ring: canonical = rotation * world.
    const place: VtPlace = { ...REST, rotation: [1, 0, 0, 0, c, s, 0, -s, c] };
    parts.push({ key: 2, share: .24 * polar, map: new OpenMap(place, { inner: 1.15, share: .55, warp: .1, node: 1.1 }),
      params: { ...plain, bulge: 0, thick: Math.min(p.thick, .06), arms: 2, armStrength: .4, pitchDeg: 14, flocc: .6, bar: 0, ring: 0, quenchRadius: 0, knots: Math.max(p.knots, .6) } });
  }
  const rest = 1 - parts.reduce((t, q) => t + q.share, 0);
  return [{ key: 0, share: rest, map, params: plain }, ...parts];
}
