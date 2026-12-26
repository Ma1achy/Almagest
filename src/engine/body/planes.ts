export function bodyPlanes(device: GPUDevice, width: number, height: number) {
  const usage = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING;
  const make = (label: string, format: GPUTextureFormat) =>
    device.createTexture({label,format,size:[width,height],usage});
  return {
    light:make('layer light','r32uint'),
    through:make('layer through','rgba8unorm'),
    dist:make('layer distance','r32float'),
  };
}
