import { BoundedMap } from '../../../../core/memory/cache';
import { dot, sub } from '../../../../core/math/vec';
import { convert, positionAt, type Frame, type Vec3 } from '../../../../core/physics/frames/coordinates';
import { attemptAsync } from '../../../../core/result';
import { heard, noteFault } from '../../../../core/workers/spawn';
import type { NebulaNear } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import { SOLAR_OH } from '../../../../core/physics/light/spectrum/abundances';
import { sayFault, type Answer, type AnswerFault, type UniverseAsked } from '../../../../universe/address/faces';
import { written, YEAR_STEPS, type Moment } from '../../../../universe/time/clock';
import { existingWork, hasWorkers, work } from '../../../run/jobs/index';
import { Setbacks } from '../../../run/jobs/setbacks';
import { mapSizes } from '../../../run/level/visible';
import { cameraRotationMatrix } from '../../camera/flight/state';
import { cameraIn } from '../../camera/flight/view-axes';
import type { FlatScene } from '../../debug-picture/scene';
import type { Eye } from '../../level/world';
import type { Channels } from '../../picture/bands';
import type { StarHome } from '../../star-life/level';
import type { NebulaSpheres } from '../galaxies/cells';
import { gasColours } from '../nebulae/colours';
import type { DrawnNebula, DrawnNebulae, FrontShape, GasGrid, Mapped } from '../nebulae/contract';
import { ARRIVES_S, type Passing } from '../../../run/level/passing';
import { Looks } from './passing';
import { NEBULAE_MOST } from '../nebulae/layout';
import { CloudChoice, isCloud } from '../nebulae/dark-clouds';
import type { FilledAsk, FilledGas } from '../nebulae/filled/gas';
import type { StirMade } from '../nebulae/make';
import { SHAPED_PX } from './bright';
import { betweenPoints, hydrogenWatts, nebulaPoints, type NebulaPoints } from '../nebulae/points';
import { farthest } from '../nebulae/reach';
import { sheetPhase } from '../nebulae/sheet-job';
import { interstellarJobs, type GalaxyRegionsAsk, type GalaxyRegionsResult, type NebulaLightAsk, type NebulaLightResult, type NebulaFrontAsk, type NebulaFrontResult, type ShellGasAsk, type ShellGasResult } from './jobs';
import { GALAXIES_KEPT, type MatterQueue } from './matters';

// source: e0d9805e3 kinds/nebula/pn-gpu.ts SIZES and hii-gpu.ts SIZES: maps by size, how many, and the radius in pixels that wants one
// source: OURS, a ball of 256 by 128 takes 36 MB of the 128 that the volumes of a picture share, and differs from the old 512 by 256 by a tenth of its light
const FILLED = [{ n: 256, m: 128, px: 120, count: 1 }, { n: 128, m: 64, px: 30, count: 1 }, { n: 64, m: 32, px: 3, count: 4 }] as const;
const FRONTS = [{ n: 128, px: 60, count: 2 }, { n: 64, px: 3, count: 40 }] as const;
const SHELLS = [{ n: 1, px: 3, count: 76 }] as const;
// source: a shell of a young remnant grows by a thousandth of its radius in about a year; the census moves with the date that is asked
const LASTS: Moment = 10n * YEAR_STEPS;
export const sameNebulae = (one: Moment, other: Moment) => (one > other ? one - other : other - one) <= LASTS;
const FORMS_KEPT = 72;
// source: OURS, a list of hundreds of thousands goes to a hand in parts, so that it does not lie there once more as a whole
const LIT_AT_ONCE = 1 << 14;
const NO_CLOUDS: readonly NebulaNear[] = [];

