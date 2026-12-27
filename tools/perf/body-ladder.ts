import { bodyTraceCode, markedTrace, type BodyPass } from '../../src/engine/body/pass';
import { plainWgsl, wgslPart } from '../../src/engine/gpu/wgsl-modules';
import { partsKey } from '../../src/engine/body/parts';
import type { TracePart, PartLayer } from '../../src/engine/body/trace-part.gpu';
import { inlined } from '../../tests/unit/engine/inlined';

const bare = bodyTraceCode(), marked = markedTrace();
const part = (name: string) => plainWgsl(wgslPart(marked, name));
function between(from: string, to: string) {
  const start = bare.indexOf(from), end = bare.indexOf(to, start + from.length);
  if (start < 0 || end < 0) throw Error(`Keep the bench in step with the trace from ${from} to ${to}`);
  return bare.slice(start, end);
}
const ray = '  var p = (vec2f(id.xy)';
const position = 'place + vec3u(0u, strip.y, 0u)';
const setup = part('ray') + part('each_ball') + part('disc');
const outputs = (part('store_light') + part('store_rest')).trimEnd();
const end = `    if (tiny) {
${part('tiny_reach')}
    } else if ((narrow && cos_t <= 0.0) || inside < -0.5) { continue; }
    light += b.glow;
    through *= 0.5;
    dist += b.dist;
  }
`;
const scratch = `
    let slot = i % COVERS_MAX;
    disc[slot] = m;
    gone[slot] = vec2f(half2, inside);
    mist_list[i % MIST_HITS] = MistHit(b.glow, sin_t, cos_t);
`;
const probe = `
  let read_at = strip.w % COVERS_MAX;
  let one = mist_list[strip.w % MIST_HITS];
  light += abs(disc[read_at]) + one.light;
  dist += gone[read_at].y + one.at;
`;

type Step = { label: string; question: string; code: string; parts: readonly TracePart[]; pair?: boolean };
export function* ladder(parts: readonly TracePart[], ballCount?: number): Generator<Step> {
  const mirror = parts.some(p => p.id === 'living');
  const water = mirror ? '@group(0) @binding(25) var water_mirror: texture_storage_2d<rgba32uint, write>;\n' : '';
  const header = between('const PACKED_BLACK', 'fn unpack_light') + part('view') + part('strip') + part('layers') + water;
  const stores = (mirror ? '  textureStore(water_mirror, id.xy, vec4u(0u, PACKED_BLACK, PACKED_BLACK, 0u));\n' : '') + outputs;
  const entry = part('entry');
  const blank = '  let light = vec3f(0.0); let shot = 1.0; let through = vec3f(1.0); let dist = 0.0;\n';
  const geometry = between('struct Ball {', 'struct Source {') + between('@group(0) @binding(1) var<storage, read> balls:', '@group(0) @binding(2)') +
    part('sizes');
  const state = between('const COVERS_MAX', 'struct Share {') + between('const MIST_HITS', 'fn mist_count');
  const step = (label: string, question: string, code: string, parts: readonly TracePart[] = [], pair = false) =>
    ({ label, question, code: code.replace(position, 'place + vec3u(strip.xy, 0u)'), parts, pair });
  yield step('one', 'What does one storage plane cost?', header + entry + blank + between('  textureStore(layer_light', '  var part =') + '}');
  yield step('empty', 'What do all the empty stores cost?', header + entry + blank + stores + '}');
  const loop = setup + end + stores;
  yield step('balls', 'What does the same ball geometry and storage indexing add?', header + geometry + entry + loop + '}');
  if (ballCount) {
    const bounded = geometry.replace('array<Ball>', `array<Ball, ${ballCount}>`);
    yield step('bounded', 'Does a fixed bound on both the buffer and loop lower the cost?', header + bounded + entry + loop.replace('i < view.balls', `i < ${ballCount}u`) + '}');
  }
  yield step('private', 'What do dynamic writes and reads of the trace scratch arrays add?', header + geometry + state + entry + setup + scratch + end + probe + stores + '}');
  const joint = partsKey(parts).split('+').filter(Boolean).map(id => parts.find(p => p.id === id)!);
  for (let n = 0; n <= joint.length; n++) {
    const on = joint.slice(0, n), name = n ? joint[n - 1]!.id : 'ground and air';
    const trace = bodyTraceCode(on);
    const paired = mirror && !on.some(p => p.id === 'living') ? water + trace.replace('  textureStore(layer_light', stores.slice(0, stores.indexOf(outputs)) + '  textureStore(layer_light') : trace;
    const code = paired.replace(ray, `  if (strip.z == 0u) {\n${loop}\n    return;\n  }\n${ray}`);
    yield step(partsKey(on) || 'bare', `Does adding ${name} slow the same ball loop with the trace branch off? What does taking it cost at this pose?`, code, on, true);
  }
  yield step('direct', 'What does the whole trace cost here with no bench branch or tile list?', bodyTraceCode(parts), parts);
}

