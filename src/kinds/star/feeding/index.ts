import type { FeedingLook } from '../../../universe/systems/stars/feeding-look';
/**
 * A star that feeds a white dwarf, a neutron star or a hole, as one body of gas in the body trace (feeding.wgsl). Everything follows from the two masses, the time of an orbit, how much gas comes over and how much goes through
 * the disc, and the eater's field: `pairOf` lays the numbers out as cloud/compact-look-4 does (compact-look/feed2.py `System`, scenes3.py). The disc's flow and the star's skin are made once by the shared crew; until they have come the
 * disc is smooth, and the star is not drawn as an egg before its skin is there: the two then stay plain balls.
 */
import { Table } from '../../../engine/memory/table';
import type { Jobs, JobSource } from '../../../engine/jobs';
import noiseWgsl from '../noise.wgsl?raw';
import feedingWgsl from './index.wgsl?raw';
import fedStarWgsl from './fed-star.wgsl?raw';
import { draw } from '../../../core/chain';
import { phase, rate, seconds, type Moment } from '../../../universe/time/clock';
import type { V3 } from '../../../universe/systems/orbits/roche';
import type { Bands } from '../../../core/light/bands';
import type { BodyFrame } from '../../../engine/worlds/frame';
import { FLOW_TEXELS, makeFlow, SPAN, FLOW, type FlowAsk, type FlowMade } from './flow';
import { makeStar, type StarAsk, type StarMaps } from './star';
import { HYDROGEN, lineShare } from '../../../core/light/lines';
import { glowRows } from '../neutron/index';
import type { PartLayer, TracePart } from '../../../engine/worlds/trace-part.gpu';
import type { BodyScene } from '../../../engine/worlds/scene';
import { LAYER_TEXELS, layers, type TableRoom } from '../../../engine/worlds/tables';
import { HEATS, WAY, type Pair, innerLight, TAU, pairOf } from './pair';
/** Where each table begins, layers (feeding.wgsl). */
export const AT = { rows: 0, light: 1, near: 2, warm: 5, skin: 9, flow: 58, all: 58 + Math.ceil(FLOW_TEXELS / LAYER_TEXELS) } as const;
export const FeedingRows = new Table('FEEDING', {
  x: ['x', 'y', 'z', 'eater'], y: ['x', 'y', 'z', 'giver'], z: ['x', 'y', 'z', 'km'], a: ['q', 'rd', 'hr', 'tau'], b: ['tex', 'heat', 'shock', 'bulge'], c: ['phi', 'ri', 'spot', 'spray'], d: ['warp', 'warpAt', 'wind', 'line'], e: ['r', 'g', 'b', 'stW'], f: ['stTau', 'stT', 'rin', 'rwd'], g: ['twd', 'pot0', 'xl1', 'lit'],
  h: ['t2', 'm', 'grav', 'dtex'], i: ['levels', 'bends', 'gm', 'mag'], j: ['x', 'y', 'z', 'magW'], k: ['magA', 'magT', 'magS', 'mag0'], l: ['mag1', 'stride', 'soft', 'wave'], m: ['stLit', 'fine', 'seed', 'path'], ring: 484, now: ['turn', 't', 't6', 'born'], level: 3, eye: ['x', 'y', 'z', 'rays'], s0: ['radius', 'tilt', 'high', 'wall'], s1: ['thick', 'bubble', 'rin', 'fall'], s2: ['fallW', 'fallT', 'arc', 'back'], s3: ['m', 'turn', 't', 'wide'], s4: ['pole4', 'belt4', 'swell', 'swellT'], s5: ['burnt', 'burnT', 'cool', 'spare'], s6: ['x', 'y', 'z'], heatOf: HEATS / 4, way: 2 * WAY,
} as const);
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
