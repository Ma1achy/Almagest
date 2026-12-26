export function marchLayouts(device: GPUDevice) {
  const C = GPUShaderStage.COMPUTE;
  const buf = (binding: number, type: GPUBufferBindingType): GPUBindGroupLayoutEntry => ({ binding, visibility: C, buffer: { type } });
  const spectra = device.createBindGroupLayout({ label: 'stellar spectra', entries: [
    buf(0, 'uniform'), buf(1, 'uniform'), buf(3, 'read-only-storage'), buf(5, 'read-only-storage'),
    buf(6, 'storage'), buf(11, 'storage'), buf(12, 'storage'),
  ] });
  const tex = (binding: number, sampleType: GPUTextureSampleType, viewDimension: GPUTextureViewDimension): GPUBindGroupLayoutEntry =>
    ({ binding, visibility: C, texture: { sampleType, viewDimension } });
  const store = (binding: number): GPUBindGroupLayoutEntry =>
    ({ binding, visibility: C, storageTexture: { access: 'write-only', format: 'rgba32float', viewDimension: '2d' } });
  const marchEntries: GPUBindGroupLayoutEntry[] = [
    buf(0, 'uniform'), buf(1, 'uniform'),
    { binding: 9, visibility: C, sampler: { type: 'filtering' } },
    buf(6, 'read-only-storage'), buf(10, 'read-only-storage'),
    store(12), store(13), store(14),
    tex(20, 'float', '2d-array'), tex(33, 'float', '2d-array'), { binding: 21, visibility: C, sampler: { type: 'filtering' } },
    buf(26, 'uniform'),
    tex(27, 'unfilterable-float', '2d-array'),
    buf(31, 'uniform'),
    tex(32, 'float', '3d'), tex(34, 'float', '3d'),
  ];
  const march = device.createBindGroupLayout({ label: 'dust march', entries: marchEntries });
  const layers = device.createBindGroupLayout({ label: 'dust march, layers', entries: marchEntries.map(e => e.binding === 14
    ? { ...e, storageTexture: { ...e.storageTexture!, viewDimension: '2d-array' } } : e) });
  const region = device.createBindGroupLayout({ label: 'region froxel', entries: [
    buf(0, 'uniform'), buf(10, 'read-only-storage'), buf(26, 'uniform'), { binding: 9, visibility: C, sampler: { type: 'filtering' } }, tex(32, 'float', '3d'),
    { binding: 35, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } },
  ] });
  const band = device.createBindGroupLayout({ label: 'dust march band', entries: [buf(0, 'uniform')] });
  const ksBand = device.createBindGroupLayout({ label: 'dust march ks band', entries: [buf(0, 'uniform'), buf(1, 'storage')] });
  return { spectra, march, layers, region, band, ksBand };
}
