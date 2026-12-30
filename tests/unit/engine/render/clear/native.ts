import type { ClearScene } from '../../../../../src/engine/render/clear/contract';
import { clearUniformWords, packClearScene } from '../../../../../src/engine/render/clear/pack';
import { clearComposeCode } from '../../../../../src/engine/render/clear/shader-code';
import { RADIANCE_PIXEL_BYTES } from '../../../../../src/engine/render/picture/pack';
import { able, drawNative, runNative } from '../../../helpers/native/index';

export const nativeAble = able;

export interface NativeClearResult {
  readonly width: number;
  readonly height: number;
  readonly radianceWm2Sr: Float32Array;
  readonly depthM: Float32Array;
  readonly transmission: Float32Array;
  readonly samples: Uint32Array;
  readonly emitterId: Uint32Array;
}

export function stripNonNativeClear(raw: string): string {
  return raw
    .replace(/^\/\/\s*#import.*$/gm, '')
    .replace(/@group\(0\)\s*@binding\(6\)\s*var<storage,\s*read_write>\s*work_stats:\s*array<atomic<u32>>;/, '')
    .replace(/@compute\s+@workgroup_size\(64,\s*1,\s*1\)\s*fn\s+clearWorkStats[\s\S]*?\n\}/, '')
    .replace(/atomic(?:Add|Max|Store)\([^;]+;/g, '');
}

let cachedComposeWgsl: string | undefined;

export function clearNativeComposeWgsl(): string {
  if (!cachedComposeWgsl) cachedComposeWgsl = stripNonNativeClear(clearComposeCode());
  return cachedComposeWgsl;
}

export function clearNativeLibraryWgsl(): string {
  const full = stripNonNativeClear(clearComposeCode());
  const entryIdx = full.indexOf('@compute @workgroup_size(8, 8, 1)');
  return (entryIdx > 0 ? full.slice(0, entryIdx) : full)
    .replace(/@group\(0\)\s*@binding\(5\)\s*var<storage,\s*read_write>\s*radiance_buf:\s*array<ClearRadiancePixel>;/, '');
}

export function runNativeClear(scene: ClearScene, threads = 2): NativeClearResult {
  const packedRes = packClearScene(scene, 256 << 20, scene.view.width);
  if (!packedRes.ok) throw new Error(`packClearScene failed: ${JSON.stringify(packedRes.error)}`);
  const packed = packedRes.value;
  const { width, height } = packed;
  const tileData = new Uint32Array([0, 0, 0, 0]);
  const uniform = clearUniformWords({ ...packed, tilePx: width, tileCount: 1 }, 0, 1);
  const outBuf = new Float32Array((width * height * RADIANCE_PIXEL_BYTES) / 4);
  const raw = drawNative(
    clearNativeComposeWgsl(),
    [uniform, tileData, packed.primitives, packed.materials, packed.surfaceHits, outBuf],
    [width, height],
    threads,
  );
  const rawU32 = new Uint32Array(raw.buffer, raw.byteOffset, raw.length);
  const pixels = width * height;
  const radianceWm2Sr = new Float32Array(3 * pixels);
  const depthM = new Float32Array(pixels);
  const transmission = new Float32Array(3 * pixels);
  const samples = new Uint32Array(pixels);
  const emitterId = new Uint32Array(pixels);
  for (let i = 0; i < pixels; i++) {
    const o = 12 * i;
    radianceWm2Sr[3 * i] = raw[o]!;
    radianceWm2Sr[3 * i + 1] = raw[o + 1]!;
    radianceWm2Sr[3 * i + 2] = raw[o + 2]!;
    depthM[i] = raw[o + 3]!;
    transmission[3 * i] = raw[o + 4]!;
    transmission[3 * i + 1] = raw[o + 5]!;
    transmission[3 * i + 2] = raw[o + 6]!;
    samples[i] = rawU32[o + 7]!;
    emitterId[i] = rawU32[o + 10]!;
  }
  return { width, height, radianceWm2Sr, depthM, transmission, samples, emitterId };
}

export function probeClearWgsl(
  probeBody: string,
  scene: ClearScene,
  inputVec4s: Float32Array,
  count: number,
  outVec4PerItem = 2,
): Float32Array {
  const packedRes = packClearScene(scene, 256 << 20, scene.view.width);
  if (!packedRes.ok) throw new Error(`packClearScene failed: ${JSON.stringify(packedRes.error)}`);
  const packed = packedRes.value;
  const uniform = clearUniformWords({ ...packed, tilePx: packed.width, tileCount: 1 }, 0, 1);
  const tileData = new Uint32Array([0, 0, 0, 0]);
  const outBuf = new Float32Array(count * outVec4PerItem * 4);
  const code = `${clearNativeLibraryWgsl()}
@group(0) @binding(5) var<storage, read> probe_in: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> probe_out: array<vec4f>;
@compute @workgroup_size(64, 1, 1)
fn probeClear(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx >= ${count}u) { return; }
${probeBody}
}
`;
  return runNative(
    code,
    [uniform, tileData, packed.primitives, packed.materials, packed.surfaceHits, inputVec4s, outBuf],
    count,
  );
}
