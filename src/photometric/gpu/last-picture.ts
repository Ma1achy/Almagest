/**
 * The last good picture, at most 1600 pixels wide, kept outside the graphics device. It stands in on an ordinary canvas over the
 * drawn one while the device is gone, resources are made again or frames are refused, and it crosses a reload in the tab's storage.
 * Taken when the view has settled, else every few seconds; the copy goes with the frame's own commands and is read back later, so
 * nothing waits for it.
 */
const LONG_SIDE = 1600, EVERY_MS = 8000, KEY = 'almagest.recovery.picture';
const WGSL = /* wgsl */`
@group(0) @binding(0) var source: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4. - 1., f32(i >> 1u) * 4. - 1., 0., 1.); }
struct Size { to: vec2f }
@group(0) @binding(1) var<uniform> size: Size;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let all = vec2f(textureDimensions(source)); let step = all / size.to; let n = i32(clamp(ceil(max(step.x, step.y)), 1., 4.));
  var sum = vec3f(0.);
  for (var y = 0; y < n; y++) { for (var x = 0; x < n; x++) {
    let at = (floor(p.xy) + (vec2f(f32(x), f32(y)) + .5) / f32(n)) * step;
    sum += clamp(textureLoad(source, vec2i(min(at, all - 1.)), 0).rgb, vec3f(0.), vec3f(1.));
  } }
  return vec4f(sum / f32(n * n), 1.);
}`;
type Space = 'srgb' | 'display-p3';
export interface Kept { width: number; height: number; space: Space; data: Uint8ClampedArray<ArrayBuffer> }

export class LastPicture {
  kept: Kept | null = null;
  private device?: GPUDevice;
  private pipes = new Map<GPUTextureFormat, GPURenderPipeline | null>();
  private size?: GPUBuffer; private small?: GPUTexture; private out?: GPUBuffer;
  private busy = false; private takenAt = -Infinity; private takenView = '';
  private over?: HTMLElement;
  private goodAt = 0;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly now: () => number = () => performance.now()) {}

  get shown(): boolean { return !!this.over; }

  /** Whether this frame should be kept: it shows another view than the one kept, and has settled or the kept one is old. */
  wants(view: string, settled: boolean): boolean {
    return !this.busy && !this.over && view !== this.takenView && (settled || this.now() - this.takenAt > EVERY_MS);
  }

  /** Record the copy into the frame's commands. The result is called after their submission. */
  copy(device: GPUDevice, enc: GPUCommandEncoder, from: GPUTexture, space: Space, view: string, settled: boolean): ((good: () => Promise<boolean>) => void) | null {
    if (this.device !== device) { this.device = device; this.pipes.clear(); this.size = this.small = this.out = undefined; }
    const pipe = this.pipes.get(from.format);
    if (!pipe) {
      if (pipe === undefined) {
        this.pipes.set(from.format, null);
        const module = device.createShaderModule({ label: 'last picture', code: WGSL });
        device.createRenderPipelineAsync({ label: 'last picture', layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format: 'rgba8unorm' }] } })
          .then(p => { if (this.device === device) this.pipes.set(from.format, p); }, () => { /* No stand-in, then. */ });
      }
      return null;
    }
    const k = Math.min(1, LONG_SIDE / Math.max(from.width, from.height)), width = Math.max(1, Math.round(from.width * k)), height = Math.max(1, Math.round(from.height * k));
    const row = Math.ceil(width * 4 / 256) * 256;
    this.size ??= device.createBuffer({ label: 'last picture', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    if (this.small?.width !== width || this.small.height !== height) {
      this.small?.destroy(); this.out?.destroy();
      this.small = device.createTexture({ label: 'last picture', size: [width, height], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
      this.out = device.createBuffer({ label: 'last picture', size: row * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    }
    const small = this.small, out = this.out!;
    device.queue.writeBuffer(this.size, 0, Float32Array.of(width, height));
    const p = enc.beginRenderPass({ label: 'last picture', colorAttachments: [{ view: small.createView(), loadOp: 'clear', storeOp: 'store' }] });
    p.setPipeline(pipe);
    p.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: from.createView() }, { binding: 1, resource: { buffer: this.size } }] }));
    p.draw(3); p.end();
    enc.copyTextureToBuffer({ texture: small }, { buffer: out, bytesPerRow: row }, [width, height]);
    this.busy = true;
    // `good`: nothing of that frame was refused. A frame goes in several submissions, and the last may pass where an earlier one did not.
    return good => void out.mapAsync(GPUMapMode.READ).then(async () => {
      const src = new Uint8Array(out.getMappedRange()), data = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y++) data.set(src.subarray(y * row, y * row + width * 4), y * width * 4);
      out.unmap();
      if (!await good() || !data.some((v, i) => i % 4 !== 3 && v > 0)) return;
      this.kept = { width, height, space, data };
      this.takenAt = this.now(); this.takenView = settled ? view : '';
    }).catch(() => { /* The device went meanwhile. */ }).finally(() => { this.busy = false; });
  }

  /** The device or its resources went: a copy under way will not come. */
  forget(): void { this.device = undefined; this.busy = false; }

  private paint(): HTMLCanvasElement | null {
    const k = this.kept; if (!k || typeof document === 'undefined') return null;
    const c = document.createElement('canvas'); c.width = k.width; c.height = k.height;
    const ctx = c.getContext('2d', { colorSpace: k.space }); if (!ctx) return null;
    ctx.putImageData(new ImageData(k.data, k.width, k.height, { colorSpace: k.space }), 0, 0);
    return c;
  }
  private lay(el: HTMLElement): void {
    el.id = 'last-picture'; el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none';
    this.canvas.after?.(el); this.over = el; this.goodAt = 0;
  }
  /** `cover`: what is on the screen is wrong, so without a kept picture it goes dark rather than stay. */
  show(cover = false): void {
    this.takenView = ''; if (this.over) return;
    const c = this.paint(); if (c) return this.lay(c);
    if (cover && typeof document !== 'undefined') { const dark = document.createElement('div'); this.lay(dark); dark.style.background = '#000'; }
  }
  hide(): void { this.over?.remove(); this.over = undefined; }

  /** A good frame of `view` came back. The stand-in goes once the frame is whole, or shows another view, or after a while. */
  drawn(moved: boolean, settled: boolean): void {
    if (!this.over) return;
    this.goodAt ||= this.now();
    if (settled || moved || this.now() - this.goodAt > 20_000) this.hide();
  }

  /** Into the tab's storage, for the page after a reload. */
  save(store: Pick<Storage, 'setItem'> | null = session()): void {
    try { const url = this.paint()?.toDataURL('image/jpeg', .85); if (url) store?.setItem(KEY, url); } catch { /* No room: the page starts without. */ }
  }
  /** Show the picture the page before left, once. */
  restore(store: Pick<Storage, 'getItem' | 'removeItem'> | null = session()): boolean {
    try {
      const url = store?.getItem(KEY); store?.removeItem(KEY);
      if (!url?.startsWith('data:image/jpeg;base64,')) return false;
      const img = new Image(); img.src = url; this.lay(img); return true;
    } catch { return false; }
  }
}
const session = (): Storage | null => { try { return globalThis.sessionStorage ?? null; } catch { return null; } };
