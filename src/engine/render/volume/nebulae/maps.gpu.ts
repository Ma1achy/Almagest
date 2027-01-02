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
// source: OURS, each build waits for the queue of the chip, behind the pictures in it
const BUILDS_AT_ONCE = 4;
interface Built { readonly n: number; made?: MadeMap; refused?: true }

export class NebulaMaps {
  private readonly held = new Map<string, Built>();
  private readonly sheets: SheetMaker;
  private readonly filled: FilledMaker;
  private readonly making: Promise<void>[] = Array.from({ length: BUILDS_AT_ONCE }, () => Promise.resolve());
  private begun = 0;
  private coming: ReadonlySet<string> = new Set();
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
    // source: OURS, a nebula as wide as the smallest map shows its shape: until its map is there it gives nothing, since an even ball in its place is a light that is nowhere in the sky
    this.coming = new Set(seen.filter(one => one.nebula.filled || one.nebula.sheet && one.radiusPx >= SHEET_SIZES[SHEET_SIZES.length - 1]!.px && (!one.nebula.sheet.gas || want.has(one))).map(({ nebula }) => nebula.address));
    const wanted = new Set([...want.keys()].map(({ nebula }) => nebula.address));
    for (const address of this.held.keys()) if (!wanted.has(address)) this.held.delete(address);
    for (const [{ nebula }, n] of want) {
      const { address } = nebula, had = this.held.get(address);
      if (had?.n === n) continue;
      const built: Built = { n, made: had?.made };
      this.held.set(address, built);
      const lane = this.begun++ % BUILDS_AT_ONCE, making = this.making[lane]!.then(async () => {
        if (this.gone || this.held.get(address) !== built) return;
        const made = await this.build(nebula, n);
        if (this.held.get(address) !== built) return;
        built.made = made;
        this.revision++;
        this.ready();
      });
      this.making[lane] = making;
      heard(attemptAsync(() => making, cause => ({ kind: 'nebula map', cause } as const)).then(done => {
        if (done.ok) return;
        built.refused = true;
        this.making[lane] = Promise.resolve();
        noteFault('The gas of a nebula could not be made; it keeps an even light', String(done.error.cause));
      }), 'The gas of a nebula');
    }
  }

  comes(address: string): boolean { const built = this.held.get(address); return this.coming.has(address) && !built?.made && !built?.refused; }
  of(address: string): MadeMap | undefined { return this.held.get(address)?.made; }
  get waiting() { return [...this.held.values()].filter(built => !built.refused && built.made?.shape.n !== built.n).length; }
  destroy() { this.gone = true; this.held.clear(); }
}
