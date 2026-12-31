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
import { NEBULAE_MOST } from '../nebulae/layout';
import { CloudChoice } from '../nebulae/dark-clouds';
import type { FilledAsk, FilledGas } from '../nebulae/filled/gas';
import type { StirMade } from '../nebulae/make';
import { hydrogenWatts, nebulaPoints, type NebulaPoints } from '../nebulae/points';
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
// source: the widest regions of a galaxy reach a hundredth of its radius, and show a form from three pixels on
const SHAPED_PX = 100;

interface Held { readonly n: number; map?: string; shape?: FrontShape; data?: Float32Array; filled?: FilledGas }
interface Kept {
  readonly opened: number;
  readonly revision: number;
  readonly moment: Moment;
  wanted?: boolean;
  nebulae?: readonly NebulaNear[];
  readonly asked: Map<string, { readonly shows: boolean }>;
  readonly held: Map<string, Held>;
  readonly ready: Map<string, Held>;
  readonly gas: Map<string, GasGrid>;
  readonly watts: Map<string, Float32Array>;
  readonly clouds: CloudChoice;
  points?: NebulaPoints;
  drawn?: DrawnNebulae;
  spheres?: NebulaSpheres;
}

// source: OURS, as in ./matters.ts
let openings = 0;

interface Seen { readonly focalPx: number; readonly width: number; readonly height: number }
const BEHIND = 0.03;
const aheadOf = (home: StarHome, eye: Eye): Vec3 => {
  const turned = cameraRotationMatrix(cameraIn(home.camera, eye.frames, home.galaxy.frame));
  return [-turned[6]!, -turned[7]!, -turned[8]!];
};

export interface NebulaeSeen { readonly points: NebulaPoints; readonly drawn?: DrawnNebulae; readonly spheres?: NebulaSpheres }

const isBall = ({ shell, oIii5007ErgPerS, ionisingPhotonsPerS }: NebulaNear) => !shell && oIii5007ErgPerS !== undefined && ionisingPhotonsPerS === undefined;
const lit = (children: readonly NebulaNear[]) => children.filter(child => child.radiusPc > 0 && (child.hAlphaErgPerS || child.oIii5007ErgPerS));
// source: e0d9805e3 kinds/nebula/shaders/pn-march.wgsl
const phaseOf = (seed: number): Vec3 => [0.6180339 * (seed % 4096) % 1, 0.7548777 * (seed % 4096) % 1, 0.5698403 * (seed % 4096) % 1];
const viewed = (words: Uint32Array<ArrayBuffer>) => new Float32Array(words.buffer, words.byteOffset, words.length);

export class GalaxyNebulae {
  private readonly kept = new BoundedMap<string, Kept>(GALAXIES_KEPT);
  private stir?: Float32Array;
  private seen = new Set<string>();

  constructor(
    private readonly universe: UniverseAsked,
    private readonly wake: () => void,
    private readonly jobs?: MatterQueue,
  ) {}

  get late(): string[] {
    const late = [...this.kept].filter(([address, { asked }]) => this.seen.has(address) && [...asked.values()].some(({ shows }) => shows)).map(([address]) => address);
    this.seen = new Set();
    return late;
  }

  clear(): void { this.kept.clear(); }

  private ask<T>(kept: Kept, name: string, job: keyof typeof interstellarJobs.jobs, wish: object, shows: boolean, take: (made: T) => void): void {
    const queue = this.jobs ?? (hasWorkers() ? existingWork() ?? work() : undefined);
    if (!queue || kept.asked.has(name)) return;
    kept.asked.set(name, { shows });
    heard(attemptAsync(() => queue.request<T & object>(interstellarJobs, job, wish, shows ? 'screen' : 'nearby'),
      (why): AnswerFault => ({ kind: 'not-loaded', face: 'nebulae', why: String(why) })).then(made => {
      kept.asked.delete(name);
      if (made.ok) take(made.value);
      else noteFault('The shape of a nebula could not be made; it stays an even ball', sayFault(made.error));
      this.wake();
    }), 'The shape of a nebula');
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
    const brightest = (some: NebulaNear[], most: number) => some.length <= most ? some : some.map(nebula => ({ nebula, light: flux(nebula) })).sort((a, b) => b.light - a.light).slice(0, most).map(({ nebula }) => nebula);
    const own = near.filter(({ shell }) => !shell);
    const want = new Map([
      ...mapSizes(FILLED, brightest(own.filter(isBall), 5), measure).want,
      ...mapSizes(FRONTS, brightest(own.filter(nebula => nebula.ionisingPhotonsPerS !== undefined), 42), measure).want,
      ...mapSizes(SHELLS, brightest(near.filter(({ shell }) => shell), SHELLS[0].count), measure).want,
    ]);
    for (const [nebula, n] of want) this.shapeOf(address, kept, nebula, n, place(nebula).shows);
    const wanted = new Set([...want.keys()].map(nebula => nebula.address));
    for (const name of kept.held.keys()) if (kept.held.size > FORMS_KEPT && !wanted.has(name)) { kept.held.delete(name); kept.ready.delete(name); }
    return [...want.keys()].filter(nebula => nebula.shell || kept.ready.has(nebula.address)).slice(0, NEBULAE_MOST);
  }

