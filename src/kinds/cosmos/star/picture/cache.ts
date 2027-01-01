import { BoundedMap } from '../../../../core/memory/cache';
import { lightSpeedCmS } from '../../../../core/physics/constants';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { heard } from '../../../../core/workers/spawn';
import { planckCgs } from '../../../../core/physics/light/planck';
import { hasWorkers, work } from '../../../../engine/run/jobs/index';
import type { Sphere } from '../../../../engine/simulate/worlds/scene';
import { SOURCE, sunLaws, type SunNow, type SunStar } from '../../../../makers/cosmos/magnetism/star/sun-rows';
import { makeArc, type ArcAsk, type ArcMade } from '../../../../makers/life/star-life/flight/arc';
import { cutFor, matSample, type MatForm, type MatStar } from '../../../../makers/life/star-life/growth/mat';
import { window, type Moment } from '../../../../universe/time/clock';
import { ANGLE_COSINES, atmosphere, LAM } from '../atmosphere';
import type { Curves } from '../corona/curves';
import { makePulsarWebThreads, type PulsarWebThreadsMade } from '../corona/pulsar-web-threads';
import { makeShell, type ShellMade } from '../corona/shell-points';
import { makeThreads, type ThreadAsk } from '../corona/threads/lines';
import { fewer, followLines, type LineAsk, type LinesMade } from '../corona/white';
import { askFlow, feedingJobs } from '../feeding/index';
import { FLOW_TEXELS, makeFlow, type FlowMade } from '../feeding/flow';
import { pairOf, type Pair } from '../feeding/pair';
import { makeStar, type StarMaps } from '../feeding/star';
import { heatOf, type CrustAsk, type CrustMade } from '../neutron/crust';
import { glowLogShift, glowRows } from '../neutron/index';
import { overDisc, starLight, surfacesOf, type SurfaceAsk, type SurfaceLight } from '../sun/light';
import { LAID, sunNow, sunStar } from '../sun/sunspots';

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
}

export interface ScaledGlow {
  readonly rows: Float32Array<ArrayBuffer>;
  readonly logShift: number;
}

const MAT_CUT_SAMPLES = 4000;

export class StarTableCache {
  private readonly surfaces = new BoundedMap<string, SurfaceLight>(96);
  private readonly discTables = new BoundedMap<string, SunSurfaceTable>(24);
  private readonly poles = new BoundedMap<string, SunNow>(32);
  private readonly glows = new BoundedMap<string, ScaledGlow>(8);
  private readonly whiteLines = new BoundedMap<string, LinesMade>(8);
  private readonly threads = new BoundedMap<string, Float32Array<ArrayBuffer>>(32);
  private readonly hAlphaCurves = new BoundedMap<string, Curves>(24);
  private readonly shells = new BoundedMap<string, ShellMade>(4);
  private readonly webThreads = new BoundedMap<string, PulsarWebThreadsMade>(4);
  private readonly crusts = new BoundedMap<string, CrustMade>(8);
  private readonly pairs = new BoundedMap<string, Pair>(8);
  private readonly feedStars = new BoundedMap<string, StarMaps>(8);
  private readonly feedFlows = new BoundedMap<string, FlowMade>(4);
  private readonly matCuts = new BoundedMap<string, number>(32);
  private readonly arcs = new BoundedMap<string, ArcMade>(8);
  private readonly pending = new Set<string>();
  private wakeCallback?: () => void;

  onReady(wake: () => void): void {
    this.wakeCallback = wake;
  }

  private schedule(key: string, work: () => void): void {
    if (this.pending.has(key)) return;
    this.pending.add(key);
    queueMicrotask(() => {
      this.pending.delete(key);
      work();
      this.wakeCallback?.();
    });
  }

