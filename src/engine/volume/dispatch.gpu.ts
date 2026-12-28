export function computePass(device: GPUDevice, encoder: GPUCommandEncoder) {
  return (pipe: GPUComputePipeline, entries: GPUBindGroupEntry[], x: number, y: number) => {
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipe);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries }));
    pass.dispatchWorkgroups(x, y);
    pass.end();
  };
}
