import latticeWgsl from '../../../../core/random/lattice.wgsl?raw';
import { broken } from '../../../../core/result';
import type { FeedingLook } from '../../../../universe/systems/stars/feeding/look';
// source: cloud/compact-look-4 compact-look/feed2.py, scenes3.py
import { Table } from '../../../../core/memory/table';
import type { Jobs, JobSource } from '../../../../engine/run/jobs/queue';
import noiseWgsl from '../../../../engine/render/shaders/star-noise.wgsl?raw';
import srgbWgsl from '../../../../engine/render/shaders/srgb.wgsl?raw';
import feedingWgsl from './index.wgsl?raw';
import fedStarWgsl from './fed-star.wgsl?raw';
import { draw } from '../../../../core/random/chain';
import { phase, rate, seconds, type Moment } from '../../../../universe/time/clock';
import type { Vector3 } from '../../../../core/physics/orbits/roche';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { BodyFrame } from '../../../../engine/simulate/worlds/frame';
import { FLOW_TEXELS, flowSteps, makeFlow, SPAN, FLOW, type FlowAsk, type FlowMade } from './flow';
import { makeStar, starSteps, type StarAsk, type StarMaps } from './star';
import { HYDROGEN, lineShare } from '../../../../core/physics/light/emission/lines';
import { glowRows } from '../neutron/index';
import type { PartLayer, TracePart } from '../../../../engine/render/worlds/trace-part.gpu';
import type { BodyScene } from '../../../../engine/simulate/worlds/scene';
import { LAYER_TEXELS, layers, type TableRoom } from '../../../../engine/render/worlds/layers';
import { HEATS, WAY, type Pair, innerLight, TAU, pairOf } from './pair';
export const FEED_OFFSETS = { rows: 0, light: 1, near: 2, warm: 5, skin: 9, flow: 58, all: 58 + Math.ceil(FLOW_TEXELS / LAYER_TEXELS) } as const;
export const FeedingRows = new Table('FEEDING', {
  x: ['x', 'y', 'z', 'eater'], y: ['x', 'y', 'z', 'giver'], z: ['x', 'y', 'z', 'km'], a: ['q', 'rd', 'hr', 'tau'], b: ['tex', 'heat', 'shock', 'bulge'], c: ['phi', 'ri', 'spot', 'spray'], d: ['warp', 'warpAt', 'wind', 'line'], e: ['r', 'g', 'b', 'stW'], f: ['stTau', 'stT', 'rin', 'rwd'], g: ['twd', 'pot0', 'xl1', 'lit'],
  h: ['t2', 'm', 'grav', 'dtex'], i: ['levels', 'bends', 'gm', 'mag'], j: ['x', 'y', 'z', 'magW'], k: ['magA', 'magT', 'magS', 'mag0'], l: ['mag1', 'stride', 'soft', 'wave'], m: ['stLit', 'fine', 'seed', 'path'], ring: 484, now: ['turn', 't', 't6', 'born'], level: 3, eye: ['x', 'y', 'z', 'rays'], s0: ['radius', 'tilt', 'high', 'wall'], s1: ['thick', 'bubble', 'rin', 'fall'], s2: ['fallW', 'fallT', 'arc', 'back'], s3: ['m', 'turn', 't', 'wide'], s4: ['pole4', 'belt4', 'swell', 'swellT'], s5: ['burnt', 'burnT', 'cool', 'spare'], s6: ['x', 'y', 'z'], heatOf: HEATS / 4, way: 2 * WAY,
} as const);
const share = (seed: number, id: number, mul: number, k: number, level: number) => draw(seed, 'feeding.ring', ((id + 4096) * 64 + mul) * 16 + k * 4 + level);
export function ringTable(p: Pair, seed: number, orbits: number): { head: number[][]; rows: Float32Array } {
  const out: number[] = [], head: number[][] = [], om = p.set.gm! * p.set.rd! ** -1.5, from = Math.log(Math.max(.8 * p.set.rin! / p.set.rd!, 3e-5)) - .1, to = .34;
  for (const [level, mul] of [2, 7, 29].entries()) {
    const w = .5 / mul, first = Math.floor(from / w), count = Math.ceil(to / w) - first + 1; head.push([first, out.length / 2, count, 0]);
    for (let id = first; id < first + count; id++) { const turns = om * Math.exp(-1.5 * id * w) * orbits + 32 * share(seed, id, mul, 0, level), loop = turns / SPAN, F = (loop - Math.floor(loop)) * FLOW.frames, x = share(seed, id, mul, 1, level) - ((mul - 1) * turns) % 1; out.push(F, x - Math.floor(x)); }
    if (out.length % 4) out.push(0, 0);
  }
  if (out.length / 4 > 484) broken('The disc has more rings than its table', RangeError);
  return { head, rows: Float32Array.from(out) };
}
export const feedingJobs: JobSource & { jobs: { flow: { estimateMs: number; keep: string; sliceMs(): number; run(r: FlowAsk): FlowMade; steps(r: FlowAsk): Generator<void, FlowMade> }; star: { estimateMs: number; keep: string; sliceMs(): number; run(r: StarAsk): StarMaps; steps(r: StarAsk): Generator<void, StarMaps> } } } = {
  id: 'feeding', jobs: { flow: { estimateMs: 25000, keep: 'feeding-flow-1', sliceMs: () => 8, run: makeFlow, steps: flowSteps }, star: { estimateMs: 12000, keep: 'feeding-star-1', sliceMs: () => 8, run: makeStar, steps: starSteps } },
};
const FLOWS = 4;
export const askFlow = (seed: number): FlowAsk => ({ seed: 1 + seed % FLOWS });
export const coarser = <T extends FlowAsk | StarAsk>(ask: T): T => ({ ...ask, small: true });