interface Held { readonly n: number; map?: string; shape?: FrontShape; data?: Float32Array; filled?: FilledGas }
interface PointList { readonly of: string; readonly full: boolean; readonly base: string; readonly points: NebulaPoints; readonly names: readonly string[] }
interface Kept {
  readonly opened: number;
  readonly revision: number;
  readonly moment: Moment;
  nebulae?: readonly NebulaNear[];
  darkClouds?: readonly NebulaNear[];
  readonly stop: AbortController;
  readonly asked: Map<string, { readonly shows: boolean }>;
  readonly held: Map<string, Held>;
  readonly ready: Map<string, Held>;
  readonly gas: Map<string, GasGrid>;
  readonly watts: Map<string, Float32Array>;
  readonly clouds: CloudChoice;
  readonly passing: Looks;
  readonly looks: Map<string, Held>;
  list?: PointList;
  whole?: PointList;
  listFrom?: { readonly points: NebulaPoints; readonly names: readonly string[]; readonly sinceS: number };
  readonly tried: Set<string>;
  readonly lighting: Set<string>;
  points?: NebulaPoints;
  drawn?: DrawnNebulae;
  spheres?: NebulaSpheres;
}

// source: OURS, as in ./matters.ts
let openings = 0;

interface Seen { readonly focalPx: number; readonly width: number; readonly height: number }
const BEHIND = 0.03;
// source: OURS, a nebula that has its form gives it up only to one half as bright again, and its finer map only when it is a third as wide as what wants one
const STAYS = 1.5, FINER_TO = 1 / 3;
// source: OURS, a galaxy has tens of thousands of dots, all written anew at each step from one list to the next
const LIST_STEPS = 6;
const aheadOf = (home: StarHome, eye: Eye): Vec3 => {
  const turned = cameraRotationMatrix(cameraIn(home.camera, eye.frames, home.galaxy.frame));
  return [-turned[6]!, -turned[7]!, -turned[8]!];
};

export interface NebulaeSeen { readonly points: NebulaPoints; readonly drawn?: DrawnNebulae; readonly spheres?: NebulaSpheres }

const lookOf = (name: string, ready?: Held) => `${name}#${!ready ? 'sheet' : ready.filled ? 'ball' : ready.n}`;
const isBall = ({ shell, oIii5007ErgPerS, ionisingPhotonsPerS }: NebulaNear) => !shell && oIii5007ErgPerS !== undefined && ionisingPhotonsPerS === undefined;
const lit = (children: readonly NebulaNear[]) => children.filter(child => child.radiusPc > 0 && (child.hAlphaErgPerS || child.oIii5007ErgPerS));
// source: e0d9805e3 kinds/nebula/shaders/pn-march.wgsl
const phaseOf = (seed: number): Vec3 => [0.6180339 * (seed % 4096) % 1, 0.7548777 * (seed % 4096) % 1, 0.5698403 * (seed % 4096) % 1];
const viewed = (words: Uint32Array<ArrayBuffer>) => new Float32Array(words.buffer, words.byteOffset, words.length);

export class GalaxyNebulae {
  private readonly kept = new BoundedMap<string, Kept>(GALAXIES_KEPT);
  private stir?: Float32Array;
  private seen = new Set<string>();
  private readonly setbacks = new Setbacks();
  private readonly hidden = new Set<string>();

  constructor(
    private readonly universe: UniverseAsked,
    private readonly wake: () => void,
    private readonly jobs?: MatterQueue,
  ) {}

  get late(): string[] {
    const late = [...this.kept].filter(([address, { asked, passing }]) => this.seen.has(address) && (passing.moves || [...asked.values()].some(({ shows }) => shows))).map(([address]) => address);
    this.seen = new Set();
    return late;
  }

  all(address: string): readonly NebulaNear[] | undefined { return this.kept.peek(address)?.nebulae; }

  hides(address: string, hidden: boolean): void {
    if (hidden) this.hidden.add(address);
    else this.hidden.delete(address);
  }

  letGo(address: string): void {
    this.kept.peek(address)?.stop.abort();
    this.kept.delete(address);
    this.setbacks.over(address);
  }

