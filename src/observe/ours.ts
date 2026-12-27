/** The sky over a place on a world of the star system one is in: its suns and moons by the same ellipses and clock as the picture, and what an eye or a camera makes of one of them. */
import { rootOf, systemOf } from '../journey/worlds';
import type { System } from '../journey/system';
import { add, angle, dot, len, scale, sub, unit, type V3 } from '../journey/orbits/vec';
import type { Moment } from '../universe/time/clock';
import { AU, bodyOf, luminosity, type StarSystem } from '../universe/systems/record';
import { airMass, usualHaze, usualSeeing } from './sky/air';
import { seesStar } from './eye';
import type { Gear } from './gear';
import { SUNLIGHT, blackBody, clamp, dex, log10, ofMagnitude, surfaceMagnitude, type Spectrum } from './light';
import { starSignal, type Exposure } from './measure';
import { night, type Night } from './sky/night';
import type { Horizontal } from './sky/ephemeris';

const DEG = Math.PI / 180, SUN_W = 3.828e26, SUN_V = -26.74, MOON_V = -12.74;
/** Light of the faint stars behind, S10 units: the mean over our own Galaxy's sky away from its band (Pioneer). A STAND-IN until the galaxy one is in is asked. */
const BEHIND = [60, 45] as const;
/** Share of a full disc's light at a phase angle: a ball of even, dull ground (Lambert). */
export const lambert = (a: number) => (Math.sin(a) + (Math.PI - a) * Math.cos(a)) / Math.PI;
export interface Lamp extends Horizontal { id: string; name: string; /** V magnitude above the air. */ v: number; /** Its width in the sky, degrees. */ wide: number; sun: boolean; /** Between sun and eye as seen from it, degrees; 0 full. */ phaseDeg: number; kelvin: number }
export interface Spot { world: string; /** Radians. */ lat: number; lon: number; heightM: number }

