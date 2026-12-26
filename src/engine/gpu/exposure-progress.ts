import { autoExposurePass, lookPass, type FrameContext } from './frame-graph';

export class ExposureProgress {
  readonly status = { settled: true };
  get settled() { return this.status.settled; }
  private generation = 0;
  private previous?: Uint32Array;
  private reading = false;
  private buffer?: GPUBuffer;
  private finish = false;

  start(follow: boolean, sameView = false) {
    if (sameView && follow && !this.settled) return;
    this.generation++;
    this.status.settled = !follow;
    this.previous = undefined;
    this.finish = false;
  }

  destroy() {
    this.start(false);
    this.buffer?.destroy();
    this.buffer = undefined;
  }

  share(step: number) { return this.finish && step > 0 ? 1 : step; }

  observe(words: Uint32Array) {
    let arrived = true;
    for (let i = 0; i < 8; i++) arrived &&= words[i] === words[i+8];
    for (let i = 16; i < 24; i += 2) arrived &&= words[i] === words[i+1];
    this.status.settled = arrived;
    this.finish = !arrived && !!this.previous?.every((w, i) => words[i] === w);
    this.previous = words.slice();
  }

  sample(device: GPUDevice, enc: GPUCommandEncoder, state: GPUBuffer, fail: (reason: unknown) => void) {
    if (this.settled || this.reading) return;
    const generation = this.generation;
    const buffer = this.buffer ??= device.createBuffer({
      label: 'exposure and reading', size: 96, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    enc.copyBufferToBuffer(state, 0, buffer, 0, 64);
    enc.copyBufferToBuffer(state, 144*4, buffer, 64, 32);
    return () => {
      this.reading = true;
      void buffer.mapAsync(GPUMapMode.READ).then(() => {
        if (this.buffer === buffer && generation === this.generation) this.observe(new Uint32Array(buffer.getMappedRange()));
        buffer.unmap();
        this.reading = false;
      }, reason => { this.reading = false; if (this.buffer === buffer) fail(reason); });
    };
  }
}

export function updateMeter(enc: GPUCommandEncoder, ctx: FrameContext, patternChanged: boolean, settled: boolean) {
  if (!patternChanged && settled) return 0;
  if (patternChanged) autoExposurePass.encode(enc, ctx);
  else {
    const pass = enc.beginComputePass({ timestampWrites: ctx.timestampWrites(18, ctx.tsOn) });
    pass.setPipeline(ctx.b.autoExpAdaptPipe);
    pass.setBindGroup(0, ctx.b.autoExpAdaptBg);
    pass.dispatchWorkgroups(1);
    pass.end();
  }
  if (ctx.b.look?.active) lookPass.encode(enc, ctx);
  return (1 << 18) | (Number(!!ctx.b.look?.active) << 15);
}