  clear(): void { for (const address of [...this.kept.keys()]) this.letGo(address); }

  private ask<T>(kept: Kept, name: string, job: keyof typeof interstellarJobs.jobs, wish: object, shows: boolean, take: (made: T) => void, lost?: (why: string) => void): void {
    const queue = this.jobs ?? (hasWorkers() ? existingWork() ?? work() : undefined);
    if (!queue || kept.asked.has(name)) return;
    kept.asked.set(name, { shows });
    heard(attemptAsync(() => queue.request<T & object>(interstellarJobs, job, wish, shows ? 'finer' : 'nearby', kept.stop.signal),
      (why): AnswerFault => ({ kind: 'not-loaded', face: 'nebulae', why: String(why) })).then(made => {
      kept.asked.delete(name);
      if (made.ok) take(made.value);
      else if (!kept.stop.signal.aborted) {
        lost?.(sayFault(made.error));
        noteFault('The shape of a nebula could not be made; it stays an even ball', sayFault(made.error));
      }
      this.wake();
    }), 'The shape of a nebula');
  }

  private lightOf(address: string, kept: Kept, nebulae: readonly NebulaNear[], bands: Channels, bandsKey: string, from = 0, watts = new Float32Array(3 * nebulae.length)): void {
    const some = nebulae.slice(from, from + LIT_AT_ONCE), last = from + LIT_AT_ONCE >= nebulae.length, name = 'light ' + bandsKey;
    const wish: NebulaLightAsk = { ...this.place(address, kept), from, nebulae: some, bands: bands.bands, bandsKey };
    const lost = (why: string) => { kept.lighting.delete(name); this.setbacks.add(address + name, why, this.wake); };
    this.ask<NebulaLightResult>(kept, last ? name : `${name}/${from}`, 'nebula-light', wish, true, ({ result }) => {
      if (!result.ok) return lost(sayFault(result.error));
      watts.set(result.value, 3 * from);
      if (!last) return this.lightOf(address, kept, nebulae, bands, bandsKey, from + LIT_AT_ONCE, watts);
      kept.lighting.delete(name);
      kept.watts.set(bandsKey, watts);
      this.setbacks.over(address + name);
    }, lost);
  }

  private place(address: string, { moment, revision }: Kept): GalaxyRegionsAsk {
    const { seed, how } = this.universe;
    return { seed, how, address, ticks: written(moment), revision };
  }

  private shapeOf(address: string, kept: Kept, nebula: NebulaNear, n: number, shows: boolean): void {
    const { address: name, seed, atPc, shell } = nebula;
    if (shell) {
      if (kept.gas.has(name)) return;
      const wish: ShellGasAsk = { ...this.place(address, kept), atPc, radiusPc: shell.radiusPc };
      return this.ask<ShellGasResult>(kept, name, 'shell-gas', wish, shows, ({ result }) => { if (result.ok) kept.gas.set(name, result.value); });
    }
    if (kept.held.get(name)?.n === n) return;
    const held: Held = { n }, take = (made: Pick<Held, 'map' | 'shape' | 'data' | 'filled'>) => {
      Object.assign(held, made);
      if (kept.held.get(name) === held) kept.ready.set(name, held);
    };
    kept.held.set(name, held);
    if (isBall(nebula)) {
      const wish: FilledAsk = { seed, n, m: FILLED.find(filled => filled.n === n)!.m };
      return this.ask<FilledGas>(kept, `${name}/${n}`, 'filled', wish, shows, filled => take({ filled }));
    }
    const wish: NebulaFrontAsk = { ...this.place(address, kept), nebula, side: n };
    this.ask<NebulaFrontResult>(kept, `${name}/${n}`, 'front', wish, shows, ({ result }) => {
      if (!result.ok) return;
      const { texels, ...shape } = result.value as Mapped<FrontShape>;
      take({ map: `${name}/${n}.${kept.opened}`, shape, data: viewed(texels) });
    });
  }

