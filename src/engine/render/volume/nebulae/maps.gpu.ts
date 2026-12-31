import { attemptAsync } from '../../../../core/result';
import { heard, noteFault } from '../../../../core/workers/spawn';
import { mapSizes } from '../../../run/level/visible';
import type { VolumeBlock } from '../../picture/volume-store';
import type { DrawnNebula, FilledShape, SheetShape } from './contract';
import { FilledMaker } from './filled/maps.gpu';
import { SheetMaker } from './sheet.gpu';
import { SHEET_SIZES } from './sheet-job';

export interface MadeMap { readonly shape: SheetShape | FilledShape; readonly block: VolumeBlock }
export interface SeenNebula { readonly nebula: DrawnNebula; readonly radiusPx: number }
interface Built { readonly n: number; made?: MadeMap }

// The maps of the nebulae whose gas is laid out on the chip: shells, and balls of gas.
export class NebulaMaps {
  private readonly held = new Map<string, Built>();
  private readonly sheets: SheetMaker;
  private readonly filled: FilledMaker;
  private making: Promise<void> = Promise.resolve();
  private gone = false;
  omitted = 0;
  revision = 0;
  constructor(device: GPUDevice, private readonly ready: () => void) {
    this.sheets = new SheetMaker(device);
    this.filled = new FilledMaker(device);
  }

  private build({ address, sheet, filled }: DrawnNebula, n: number): Promise<MadeMap> {
    return filled ? this.filled.build(address, filled) : this.sheets.build(address, sheet!.shell, sheet!.gas!, n);
  }

  choose(seen: readonly SeenNebula[]): void {
    const { want, omitted } = mapSizes(SHEET_SIZES, seen.filter(({ nebula }) => nebula.sheet?.gas), ({ nebula: { address }, radiusPx }) => ({
      key: address, radiusPx, held: this.held.get(address)?.n ?? 0,
    }));
    this.omitted = omitted;
    for (const one of seen) if (one.nebula.filled) want.set(one, one.nebula.filled.n);
    const wanted = new Set([...want.keys()].map(({ nebula }) => nebula.address));
    for (const address of this.held.keys()) if (!wanted.has(address)) this.held.delete(address);
    for (const [{ nebula }, n] of want) {
      const { address } = nebula, had = this.held.get(address);
      if (had?.n === n) continue;
      const built: Built = { n, made: had?.made };
      this.held.set(address, built);
      this.making = this.making.then(async () => {
        if (this.gone || this.held.get(address) !== built) return;
        const made = await this.build(nebula, n);
        if (this.held.get(address) !== built) return;
        built.made = made;
        this.revision++;
        this.ready();
      });
      heard(attemptAsync(() => this.making, cause => ({ kind: 'nebula map', cause } as const)).then(done => {
        if (done.ok) return;
        this.making = Promise.resolve();
        noteFault('The gas of a nebula could not be made; it keeps an even light', String(done.error.cause));
      }), 'The gas of a nebula');
    }
  }

  of(address: string): MadeMap | undefined { return this.held.get(address)?.made; }
  get waiting() { return [...this.held.values()].filter(built => built.made?.shape.n !== built.n).length; }
  destroy() { this.gone = true; this.held.clear(); }
}
