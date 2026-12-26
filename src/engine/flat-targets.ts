export class FlatTargets {
  private readonly images: GPUTexture[] = [];
  private readonly views: GPUTextureView[] = [];
  private index = -1;
  private shown = true;
  constructor(private readonly device: GPUDevice, private readonly format: GPUTextureFormat) {}

  get bytes() {
    let total = 0;
    for (const image of this.images) total += image.width * image.height * 4;
    return total;
  }

  get latest() { return this.images[this.index]; }

  next(width: number, height: number) {
    if (this.latest?.width !== width || this.latest.height !== height) {
      this.destroy();
      // source: NOTE-BONES, one picture for the display and two in flight
      for (let i = 0; i < 3; i++) {
        const image = this.device.createTexture({ label: 'Bare picture', size: [width, height], format: this.format,
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
        this.images.push(image);
        this.views.push(image.createView());
      }
    }
    this.index = (this.index + 1) % this.images.length;
    this.shown = false;
    return this.views[this.index]!;
  }

  present(context: GPUCanvasContext) {
    const image = this.latest;
    if (this.shown || !image) return;
    const encoder = this.device.createCommandEncoder();
    encoder.copyTextureToTexture({ texture: image }, { texture: context.getCurrentTexture() }, [image.width, image.height]);
    this.device.queue.submit([encoder.finish()]);
    this.shown = true;
  }

  destroy() {
    for (const image of this.images) image.destroy();
    this.images.length = this.views.length = 0;
    this.index = -1;
  }
}
