export const side = 256;
export async function read(device:GPUDevice, encoder:GPUCommandEncoder, buffer:GPUBuffer, pixels=side*side) {
  const staging = device.createBuffer({size:pixels*16,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
  encoder.copyBufferToBuffer(buffer,0,staging,0,pixels*16);
  device.queue.submit([encoder.finish()]);
  try {
    await staging.mapAsync(GPUMapMode.READ);
    const rgba = new Float32Array(staging.getMappedRange());
    return [0,1,2].map(k=>Float32Array.from({length:pixels},(_,i)=>rgba[4*i+k]!));
  } finally { staging.destroy(); }
}