export function feedingRows(p: Pair, look: FeedingLook, rowOf: [number, number], view: (v: readonly number[]) => Vector3, eyeKm: readonly number[], bands: Bands, t: Moment, rays = 2, logShift = 0): Float32Array<ArrayBuffer> {
  const invShift = logShift > 0 ? Math.exp(-logShift) : 1;
  const out = new Float32Array(4 * LAYER_TEXELS), km = p.a / 1e5, axes = [0, 1, 2].map(i => view(look.axes.slice(3 * i, 3 * i + 3))), eye = axes.map(a => -(a[0]! * eyeKm[0]! + a[1]! * eyeKm[1]! + a[2]! * eyeKm[2]!) / km), light = innerLight(p, bands).map(v => v * invShift) as Vector3, s = p.set, r = rate(look.period);
  const share1 = phase(t, r), orbits = seconds(t) / look.period, T = TAU * orbits, { head, rows } = ringTable(p, look.seed, orbits), wrap = (x: number) => x % 4000, xyz = (v: readonly number[]) => ({ x: v[0]!, y: v[1]!, z: v[2]! });
  const pick = <K extends string>(...k: K[]) => Object.fromEntries(k.map(n => [n, s[n]!])) as Record<K, number>;
  FeedingRows.writeSome({ x: { ...xyz(axes[0]!), eater: rowOf[0] }, y: { ...xyz(axes[1]!), giver: rowOf[1] }, z: { ...xyz(axes[2]!), km }, a: pick('q', 'rd', 'hr', 'tau'), b: pick('tex', 'heat', 'shock', 'bulge'), c: pick('phi', 'ri', 'spot', 'spray'), d: pick('warp', 'warpAt', 'wind', 'line'), e: { r: light[0], g: light[1], b: light[2], stW: s.stW! }, f: pick('stTau', 'stT', 'rin', 'rwd'), g: pick('twd', 'pot0', 'xl1', 'lit'),
    h: pick('t2', 'm', 'grav', 'dtex'), i: pick('levels', 'bends', 'gm', 'mag'), j: { ...xyz(p.mag), magW: s.magW! }, k: pick('magA', 'magT', 'magS', 'mag0'), l: pick('mag1', 'stride', 'soft', 'wave'), m: pick('stLit', 'fine', 'seed', 'path'), now: { turn: TAU * share1, t: wrap(T), t6: wrap(6 * T), born: wrap(T * (s.gm! * s.ri! ** -1.5 - 1)) }, eye: { ...xyz(eye), rays } }, out);
  if (s.star) {
    // source: ESTIMATE, column scaling anchored at 1e18 g/s
    const led = s.reach! > 1.5 && !look.feeds.burst, b = look.feeds.burst, lat = .62, lon = .35, F = s.strength!, [pole, belt] = look.crust ?? [6e6, 5e6];
    FeedingRows.writeSome({ s0: { radius: s.star, tilt: look.feeds.lean ?? .42, high: led ? .27 * Math.min(F, 1.5) : 0, wall: 6.4e7 * Math.max(F, .01) ** .1 }, s1: { thick: 120, bubble: .13, rin: s.reach!, fall: 60 * F }, s2: { fallW: .04, fallT: 1.1e7 * Math.max(F, .01) ** .15, arc: .42, back: 1.4 }, s3: { m: s.m! / s.star, turn: TAU * (look.turn ?? 0) + (look.feeds.leanAt ?? 0), t: seconds(t) % 4096, wide: .026 },
      s4: { pole4: (b?.swell ? 2e7 : pole) ** 4, belt4: (b?.swell ? 1.9e7 : belt) ** 4, swell: b?.swell ?? 0, swellT: b?.swellHeat ?? 0 }, s5: { burnt: b && !b.swell ? b.burnt : -2, burnT: b?.heat ?? 0, cool: 5, spare: 0 }, s6: { x: Math.cos(lat) * Math.cos(lon), y: Math.cos(lat) * Math.sin(lon), z: Math.sin(lat) } }, out);
  }
  out.set(rows, FeedingRows.float('ring')); const lines = lineShare(bands, HYDROGEN); head.forEach((h, i) => out.set([h[0]!, h[1]!, h[2]!, 2.9 * lines[i]!], FeedingRows.float('level') + 4 * i)); out.set(p.heats, FeedingRows.float('heatOf')); out.set(p.way, FeedingRows.float('way')); return out;
}
export const feedingPart: TracePart = { id: 'feeding', shares: [latticeWgsl, noiseWgsl, srgbWgsl], module: `${feedingWgsl}\n${fedStarWgsl}`, tables: FEED_OFFSETS.all, at: { begin: 'fd_drawn = false;',
  ball: `if (b.star > 0.5 && fd_here(b)) {
  if (fd_drawn) { continue; }
  fd_drawn = true;
  let seen = fd_look(p, d, ahead, id.xy);
  light += through * seen.light;
  if (dist == 0.0 && seen.through < 0.98) { dist = select(b.dist, seen.dist, seen.dist > 0.0); }
  through *= seen.through;
  continue;
}` } };
export const LEAST_PX = 4;
export class FeedingLayer implements PartLayer {
  count = 0;
  get holding() { return !this.count && this.waits; }
  readonly part = feedingPart; readonly brief = true as const; readonly cutInto = 48; waits = false;   jobs: (() => Jobs) | null = null;
  private readonly none = new Float32Array(4 * LAYER_TEXELS).fill(-1); private pair?: { key: string; p: Pair }; private readonly in: Record<string, string> = {}; private readonly made = new Map<string, FlowMade | StarMaps>(); private stop?: () => void;
  constructor(private readonly ready: () => void) {}
  static wanted(scene: BodyScene) { return scene.spheres.some(s => s.eats); }
  wanted(scene: BodyScene) { return FeedingLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return []; }
  write(f: BodyFrame, bands: Bands, scene: BodyScene, _from?: unknown, _air?: unknown, room?: TableRoom): void {
    if (!room) broken('A feeding pair needs its place among the tables');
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
    if (star) { put('star', names[1], FEED_OFFSETS.skin, () => layers(star.skin, 49)); if (this.in.warm !== names[1]) { this.in.warm = names[1]; room.put(FEED_OFFSETS.warm, layers(star.warm, 4)); } this.made.delete(names[1]); }
    if (gas) { put('flow', names[0], FEED_OFFSETS.flow, () => layers(gas.flow, FEED_OFFSETS.all - FEED_OFFSETS.flow)); this.made.delete(names[0]); } else if (this.in.flow === undefined) put('flow', 'even', FEED_OFFSETS.flow, () => new Float32Array(4 * LAYER_TEXELS * (FEED_OFFSETS.all - FEED_OFFSETS.flow)).fill(112 * 65793));
    this.waits = names.some((n, i) => this.in[i ? 'star' : 'flow'] !== n && !jobs.hopeless(n));
    if (this.in.star !== names[1]) { room.put(0, this.none); return; }
    put('light', JSON.stringify(bands), FEED_OFFSETS.light, () => glowRows(bands)); put('near', key, FEED_OFFSETS.near, () => layers(p.near, 3));
    this.count = 1;
    room.put(0, feedingRows(p, eats, [row, giver], f.view, eye, bands, scene.time));
  }
  destroy(): void { this.stop?.(); }
}
