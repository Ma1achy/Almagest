export function lightPixels(planar: Float32Array, invalid: boolean) {
  const n = planar.length / 3, data = new Uint8ClampedArray(4*n);
  let minStops = Infinity, maxStops = -Infinity, nonFinite = 0, negative = 0;
  for (let i=0; i<n; i++) {
    const r = planar[i]!, g = planar[n+i]!, b = planar[2*n+i]!, peak = Math.max(r,g,b);
    if (!Number.isFinite(r+g+b)) { nonFinite++; data.set([255,0,255,255],4*i); }
    else if (Math.min(r,g,b) < 0) { negative++; data.set([255,255,0,255],4*i); }
    else {
      if (peak > 0) { const stops = Math.log2(peak); minStops = Math.min(minStops,stops); maxStops = Math.max(maxStops,stops); }
      data[4*i+3] = 255;
    }
  }
  if (!invalid) for (let i=0; i<n; i++) {
    const peak = Math.max(planar[i]!,planar[n+i]!,planar[2*n+i]!);
    if (peak > 0 && !data[i*4]) data.fill(255*(1+Math.log2(peak)-minStops)/(1+maxStops-minStops),4*i,4*i+3);
  }
  return {data, numbers:{minStops,maxStops,nonFinite,negative}};
}

const kernels = ['skipped', 'light', 'dense1', 'denseN', 'prim', 'whole'] as const;
const kernelColours = [[0,0,0], [72,149,255], [46,230,128], [255,188,42], [250,68,226], [255,255,255]];
export function marchPixels(values: Float32Array, classes: boolean) {
  const data = new Uint8ClampedArray(4*values.length);
  const raysByKernel: Record<string,number> = {};
  let steps = 0, maxSteps = 0;
  if (!classes) for (const count of values) {
    maxSteps = Math.max(maxSteps,count);
    steps += count;
  }
  for (const [i,count] of values.entries()) {
    if (classes) {
      const name = kernels[count];
      if (!name) throw Error('Unknown march kernel ' + count);
      raysByKernel[name] = (raysByKernel[name] ?? 0)+1;
      data.set(kernelColours[count]!,4*i);
    } else if (maxSteps) data.fill(255*Math.log1p(count)/Math.log1p(maxSteps),4*i,4*i+3);
    data[4*i+3] = 255;
  }
  return { data, numbers: classes ? { raysByKernel } : { steps, maxSteps, rays:values.length } };
}

async function depthChannel(device: GPUDevice, depth: GPUTexture, channels: number, channel: number) {
  const {width,height} = depth;
  // source: WebGPU copyTextureToBuffer requires a multiple of 256 bytes per row.
  const bytesPerRow = Math.ceil(width * channels * Float32Array.BYTES_PER_ELEMENT / 256)*256;
  const read = device.createBuffer({size:height*bytesPerRow,usage:GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST});
  try {
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({texture:depth},{buffer:read,bytesPerRow},[width,height]);
    device.queue.submit([encoder.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const plane = new Float32Array(read.getMappedRange());
    const stride = bytesPerRow / plane.BYTES_PER_ELEMENT;
    return Float32Array.from({length:width*height},(_,i) => plane[Math.floor(i/width)*stride + i%width*channels + channel]!);
  } finally { read.destroy(); }
}
export const distancesKm = (device: GPUDevice, depth: GPUTexture) => depthChannel(device,depth,1,0);
export async function readMarch(device: GPUDevice, depth: GPUTexture, classes: boolean) {
  const values = await depthChannel(device,depth,4,3);
  return {width:depth.width,height:depth.height,...marchPixels(values,classes)};
}
