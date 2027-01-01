import { BoundedMap } from '../../../../core/memory/cache';
import { attemptAsync } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { Jobs } from '../../../../engine/run/jobs/queue';
import { lightSpeedCmS } from '../../../../core/physics/constants';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { planckCgs } from '../../../../core/physics/light/planck';
import type { Sphere } from '../../../../engine/simulate/worlds/scene';
import { SOURCE, sunLaws, type SunNow } from '../../../../makers/cosmos/magnetism/star/sun-rows';
import { makeArc, type ArcAsk, type ArcMade } from '../../../../makers/life/star-life/flight/arc';
import type { MatForm, MatStar } from '../../../../makers/life/star-life/growth/mat';
import { ANGLE_COSINES, LAM } from '../atmosphere';
import type { Curves } from '../corona/curves';
import { curvesOf, type CurveAsk } from '../corona/curve-asks';
import { makePulsarWebThreads, type PulsarWebThreadsMade } from '../corona/pulsar-web-threads';
import { makeShell, type ShellMade } from '../corona/shell-points';
import { makeThreads, type ThreadAsk } from '../corona/threads/lines';
import { fewer, followLines, ropeThreads, type LineAsk, type LinesMade, type RopeAsk } from '../corona/white';
import { askFlow, coarser, feedingJobs } from '../feeding/index';
import { FLOW_TEXELS, makeFlow, type FlowMade } from '../feeding/flow';
import { pairOf, type Pair } from '../feeding/pair';
import { makeStar, type StarMaps } from '../feeding/star';
import { TakeOver, type FedLook } from '../feeding/take-over';
import { makeCrust, type CrustAsk, type CrustMade } from '../neutron/crust';
import { glowLogShift, glowRows } from '../neutron/index';
import { lightTable, overMeanDisc, surfacesOf, type SurfaceAsk, type SurfaceLight } from '../sun/light';
import { matCutOf, stellarJobs, type StellarAsk, type StellarJob, type StellarMade } from '../jobs';
import { sunStar } from '../sun/sunspots';

// source: Eddington linear grey-atmosphere limb-darkening I(mu) = B_nu(T) * (0.4 + 0.6 * mu) for immediate coarse fallback while exact atmosphere() computes
function coarseSurfaceLight(ask: SurfaceAsk): SurfaceLight {
  const out = new Float32Array(LAM.length * ANGLE_COSINES.length);
  for (let i = 0; i < LAM.length; i++) {
    const nu = lightSpeedCmS / (LAM[i]! * 1e-4);
    const intensity = planckCgs(nu, ask.teff);
    for (let m = 0; m < ANGLE_COSINES.length; m++) {
      out[i * ANGLE_COSINES.length + m] = intensity * (0.4 + 0.6 * ANGLE_COSINES[m]!);
    }
  }
  return { light: out };
}

// source: src/kinds/cosmos/star/feeding/index.ts (neutral byte 112 packed into 3-byte uint = 112 * 65793)
const EVEN_FLOW: FlowMade = { flow: new Float32Array(4 * FLOW_TEXELS).fill(112 * 65793) };

export interface SunSurfaceTable {
  readonly asks: readonly SurfaceAsk[];
  readonly light: Float32Array;
  readonly exact: boolean;
}

export interface FeedingBuilt {
  readonly pair: Pair;
  readonly star: StarMaps;
  readonly flow: FlowMade;
  readonly look: FedLook;
}

const fedBuilt = (pair: Pair, star: StarMaps, made: FlowMade | undefined, name: string, isCoarse = false): FeedingBuilt => {
  const flow = made ?? EVEN_FLOW;
  return { pair, star, flow, look: { name: `${name} ${!!made}`, isCoarse, maps: { star, flow } } };
};

export interface ScaledGlow {
  readonly rows: Float32Array<ArrayBuffer>;
  readonly logShift: number;
}

