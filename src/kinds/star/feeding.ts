/**
 * A star that feeds a white dwarf, a neutron star or a hole, as one body of gas in the body trace (feeding.wgsl). Everything follows from the two masses, the time of an orbit, how much gas comes over and how much goes through
 * the disc, and the eater's field: `pairOf` lays the numbers out as cloud/compact-look-4 does (compact-look/feed2.py `System`, scenes3.py). The disc's flow and the star's skin are made once by the shared crew; until they have come the
 * disc is smooth, and the star is not drawn as an egg before its skin is there: the two then stay plain balls.
 */
import { Table } from '../../engine/table';
import type { Jobs, JobSource } from '../../engine/jobs';
import noiseWgsl from './shaders/star-noise.wgsl?raw';
import feedingWgsl from './shaders/feeding.wgsl?raw';
import fedStarWgsl from './shaders/fed-star.wgsl?raw';
import { draw } from '../../core/chain';
import { phase, rate, seconds, type Moment } from '../../universe/clock';
import { fall, innerPoint, tideRadius, type V3 } from '../../universe/systems/roche';
import { feedingState, fieldReach, type Feeds } from '../../universe/systems/feeding';
import type { Bands, BodyFrame } from '../../engine/body/frame';
import { FLOW_TEXELS, makeFlow, SPAN, FLOW, type FlowAsk, type FlowMade } from './feeding-flow';
import { makeStar, meanPull, skinPotential, type DiscShape, type StarAsk, type StarMaps } from './feeding-star';
import { HYDROGEN, lineShare } from '../../engine/body/line-light';
import { glowRows } from './neutron';
import type { PartLayer, TracePart } from '../../engine/body/parts';
import { radiance } from '../../core/planck';
import type { BodyScene } from '../../engine/body/scene';
import { LAYER_TEXELS, layers, type TableRoom } from '../../engine/body/tables';

/** Of the eater: who feeds it and how. */
export interface FeedingLook { /** row of the giver among the spheres, by name */ giver: string; feeds: Feeds; seed: number; /** of a neutron star: its place in its turn; heat of its crust, pole and belt, K */ turn?: number; crust?: [number, number]; /** the pair's axes as rows on the scene's: from the eater to the giver, the way it goes round, the pole */ axes: number[]; /** seconds of an orbit */ period: number }
export const HEATS = 512, WAY = 434, NETS = 160, LEVELS = 3;
const G = 6.6743e-8, SUN = 1.98841e33, SIGMA = 5.670374e-5, C = 2.99792458e10, TAU = 2 * Math.PI;
/** Where each table begins, layers (feeding.wgsl). */
export const AT = { rows: 0, light: 1, near: 2, warm: 5, skin: 9, flow: 58, all: 58 + Math.ceil(FLOW_TEXELS / LAYER_TEXELS) } as const;
export const FeedingRows = new Table('FEEDING', {
  x: ['x', 'y', 'z', 'eater'], y: ['x', 'y', 'z', 'giver'], z: ['x', 'y', 'z', 'km'], a: ['q', 'rd', 'hr', 'tau'], b: ['tex', 'heat', 'shock', 'bulge'], c: ['phi', 'ri', 'spot', 'spray'], d: ['warp', 'warpAt', 'wind', 'line'], e: ['r', 'g', 'b', 'stW'], f: ['stTau', 'stT', 'rin', 'rwd'], g: ['twd', 'pot0', 'xl1', 'lit'],
  h: ['t2', 'm', 'grav', 'dtex'], i: ['levels', 'bends', 'gm', 'mag'], j: ['x', 'y', 'z', 'magW'], k: ['magA', 'magT', 'magS', 'mag0'], l: ['mag1', 'stride', 'soft', 'wave'], m: ['stLit', 'fine', 'seed', 'path'], ring: 484, now: ['turn', 't', 't6', 'born'], level: 3, eye: ['x', 'y', 'z', 'rays'], s0: ['radius', 'tilt', 'high', 'wall'], s1: ['thick', 'bubble', 'rin', 'fall'], s2: ['fallW', 'fallT', 'arc', 'back'], s3: ['m', 'turn', 't', 'wide'], s4: ['pole4', 'belt4', 'swell', 'swellT'], s5: ['burnt', 'burnT', 'cool', 'spare'], s6: ['x', 'y', 'z'], heatOf: HEATS / 4, way: 2 * WAY,
} as const);
/** The numbers of the shader's struct Feeding that do not change with the moment, and the tables that go with them. */
export interface Pair { /** cm */ a: number; q: number; set: Record<string, number>; mag: V3; axis: V3; heats: Float32Array; way: Float32Array; near: Float32Array; ask: StarAsk; /** Radii of the disc that give light, for the wind */ light: { r: Float64Array; T: Float64Array }; /** erg/s */ watts: number }
const interp = (x: number, xs: ArrayLike<number>, ys: ArrayLike<number>) => { const n = xs.length; if (x <= xs[0]!) return ys[0]!; if (x >= xs[n - 1]!) return ys[n - 1]!; let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = lo + hi >> 1; if (xs[m]! <= x) lo = m; else hi = m; } const f = (x - xs[lo]!) / Math.max(xs[hi]! - xs[lo]!, 1e-300); return ys[lo]! * (1 - f) + ys[hi]! * f; };
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const slopes = (v: Float64Array) => v.map((_, i) => i === 0 ? v[1]! - v[0]! : i === v.length - 1 ? v[i]! - v[i - 1]! : (v[i + 1]! - v[i - 1]!) / 2);