  private byHands<T>(key: string, asked: () => Promise<T>, here: () => T, take: (made: T) => void): void {
    if (!hasWorkers()) { this.schedule(key, () => { take(here()); }); return; }
    if (this.pending.has(key)) return;
    this.pending.add(key);
    heard(asked().then(take).finally(() => {
      this.pending.delete(key);
      this.wakeCallback?.();
    }), 'The light of a star, ' + key);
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

  sunNowFor(sphere: Sphere, moment: Moment): SunNow {
    const star: SunStar = sunStar(sphere);
    const key = JSON.stringify([star, String(window(moment, LAID).number)]);
    return this.poles.getOrMake(key, () => sunNow(sphere, moment));
  }

  sunTableFor(sphere: Sphere, bands: Bands, immediate: boolean): SunSurfaceTable {
    const star = sunStar(sphere);
    const asks = surfacesOf(sunLaws(star), star.logg, 0, sphere.star?.elements);
    const key = JSON.stringify([star.teff, star.logg, sphere.star?.elements ?? 0, bands]);
    const cached = this.discTables.get(key);
    const ready = asks.every(ask => this.surfaces.has(JSON.stringify(ask)));
    if (cached && (cached.exact || !immediate && !ready)) return cached;

    if (immediate) {
      const exactAll = asks.map(ask => {
        const askKey = JSON.stringify(ask);
        return this.surfaces.getOrMake(askKey, () => ({
          light: Float32Array.from(atmosphere(ask.teff, ask.logg, ask.elements ?? ask.feh).light),
        }));
      });
      const built: SunSurfaceTable = { asks, light: overDisc(exactAll, asks, star.teff, bands), exact: true };
      this.discTables.set(key, built);
      return built;
    }

    if (ready) {
      const exactAll = asks.map(ask => this.surfaces.get(JSON.stringify(ask))!);
      const built: SunSurfaceTable = { asks, light: overDisc(exactAll, asks, star.teff, bands), exact: true };
      this.discTables.set(key, built);
      return built;
    }

    for (const ask of asks) {
      const askKey = JSON.stringify(ask);
      if (!this.surfaces.has(askKey)) {
        this.byHands('atm:' + askKey, () => work().request<SurfaceLight>(starLight, 'surface', ask, 'screen'), () => ({
          light: Float32Array.from(atmosphere(ask.teff, ask.logg, ask.elements ?? ask.feh).light),
        }), made => { this.surfaces.set(askKey, made); });
      }
    }
    const coarse = asks.map(coarseSurfaceLight);
    const built: SunSurfaceTable = { asks, light: overDisc(coarse, asks, star.teff, bands), exact: false };
    this.discTables.set(key, built);
    return built;
  }

  whiteCoronaLines(now: SunNow, immediate: boolean): LinesMade | undefined {
    const ask: LineAsk = { m: now.m, rss: SOURCE, poles: fewer(now.poles) };
    const key = JSON.stringify(ask);
    const cached = this.whiteLines.get(key);
    if (cached) return cached;
    if (immediate) return this.whiteLines.getOrMake(key, () => followLines(ask));
    this.schedule('white:' + key, () => {
      if (!this.whiteLines.has(key)) this.whiteLines.set(key, followLines(ask));
    });
    return undefined;
  }

  euvThreadsFor(ask: ThreadAsk, immediate: boolean): Float32Array<ArrayBuffer> {
    const key = JSON.stringify([ask.seed, ask.region.uid, Math.round(ask.hours * 2), ask.bundles, ask.per]);
    const cached = this.threads.get(key);
    if (cached) return cached;
    if (immediate) return this.threads.getOrMake(key, () => makeThreads(ask).points as Float32Array<ArrayBuffer>);
    this.schedule('thread:' + key, () => {
      if (!this.threads.has(key)) this.threads.set(key, makeThreads(ask).points as Float32Array<ArrayBuffer>);
    });
    return new Float32Array(0);
  }

  hAlphaCurvesFor(key: string, build: () => Curves, immediate: boolean): Curves | undefined {
    const cached = this.hAlphaCurves.get(key);
    if (cached) return cached;
    if (immediate) return this.hAlphaCurves.getOrMake(key, build);
    this.schedule('ha:' + key, () => {
      if (!this.hAlphaCurves.has(key)) this.hAlphaCurves.set(key, build());
    });
    return undefined;
  }

  starLifeCutFor(star: MatStar, form: MatForm, coverMean: number, soft: number, immediate: boolean): number {
    if (coverMean <= 0) return 9e9;
    const key = `${star.seed}:${form.seed}:${Math.round(form.days * 10)}:${Math.round(form.rot * 100)}:${coverMean.toFixed(4)}:${soft.toFixed(3)}`;
    const cached = this.matCuts.get(key);
    if (cached !== undefined) return cached;
    const compute = (): number => cutFor(matSample(star, form, 0, MAT_CUT_SAMPLES, MAT_CUT_SAMPLES), coverMean, soft);
    if (immediate) return this.matCuts.getOrMake(key, compute);
    this.schedule('matcut:' + key, () => {
      if (!this.matCuts.has(key)) this.matCuts.set(key, compute());
    });
    return 0.5 - 1.4 * Math.min(0.95, Math.max(0.01, coverMean));
  }

  petrovaArcFor(ask: ArcAsk, immediate: boolean): ArcMade | undefined {
    const key = `${ask.seed}:${ask.au.toFixed(4)}:${ask.planet.toFixed(3)}:${ask.strands}:${ask.out.toExponential(2)}`;
    const cached = this.arcs.get(key);
    if (cached) return cached;
    if (immediate) return this.arcs.getOrMake(key, () => makeArc(ask));
    this.schedule('arc:' + key, () => {
      if (!this.arcs.has(key)) this.arcs.set(key, makeArc(ask));
    });
    return undefined;
  }

  novaShellFor(seed: number, immediate: boolean): ShellMade | undefined {
    const key = String(seed);
    const cached = this.shells.get(key);
    if (cached) return cached;
    if (immediate) return this.shells.getOrMake(key, () => makeShell({ seed, density: 1 }));
    this.schedule('nova:' + key, () => {
      if (!this.shells.has(key)) this.shells.set(key, makeShell({ seed, density: 1 }));
    });
    return undefined;
  }

  pulsarWebThreadsFor(seed: number, stretch: number, immediate: boolean): PulsarWebThreadsMade | undefined {
    const key = `${seed}:${stretch.toFixed(3)}`;
    const cached = this.webThreads.get(key);
    if (cached) return cached;
    if (immediate) return this.webThreads.getOrMake(key, () => makePulsarWebThreads({ seed, stretch, density: 1 }));
    this.schedule('pwn:' + key, () => {
      if (!this.webThreads.has(key)) this.webThreads.set(key, makePulsarWebThreads({ seed, stretch, density: 1 }));
    });
    return undefined;
  }

  crustFor(ask: CrustAsk, immediate: boolean): CrustMade | undefined {
    const key = JSON.stringify(ask);
    const cached = this.crusts.get(key);
    if (cached) return cached;
    if (immediate) return this.crusts.getOrMake(key, () => ({ heat: heatOf(ask) }));
    this.schedule('crust:' + key, () => {
      if (!this.crusts.has(key)) this.crusts.set(key, { heat: heatOf(ask) });
    });
    return undefined;
  }

  feedingFor(sphere: Sphere, immediate: boolean, withFlow = false): FeedingBuilt | undefined {
    const eats = sphere.eats;
    if (!eats) return undefined;
    const { burst, ...calm } = eats.feeds;
    const pairKey = JSON.stringify([calm, burst ? Math.round(10 * burst.push) : 0, eats.seed]);
    const pair = this.pairs.getOrMake(pairKey, () => pairOf(eats.feeds, eats.seed));
    const starKey = `${feedingJobs.id}|star|${JSON.stringify(pair.ask)}`;
    const flowAsk = askFlow(eats.seed);
    const flowKey = `${feedingJobs.id}|flow|${JSON.stringify(flowAsk)}`;
    let star = this.feedStars.get(starKey);
    let flow = this.feedFlows.get(flowKey);
    if (immediate) {
      if (!star) star = this.feedStars.getOrMake(starKey, () => makeStar(pair.ask));
      if (!flow && withFlow) flow = this.feedFlows.getOrMake(flowKey, () => makeFlow(flowAsk));
      return { pair, star, flow: flow ?? EVEN_FLOW };
    }
    if (!star) this.schedule(starKey, () => { if (!this.feedStars.has(starKey)) this.feedStars.set(starKey, makeStar(pair.ask)); });
    if (!flow) this.schedule(flowKey, () => { if (!this.feedFlows.has(flowKey)) this.feedFlows.set(flowKey, makeFlow(flowAsk)); });
    if (!star) return undefined;
    return { pair, star, flow: flow ?? EVEN_FLOW };
  }
}