export class StarTableCache {
  private readonly surfaces = new BoundedMap<string, SurfaceLight>(96);
  private readonly discTables = new BoundedMap<string, SunSurfaceTable>(24);
  private readonly glows = new BoundedMap<string, ScaledGlow>(8);
  private readonly whiteLines = new BoundedMap<string, LinesMade>(8);
  private readonly threads = new BoundedMap<string, Float32Array<ArrayBuffer>>(32);
  private readonly hAlphaCurves = new BoundedMap<string, Curves>(24);
  private readonly ropes = new BoundedMap<string, Float32Array<ArrayBuffer>>(8);
  private readonly shells = new BoundedMap<string, ShellMade>(4);
  private readonly webThreads = new BoundedMap<string, PulsarWebThreadsMade>(4);
  private readonly crusts = new BoundedMap<string, CrustMade>(8);
  private readonly pairs = new BoundedMap<string, Pair>(8);
  private readonly feedStars = new BoundedMap<string, StarMaps>(8);
  private readonly feedFlows = new BoundedMap<string, FlowMade>(4);
  readonly takeOver = new TakeOver();
  private readonly matCuts = new BoundedMap<string, number>(32);
  private readonly arcs = new BoundedMap<string, ArcMade>(8);
  private readonly pending = new Set<string>();
  private readonly refused = new Map<string, string>();
  private readonly lastOf = new BoundedMap<string, string>(64);
  private readonly busy = new Set<string>();
  private wakeCallback?: () => void;

  constructor(private readonly work: () => Pick<Jobs, 'request'> | undefined = () => undefined) {}

  onReady(wake: () => void): void {
    this.wakeCallback = wake;
  }

  get faults(): readonly string[] { return [...this.refused.values()]; }

  // source: OURS, a star keeps its last lines and threads until the next are made, one making at a time
  private following<K extends StellarJob, T>(part: string, kept: BoundedMap<string, T>, job: K, ask: StellarAsk<K>, key: string, of: (made: StellarMade<K>) => T): T | undefined {
    const exact = kept.get(key);
    if (exact) { this.lastOf.set(part, key); return exact; }
    if (!this.busy.has(part)) {
      this.busy.add(part);
      this.make(job, ask, key, made => { kept.set(key, of(made)); this.lastOf.set(part, key); }, () => this.busy.delete(part));
    }
    const last = this.lastOf.get(part);
    return last === undefined ? undefined : kept.get(last);
  }

  private make<K extends StellarJob>(job: K, ask: StellarAsk<K>, key: string, keep: (made: StellarMade<K>) => void, ended?: () => void): void {
    const name = `${job}:${key}`;
    if (this.pending.has(name) || this.refused.has(name)) { ended?.(); return; }
    this.pending.add(name);
    const jobs = this.work(), run = stellarJobs.jobs[job].run as (ask: StellarAsk<K>) => StellarMade<K>;
    const made = attemptAsync(
      async () => jobs ? jobs.request<StellarMade<K>>(stellarJobs, job, ask, 'screen') : Promise.resolve().then(() => run(ask)),
      why => ({ kind: 'not-made', why: String(why) } as const));
    heard(made.then(found => {
      this.pending.delete(name);
      if (found.ok) keep(found.value);
      else this.refused.set(name, `Star ${job}: ${found.error.why}`);
      ended?.();
      this.wakeCallback?.();
    }), 'The ' + job + ' of a star');
  }

  get waiting(): boolean {
    return this.pending.size > 0;
  }

  glow(bands: Bands): Float32Array<ArrayBuffer> {
    return this.glowScaled(bands).rows;
  }

  glowScaled(bands: Bands): ScaledGlow {
    const key = JSON.stringify(bands);
    return this.glows.getOrMake(key, () => {
      const logShift = glowLogShift(bands);
      return { rows: glowRows(bands, logShift), logShift };
    });
  }

