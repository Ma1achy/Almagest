import { sub } from '../../../../core/math/vec';
import { heard } from '../../../../core/workers/spawn';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { NebulaNear } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import { hasWorkers, work } from '../../../run/jobs/index';
import { mapSizes } from '../../../run/level/visible';
import type { NebulaMap } from './contract';
import { makeFilled, makeStir, nebulaJobs, type FilledAsk, type FilledMade, type StirMade } from './jobs';

// source: e0d9805e3 kinds/nebula/pn-gpu.ts SIZES: maps by size, how many, and the radius in pixels that wants one
const SIZES = [{ n: 160, m: 60, px: 60, count: 1 }, { n: 96, m: 40, px: 2, count: 4 }] as const;

export interface NebulaShape { readonly map: NebulaMap; readonly helium: number; readonly stir: Uint32Array<ArrayBuffer> }
interface Held { readonly n: number; made?: FilledMade }

export class NebulaMaps {
  private readonly held = new Map<string, Held>();
  private readonly ready = new Map<string, Held>();
  private stir?: Uint32Array<ArrayBuffer>;
  private stirring = false;
  omitted = 0;

  constructor(private readonly wake: () => void) {}

  get late() { return [...this.held].filter(([, held]) => !held.made).map(([address]) => address); }

  private ask<T extends object>(job: 'filled' | 'stir', data: object, make: () => T, take: (made: T) => void) {
    const made = hasWorkers() ? work().request<T>(nebulaJobs, job, data, 'screen') : Promise.resolve().then(make);
    heard(made.then(result => { take(result); this.wake(); }), 'The shape of a nebula');
  }

  choose(regions: readonly NebulaNear[], eyePc: Vec3, focalPx: number): void {
    const shaped = regions.filter(region => region.oIii5007ErgPerS !== undefined);
    const { want, omitted } = mapSizes(SIZES, shaped, region => ({
      key: region.address,
      radiusPx: focalPx * region.radiusPc / Math.max(Math.hypot(...sub(region.atPc, eyePc)), region.radiusPc / 100),
      held: this.ready.get(region.address)?.n ?? 0,
    }));
    this.omitted = omitted;
    const wanted = new Set<string>();
    for (const [{ address, seed }, n] of want) {
      wanted.add(address);
      if (this.held.get(address)?.n === n) continue;
      const held: Held = { n }, data: FilledAsk = { seed, n, m: SIZES.find(size => size.n === n)!.m };
      this.held.set(address, held);
      this.ask('filled', data, () => makeFilled(data), made => {
        held.made = made;
        if (this.held.get(address) === held) this.ready.set(address, held);
      });
    }
    for (const address of this.held.keys()) if (!wanted.has(address)) {
      this.held.delete(address);
      this.ready.delete(address);
    }
    if (wanted.size && !this.stir && !this.stirring) {
      this.stirring = true;
      this.ask<StirMade>('stir', {}, makeStir, ({ words }) => { this.stir = words; });
    }
  }

  of(address: string): NebulaShape | undefined {
    const made = this.ready.get(address)?.made;
    if (made && this.stir) return { map: made, helium: made.helium, stir: this.stir };
  }

  static phase(seed: number): Vec3 {
    // source: e0d9805e3 kinds/nebula/shaders/pn-march.wgsl
    return [.6180339, .7548777, .5698403].map(x => (seed % 4096) * x % 1) as Vec3;
  }
}
