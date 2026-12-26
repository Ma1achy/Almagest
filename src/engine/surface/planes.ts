/** The textures of the host: one strip of what is seen, four samples a pixel, and the three joined planes that the galaxy's passes read in place of the spheres'. */
export const STRIPS = 8, SAMPLES = 4;
export const WHAT: GPUTextureFormat = 'rgba16uint', FORM: GPUTextureFormat = 'rgba16uint', DEPTH: GPUTextureFormat = 'depth32float';

export interface Layer { light: GPUTexture; through: GPUTexture; dist: GPUTexture }
export const layerUsage = (format: GPUTextureFormat) => GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING |
  (import.meta.env.DEV && format === 'r32float' ? GPUTextureUsage.COPY_SRC : 0);

export class Planes {
  readonly what: GPUTexture; readonly form: GPUTexture; readonly depth: GPUTexture;
  /** Three words a pixel of the strip: the packed light of its things, what a sound meets there, and what of the light the sun sent straight there. */
  readonly light: GPUBuffer;
  readonly layer: Layer;
  /** Stands for the notes on water where there is none (under.wgsl). */
  readonly dry: GPUTexture;
  /** The joined light with things and land in the water's mirror; made when first asked for. */
  mirrored: Layer | null = null;
  /** Rows of a strip, a whole number of workgroups. */
  readonly rows: number;
  /** `panes`: behind the strip's light three words a pixel for what its panes and smooth things mirror (panes.wgsl), and pictures of them. */
  constructor(private readonly device: GPUDevice, readonly width: number, readonly height: number, readonly panes = false) {
    this.rows = Math.max(8, 8 * Math.ceil(height / 8 / STRIPS));
    const seen = (label: string, format: GPUTextureFormat) => device.createTexture({ label, format, size: [width, this.rows], sampleCount: SAMPLES, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    this.light = device.createBuffer({ label: 'items, light', size: width * this.rows * (panes ? 24 : 12), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const joined = (label: string, format: GPUTextureFormat) => device.createTexture({ label, format, size: [width, height], usage: layerUsage(format) });
    this.what = seen('items, what', WHAT); this.form = seen('items, form', FORM); this.depth = seen('items, depth', DEPTH);
    this.unlit = device.createTexture({ label: 'no sun', format: 'r32float', size: [1, 1], usage: GPUTextureUsage.STORAGE_BINDING });
    this.dry = device.createTexture({ label: 'no water', format: 'rgba32uint', size: [1, 1], usage: GPUTextureUsage.TEXTURE_BINDING });
    this.layer = { light: joined('joined light', 'r32uint'), through: joined('joined through', 'rgba8unorm'), dist: joined('joined distance', 'r32float') };
  }
  withMirror(): Layer { return this.mirrored ??= { ...this.layer, light: this.device.createTexture({ label: 'mirrored light', format: 'r32uint', size: [this.width, this.height], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }) }; }
  /** The joined light before contact shadows are in it (touch.wgsl); made when first asked for. */
  private bare: GPUTexture | null = null;
  untouched(): GPUTexture { return this.bare ??= this.device.createTexture({ label: 'joined light, untouched', format: 'r32uint', size: [this.width, this.height], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }); }
  /** The strongest sun's part of each pixel, for the same pass. */
  private sunny: GPUTexture | null = null;
  sunlit(): GPUTexture { return this.sunny ??= this.device.createTexture({ label: 'joined sun', format: 'r32float', size: [this.width, this.height], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }); }
  /** Stands for it where that pass does not run: what is written past it is dropped. */
  readonly unlit: GPUTexture;
  /** What water and panes mirror; made when first asked for. */
  private both: GPUTexture | null = null;
  noted(): GPUTexture { return this.both ??= this.device.createTexture({ label: 'mirrored ways', format: 'rg32uint', size: [this.width, this.height], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }); }
  /** The share in each band of what a thing mirrors, beside those. */
  private tint: GPUTexture | null = null;
  tinted(): GPUTexture { return this.tint ??= this.device.createTexture({ label: 'mirrored shares', format: 'r32uint', size: [this.width, this.height], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }); }
  /** First row and rows of every strip. */
  get strips(): { top: number; rows: number }[] { return Array.from({ length: Math.ceil(this.height / this.rows) }, (_, i) => ({ top: i * this.rows, rows: Math.min(this.rows, this.height - i * this.rows) })); }
  all(): { destroy(): void }[] { return [this.dry, this.unlit, ...this.sunny ? [this.sunny] : [], this.light, this.what, this.form, this.depth, this.layer.light, this.layer.through, this.layer.dist, ...this.mirrored ? [this.mirrored.light] : [], ...this.both ? [this.both] : [], ...this.bare ? [this.bare] : [], ...this.tint ? [this.tint] : []]; }
}
/** Bytes on the graphics card for a picture of this size. */
export const planeBytes = (width: number, height: number): number => width * Math.max(8, 8 * Math.ceil(height / 8 / STRIPS)) * (SAMPLES * 20 + 12) + width * height * 20;