export function pairOf(f: Feeds, seed: number): Pair {
  const { eater, giver, hours } = f, s = feedingState(f), q = giver.mass / eater.mass, a = Math.cbrt(G * SUN * (eater.mass + giver.mass) * (hours * 3600) ** 2 / (4 * Math.PI ** 2)), xl = innerPoint(q), rd = s.wide * tideRadius(q), r1 = eater.radius * 100, soft = s.look;
  // The stream: free fall, cut where it comes nearest; time of flight with a floor under the speed, or its beads would be squeezed to nothing near the inner point.
  let way = fall(q, .05 * rd); const r = way.map(p => Math.hypot(p[0], p[1])), turnsBack = r.findIndex((x, i) => i > 0 && x > r[i - 1]!); if (turnsBack > 0) way = way.slice(0, turnsBack - 1 || 1);
  const n = way.length, L = new Float64Array(n), tf = new Float64Array(n), speed = way.map(p => Math.hypot(p[2], p[3])); let hitAt = way.findIndex(p => Math.hypot(p[0], p[1]) < rd); if (hitAt < 0) hitAt = 0;
  for (let i = 1; i < n; i++) { const ds = Math.hypot(way[i]![0] - way[i - 1]![0], way[i]![1] - way[i - 1]![1]); L[i] = L[i - 1]! + ds; tf[i] = tf[i - 1]! + ds / Math.max(.5 * (speed[i]! + speed[i - 1]!), .3); }
  const col = (k: number) => Float64Array.from(way, p => p[k]!), xs = [col(0), col(1), col(2), col(3)], wid = Float64Array.from(way, (p, i) => clamp(1.1 - .8 * (xl - Math.hypot(p[0], p[1])) / xl, .45, 1.1) * (1 + .5 * Math.exp(-L[i]! / .02)));
  const px = new Float64Array(WAY), py = new Float64Array(WAY), pv = new Float64Array(WAY), pt = new Float64Array(WAY), pw = new Float64Array(WAY), lead = WAY - 420;
  for (let i = 0; i < 420; i++) { const g = L[n - 1]! * i / 419, o = i + lead; px[o] = interp(g, L, xs[0]!); py[o] = interp(g, L, xs[1]!); pv[o] = Math.hypot(interp(g, L, xs[2]!), interp(g, L, xs[3]!)); pt[o] = interp(g, L, tf); pw[o] = interp(g, L, wid); }
  // It starts under the star's skin, so it has no loose end.
  for (let i = 0; i < lead; i++) { const back = .07 + (.004 - .07) * i / (lead - 1); px[i] = px[lead]! + back; py[i] = py[lead]!; pv[i] = .15; pt[i] = pt[lead]! - back / .3; pw[i] = pw[lead]!; }
  const dx = slopes(px), dy = slopes(py), path = new Float32Array(8 * WAY); for (let i = 0; i < WAY; i++) { const l = Math.hypot(dx[i]!, dy[i]!), v = Math.max(pv[i]!, .15); path.set([px[i]!, py[i]!, dx[i]! / l * v, dy[i]! / l * v, pt[i]!, pw[i]!, 0, 0], 8 * i); }
  const near = new Float32Array(NETS * NETS), reach = (3.6 * soft.stW + .009) ** 2; for (let j = 0; j < NETS; j++) for (let i = 0; i < NETS; i++) { const X = -.3 + (i + .5) / NETS * 1.3, Y = -.4 + (j + .5) / NETS * .7; let best = 1e9, at = -1; for (let k = 0; k < WAY; k++) { const D = (X - px[k]!) ** 2 + (Y - py[k]!) ** 2; if (D < best) { best = D; at = k; } } near[j * NETS + i] = best < reach ? at : -1; }
  // Heat of the disc: friction, and the light of its middle.
  // The disc ends at the star, or where its field or a burst's light holds the gas off.
  const bare = eater.kind === 'neutron star', edge = bare ? Math.max(r1 * (f.burst ? 2.3 * Math.round(10 * f.burst.push) / 10 : 1), fieldReach(f) * a) : r1, rin = edge / a, r0 = edge > 1.5 * r1 ? .75 * edge : r1, x = Float64Array.from({ length: HEATS }, (_, i) => Math.exp(-i * 13.8155 / (HEATS - 1))), rc = x.map(v => v * rd * a), lx = f.point ?? 0, k4 = 1 + 6 * soft.heat ** 2, rub = rc.map(c => 3 * G * SUN * eater.mass * s.rate / (8 * Math.PI * c ** 3) * Math.max(1 - Math.sqrt(Math.min(r0 / c, 1)), .02)), lit = x.map((v, i) => lx * .5 / (4 * Math.PI * rc[i]! ** 2) * soft.hr * 3 * v ** .25 * .25);
  if (s.flat) x.forEach((v, i) => { rub[i] = SIGMA * (s.flat! * v ** -.35) ** 4; });
  const T0 = x.map((_, i) => ((rub[i]! + lit[i]!) / SIGMA) ** .25), spotPower = G * SUN * eater.mass * f.rate / (2 * rd * a), spot = s.spot ?? clamp((spotPower / (SIGMA * 2 * (.3 * rd * a) * (.1 * rd * a))) ** .25, 6500, 22000), glowing = rc.map(c => c >= edge * .999 ? 1 : 0); let ring = 0; for (let i = 1; i < HEATS; i++) ring += .5 * (glowing[i]! * SIGMA * T0[i]! ** 4 * TAU * rc[i]! + glowing[i - 1]! * SIGMA * T0[i - 1]! ** 4 * TAU * rc[i - 1]!) * (rc[i - 1]! - rc[i]!);
  // Where friction meets the star there is as much light again; only a dwarf has a surface to meet.
  const uv = eater.kind === 'white dwarf' ? 2 * ring * 2 : 0, sq = 4 * Math.PI * a * a * SIGMA, xl4 = skinPotential(q, xl), phi = Math.atan2(way[hitAt]![1], way[hitAt]![0]);
  const mag = s.catch, lean = f.lean ?? .47, about = f.leanAt ?? .62, axis: V3 = [Math.sin(lean) * Math.cos(about), Math.sin(lean) * Math.sin(about), Math.cos(lean)], rs = Array.from({ length: WAY }, (_, i) => Math.hypot(px[i]!, py[i]!)), firstUnder = (v: number, none: number) => { const i = rs.findIndex(y => y < v); return i < 0 ? none : i; };
  const disc: DiscShape | null = soft.tau > 0 ? { rd, hr: soft.hr, tau: soft.tau, shock: soft.shock, bulge: soft.bulge, phi, warp: 0, warpAt: .6, soft: true, wave: soft.wave > 0 } : null;
  return { a, q, mag: axis, axis, heats: Float32Array.from(T0, v => v / k4 ** .25), way: path, near, light: { r: rc, T: T0.map((v, i) => v * glowing[i]!) }, watts: lx + uv,
    ask: { q, kelvin: giver.kelvin, seed: seed % 65536, cover: giver.kelvin < 6900 ? .13 : 0, spot: .052, disc, point: .5 * lx / sq, ring: .5 * uv / sq },
    set: { q, rd, hr: soft.hr, tau: soft.tau, tex: soft.tex, heat: soft.heat, shock: soft.shock, bulge: soft.bulge, phi, ri: .97 * rd, spot, spray: soft.spray, warp: 0, warpAt: .6, wind: soft.wind, line: soft.line, stW: soft.stW, stTau: soft.stTau, stT: soft.stT ?? clamp(.52 * spot, 4300, 9000), rin, rwd: eater.kind === 'white dwarf' ? rin : 0, star: bare ? r1 / a : 0, reach: edge / r1, strength: Math.min(f.rate / 1e18, 2), twd: eater.kelvin, pot0: xl4, xl1: xl,
      lit: clamp(lit[0]! / (rub[0]! + lit[0]!), 0, 1), t2: giver.kelvin, m: G * SUN * eater.mass / (C * C) / a, grav: meanPull(q), dtex: soft.dtex, levels: LEVELS, bends: eater.kind === 'white dwarf' ? 0 : 1, gm: 1 / Math.sqrt(1 + q), mag, magW: .1, magA: .032, magT: 12500, magS: .35, mag0: firstUnder(1.12 * mag, 0), mag1: Math.max(firstUnder(.56 * mag, WAY - 2), 1), stride: 1, soft: 1, wave: soft.wave, stLit: .5 * (lx + .6 * uv) / sq, fine: 1, seed: seed % 65536, path: WAY } };
}
const share = (seed: number, id: number, mul: number, k: number, level: number) => draw(seed, 'feeding.ring', ((id + 4096) * 64 + mul) * 16 + k * 4 + level);
/** For each size of eddy: number of its first ring, where its table begins, how many; and each ring's moment in the loop and way round, two to a texel. `turns`: orbits done since the clock's zero, all of them. */
export function ringTable(p: Pair, seed: number, orbits: number): { head: number[][]; rows: Float32Array } {
  const out: number[] = [], head: number[][] = [], om = p.set.gm! * p.set.rd! ** -1.5, from = Math.log(Math.max(.8 * p.set.rin! / p.set.rd!, 3e-5)) - .1, to = .34;
  for (const [level, mul] of [2, 7, 29].entries()) {
    const w = .5 / mul, first = Math.floor(from / w), count = Math.ceil(to / w) - first + 1; head.push([first, out.length / 2, count, 0]);
    for (let id = first; id < first + count; id++) { const turns = om * Math.exp(-1.5 * id * w) * orbits + 32 * share(seed, id, mul, 0, level), loop = turns / SPAN, F = (loop - Math.floor(loop)) * FLOW.frames, x = share(seed, id, mul, 1, level) - ((mul - 1) * turns) % 1; out.push(F, x - Math.floor(x)); }
    if (out.length % 4) out.push(0, 0);
  }
  if (out.length / 4 > 484) throw new RangeError('The disc has more rings than its table');
  return { head, rows: Float32Array.from(out) };
}
/** Light of the disc's middle that its wind scatters: over all radii, square to the disc. */
export function innerLight(p: Pair, bands: Bands): V3 {
  const at = (T: number, c: number) => T < 500 ? 0 : bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(T, um, bands.z), 0), { r, T } = p.light, a = p.a;
  return [0, 1, 2].map(c => { let s = 0, had = at(T[0]!, c) * TAU * r[0]! / a; for (let i = 1; i < r.length; i++) { const now = at(T[i]!, c) * TAU * r[i]! / a; s += .5 * (now + had) * (r[i - 1]! - r[i]!) / a; had = now; } return Math.PI * s; }) as V3;
}
export const feedingJobs: JobSource & { jobs: { flow: { estimateMs: number; keep: string; run(r: FlowAsk): FlowMade }; star: { estimateMs: number; keep: string; run(r: StarAsk): StarMaps } } } = {
  id: 'feeding', jobs: { flow: { estimateMs: 25000, keep: 'feeding-flow-1', run: makeFlow }, star: { estimateMs: 12000, keep: 'feeding-star-1', run: makeStar } },
};
/** Flows there are: a disc has one of these, by its seed, and each ring of it runs at a place of its own in the loop. */
const FLOWS = 4;
export const askFlow = (seed: number): FlowAsk => ({ seed: 1 + seed % FLOWS });

