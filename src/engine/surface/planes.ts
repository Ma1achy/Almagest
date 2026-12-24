/** The textures of the host: one strip of what is seen, four samples a pixel, and the three joined planes that the galaxy's passes read in place of the spheres'. */
export const STRIPS = 8, SAMPLES = 4;
export const WHAT: GPUTextureFormat = 'rgba16uint', FORM: GPUTextureFormat = 'rgba16uint', DEPTH: GPUTextureFormat = 'depth32float';

export interface Layer { light: GPUTexture; through: GPUTexture; dist: GPUTexture }

export class Planes {
  readonly what: GPUTexture; readonly form: GPUTexture; readonly depth: GPUTexture;
  /** Light of the strip's things, a packed word a pixel. */
  readonly light: GPUBuffer;
  readonly layer: Layer;
  /** Rows of a strip, a whole number of workgroups. */
  readonly rows: number;
  constructor(device: GPUDevice, readonly width: number, readonly height: number) {
    this.rows = Math.max(8, 8 * Math.ceil(height / 8 / STRIPS));
    const seen = (label: string, format: GPUTextureFormat) => device.createTexture({ label, format, size: [width, this.rows], sampleCount: SAMPLES, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    this.light = device.createBuffer({ label: 'items, light', size: width * this.rows * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const joined = (label: string, format: GPUTextureFormat) => device.createTexture({ label, format, size: [width, height], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    this.what = seen('items, what', WHAT); this.form = seen('items, form', FORM); this.depth = seen('items, depth', DEPTH);
    this.layer = { light: joined('joined light', 'r32uint'), through: joined('joined through', 'rgba8unorm'), dist: joined('joined distance', 'r32float') };
  }
  /** First row and rows of every strip. */
  get strips(): { top: number; rows: number }[] { return Array.from({ length: Math.ceil(this.height / this.rows) }, (_, i) => ({ top: i * this.rows, rows: Math.min(this.rows, this.height - i * this.rows) })); }
  all(): { destroy(): void }[] { return [this.light, this.what, this.form, this.depth, this.layer.light, this.layer.through, this.layer.dist]; }
}
/** Bytes on the graphics card for a picture of this size. */
export const planeBytes = (width: number, height: number): number => width * Math.max(8, 8 * Math.ceil(height / 8 / STRIPS)) * (SAMPLES * 20 + 4) + width * height * 12;