  sunTableFor(meanSphere: Sphere, kelvin: number, bands: Bands, immediate: boolean): SunSurfaceTable {
    const star = sunStar(meanSphere), asks = surfacesOf(sunLaws(star), star.logg, 0, meanSphere.star?.elements);
    const key = JSON.stringify([star.teff, star.logg, meanSphere.star?.elements ?? 0, bands]);
    let table = this.discTables.get(key);
    if (!table?.exact) {
      const made = asks.map(ask => this.surfaceLight(ask, immediate)), exact = made.every(light => !!light);
      if (!table || exact) {
        table = { asks, light: lightTable(made.map((light, i) => exact ? light! : coarseSurfaceLight(asks[i]!)), bands), exact };
        this.discTables.set(key, table);
      }
    }
    return { ...table, light: overMeanDisc(table.light, asks, kelvin) };
  }

  private surfaceLight(ask: SurfaceAsk, immediate: boolean): SurfaceLight | undefined {
    const key = JSON.stringify(ask), made = this.surfaces.get(key);
    if (made) return made;
    if (immediate) return this.surfaces.getOrMake(key, () => stellarJobs.jobs.surface.run(ask));
    this.make('surface', ask, key, light => this.surfaces.set(key, light));
    return undefined;
  }

  whiteCoronaLines(address: string, now: SunNow, immediate: boolean): LinesMade | undefined {
    const ask: LineAsk = { m: now.m, rss: SOURCE, poles: fewer(now.poles) };
    const key = JSON.stringify(ask);
    if (immediate) return this.whiteLines.getOrMake(key, () => followLines(ask));
    return this.following('lines ' + address, this.whiteLines, 'follow', ask, key, made => made);
  }

  euvThreadsFor(ask: ThreadAsk, immediate: boolean): Float32Array<ArrayBuffer> {
    const key = JSON.stringify([ask.seed, ask.region.uid, Math.round(ask.hours * 2), ask.bundles, ask.per]);
    if (immediate) return this.threads.getOrMake(key, () => makeThreads(ask).points as Float32Array<ArrayBuffer>);
    return this.following(`threads ${ask.seed} ${ask.region.uid}`, this.threads, 'threads', ask, key, made => made.points as Float32Array<ArrayBuffer>) ?? new Float32Array(0);
  }

  ropeFor(address: string, ask: RopeAsk, immediate: boolean): Float32Array<ArrayBuffer> | undefined {
    const key = JSON.stringify(ask);
    if (immediate) return this.ropes.getOrMake(key, () => ropeThreads(ask.eruption, ask.eye));
    return this.following(`rope ${address} ${ask.eruption.seed}`, this.ropes, 'rope', ask, key, made => made.points);
  }

  hAlphaCurvesFor(key: string, ask: CurveAsk, immediate: boolean): Curves | undefined {
    if (immediate) return this.hAlphaCurves.getOrMake(key, () => curvesOf(ask));
    return this.following(`${ask.of} ${ask.seed}`, this.hAlphaCurves, 'curves', ask, key, made => made);
  }

  starLifeCutFor(star: MatStar, form: MatForm, coverMean: number, soft: number, immediate: boolean): number {
    if (coverMean <= 0) return 9e9;
    const key = `${star.seed}:${form.seed}:${Math.round(form.days * 10)}:${Math.round(form.rot * 100)}:${coverMean.toFixed(4)}:${soft.toFixed(3)}`;
    const cached = this.matCuts.get(key);
    if (cached !== undefined) return cached;
    const ask = { star, form, coverMean, soft };
    if (immediate) return this.matCuts.getOrMake(key, () => matCutOf(ask).cut);
    this.make('mat-cut', ask, key, made => this.matCuts.set(key, made.cut));
    return 0.5 - 1.4 * Math.min(0.95, Math.max(0.01, coverMean));
  }

