import { attemptAsync } from '../../../core/result';
import { BareRenderer } from './render.gpu';
import { FlatHost } from '../debug-picture/pass.gpu';
import type { BareParts } from './choice';
import type { GpuContext, Lease } from '../gpu/context.gpu';
import { Hosts, type FlatFrame, type Host } from './hosts';
import type { PhotographFrame } from './photograph';
import { showFrame } from './world';

export class PictureHosts {
  private readonly list = new Hosts<FlatFrame | PhotographFrame>();
  flat?: BareRenderer;
  constructor(private readonly parts: (BareParts & { Renderer?: typeof BareRenderer }) | undefined, public primary: 'flat' | 'photograph' = 'flat') {}

  open(lease: Lease, gpu: GpuContext, canvas: HTMLCanvasElement, load?: () => Promise<Host<FlatFrame | PhotographFrame>>) {
    return this.list.open([
      { name: 'flat', load: async () => {
        const opened = await FlatHost.create(lease.device, canvas);
        if (!opened.ok || !lease.active) return opened;
        const host = opened.value;
        let attached = false;
        try {
          const { Renderer = BareRenderer } = this.parts!;
          this.flat = new Renderer(host, gpu, this.parts!, this.list);
          attached = true;
          return opened;
        } finally { if (!attached) host.destroy(); }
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
