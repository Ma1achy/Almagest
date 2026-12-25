/** The textures of the host: one strip of what is seen, four samples a pixel, and the three joined planes that the galaxy's passes read in place of the spheres'. */
export const STRIPS = 8, SAMPLES = 4;
export const WHAT: GPUTextureFormat = 'rgba16uint', FORM: GPUTextureFormat = 'rgba16uint', DEPTH: GPUTextureFormat = 'depth32float';

export interface Layer { light: GPUTexture; through: GPUTexture; dist: GPUTexture }

export class Planes {
  readonly what: GPUTexture; readonly form: GPUTexture; readonly depth: GPUTexture;
  /** Light of the strip's things, a packed word a pixel. */
  readonly light: GPUBuffer;
  readonly layer: Layer;
  /** The joined light with things and land in the water's mirror; made when first asked for. */
  mirrored: Layer | null = null;
  /** Rows of a strip, a whole number of workgroups. */
  readonly rows: number;
  /** Light and what passes, with mist over them; made when first asked for. */
  misted: Layer | null = null;
  constructor(private readonly device: GPUDevice, readonly width: number, readonly height: number) {
    this.rows = Math.max(8, 8 * Math.ceil(height / 8 / STRIPS));
    const seen = (label: string, format: GPUTextureFormat) => device.createTexture({ label, format, size: [width, this.rows], sampleCount: SAMPLES, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    this.light = device.createBuffer({ label: 'items, light', size: width * this.rows * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const joined = (label: string, format: GPUTextureFormat) => device.createTexture({ label, format, size: [width, height], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    this.what = seen('items, what', WHAT); this.form = seen('items, form', FORM); this.depth = seen('items, depth', DEPTH);
    this.layer = { light: joined('joined light', 'r32uint'), through: joined('joined through', 'rgba8unorm'), dist: joined('joined distance', 'r32float') };
  }
  withMirror(): Layer { return this.mirrored ??= { ...this.layer, light: this.device.createTexture({ label: 'mirrored light', format: 'r32uint', size: [this.width, this.height], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }) }; }
  withMist(): Layer { const make = (label: string, format: GPUTextureFormat) => this.device.createTexture({ label, format, size: [this.width, this.height], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }); return this.misted ??= { ...this.layer, light: make('misted light', 'r32uint'), through: make('misted through', 'rgba8unorm') }; }
  /** First row and rows of every strip. */
  get strips(): { top: number; rows: number }[] { return Array.from({ length: Math.ceil(this.height / this.rows) }, (_, i) => ({ top: i * this.rows, rows: Math.min(this.rows, this.height - i * this.rows) })); }
  all(): { destroy(): void }[] { return [this.light, this.what, this.form, this.depth, this.layer.light, this.layer.through, this.layer.dist, ...this.mirrored ? [this.mirrored.light] : [], ...this.misted ? [this.misted.light, this.misted.through] : []]; }
}
/** Bytes on the graphics card for a picture of this size. */
export const planeBytes = (width: number, height: number): number => width * Math.max(8, 8 * Math.ceil(height / 8 / STRIPS)) * (SAMPLES * 20 + 4) + width * height * 12;