  petrovaArcFor(ask: ArcAsk, immediate: boolean): ArcMade | undefined {
    const key = `${ask.seed}:${ask.au.toFixed(4)}:${ask.planet.toFixed(3)}:${ask.strands}:${ask.out.toExponential(2)}`;
    const cached = this.arcs.get(key);
    if (cached) return cached;
    if (immediate) return this.arcs.getOrMake(key, () => makeArc(ask));
    this.make('arc', ask, key, made => this.arcs.set(key, made));
    return undefined;
  }

  novaShellFor(seed: number, immediate: boolean): ShellMade | undefined {
    const key = String(seed);
    const cached = this.shells.get(key);
    if (cached) return cached;
    const ask = { seed, density: 1 };
    if (immediate) return this.shells.getOrMake(key, () => makeShell(ask));
    this.make('points', ask, key, made => this.shells.set(key, made));
    return undefined;
  }

  pulsarWebThreadsFor(seed: number, stretch: number, immediate: boolean): PulsarWebThreadsMade | undefined {
    const key = `${seed}:${stretch.toFixed(3)}`;
    const cached = this.webThreads.get(key);
    if (cached) return cached;
    const ask = { seed, stretch, density: 1 };
    if (immediate) return this.webThreads.getOrMake(key, () => makePulsarWebThreads(ask));
    this.make('web', ask, key, made => this.webThreads.set(key, made));
    return undefined;
  }

  crustFor(ask: CrustAsk, immediate: boolean): CrustMade | undefined {
    const key = JSON.stringify(ask);
    const cached = this.crusts.get(key);
    if (cached) return cached;
    if (immediate) return this.crusts.getOrMake(key, () => makeCrust(ask));
    this.make('heat', ask, key, made => this.crusts.set(key, made));
    return undefined;
  }

  private coarseFirst<K extends 'feeding-star' | 'feeding-flow'>(job: K, ask: StellarAsk<K>, key: string, kept: BoundedMap<string, StellarMade<K>>): StellarMade<K> | undefined {
    const coarseKey = key + '|coarse', coarse = kept.get(coarseKey);
    if (coarse || this.refused.has(`${job}:${coarseKey}`)) this.make(job, ask, key, made => { kept.set(key, made); });
    else this.make(job, coarser(ask) as StellarAsk<K>, coarseKey, made => { kept.set(coarseKey, made); });
    return coarse;
  }

  pairFor({ eats }: Sphere): Pair | undefined {
    if (!eats) return undefined;
    const { burst, ...calm } = eats.feeds;
    return this.pairs.getOrMake(JSON.stringify([calm, burst ? Math.round(10 * burst.push) : 0, eats.seed]), () => pairOf(eats.feeds, eats.seed));
  }

  feedingFor(sphere: Sphere, immediate: boolean, withFlow = false): FeedingBuilt | undefined {
    const { eats } = sphere, pair = this.pairFor(sphere);
    if (!eats || !pair) return undefined;
    const starKey = `${feedingJobs.id}|star|${JSON.stringify(pair.ask)}`;
    const flowAsk = askFlow(eats.seed);
    const flowKey = `${feedingJobs.id}|flow|${JSON.stringify(flowAsk)}`;
    let star = this.feedStars.get(starKey);
    let flow = this.feedFlows.get(flowKey);
    if (immediate) {
      if (!star) star = this.feedStars.getOrMake(starKey, () => makeStar(pair.ask));
      if (!flow && withFlow) flow = this.feedFlows.getOrMake(flowKey, () => makeFlow(flowAsk));
      return fedBuilt(pair, star, flow, 'made');
    }
    const isFine = !!star, hasFineFlow = !!flow;
    star ??= this.coarseFirst('feeding-star', pair.ask, starKey, this.feedStars);
    flow ??= this.coarseFirst('feeding-flow', flowAsk, flowKey, this.feedFlows);
    if (!star) return undefined;
    return fedBuilt(pair, star, flow, `${starKey} ${isFine} ${flowKey} ${hasFineFlow}`, !isFine);
  }
}
