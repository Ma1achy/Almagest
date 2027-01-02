import { attemptAsync } from '../../../core/result';
import { BareRenderer } from './render.gpu';
import { FlatHost } from '../debug-picture/pass.gpu';
import type { BareParts } from './choice';
import type { GpuContext, Lease } from '../gpu/context.gpu';
import { Hosts, type FlatFrame, type Host } from './hosts';
import type { PhotographFrame } from './photograph';
import { openPictures } from './guests';
import { showFrame } from './show';
import type { GroundSheets } from '../ground/sheet.gpu';
import type { ChipHand } from '../../run/jobs/chip';
import { makesOnChip } from '../gpu/processor';
import { profileMs } from '../../../core/tape/profile';

interface ChainConsumer {
  setCameraChain?(chain?: unknown): void;
}

export class PictureHosts {
  private readonly list = new Hosts<FlatFrame | PhotographFrame>();
  private pendingChain?: unknown;
  flat?: BareRenderer;
  constructor(private readonly parts: (BareParts & { cameraChain?: unknown }) | undefined, public primary: 'flat' | 'photograph' = 'flat') {
    this.pendingChain = parts?.cameraChain;
  }

  setCameraChain(chain?: unknown) {
    this.pendingChain = chain;
    const host = this.flat?.host as ChainConsumer | undefined;
    host?.setCameraChain?.(chain);
  }

  open(lease: Lease, gpu: GpuContext, canvas: HTMLCanvasElement, load?: () => Promise<Host<FlatFrame | PhotographFrame>>) {
    this.flat?.destroy();
    this.flat = undefined;
    let flat: FlatHost;
    return this.list.open([
      { name: 'flat', load: async () => {
        const opened = await FlatHost.create(lease.device, canvas, false, true, true);
        if (!opened.ok || !lease.active) return opened;
        flat = opened.value;
        const joined = await openPictures(flat.picture, lease, this.parts?.pictures);
        const ready = joined.ok && flat.picture.readings.length ? await attemptAsync(() => import('../matter/surface/binding.gpu'),
          cause => ({ kind: 'setup', message: 'Could not load the table of matter', cause } as const)) : joined;
        if (!ready.ok) { flat.destroy(); return ready; }
        if (ready.value) flat.matter = new ready.value.PictureMatter(lease.device);
        if (this.pendingChain !== undefined) (flat as ChainConsumer).setCameraChain?.(this.pendingChain);
        return opened;
      }, attached: () => {
        if (!lease.active) return;
        let sheets: Promise<GroundSheets> | undefined;
        let sheetsOnChip: GroundSheets | undefined;
        const ground = () => sheets ??= import('../ground/sheet.gpu').then(({ GroundSheets }) => sheetsOnChip = new GroundSheets(lease.device, profileMs));
        const chip: ChipHand | undefined = makesOnChip(lease.device.adapterInfo) ? {
          sky: this.parts?.skyWriter && (async (id, ask, signal, page) => (await flat.skyWork()).lay(this.parts!.skyWriter!, id, ask, signal, page)),
          releaseSky: id => { flat.releaseSky(id); },
          get numbers() { return sheetsOnChip?.numbers; },
          async open(program) { await (await ground()).open(program); },
          async make(program, ask, errorPx) { return (await ground()).make(program, ask, errorPx); },
        } : undefined;
        this.flat = new BareRenderer(flat, gpu, this.parts!, this.list, chip);
      } },
      ...load ? [{ name: 'photograph' as const, load: () => attemptAsync(load,
        cause => ({ kind: 'setup', message: 'Could not open the photograph', cause } as const)) }] : [],
    ], new Set([this.primary]));
  }

  photograph(args: PhotographFrame['args']) {
    const frame: PhotographFrame = { args };
    showFrame(this.list, frame);
    return frame.result!;
  }

  destroy() {
    this.flat?.destroy();
    this.flat = undefined;
    this.list.destroy();
  }
}
