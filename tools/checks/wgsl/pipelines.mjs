function inventory(code, settings) {
  const source = code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ' ').replace(/([};])\s*/g, '$1\n').replace(/^[ \t]+/gm, '');
  const entries = { vertex: [], fragment: [], compute: [] };
  for (const [, stage, name] of source.matchAll(/@(compute|vertex|fragment)\b[^;{}]*?\bfn\s+(\w+)/g)) {
    const reached = settings.reachableShader(source, [name]);
    entries[stage].push({ name, buffers: (reached.match(/\bvar\s*<\s*storage\b/g) ?? []).length });
  }
  return entries;
}

const hit = new Set(['groundGeometry', 'surfaceHit', 'thingHit', 'crossingHit']);
const paired = { readSurface: 'surfaceVertex', groundGeometry: 'surfaceVertex', surfaceHit: 'surfaceVertex',
  thingHit: 'thingVertex', thingPassing: 'thingVertex', thingPassingPixel: 'thingVertex', shadePassing: 'shadePassingVertex', crossingHit: 'crossingVertex', readPixel: 'corner' };
const seen = new Set(['thingPixel', 'thingPassingPixel']), shapeOnly = new Set(['thingPassing', 'shadePassing']);

export function pipelineEntries(code, settings) {
  const { vertex, fragment, compute } = inventory(code, settings);
  const list = compute.map(entry => ({ compute: entry.name, buffers: entry.buffers }));
  const used = new Set();
  for (const pixel of fragment) {
    const name = pixel.name;
    const point = paired[name] ?? name.replace(/Pixel$/, 'Vertex');
    const external = point === 'surfaceVertex' && !vertex.length;
    const points = external ? inventory(settings.vertex, settings).vertex : vertex;
    const start = points.find(v => v.name === point);
    if (!start) throw Error('Pair the fragment ' + name + ' with its vertex entry.');
    used.add(point);
    const formats = shapeOnly.has(name) ? [] : hit.has(name) ? ['rgba32uint', 'rgba32uint']
      : [name === 'readSurface' ? 'rgba32float' : seen.has(name) ? 'bgra8unorm-srgb' : 'bgra8unorm'];
    list.push({ vertex: point, fragment: name, formats, vertexCode: external ? settings.vertex : undefined,
      constants: external || /override\s+nearM\b/.test(code) ? { nearM: settings.nearM } : undefined,
      samples: seen.has(name) ? settings.samples : 1, buffers: Math.max(start.buffers, pixel.buffers) });
  }
  for (const entry of vertex) if (!used.has(entry.name)) {
    list.push({ vertex: entry.name, buffers: entry.buffers });
  }
  if (!list.length) throw Error('Supply a shader with a pipeline entry.');
  return list;
}

export async function buildPipeline({ code, plan, label }) {
  const device = globalThis.device;
  const module = device.createShaderModule({ label, code });
  const descriptor = { label, layout: 'auto' };
  const build = plan.compute
    ? device.createComputePipelineAsync({ ...descriptor, compute: { module, entryPoint: plan.compute } })
    : device.createRenderPipelineAsync({
      ...descriptor,
      vertex: { module: plan.vertexCode ? device.createShaderModule({ code: plan.vertexCode }) : module,
        entryPoint: plan.vertex, constants: plan.constants },
      fragment: plan.fragment ? { module, entryPoint: plan.fragment, targets: plan.formats.map(format => ({ format })) } : undefined,
      multisample: { count: plan.samples ?? 1 },
      depthStencil: { format: 'depth32float', depthWriteEnabled: !['readSurface', 'readPixel'].includes(plan.fragment),
        depthCompare: plan.fragment === 'readSurface' ? 'equal' : plan.fragment === 'readPixel' ? 'always' : 'greater-equal' },
    });
  await Promise.race([build, device.lost.then(info => { throw Error('Device lost. ' + info.message); })]);
}

// source: OURS, a program that is not made after five minutes is not made; how long it takes before that is told and not judged, for it is the time of a loaded machine and of a processor in the place of the chip. What a program may cost is held by laid-out.mjs
export const deadlineMs = 300_000;
export async function timedBuild(page, request) {
  let timer;
  const start = performance.now();
  try {
    const deadline = new Promise(resolve => {
      timer = setTimeout(() => resolve({ kind: 'slow', ms: deadlineMs, message: 'Exceeded ' + deadlineMs + ' ms' }), deadlineMs);
    });
    const result = await Promise.race([deadline, page.evaluate(buildPipeline, request).then(() => ({ kind: 'built' }))]);
    const ms = Math.round(performance.now() - start);
    return result.kind === 'built' && ms > deadlineMs ? { kind: 'slow', ms, message: 'Took ' + ms + ' ms' } : { ...result, ms };
  } catch (cause) {
    return { kind: 'refused', ms: Math.round(performance.now() - start), message: String(cause) };
  } finally {
    clearTimeout(timer);
  }
}
