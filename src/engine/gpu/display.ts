import { mark } from '../../core/start';
import { CUBE_SIDE, CUBE_BYTES, GAMUT_BYTES } from './gamut';
import type { Lease } from './context';

/** Display stage input is exposed relative linear Rec.709 D65. The current
 * survey mixer supplies false colour. A future absolute XYZ producer can
 * adapt its white and apply exposure before entering the same stage. */
export type DisplayGamut = 'srgb' | 'display-p3';

// The renderer's camera path evaluates the ACES 2 tone scale on luminance and
// keeps only the gamut table (binding 18); tools/check-aces.mjs still samples
// the full 3D cube through aces_output, so the cube stays optional.
export async function loadDisplayLut(device: GPUDevice, gamut: DisplayGamut, lease?: Lease, cube = true) {
  const name = gamut === 'srgb' ? 'srgb' : 'p3';
  const file = !cube && import.meta.env.PROD ? name + '-table' : name;
  const response = await fetch(`${import.meta.env.BASE_URL}aces/${file}.bin`);
  if (!response.ok) throw new Error(`ACES ${name} LUT HTTP ${response.status}`);
  const bytes = await response.arrayBuffer();
  mark(name + ' gamut');
  const upload = () => uploadDisplayLut(device, bytes, cube);
  return lease ? lease.scope(`ACES ${name} LUT`, upload) : upload();
}

export function uploadDisplayLut(device: GPUDevice, bytes: ArrayBuffer, withCube = true): GPUBindGroupEntry[] {
  const size = CUBE_SIDE, tableBytes = GAMUT_BYTES;
  const cubeBytes = !withCube && bytes.byteLength === tableBytes ? 0 : CUBE_BYTES;
  if (bytes.byteLength !== cubeBytes + tableBytes) throw new Error('Invalid ACES LUT length');
  const table = device.createBuffer({ label: 'tone table',size: tableBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
  device.queue.writeBuffer(table, 0, bytes, cubeBytes);
  if (!withCube) return [{binding: 18, resource: {buffer: table}}];
  const cube = device.createTexture({
    label: 'tone cube',
    dimension: '3d', size: [size, size, size], format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture({texture: cube}, new Uint8Array(bytes, 0, cubeBytes),
    {bytesPerRow: size * 8, rowsPerImage: size}, [size, size, size]);
  return [
    {binding: 16, resource: cube.createView()},
    {binding: 17, resource: device.createSampler({minFilter: 'linear', magFilter: 'linear'})},
    {binding: 18, resource: {buffer: table}},
  ];
}

// IEC 61966-2-1 and SMPTE ST 2084 (ITU-R BT.2100 table 4). Keep the
// reference pair in double precision for export and code-value checks.
export function encodeSrgb(linear: number): number {
  return linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055;
}

export function decodeSrgb(code: number): number {
  return code <= 0.04045 ? code / 12.92 : ((code + 0.055) / 1.055) ** 2.4;
}

const m1 = 2610 / 16384, m2 = 2523 / 32;
const c1 = 3424 / 4096, c2 = 2413 / 128, c3 = 2392 / 128;

export function encodePq(nits: number): number {
  const p = (Math.min(10000, Math.max(0, nits)) / 10000) ** m1;
  return ((c1 + c2 * p) / (1 + c3 * p)) ** m2;
}

export function decodePq(code: number): number {
  const p = code ** (1 / m2);
  return 10000 * (Math.max(p - c1, 0) / (c2 - c3 * p)) ** (1 / m1);
}

export type CanvasOutput = {
  gamut: DisplayGamut;
  encoding: 'sdr' | 'extended' | 'pq';
  format: GPUTextureFormat;
};

/** CSS Color HDR §2 exposes capability, not a numerical luminance sensor.
 * A calibrated host may additionally know its linear peak/white ratio. */
export function wantsExtended(high: boolean, requested: boolean, headroom?: number): boolean {
  return high && requested && (headroom === undefined || headroom > 1);
}

/** WebIDL ignores unknown dictionary members, so a successful configure
 * alone does not establish HDR. Confirm the actual target before encoding. */
export function configureOutput(
  context: GPUCanvasContext, device: GPUDevice, preferred: GPUTextureFormat,
  gamut: DisplayGamut, hdr: boolean,
): CanvasOutput {
  // RENDER_ATTACHMENT, and TEXTURE_BINDING: the last picture is copied out of the canvas (last-picture.ts).
  const usage = 0x10 | 0x04;
  if (hdr && context.getConfiguration) {
    for (const colorSpace of ['rec2100-pq', gamut] as const) {
      try {
        // PQ is experimental. Never send ST 2084 to an sRGB canvas.
        context.configure({device, usage, format: 'rgba16float', alphaMode: 'opaque',
          colorSpace: colorSpace as PredefinedColorSpace, toneMapping: {mode: 'extended'}});
        const active = context.getConfiguration();
        if (active?.format === 'rgba16float' && String(active.colorSpace) === colorSpace &&
            active.toneMapping?.mode === 'extended') {
          return colorSpace === 'rec2100-pq'
            ? {encoding: 'pq', gamut: 'display-p3', format: active.format}
            : {encoding: 'extended', gamut, format: active.format};
        }
      } catch {
        // Unsupported colour spaces throw during WebIDL conversion.
      }
    }
  }
  if (gamut === 'display-p3') {
    try {
      context.configure({device, usage, format: preferred, alphaMode: 'opaque', colorSpace: gamut});
      if (context.getConfiguration?.()?.colorSpace === gamut) {
        return {encoding: 'sdr', gamut, format: preferred};
      }
    } catch {
      // Older implementations only support the default sRGB canvas.
    }
  }
  context.configure({device, usage, format: preferred, alphaMode: 'opaque'});
  return {encoding: 'sdr', gamut: 'srgb', format: preferred};
}
