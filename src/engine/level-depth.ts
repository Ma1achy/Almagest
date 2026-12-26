export interface Depth {
  km: Float32Array;
  stride: number;
  width: number;
  height: number;
}

export function behind(depth: Depth, frontM: number, x: number, y: number, w = 1, h = 1) {
  const endX = Math.min(depth.width, Math.ceil(x + w)), endY = Math.min(depth.height, Math.ceil(y + h));
  const nearKm = Math.fround(frontM / 1000);
  for (let j = Math.max(0, Math.floor(y)); j < endY; j++) {
    for (let i = Math.max(0, Math.floor(x)); i < endX; i++) {
      const at = depth.km[j * depth.stride + i]!;
      if (at > 0 && at < nearKm) return true;
    }
  }
  return false;
}

export async function layerDepth(device: GPUDevice, texture: GPUTexture): Promise<Depth> {
  const { width, height } = texture;
  // source: WebGPU copyTextureToBuffer row alignment, r32float layer_dist in trace.wgsl and join.wgsl
  const bytesPerRow = 256 * Math.ceil(width * Float32Array.BYTES_PER_ELEMENT / 256);
  const buffer = device.createBuffer({ label: 'Label depth', size: height * bytesPerRow,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  try {
    const commands = device.createCommandEncoder();
    commands.copyTextureToBuffer({ texture }, { buffer, bytesPerRow }, [width, height]);
    device.queue.submit([commands.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    return { km: new Float32Array(buffer.getMappedRange().slice(0)), width, height, stride: bytesPerRow / Float32Array.BYTES_PER_ELEMENT };
  } finally { buffer.destroy(); }
}
