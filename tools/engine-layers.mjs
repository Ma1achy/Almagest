import { runtimeGraph } from './rules-triage.mjs';

const order = ['run', 'simulate', 'sound', 'render'];
const group = path => path.startsWith('src/engine/') ? path.split('/')[2] : undefined;
const device = path => path.endsWith('.gpu.ts');

export const ENGINE_SAYS = {
  'engine-layer': `Import only from the same group or earlier in ${order.join(', ')}. Keep .gpu imports out of simulate. Pass the value in or move the shared part down.`,
};

export function enginePlaces(files) {
  const sources = new Map();
  for (const [path, text] of files) if (group(path) || device(path)) sources.set(path, text);
  const { lines } = runtimeGraph(sources, true);
  const faults = [];
  for (const [file, imports] of lines) {
    const from = group(file);
    const rank = order.indexOf(from);
    if (rank < 0) continue;
    for (const [target, line] of imports) {
      const upward = order.indexOf(group(target)) > rank;
      const simulationDevice = from === 'simulate' && device(target);
      if (!upward && !simulationDevice) continue;
      const what = `imports ${target}`;
      faults.push({ rule: 'engine-layer', file, line, what, key: `${file}: ${what}` });
    }
  }
  return faults;
}
