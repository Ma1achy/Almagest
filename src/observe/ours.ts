import { solarLuminosityW, standardPressurePa } from '../core/physics/constants';
import { failed, succeeded } from '../core/result';
import type { Answer } from '../universe/address/faces';
import { rootOf, systemOf } from '../journey/worlds/bodies';
import type { System } from '../journey/worlds/system';
import { add, angle, dot, len, scale, sub, unit, type Vector3 } from '../core/math/vec';
import type { Moment } from '../universe/time/clock';
import { AU, bodyOf, luminosity, type StarSystem } from '../universe/systems/record';
import { airMass } from '../core/physics/light/gas/air-mass';
import { usualSeeing } from './sky/air';
import { seesStar } from './eye';
import type { Gear } from './gear';
import { SUNLIGHT, blackBody, clamp, dex, log10, ofMagnitude, surfaceMagnitude, type Spectrum } from './light';
import { starSignal, type Exposure } from './measure';
import type { Night } from './sky/night';
import type { Horizontal } from './sky/ephemeris';
import { worldNight, type SkyModel } from './sky/world';

const DEG = Math.PI / 180, SUN_W = solarLuminosityW, SUN_V = -26.74;
export const lambert = (a: number) => (Math.sin(a) + (Math.PI - a) * Math.cos(a)) / Math.PI;
type Degrees = number;
type Radians = number;
type Seconds = number;
type Share = number;

export interface Lamp extends Horizontal {
  id: string;
  name: string;
  v: number;
  wide: Degrees;
  sun: boolean;
  phaseDeg: Degrees;
  kelvin: number;
}
export interface Spot { world: string; lat: Radians; lon: Radians; heightM: number }