  of(home: StarHome, eye: Eye, children: readonly NebulaNear[], revision: number, bands: Channels, bandsKey: string, frame?: Frame, clumpedMsun = 0, embedded1e6LsunR = 0): NebulaeSeen {
    const { address, galaxy } = home, shaped = home.radiusM * eye.focalPx >= SHAPED_PX * home.distanceM;
    this.seen.add(address);
    let kept = this.kept.get(address);
    if (!kept || kept.revision !== revision || !sameNebulae(kept.moment, eye.time)) {
      kept = { opened: ++openings, revision, moment: eye.time, asked: new Map(), held: new Map(), ready: new Map(), gas: new Map(), watts: new Map(), clouds: new CloudChoice() };
      this.kept.set(address, kept);
    }
    if (shaped && !kept.nebulae && !kept.wanted) {
      const made = kept;
      made.wanted = true;
      this.ask<GalaxyRegionsResult>(made, 'nebulae', 'nebulae', this.place(address, made), true, ({ result }: { result: Answer<readonly NebulaNear[]> }) => { if (result.ok) made.nebulae = result.value; });
      if (!this.stir) this.ask<StirMade>(made, 'stir', 'stir', {}, true, ({ words }) => { this.stir = viewed(words); });
    }
    const nebulae = kept.nebulae ?? lit(children), { unitPc } = galaxy.frame;
    const eyePc = convert(eye.at, galaxy.frame).offset.map(x => x * unitPc) as Vec3;
    const chosen = shaped && frame && this.stir ? this.choose(address, kept, nebulae, eyePc, aheadOf(home, eye), { focalPx: eye.focalPx, ...home.camera }) : [];
    if (shaped && kept.nebulae && !kept.watts.has(bandsKey)) {
      const wish: NebulaLightAsk = { ...this.place(address, kept), nebulae, bands: bands.bands, bandsKey }, { watts: given } = kept;
      this.ask<NebulaLightResult>(kept, 'light ' + bandsKey, 'nebula-light', wish, true, ({ result }) => { if (result.ok) given.set(bandsKey, result.value); });
    }
    const watts = kept.watts.get(bandsKey);
    const clouds = shaped && frame ? kept.clouds.of(children, { eyePc, focalPx: eye.focalPx, clumpedMsun, galaxyFrame: galaxy.frame, frame }) : undefined;
    const list = [address, `${revision}.${kept.opened}`, String(kept.moment), kept.nebulae ? 1 : 0, watts ? 1 : 0, embedded1e6LsunR.toPrecision(6), bandsKey].join('|');
    const key = [list, ...chosen.map(({ address: name, shell }) => name + (shell ? kept.gas.has(name) : kept.ready.get(name)!.n)), clouds?.key ?? ''].join('|'), base = kept.nebulae ? list : key;
    if (kept.points?.key !== key) {
      const colours = gasColours(bands), forms = frame ? chosen.map((nebula): DrawnNebula => {
        const { address: name, atPc, seed, shell, oxygenOh12 = SOLAR_OH } = nebula, ready = kept.ready.get(name);
        const radiusPc = ready?.shape?.meanPc ?? nebula.radiusPc;
        return {
          address: name, at: convert(positionAt(galaxy.frame, atPc.map(x => x / unitPc) as Vec3), frame).offset, radius: radiusPc / frame.unitPc, radiusPc,
          phase: shell ? sheetPhase(shell.key) : phaseOf(seed), groupsW: colours.groups(nebula, ready?.filled ? 1 : 0), dustToGas: 10 ** (oxygenOh12 - SOLAR_OH),
          ...shell ? { sheet: { shell, gas: kept.gas.get(name) } } : ready!.filled ? { filled: ready!.filled } : { shape: ready!.shape, map: ready!.map },
        };
      }) : [];
      const points = kept.points?.base === base ? kept.points : nebulaPoints(base, nebulae, watts ?? hydrogenWatts(nebulae, bands), bands, embedded1e6LsunR), formed = new Set(chosen.map(nebula => nebula.address));
      kept.points = { ...points, key, dark: nebulae.flatMap(({ address: name }, i) => formed.has(name) ? [i] : []) };
      kept.drawn = forms.length || clouds ? { key, list: forms, clouds, stir: forms.length ? 'nebulae/stir' : undefined } : undefined;
      kept.spheres = kept.drawn && { key, count: forms.length + (clouds?.count ?? 0), rows: Float64Array.from([...forms.flatMap(nebula => [...nebula.at, farthest(nebula)]), ...clouds?.spheres ?? []]) };
    }
    return { points: kept.points!, drawn: kept.drawn, spheres: kept.spheres };
  }

  hold(address: string, out: FlatScene): void {
    const kept = this.kept.get(address);
    if (!kept?.drawn) return;
    if (kept.drawn.stir) out.volumes.hold({ key: kept.drawn.stir, revision: 0, data: this.stir! });
    for (const { map, address: name } of kept.drawn.list) if (map) out.volumes.hold({ key: map, revision: 0, data: kept.ready.get(name)!.data! });
  }
}
