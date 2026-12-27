// A browser without a graphics chip can compute with WebGPU and cannot show it: the first frame on a canvas loses the device. So a
// software run draws into a texture of its own, of the canvas's size, and reads that.
import type { Picture } from './picture-data';

const shown = new WeakMap<HTMLCanvasElement, { config: GPUCanvasConfiguration; texture: GPUTexture | null }>();
export function drawOffscreen(): void {
  const P = GPUCanvasContext.prototype;
  P.configure = function (this: GPUCanvasContext, config) { shown.get(this.canvas as HTMLCanvasElement)?.texture?.destroy(); shown.set(this.canvas as HTMLCanvasElement, { config: { ...config }, texture: null }); return undefined; };
  P.unconfigure = function (this: GPUCanvasContext) { shown.get(this.canvas as HTMLCanvasElement)?.texture?.destroy(); shown.delete(this.canvas as HTMLCanvasElement); return undefined; };
  P.getCurrentTexture = function (this: GPUCanvasContext) {
    const canvas = this.canvas as HTMLCanvasElement, s = shown.get(canvas); if (!s) throw Error('the canvas is not configured'); const { width, height } = canvas, { config } = s;
    if (s.texture?.width !== width || s.texture.height !== height) { s.texture?.destroy(); s.texture = config.device.createTexture({ label: 'canvas', size: [width, height], format: config.format, viewFormats: config.viewFormats ? [...config.viewFormats] : [], usage: (config.usage ?? GPUTextureUsage.RENDER_ATTACHMENT) | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC }); }
    return s.texture;
  };
}
const half = (h: number) => { const e = h >> 10 & 31, m = h & 1023, s = h & 32768 ? -1 : 1; return s * (e === 0 ? m * 2 ** -24 : e === 31 ? Infinity : (1 + m / 1024) * 2 ** (e - 15)); };
/** The canvas's own texture as 8-bit RGBA, copied out behind the work sent so far; null where the canvas is a real one. */
export function readOffscreen(canvas: HTMLCanvasElement): Promise<Picture> | null {
  const s = shown.get(canvas);
  return s?.texture ? readTexture(s.config.device, s.texture) : null;
}
export function readTexture(device: GPUDevice, texture: GPUTexture): Promise<Picture> {
  const { width, height, format } = texture, size = format === 'rgba16float' ? 8 : 4, row = Math.ceil(width * size / 256) * 256;
  if (!/^(rgba8unorm|bgra8unorm|rgba16float)$/.test(format)) throw Error(`canvas format ${format}`);
  const b = device.createBuffer({ label: 'measure: picture', size: row * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = device.createCommandEncoder({ label: 'measure: picture' }); e.copyTextureToBuffer({ texture }, { buffer: b, bytesPerRow: row }, [width, height]); device.queue.submit([e.finish()]);
  return b.mapAsync(GPUMapMode.READ).then(() => {
    const all = b.getMappedRange(), x = new Uint8Array(all), f = new Uint16Array(all), data = new Uint8ClampedArray(4 * width * height), swap = format === 'bgra8unorm' ? 2 : 0;
    for (let y = 0, o = 0; y < height; y++) for (let u = 0; u < width; u++, o += 4) { const i = y * row + u * size; for (let c = 0; c < 3; c++) data[o + c] = size === 8 ? 255 * half(f[(i >> 1) + c]!) : x[i + Math.abs(swap - c)]!; data[o + 3] = 255; }
    b.unmap(); b.destroy(); return { width, height, data };
  });
}
