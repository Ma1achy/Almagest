import { sub } from '../../../../core/math/vec';
import { heard } from '../../../../core/workers/spawn';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Nebulae, NebulaNear } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import { mixAsk } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/mix';
import { deathOf, shellChildren } from '../../../../makers/cosmos/galaxy/physics/remnant/left';
import { hasWorkers, work } from '../../../run/jobs/index';
import { mapSizes } from '../../../run/level/visible';
import { gasAround } from './around';
import type { FilledMap, FrontPicture, SheetGas } from './contract';
import { makeFilled, makeFront, makeShells, makeStir, nebulaJobs, type DeathsAsk, type DeathsMade, type FilledAsk, type FilledMade, type FrontsAsk, type StirMade } from './jobs';

// source: e0d9805e3 kinds/nebula/pn-gpu.ts SIZES and hii-gpu.ts SIZES: maps by size, how many, and the radius in pixels that wants one
const FILLED = [{ n: 160, m: 60, px: 60, count: 1 }, { n: 96, m: 40, px: 2, count: 4 }] as const;
const FRONTS = [{ n: 128, px: 60, count: 2 }, { n: 64, px: 8, count: 12 }] as const;

export interface NebulaShape { readonly map?: FilledMap | FrontPicture; readonly sheet?: SheetGas; readonly helium?: number; readonly stir?: Uint32Array<ArrayBuffer> }
interface Held { readonly n: number; made?: FilledMade | FrontPicture }
type JobName = 'filled' | 'front' | 'shells' | 'stir';

export class NebulaMaps {
  private readonly held = new Map<string, Held>();
  private readonly ready = new Map<string, Held>();
  private readonly sheets = new WeakMap<NebulaNear, SheetGas>();
  private stir?: Uint32Array<ArrayBuffer>;
  private left?: readonly NebulaNear[];
  private asked = false;
  private stirring = false;
  private fronts: Promise<unknown> = Promise.resolve();
  omitted = 0;

  constructor(private readonly field: Pick<Nebulae, 'children' | 'gas' | 'birthGas'>, private readonly wake: () => void) {}

  get late() { return [...this.held].filter(([, held]) => !held.made).map(([address]) => address); }

  private send<T extends object>(job: JobName, data: object, make: () => T): Promise<T> {
    return hasWorkers() ? work().request<T>(nebulaJobs, job, data, 'screen') : Promise.resolve().then(make);
  }
  private ask<T extends object>(job: JobName, data: object, make: () => T, take: (made: T) => void) {
    heard(this.send(job, data, make).then(result => { take(result); this.wake(); }), 'The shape of a nebula');
  }

  private readonly lit = () => this.field.children.filter(child => child.radiusPc > 0 && (child.hAlphaErgPerS || child.oIii5007ErgPerS));

  regions(): readonly NebulaNear[] {
    if (!this.asked) {
      this.asked = true;
      const dead = this.field.children.flatMap(child => { const death = deathOf(child); return death ? [{ child, death }] : []; });
      const lit = this.lit(), glowing = lit.flatMap(child => { const ask = mixAsk(child); return ask ? [{ child, ask }] : []; });
      const data: DeathsAsk = { deaths: dead.map(({ death }) => death), regions: glowing.map(({ ask }) => ask) };
      if (dead.length || glowing.length) this.ask<DeathsMade>('shells', data, () => makeShells(data), ({ shells, mixes }) => {
        const mixed = new Map(glowing.map(({ child }, i) => [child, { ...child, mix: mixes[i]! }]));
        this.left = [...lit.map(child => mixed.get(child) ?? child), ...dead.flatMap(({ child }, i) => shellChildren(child, shells[i]!))];
      });
    }
    return this.left ??= this.lit();
  }

  private hold(address: string, n: number, make: () => Promise<Held['made']>) {
    if (this.held.get(address)?.n === n) return;
    const held: Held = { n };
    this.held.set(address, held);
    heard(make().then(made => {
      held.made = made;
      if (!made || this.held.get(address) !== held) return;
      this.ready.set(address, held);
      this.wake();
    }), 'The shape of a nebula');
  }

  choose(regions: readonly NebulaNear[], eyePc: Vec3, focalPx: number): void {
    const measure = (region: NebulaNear) => ({
      key: region.address,
      radiusPx: focalPx * region.radiusPc / Math.max(Math.hypot(...sub(region.atPc, eyePc)), region.radiusPc / 100),
      held: this.ready.get(region.address)?.n ?? 0,
    });
    const filled = mapSizes(FILLED, regions.filter(region => region.oIii5007ErgPerS !== undefined && !region.shell), measure);
    const fronts = mapSizes(FRONTS, regions.filter(region => region.ionisingPhotonsPerS !== undefined && !region.shell), measure);
    this.omitted = filled.omitted + fronts.omitted;
    const wanted = new Set([...filled.want.keys(), ...fronts.want.keys()].map(region => region.address));
    for (const [{ address, seed }, n] of filled.want) {
      const data: FilledAsk = { seed, n, m: FILLED.find(size => size.n === n)!.m };
      this.hold(address, n, () => this.send<FilledMade>('filled', data, () => makeFilled(data)));
    }
    for (const [{ address }, n] of fronts.want) this.hold(address, n, () => {
      const made = this.fronts.then(async () => {
        const ask = this.held.get(address)?.n === n ? await this.field.birthGas(address) : undefined, data: FrontsAsk | undefined = ask && { ask, n };
        return data && this.send<FrontPicture>('front', data, () => makeFront(data));
      });
      this.fronts = Promise.allSettled([made]);
      return made;
    });
    for (const address of this.held.keys()) if (!wanted.has(address)) {
      this.held.delete(address);
      this.ready.delete(address);
    }
    if (!this.stir && !this.stirring) {
      this.stirring = true;
      this.ask<StirMade>('stir', {}, makeStir, ({ words }) => { this.stir = words; });
    }
  }

  of(child: NebulaNear): NebulaShape {
    const { shell, address, atPc } = child, { stir } = this;
    if (shell) {
      let sheet = this.sheets.get(child);
      if (!sheet) this.sheets.set(child, sheet = { shell, around: () => gasAround(this.field, atPc, shell.radiusPc) });
      return { sheet, stir };
    }
    const made = this.ready.get(address)?.made;
    return made && stir ? { map: made, helium: 'helium' in made ? made.helium : undefined, stir } : {};
  }

  static phase(seed: number): Vec3 {
    // source: e0d9805e3 kinds/nebula/shaders/pn-march.wgsl
    return [.6180339, .7548777, .5698403].map(x => (seed % 4096) * x % 1) as Vec3;
  }
}