/** `eye`: from the eater in distances of the pair, on its axes. */
export function feedingRows(p: Pair, look: FeedingLook, rowOf: [number, number], view: (v: readonly number[]) => V3, eyeKm: readonly number[], bands: Bands, t: Moment, rays = 2): Float32Array<ArrayBuffer> {
  const out = new Float32Array(4 * LAYER_TEXELS), km = p.a / 1e5, axes = [0, 1, 2].map(i => view(look.axes.slice(3 * i, 3 * i + 3))), eye = axes.map(a => -(a[0]! * eyeKm[0]! + a[1]! * eyeKm[1]! + a[2]! * eyeKm[2]!) / km), light = innerLight(p, bands), s = p.set, r = rate(look.period);
  // Whole orbits as a double keep a share of 1e-9 for thirty thousand years of a six hour pair.
  const share1 = phase(t, r), orbits = seconds(t) / look.period, T = TAU * orbits, { head, rows } = ringTable(p, look.seed, orbits), wrap = (x: number) => x % 4000, xyz = (v: readonly number[]) => ({ x: v[0]!, y: v[1]!, z: v[2]! });
  const pick = <K extends string>(...k: K[]) => Object.fromEntries(k.map(n => [n, s[n]!])) as Record<K, number>;
  FeedingRows.writeSome({ x: { ...xyz(axes[0]!), eater: rowOf[0] }, y: { ...xyz(axes[1]!), giver: rowOf[1] }, z: { ...xyz(axes[2]!), km }, a: pick('q', 'rd', 'hr', 'tau'), b: pick('tex', 'heat', 'shock', 'bulge'), c: pick('phi', 'ri', 'spot', 'spray'), d: pick('warp', 'warpAt', 'wind', 'line'), e: { r: light[0], g: light[1], b: light[2], stW: s.stW! }, f: pick('stTau', 'stT', 'rin', 'rwd'), g: pick('twd', 'pot0', 'xl1', 'lit'),
    h: pick('t2', 'm', 'grav', 'dtex'), i: pick('levels', 'bends', 'gm', 'mag'), j: { ...xyz(p.mag), magW: s.magW! }, k: pick('magA', 'magT', 'magS', 'mag0'), l: pick('mag1', 'stride', 'soft', 'wave'), m: pick('stLit', 'fine', 'seed', 'path'), now: { turn: TAU * share1, t: wrap(T), t6: wrap(6 * T), born: wrap(T * (s.gm! * s.ri! ** -1.5 - 1)) }, eye: { ...xyz(eye), rays } }, out);
  if (s.star) {
    // Columns stand where a field leads the gas down: as high as the study's at 1e18 g/s, and the curtains as thick, both by the rate [A].
    const led = s.reach! > 1.5 && !look.feeds.burst, b = look.feeds.burst, lat = .62, lon = .35, F = s.strength!, [pole, belt] = look.crust ?? [6e6, 5e6];
    FeedingRows.writeSome({ s0: { radius: s.star, tilt: look.feeds.lean ?? .42, high: led ? .27 * Math.min(F, 1.5) : 0, wall: 6.4e7 * Math.max(F, .01) ** .1 }, s1: { thick: 120, bubble: .13, rin: s.reach!, fall: 60 * F }, s2: { fallW: .04, fallT: 1.1e7 * Math.max(F, .01) ** .15, arc: .42, back: 1.4 }, s3: { m: s.m! / s.star, turn: TAU * (look.turn ?? 0) + (look.feeds.leanAt ?? 0), t: seconds(t) % 4096, wide: .026 },
      s4: { pole4: (b?.swell ? 2e7 : pole) ** 4, belt4: (b?.swell ? 1.9e7 : belt) ** 4, swell: b?.swell ?? 0, swellT: b?.swellHeat ?? 0 }, s5: { burnt: b && !b.swell ? b.burnt : -2, burnT: b?.heat ?? 0, cool: 5, spare: 0 }, s6: { x: Math.cos(lat) * Math.cos(lon), y: Math.cos(lat) * Math.sin(lon), z: Math.sin(lat) } }, out);
  }
  out.set(rows, FeedingRows.float('ring')); const lines = lineShare(bands, HYDROGEN); head.forEach((h, i) => out.set([h[0]!, h[1]!, h[2]!, 2.9 * lines[i]!], FeedingRows.float('level') + 4 * i)); out.set(p.heats, FeedingRows.float('heatOf')); out.set(p.way, FeedingRows.float('way')); return out;
}
export const feedingPart: TracePart = { id: 'feeding', shares: [noiseWgsl], module: `${feedingWgsl}\n${fedStarWgsl}`, tables: AT.all, at: { begin: 'fd_drawn = false;',
  ball: `if (b.star > 0.5 && fd_here(b)) {
  if (fd_drawn) { continue; }
  fd_drawn = true;
  let seen = fd_look(p, d, ahead, id.xy);
  light += through * seen.light;
  if (dist == 0.0 && seen.through < 0.98) { dist = select(b.dist, seen.dist, seen.dist > 0.0); }
  through *= seen.through;
  continue;
}` } };
/** Narrower than this in the picture, pixels from one to the other, a pair stays two balls. */
export const LEAST_PX = 4;
export class FeedingLayer implements PartLayer {
  count = 0;
  get holding() { return !this.count && this.waits; }
  readonly part = feedingPart; readonly brief = true as const; readonly cutInto = 48; waits = false; /** Given by the pass before each picture. */ jobs: (() => Jobs) | null = null;
  private readonly none = new Float32Array(4 * LAYER_TEXELS).fill(-1); private pair?: { key: string; p: Pair }; private readonly in: Record<string, string> = {}; private readonly made = new Map<string, FlowMade | StarMaps>(); private stop?: () => void;
  constructor(private readonly ready: () => void) {}
  static wanted(scene: BodyScene) { return scene.spheres.some(s => s.eats); }
  wanted(scene: BodyScene) { return FeedingLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return []; }
  write(f: BodyFrame, bands: Bands, scene: BodyScene, _from?: unknown, _air?: unknown, room?: TableRoom): void {
    if (!room) throw new Error('A feeding pair needs its place among the tables');
    if (room.fresh) for (const k of Object.keys(this.in)) delete this.in[k];
    const row = f.order.findIndex(s => s.eats), eats = f.order[row]?.eats, giver = eats ? f.order.findIndex(s => s.id === eats.giver) : -1, jobs = this.jobs?.(); this.waits = false; this.count = 0;
    if (!eats || giver < 0 || !jobs) { room.put(0, this.none); return; }
    const { burst, ...calm } = eats.feeds, key = JSON.stringify([calm, burst ? Math.round(10 * burst.push) : 0, eats.seed]); if (this.pair?.key !== key) this.pair = { key, p: pairOf(eats.feeds, eats.seed) };
    const { p } = this.pair, eye = f.eyeKm[row]!, far = Math.hypot(...eye), put = (name: string, key: string, at: number, data: () => Float32Array<ArrayBuffer>) => { if (this.in[name] !== key) { this.in[name] = key; room.put(at, data()); } };
    if (p.a / 1e5 / Math.max(far, 1) * f.focal < LEAST_PX) { room.put(0, this.none); return; }
    this.stop ??= jobs.onDone(this.ready); for (const d of jobs.take<FlowMade | StarMaps>(feedingJobs, 1e8)) this.made.set(d.key, d.made);
    const flow = askFlow(eats.seed), names = [`${feedingJobs.id}|flow|${JSON.stringify(flow)}`, `${feedingJobs.id}|star|${JSON.stringify(p.ask)}`] as const;
    if (!this.made.has(names[1]) && this.in.star !== names[1]) jobs.ask(feedingJobs, 'star', p.ask, 60); if (!this.made.has(names[0]) && this.in.flow !== names[0]) jobs.ask(feedingJobs, 'flow', flow, 50); jobs.begin(feedingJobs);
    const star = this.made.get(names[1]) as StarMaps | undefined, gas = this.made.get(names[0]) as FlowMade | undefined;
    if (star) { put('star', names[1], AT.skin, () => layers(star.skin, 49)); if (this.in.warm !== names[1]) { this.in.warm = names[1]; room.put(AT.warm, layers(star.warm, 4)); } this.made.delete(names[1]); }
    // Until its flow has come the disc is even: every byte at the mean.
    if (gas) { put('flow', names[0], AT.flow, () => layers(gas.flow, AT.all - AT.flow)); this.made.delete(names[0]); } else if (this.in.flow === undefined) put('flow', 'even', AT.flow, () => new Float32Array(4 * LAYER_TEXELS * (AT.all - AT.flow)).fill(112 * 65793));
    this.waits = names.some((n, i) => this.in[i ? 'star' : 'flow'] !== n && !jobs.hopeless(n));
    if (this.in.star !== names[1]) { room.put(0, this.none); return; }
    put('light', JSON.stringify(bands), AT.light, () => glowRows(bands)); put('near', key, AT.near, () => layers(p.near, 3));
    this.count = 1;
    room.put(0, feedingRows(p, eats, [row, giver], f.view, eye, bands, scene.time));
  }
  destroy(): void { this.stop?.(); }
}