export class Sky {
  readonly sys: System;
  constructor(private readonly s: StarSystem, now: Moment, readonly spot: Spot, private readonly albedo: (id: string) => number = () => .2) { this.sys = systemOf(s, now); }
  /** Up and north at t, and where the eye stands, from the middle of the world. */
  private stand(t: number) { const { world, lat, lon, heightM } = this.spot, r = this.sys.spot(world, lat, lon, heightM, t).r, up = unit(r), z = this.sys.ground(world, t).z, flat = add(z, up, -dot(z, up)), north = len(flat) > 1e-9 ? unit(flat) : unit(add([1, 0, 0], up, -up[0])); return { r, up, north, east: [north[1] * up[2] - north[2] * up[1], north[2] * up[0] - north[0] * up[2], north[0] * up[1] - north[1] * up[0]] as V3 }; }
  /** Every sun, planet and moon of the system as it stands in the sky, t seconds from now. */
  lamps(t: number): Lamp[] {
    const e = this.stand(t), root = rootOf(this.sys), here = this.sys.from(root, this.spot.world, t).r, eye = add(here, e.r), suns = this.s.bodies.filter(b => b.kind === 'star').map(b => ({ at: this.sys.from(root, b.id, t).r, light: luminosity(b) / SUN_W }));
    return this.s.bodies.filter(b => b.id !== this.spot.world).map(b => {
      const at = this.sys.from(root, b.id, t).r, to = sub(at, eye), d = len(to), u = unit(to), alt = Math.asin(clamp(dot(u, e.up), -1, 1)) / DEG, az = (Math.atan2(dot(u, e.east), dot(u, e.north)) / DEG + 360) % 360, sun = b.kind === 'star';
      // Light over the Sun's at one astronomical unit: a sun's own, or what a ball sends back of all of them.
      let light = 0, phase = 0, most = 0;
      if (sun) light = luminosity(b) / SUN_W * (AU / d) ** 2;
      else for (const q of suns) { const D = sub(q.at, at), a = angle(D, scale(to, -1)), l = q.light * (AU / len(D)) ** 2 * this.albedo(b.id) * 2 / 3 * (b.radius / d) ** 2; light += l * lambert(a); if (l > most) { most = l; phase = a; } }
      return { id: b.id, name: b.name, altDeg: alt, azDeg: az, v: light > 0 ? SUN_V - 2.5 * log10(light) : 99, wide: 2 * Math.asin(Math.min(1, b.radius / d)) / DEG, sun, phaseDeg: phase / DEG, kelvin: sun ? b.temperature : 5772 };
    });
  }
  /** Is there air enough to scatter and glow? Over Earth's at the ground, 0 to 1. */
  get air() { return clamp((bodyOf(this.s, this.spot.world)?.air ?? 0) / 101325, 0, 1); }
  /** The night (or day) at t. */
  at(t: number, haze = 1): { night: Night; lamps: Lamp[] } {
    const lamps = this.lamps(t), suns = lamps.filter(l => l.sun), sun = suns.reduce((a, b) => b.v - Math.max(-9, b.altDeg) * .5 < a.v - Math.max(-9, a.altDeg) * .5 ? b : a), up = lamps.filter(l => !l.sun && l.altDeg > -.8).sort((a, b) => a.v - b.v)[0], air = this.air;
    // The air's depth goes with its pressure; the branch's law takes a height, so ours is the height on Earth with as much air.
    const same = air > 1e-6 ? -7996 * Math.log((bodyOf(this.s, this.spot.world)!.air || 1) / 101325) : 1.2e5, lit = up ? (1 + Math.cos(up.phaseDeg * DEG)) / 2 : 0;
    const full = up ? up.v + 2.5 * log10(Math.max(1e-6, lambert(up.phaseDeg * DEG))) : 99, pole = sun;
    return { lamps, night: night({ place: { latDeg: 0, lonDeg: 0, heightM: same }, jd: 2461400, air: { heightM: same, haze: air > .001 ? usualHaze(Math.max(0, this.spot.heightM)) * haze : 0 }, ours: { sun, moon: up ? { altDeg: up.altDeg, azDeg: up.azDeg, phaseDeg: up.phaseDeg, lit } : null, moonGain: up ? dex(-.4 * (full - MOON_V)) : 0, air, stars: BEHIND,
      from: h => { const away = apart(h, pole); return { sunDeg: away, planeDeg: 0 }; } } }) };
  }
}
/** Degrees between two places of the sky. */
export function apart(a: Horizontal, b: Horizontal) { const c = Math.sin(a.altDeg * DEG) * Math.sin(b.altDeg * DEG) + Math.cos(a.altDeg * DEG) * Math.cos(b.altDeg * DEG) * Math.cos((a.azDeg - b.azDeg) * DEG); return Math.acos(clamp(c, -1, 1)) / DEG; }
/** V light of the sky beside a lamp, magnitudes a square second of arc. */
export const skyV = (n: Night, l: Lamp) => surfaceMagnitude(n.toward({ altDeg: Math.max(.5, l.altDeg), azDeg: l.azDeg }).all);
/** V as it comes down through the air. */
const dimmed = (n: Night, l: Lamp) => l.v + 1.0857 * n.depths.all[23]! * airMass(Math.max(.5, l.altDeg));
export type Seen = 'Below the horizon' | 'Too faint' | 'Faint' | 'Seen';
export function byEye(n: Night, l: Lamp): Seen { if (l.altDeg < -l.wide / 2) return 'Below the horizon'; const { sight } = seesStar(skyV(n, l), dimmed(n, l)); return sight === 'plain' ? 'Seen' : sight === 'faint' ? 'Faint' : 'Too faint'; }
/** Signal over noise in a camera, in poorer and in better air than usual. Null under the horizon. */
export function byCamera(sky: Sky, t: number, id: string, g: Gear, e: Exposure): [number, number] | null {
  const of = (haze: number, worse: number) => {
    const { night: n, lamps } = sky.at(t, haze), l = lamps.find(x => x.id === id)!; if (l.altDeg < 0) return 0;
    const light: Spectrum = ofMagnitude(l.sun ? blackBody(l.kelvin) : SUNLIGHT, dimmed(n, l)), pixel = g.sensor.pixelUm * 1e-6 / g.optics.focalM / DEG * 3600, blur = Math.max(1.4, (sky.air > .001 ? usualSeeing(Math.max(0, sky.spot.heightM)) * worse : 0) / pixel, l.wide * 3600 / pixel);
    return starSignal(g, light, 2.266 * blur * blur, { sky: n.toward({ altDeg: Math.max(.5, l.altDeg), azDeg: l.azDeg }).all }, e).ratio;
  };
  const a = of(2, 1.6), b = of(.6, .8); return b > 0 ? [Math.min(a, b), Math.max(a, b)] : null;
}
export interface Hour { t: number; sunAlt: number; moonAlt: number; alt: number; /** How well the thing stands out: light of it over the root of the sky's. */ worth: number }
export interface NightPlan { hours: Hour[]; /** Seconds from now, where there is one. */ dark?: number; dawn?: number; moonset?: number; moonrise?: number; best?: number }
/** The night one is in, or the next, from sunset to sunrise. Null where the sun does not set. */
export function plan(sky: Sky, id: string | null, points = 72): NightPlan | null {
  const day = Math.abs(sky.sys.get(sky.spot.world).day ?? 0); if (!day || !Number.isFinite(day)) return null;
  const sunAlt = (t: number) => Math.max(...sky.lamps(t).filter(l => l.sun).map(l => l.altDeg)), n = 96, step = day / n; let from: number | undefined, to: number | undefined;
  if (sunAlt(0) < 0) for (let i = 1; i <= 2 * n; i++) if (sunAlt(-i * step) >= 0) { from = -i * step; break; }
  for (let i = from === undefined ? 0 : 1; i <= 3 * n; i++) { const a = sunAlt(i * step); if (from === undefined ? a < 0 : a >= 0) { if (from === undefined) from = i * step; else { to = i * step; break; } } }
  if (from === undefined || to === undefined) return null;
  const hours = Array.from({ length: points }, (_, i): Hour => {
    const t = from + (to - from) * i / (points - 1), { night: q, lamps } = sky.at(t), l = lamps.find(x => x.id === id), moon = lamps.filter(x => !x.sun && x.id !== id && x.v < -4).sort((a, b) => a.v - b.v)[0];
    return { t, sunAlt: q.sunAlt, moonAlt: moon?.altDeg ?? -90, alt: l?.altDeg ?? -90, worth: l && l.altDeg > 5 ? dex(-.4 * (dimmed(q, l) - skyV(q, l) / 2)) : 0 };
  });
  const cross = (f: (h: Hour) => number, up: boolean) => { for (let i = 1; i < hours.length; i++) if (up ? f(hours[i - 1]!) < 0 && f(hours[i]!) >= 0 : f(hours[i - 1]!) >= 0 && f(hours[i]!) < 0) return hours[i]!.t; return undefined; };
  const best = hours.reduce((a, b) => b.worth > a.worth ? b : a), depth = sky.air > .001 ? 18 : 0;
  return { hours, dark: depth ? cross(h => h.sunAlt + depth, false) : hours[0]!.t, dawn: depth ? cross(h => h.sunAlt + depth, true) : hours.at(-1)!.t, moonset: cross(h => h.moonAlt, false), moonrise: cross(h => h.moonAlt, true), ...(best.worth > 0 ? { best: best.t } : {}) };
}