export class Sky {
  readonly sys: System;
  constructor(private readonly s: StarSystem, now: Moment, readonly spot: Spot, private readonly albedo: (id: string) => number = () => .2, private readonly model?: SkyModel) { this.sys = systemOf(s, now); }
  private stand(t: number) { const { world, lat, lon, heightM } = this.spot, r = this.sys.spot(world, lat, lon, heightM, t).r, up = unit(r), z = this.sys.ground(world, t).z, flat = add(z, up, -dot(z, up)), north = len(flat) > 1e-9 ? unit(flat) : unit(add([1, 0, 0], up, -up[0])); return { r, up, north, east: [north[1] * up[2] - north[2] * up[1], north[2] * up[0] - north[0] * up[2], north[0] * up[1] - north[1] * up[0]] as Vector3 }; }
  lamps(t: number): Lamp[] {
    const e = this.stand(t), root = rootOf(this.sys), here = this.sys.from(root, this.spot.world, t).r, eye = add(here, e.r), suns = this.s.bodies.filter(b => b.kind === 'star').map(b => ({ at: this.sys.from(root, b.id, t).r, light: luminosity(b) / SUN_W }));
    return this.s.bodies.filter(b => b.id !== this.spot.world).map(b => {
      const at = this.sys.from(root, b.id, t).r, to = sub(at, eye), d = len(to), u = unit(to), alt = Math.asin(clamp(dot(u, e.up), -1, 1)) / DEG, az = (Math.atan2(dot(u, e.east), dot(u, e.north)) / DEG + 360) % 360, sun = b.kind === 'star';
      let light = 0, phase = 0, most = 0;
      if (sun) light = luminosity(b) / SUN_W * (AU / d) ** 2;
      else for (const q of suns) { const D = sub(q.at, at), a = angle(D, scale(to, -1)), l = q.light * (AU / len(D)) ** 2 * this.albedo(b.id) * 2 / 3 * (b.radius / d) ** 2; light += l * lambert(a); if (l > most) { most = l; phase = a; } }
      return { id: b.id, name: b.name, altDeg: alt, azDeg: az, v: light > 0 ? SUN_V - 2.5 * log10(light) : 99, wide: 2 * Math.asin(Math.min(1, b.radius / d)) / DEG, sun, phaseDeg: phase / DEG, kelvin: sun ? b.temperature : 5772 };
    });
  }
  get air(): Share { return clamp((bodyOf(this.s, this.spot.world)?.air ?? 0) / standardPressurePa, 0, 1); }
  at(t: number, haze = 1): { night: Answer<Night>; lamps: Lamp[] } {
    const lamps = this.lamps(t), pressurePa = bodyOf(this.s, this.spot.world)?.air ?? 0;
    return { lamps, night: worldNight(lamps, pressurePa, this.spot.heightM, haze, this.model) };
  }
}
export function apart(a: Horizontal, b: Horizontal): Degrees {
  const c = Math.sin(a.altDeg * DEG) * Math.sin(b.altDeg * DEG)
    + Math.cos(a.altDeg * DEG) * Math.cos(b.altDeg * DEG) * Math.cos((a.azDeg - b.azDeg) * DEG);
  return Math.acos(clamp(c, -1, 1)) / DEG;
}
export const skyV = (n: Night, l: Lamp) => surfaceMagnitude(n.toward({ altDeg: Math.max(.5, l.altDeg), azDeg: l.azDeg }).all);
const dimmed = (n: Night, l: Lamp) => l.v + 1.0857 * n.depths.all[23]! * airMass(Math.max(.5, l.altDeg));
export type Seen = 'Below the horizon' | 'Too faint' | 'Faint' | 'Seen';
export function byEye(n: Night, l: Lamp): Seen { if (l.altDeg < -l.wide / 2) return 'Below the horizon'; const { sight } = seesStar(skyV(n, l), dimmed(n, l)); return sight === 'plain' ? 'Seen' : sight === 'faint' ? 'Faint' : 'Too faint'; }
export function byCamera(sky: Sky, t: number, id: string, g: Gear, e: Exposure): Answer<[number, number] | null> {
  const of = (haze: number, worse: number): Answer<number> => {
    const { night, lamps } = sky.at(t, haze);
    if (!night.ok) return night;
    const n = night.value, l = lamps.find(x => x.id === id);
    if (!l) return failed({ kind: 'nothing-there', address: id, what: 'lamp' });
    if (l.altDeg < 0) return succeeded(0);
    const light: Spectrum = ofMagnitude(l.sun ? blackBody(l.kelvin) : SUNLIGHT, dimmed(n, l)), pixel = g.sensor.pixelUm * 1e-6 / g.optics.focalM / DEG * 3600, blur = Math.max(1.4, (sky.air > .001 ? usualSeeing(Math.max(0, sky.spot.heightM)) * worse : 0) / pixel, l.wide * 3600 / pixel);
    return succeeded(starSignal(g, light, 2.266 * blur * blur, { sky: n.toward({ altDeg: Math.max(.5, l.altDeg), azDeg: l.azDeg }).all }, e).ratio);
  };
  const a = of(2, 1.6);
  if (!a.ok) return a;
  const b = of(.6, .8);
  if (!b.ok) return b;
  return succeeded(b.value > 0 ? [Math.min(a.value, b.value), Math.max(a.value, b.value)] : null);
}
export interface Hour { t: number; sunAlt: number; moonAlt: number; alt: number;   worth: number }
export interface NightPlan {
  hours: Hour[];
  dark?: Seconds;
  dawn?: Seconds;
  moonset?: Seconds;
  moonrise?: Seconds;
  best?: Seconds;
}
export function plan(sky: Sky, id: string | null, points = 72): Answer<NightPlan | null> {
  if (!Number.isSafeInteger(points) || points < 2) return failed({ kind: 'outside-law', law: 'night plan', says: 'Choose at least two sample times.' });
  const day = Math.abs(sky.sys.get(sky.spot.world).day ?? 0); if (!day || !Number.isFinite(day)) return succeeded(null);
  const sunAlt = (t: number) => Math.max(...sky.lamps(t).filter(l => l.sun).map(l => l.altDeg)), n = 96, step = day / n; let from: number | undefined, to: number | undefined;
  if (sunAlt(0) < 0) for (let i = 1; i <= 2 * n; i++) if (sunAlt(-i * step) >= 0) { from = -i * step; break; }
  for (let i = from === undefined ? 0 : 1; i <= 3 * n; i++) { const a = sunAlt(i * step); if (from === undefined ? a < 0 : a >= 0) { if (from === undefined) from = i * step; else { to = i * step; break; } } }
  if (from === undefined || to === undefined) return succeeded(null);
  const hours: Hour[] = [];
  for (let i = 0; i < points; i++) {
    const t = from + (to - from) * i / (points - 1), { night, lamps } = sky.at(t);
    if (!night.ok) return night;
    const q = night.value, l = lamps.find(x => x.id === id), moon = lamps.filter(x => !x.sun && x.id !== id && x.v < -4).sort((a, b) => a.v - b.v)[0];
    hours.push({ t, sunAlt: q.sunAlt, moonAlt: moon?.altDeg ?? -90, alt: l?.altDeg ?? -90, worth: l && l.altDeg > 5 ? dex(-.4 * (dimmed(q, l) - skyV(q, l) / 2)) : 0 });
  }
  const cross = (f: (h: Hour) => number, up: boolean) => { for (let i = 1; i < hours.length; i++) if (up ? f(hours[i - 1]!) < 0 && f(hours[i]!) >= 0 : f(hours[i - 1]!) >= 0 && f(hours[i]!) < 0) return hours[i]!.t; return undefined; };
  const best = hours.reduce((a, b) => b.worth > a.worth ? b : a), depth = sky.air > .001 ? 18 : 0;
  return succeeded({ hours, dark: depth ? cross(h => h.sunAlt + depth, false) : hours[0]!.t, dawn: depth ? cross(h => h.sunAlt + depth, true) : hours.at(-1)!.t, moonset: cross(h => h.moonAlt, false), moonrise: cross(h => h.moonAlt, true), ...(best.worth > 0 ? { best: best.t } : {}) });
}
