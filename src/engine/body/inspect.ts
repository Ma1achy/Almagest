import { computePipeline } from '../gpu/pipelines';
import { plainWgsl, withWgslCount, withWgslPart } from '../gpu/wgsl-modules';

const fields = ['balls', 'air', 'mist', 'bounces', 'part'];
/** `source` is the trace with the names of its parts in it (`markedTrace`). */
export function bodyCounts(source: string, field: string) {
  if (!fields.includes(field)) throw new RangeError('Choose a body view');
  const part = (n: number) => `tally.part = max(tally.part, ${n}u);`;
  let code = source;
  for (const [name, does] of Object.entries({
    ball: `tally.balls += 1u; ${part(1)}`, tiny: part(2), edge: part(3), land: `if (hit.cover > 0.0) { ${part(4)} }`,
    air_way: `if (k == 1u) { tally.bounces += 1u; ${part(7)} }`,
  })) code = withWgslCount(code, name, does);
  code = withWgslPart(code, 'store_light', lines => once(lines, 'pack_light(light * shot)', 'tally.' + field));
  const loop = (name: string, needle: string, does: string) => {
    const begin = code.indexOf(`fn ${name}(`), end = code.indexOf('\n}', begin);
    if (begin < 0) throw Error('Update the body counter for ' + name);
    code = code.slice(0, begin) + once(code.slice(begin, end), needle, `${needle} ${does}`) + code.slice(end);
  };
  loop('air_on', 'for (var i = 0u; i < AIR_STEPS; i++) {', 'tally.air += 1u; ' + part(5));
  if (code.includes('fn life_air(')) loop('life_air', 'if (dt <= 0.0) { continue; }', 'tally.air += 1u; ' + part(5));
  if (code.includes('got.left >')) loop('mist_walk', 'for (var i = 0u; i < steps && got.left > 0.005; i++) {', 'tally.mist += 1u; ' + part(6));
  return plainWgsl(code) + '\nstruct BodyCounts { balls: u32, air: u32, mist: u32, bounces: u32, part: u32 }\nvar<private> tally: BodyCounts;\n';
}
function once(text: string, from: string, to: string) {
  const parts = text.split(from);
  if (parts.length !== 2) throw Error(`Update the body counter at "${from}"`);
  return parts.join(to);
}

export async function inspectBody(d: GPUDevice, code: string, field: string, width: number, height: number,
  bind: (pass: GPUComputePassEncoder, pipe: GPUComputePipeline, targets: GPUTexture[], mirror?: GPUTextureView) => void) {
  const label = 'body trace counts';
  const module = d.createShaderModule({ code: bodyCounts(code, field), label });
  const pipe = await computePipeline(d, label, { layout: 'auto', label, compute: { module, entryPoint: 'body_trace' } });
  const bytesPerRow = 256 * Math.ceil(width / 64);
  const read = d.createBuffer({ size: bytesPerRow * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  // The trace's strip of the picture: all of it, from the first row.
  const strip = d.createBuffer({ label, size: 16, usage: GPUBufferUsage.UNIFORM });
  const targets: GPUTexture[] = [];
  try {
    const formats: GPUTextureFormat[] = ['r32uint', 'rgba8unorm', 'r32float'];
    if (code.includes('textureStore(water_mirror,')) formats.push('rgba32uint');
    for (const format of formats) targets.push(d.createTexture({ size: [width, height], format,
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC }));
    const enc = d.createCommandEncoder({ label });
    const pass = enc.beginComputePass({ label });
    pass.setPipeline(pipe);
    bind(pass, pipe, targets.slice(0, 3), targets[3]?.createView());
    pass.setBindGroup(1, d.createBindGroup({ layout: pipe.getBindGroupLayout(1), entries: [{ binding: 0, resource: { buffer: strip } }] }));
    pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
    pass.end();
    enc.copyTextureToBuffer({ texture: targets[0]! }, { buffer: read, bytesPerRow }, [width, height]);
    d.queue.submit([enc.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const values = new Uint32Array(width * height), raw = read.getMappedRange();
    for (let y = 0; y < height; y++) values.set(new Uint32Array(raw, y * bytesPerRow, width), y * width);
    return { width, height, values };
  } finally {
    read.destroy();
    strip.destroy();
    for (const t of targets) t.destroy();
  }
}
