/** Draws a line of dots into the picture that goes to the screen, over what the engine drew. */
const codeOf = (dot: number) => `@group(0) @binding(0) var<storage, read> dots: array<u32>;
@vertex fn corner(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0); }
@fragment fn ink(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let cell = (vec2u(at.xy) - vec2u(dots[1], dots[2])) / ${dot}u;
  let i = cell.y * dots[0] + cell.x;
  return vec4f(vec3f(f32((dots[3u + (i >> 5u)] >> (i & 31u)) & 1u)), 1.0);
}`;

export function dotsIntoPicture(dot: number, rows: number) {
  let pipe: GPURenderPipeline | undefined, store: GPUBuffer | undefined, owner: GPUDevice | undefined;
  return (texture: GPUTexture, { device, format }: { device: GPUDevice; format: GPUTextureFormat }, { width, lit }: { width: number; lit: Uint8Array }) => {
    if (owner !== device) {
      owner = device;
      const module = device.createShaderModule({ label: 'Screen stamp', code: codeOf(dot) });
      pipe = device.createRenderPipeline({ label: 'Screen stamp', layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format }] } });
      store = device.createBuffer({ label: 'Screen stamp', size: 256, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    }
    const words = new Uint32Array(64), top = rows * dot;
    words.set([width, 0, top]);
    lit.forEach((on, i) => { if (on) words[3 + (i >> 5)]! |= 1 << (i & 31); });
    device.queue.writeBuffer(store!, 0, words);
    const encoder = device.createCommandEncoder(), pass = encoder.beginRenderPass({ label: 'Screen stamp', colorAttachments: [{ view: texture.createView(), loadOp: 'load', storeOp: 'store' }] });
    pass.setPipeline(pipe!);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipe!.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: store! } }] }));
    pass.setScissorRect(0, top, Math.min(texture.width, width * dot), rows * dot);
    pass.draw(3); pass.end(); device.queue.submit([encoder.finish()]);
  };
}
