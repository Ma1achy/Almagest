import { drawNative } from '../../../helpers/native';

function withOnlyEntry(code: string, entryPoint: string): string {
  return code.replace(/@compute\s+@workgroup_size\([^)]*\)\s*fn\s+(\w+)[\s\S]*?\n\}/g, (whole, name: string) => (name === entryPoint ? whole : ''));
}

export function drawCameraWgslNative(
  code: string,
  buffers: readonly (Uint32Array | Float32Array | ArrayBuffer)[],
  [across, down]: readonly [number, number],
  threads = 3,
  entryPoint?: string,
): ArrayBuffer {
  const words = buffers.map(b => (b instanceof ArrayBuffer ? new Uint32Array(b) : b));
  return drawNative(entryPoint ? withOnlyEntry(code, entryPoint) : code, words, [across, down], threads).buffer as ArrayBuffer;
}