  private choose(address: string, kept: Kept, nebulae: readonly NebulaNear[], eyePc: Vec3, ahead: Vec3, { focalPx, height, width }: Seen): NebulaNear[] {
    const measure = (nebula: NebulaNear) => ({
      key: nebula.address,
      radiusPx: focalPx * nebula.radiusPc / Math.max(Math.hypot(...sub(nebula.atPc, eyePc)), nebula.radiusPc / 100),
      held: kept.ready.get(nebula.address)?.n ?? 0,
    });
    const least = FRONTS[1].px * .7, near = nebulae.filter(nebula => measure(nebula).radiusPx >= least), edge = focalPx / Math.hypot(focalPx, width / 2, height / 2);
    // source: OURS, the nebulae that send the eye most light get a form first, and those outside the picture last
    const place = ({ atPc, radiusPc }: NebulaNear) => {
      const away = sub(atPc, eyePc), far = Math.max(Math.hypot(...away), radiusPc);
      return { far, shows: dot(away, ahead) + radiusPc > edge * far };
    };
    const flux = (nebula: NebulaNear) => {
      const { hAlphaErgPerS = 0, oIii5007ErgPerS = 0 } = nebula, { far, shows } = place(nebula);
      return (hAlphaErgPerS + oIii5007ErgPerS) / far ** 2 * (shows ? 1 : BEHIND);
    };
    const brightest = (some: NebulaNear[], most: number) => some.length <= most ? some : some.map(nebula => ({ nebula, light: flux(nebula) * (kept.ready.has(nebula.address) ? STAYS : 1) })).sort((a, b) => b.light - a.light).slice(0, most).map(({ nebula }) => nebula);
    const own = near.filter(({ shell }) => !shell);
    const want = new Map([
      ...mapSizes(FILLED, brightest(own.filter(isBall), 5), measure).want,
      ...mapSizes(FRONTS, brightest(own.filter(nebula => nebula.ionisingPhotonsPerS !== undefined), 42), measure).want,
      ...mapSizes(SHELLS, brightest(near.filter(({ shell }) => shell), SHELLS[0].count), measure).want,
    ]);
    for (const [nebula, n] of want) {
      const { shows } = place(nebula), { radiusPx, held } = measure(nebula), finer = FRONTS.find(size => size.n === held);
      const stays = !nebula.shell && !isBall(nebula) && shows && held > n && finer && radiusPx >= FINER_TO * finer.px;
      this.shapeOf(address, kept, nebula, stays ? held : n, shows);
    }
    const wanted = new Set([...want.keys()].map(nebula => nebula.address));
    for (const name of kept.held.keys()) if (kept.held.size > FORMS_KEPT && !wanted.has(name)) { kept.held.delete(name); kept.ready.delete(name); }
    return [...want.keys()].filter(nebula => nebula.shell || kept.ready.has(nebula.address)).slice(0, NEBULAE_MOST);
  }

  private listOf(kept: Kept, nebulae: readonly NebulaNear[], watts: Float32Array | undefined, bands: Channels, of: string, embedded1e6LsunR: number, passing: Passing | undefined): PointList {
    const own = [of, nebulae === kept.nebulae ? 1 : 0, watts ? 1 : 0, nebulae.length].join('|'), had = kept.list;
    if (kept.whole?.base !== own) {
      const points = nebulaPoints(own, nebulae, watts ?? hydrogenWatts(nebulae, bands), bands, embedded1e6LsunR), names = nebulae.map(nebula => nebula.address);
      kept.listFrom = had?.of === of && !kept.listFrom ? { points: had.points, names: had.names, sinceS: passing?.nowS ?? -Infinity } : undefined;
      kept.whole = { of, full: nebulae === kept.nebulae, base: own, points, names };
    }
    const whole = kept.whole!, { listFrom: from } = kept;
    if (!from) return kept.list = whole;
    const step = passing ? Math.min(LIST_STEPS, Math.floor(LIST_STEPS * (passing.nowS - from.sinceS) / ARRIVES_S)) : LIST_STEPS;
    if (step >= LIST_STEPS) { kept.listFrom = undefined; return kept.list = whole; }
    passing!.until(from.sinceS + ARRIVES_S);
    const base = `${whole.base}<${step}`;
    return kept.list?.base === base ? kept.list : kept.list = { of, full: whole.full, base, points: betweenPoints(base, from.points, whole.points, (step + 1) / (LIST_STEPS + 1)), names: [...from.names, ...whole.names] };
  }