export function groupZero(code: string) {
  const used = new Set(inlined(code, 'body_trace').bindings);
  return [...code.matchAll(/@group\(0\)\s*@binding\((\d+)\)\s*var(?:<[^>]*>)?\s+(\w+)\s*:/g)]
    .filter(m => used.has(m[2]!)).map(m => Number(m[1]));
}

export function ladderGroups(width: number, height: number) {
  if (width !== height || ![8, 16, 32].includes(width)) throw Error('Probe square views of 8, 16 and 32 pixels per side');
  return width / 8;
}

export async function timeLadder(pass: BodyPass) {
  const groups = ladderGroups(pass.light.width, pass.light.height);
  const { device, drawn } = pass as unknown as { device: GPUDevice; drawn: PartLayer[] };
  const entries = (pass as unknown as { entries(): GPUBindGroupEntry[] }).entries();
  if (!device.features.has('timestamp-query')) throw Error('Run the ladder with timestamp-query enabled');
  const strip = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const querySet = device.createQuerySet({ type: 'timestamp', count: 2 });
  const resolve = device.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
  const read = device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const timestampWrites = { querySet, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 };
  const measure = async (label: string, question: string, entered: boolean, encode: (encoder: GPUCommandEncoder) => void) => {
    const samplesMs: number[] = [];
    for (let i = 0; i < 6; i++) {
      const encoder = device.createCommandEncoder();
      encode(encoder);
      encoder.resolveQuerySet(querySet, 0, 2, resolve, 0);
      encoder.copyBufferToBuffer(resolve, 0, read, 0, 16);
      device.queue.submit([encoder.finish()]);
      await device.queue.onSubmittedWorkDone();
      await read.mapAsync(GPUMapMode.READ);
      const stamp = new BigUint64Array(read.getMappedRange());
      const ms = Number(stamp[1]! - stamp[0]!) / 1e6;
      read.unmap();
      if (i > 0) samplesMs.push(ms);
    }
    const medianMs = [...samplesMs].sort((a, b) => a - b)[2]!;
    return { label, question, entered, pixels: 64 * groups * groups, samplesMs, medianMs };
  };
  try {
    const result = [await measure('tiles', 'How long is the warm tiled span including pacing gaps between dispatches?', true, encoder => pass.encode(encoder, timestampWrites))];
    for (const step of ladder(drawn.map(l => l.part), pass.frame!.order.length)) {
      const { label, code, question } = step;
      const module = device.createShaderModule({ label: 'ladder ' + label, code });
      const pipe = await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'body_trace' } });
      const keys = groupZero(code);
      const scene = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: entries.filter(x => keys.includes(x.binding)) });
      const area = device.createBindGroup({ layout: pipe.getBindGroupLayout(1), entries: [{ binding: 0, resource: { buffer: strip } }] });
      const layers = drawn.filter(l => step.parts.includes(l.part));
      for (const entered of step.pair ? [false, true] : [false]) {
        device.queue.writeBuffer(strip, 0, new Uint32Array([0, 0, Number(entered), 0]));
        result.push(await measure(label, question, entered || label === 'direct', encoder => {
          const p = encoder.beginComputePass({ label, timestampWrites });
          p.setPipeline(pipe); p.setBindGroup(0, scene); p.setBindGroup(1, area);
          for (const l of layers) l.groups?.(pipe).forEach((g, j) => p.setBindGroup(2 + j, g));
          p.dispatchWorkgroups(groups, groups); p.end();
        }));
      }
    }
    return result;
  } finally { strip.destroy(); resolve.destroy(); read.destroy(); querySet.destroy(); }
}
