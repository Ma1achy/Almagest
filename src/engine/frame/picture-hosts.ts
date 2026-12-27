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
        const host = await FlatHost.create(lease.device, canvas);
        if (!lease.active) return host;
        try {
          const { Renderer = BareRenderer } = this.parts!;
          this.flat = new Renderer(host, gpu, this.parts!, this.list);
          return host;
        } catch (error) { host.destroy(); throw error; }
      } },
      ...load ? [{ name: 'photograph' as const, load }] : [],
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