  of(home: StarHome, eye: Eye, children: readonly NebulaNear[], revision: number, bands: Channels, bandsKey: string, frame?: Frame, clumpedMsun = 0, embedded1e6LsunR = 0): NebulaeSeen {
    const { address, galaxy } = home, shaped = !this.hidden.has(address) && home.radiusM * eye.focalPx >= SHAPED_PX * home.distanceM;
    this.seen.add(address);
    let kept = this.kept.get(address);
    if (!kept || kept.revision !== revision || !sameNebulae(kept.moment, eye.time)) {
      kept = { opened: ++openings, revision, moment: eye.time, asked: new Map(), held: new Map(), ready: new Map(), gas: new Map(), watts: new Map(), clouds: new CloudChoice(), passing: new Looks(), looks: new Map(), tried: new Set(), lighting: new Set(), stop: new AbortController() };
      this.letGo(address);
      this.kept.set(address, kept);
    }
    if (shaped && !kept.nebulae && !kept.asked.has('nebulae') && !this.setbacks.waits(address)) {
      const made = kept, lost = (why: string) => { this.setbacks.add(address, why, this.wake); };
      this.ask<GalaxyRegionsResult>(made, 'nebulae', 'nebulae', this.place(address, made), true, ({ result }: { result: Answer<readonly NebulaNear[]> }) => {
        if (!result.ok) return lost(sayFault(result.error));
        this.setbacks.over(address);
        made.darkClouds = result.value.filter(isCloud);
        made.nebulae = made.darkClouds.length ? result.value.filter(nebula => !isCloud(nebula)) : result.value;
      }, lost);
      if (!this.stir) this.ask<StirMade>(made, 'stir', 'stir', {}, true, ({ words }) => { this.stir = viewed(words); });
    }
    const light = 'light ' + bandsKey, waits = !kept.tried.has(light) || kept.lighting.has(light);
    if (shaped && kept.nebulae && !kept.watts.has(bandsKey) && !kept.lighting.has(light) && !this.setbacks.waits(address + light)) {
      kept.tried.add(light);
      kept.lighting.add(light);
      this.lightOf(address, kept, kept.nebulae, bands, bandsKey);
    }
    const watts = kept.watts.get(bandsKey), { unitPc } = galaxy.frame;
    // source: OURS, the whole list waits for its own light, so that both come in one step
    const full = kept.nebulae && (watts || kept.whole?.full || !waits) ? kept.nebulae : undefined;
    const nebulae = full ?? lit(children);
    const list = this.listOf(kept, nebulae, full && watts, bands, [address, `${revision}.${kept.opened}`, String(kept.moment), embedded1e6LsunR.toPrecision(6), bandsKey].join('|'), embedded1e6LsunR, eye.passing);
    const eyePc = convert(eye.at, galaxy.frame).offset.map(x => x * unitPc) as Vec3;
    const chosen = shaped && frame && this.stir ? this.choose(address, kept, nebulae, eyePc, aheadOf(home, eye), { focalPx: eye.focalPx, ...home.camera }) : [];
    const clouds = shaped && frame ? kept.clouds.of(kept.darkClouds ?? NO_CLOUDS, { eyePc, focalPx: eye.focalPx, clumpedMsun, galaxyFrame: galaxy.frame, frame }) : undefined;
    for (const { address: name, shell } of chosen) if (!shell) kept.looks.set(lookOf(name, kept.ready.get(name)), kept.ready.get(name)!);
    const shares = kept.passing.take(new Map(chosen.map(({ address: name, shell }) => [name, lookOf(name, shell ? undefined : kept.ready.get(name))])), eye.passing);
    for (const look of kept.looks.keys()) if (!shares.get(look.slice(0, look.lastIndexOf('#')))?.has(look)) kept.looks.delete(look);
    const shown = [...shares].flatMap(([name, looks]) => [...looks].map(([look, share]) => ({ name, look, share })));
    const forms = shown.map(({ name, look }) => look + (kept.gas.has(name) ? '+' : '')).join('|') + '|' + (clouds?.key ?? '');
    const key = [list.base, forms, ...shown.map(({ share }) => share.toFixed(3))].join('|');
    if (kept.points?.key !== key) {
      const colours = gasColours(bands), by = new Map(shown.length ? nebulae.map(nebula => [nebula.address, nebula]) : []);
      const drawn = frame ? shown.flatMap(({ name, look, share }): DrawnNebula[] => {
        const nebula = by.get(name), ready = kept.looks.get(look);
        if (!nebula || !nebula.shell && !ready) return [];
        const { atPc, seed, shell, oxygenOh12 = SOLAR_OH } = nebula, radiusPc = ready?.shape?.meanPc ?? nebula.radiusPc;
        return [{
          address: name, share, at: convert(positionAt(galaxy.frame, atPc.map(x => x / unitPc) as Vec3), frame).offset, radius: radiusPc / frame.unitPc, radiusPc,
          phase: shell ? sheetPhase(shell.key) : phaseOf(seed), groupsW: colours.groups(nebula, ready?.filled ? 1 : 0), dustToGas: 10 ** (oxygenOh12 - SOLAR_OH),
          ...shell ? { sheet: { shell, gas: kept.gas.get(name) } } : ready!.filled ? { filled: ready!.filled } : { shape: ready!.shape, map: ready!.map },
        }];
      }) : [];
      const dots = new Map(drawn.length ? list.names.map((name, i) => [name, i]) : []), taken = new Map<string, number>();
      for (const { address: name, share = 1 } of drawn) taken.set(name, (taken.get(name) ?? 0) + share);
      const dark = list.names.flatMap((name, i) => taken.has(name) ? [i] : []);
      kept.points = { ...list.points, key, dark, left: dark.map(i => Math.max(0, 1 - taken.get(list.names[i]!)!)) };
      kept.drawn = drawn.length || clouds ? { key, list: drawn.map(nebula => ({ ...nebula, dot: dots.get(nebula.address) })), clouds, stir: drawn.length ? 'nebulae/stir' : undefined } : undefined;
      if (kept.spheres?.key !== list.of + forms) kept.spheres = kept.drawn && { key: list.of + forms, count: drawn.length + (clouds?.count ?? 0), rows: Float64Array.from([...drawn.flatMap(nebula => [...nebula.at, farthest(nebula)]), ...clouds?.spheres ?? []]) };
    }
    return { points: kept.points!, drawn: kept.drawn, spheres: kept.spheres };
  }

  private mapOf(kept: Kept, name: string, map: string) { return [...kept.looks].find(([look, held]) => held.map === map && look.startsWith(name + '#'))![1].data!; }

  hold(address: string, out: FlatScene): void {
    const kept = this.kept.get(address);
    if (!kept?.drawn) return;
    if (kept.drawn.stir) out.volumes.hold({ key: kept.drawn.stir, revision: 0, data: this.stir! });
    for (const { map, address: name } of kept.drawn.list) if (map) out.volumes.hold({ key: map, revision: 0, data: this.mapOf(kept, name, map) });
  }
}
