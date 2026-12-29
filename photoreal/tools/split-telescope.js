// The split telescope blur (telescope-split.wgsl) is made only for a blur that is wide on a large picture, which the check's small one never needs:
// put together here as gpu/telescope.ts does it, for both forms of the light planes, and every entry point made into a pipeline.
import { resolveWgslModule } from '/src/photometric/gpu/wgsl-modules.ts';
const files = import.meta.glob('/src/shaders/photometric/**/*.wgsl', { query: '?raw', import: 'default', eager: true });
export async function splitTelescope() {
  const dev = await (await navigator.gpu.requestAdapter()).requestDevice(), errors = [], text = Object.fromEntries(Object.entries(files).map(([p, s]) => [p.replace('/src/shaders/photometric/', ''), s])); let made = 0;
  for (const packed of [false, true]) {
    const code = resolveWgslModule('telescope-split.wgsl', packed ? { ...text, 'light-planes.wgsl': text['light-planes-packed.wgsl'] } : text), module = dev.createShaderModule({ code });
    for (const m of (await module.getCompilationInfo()).messages) if (m.type === 'error') errors.push(`${m.lineNum}: ${m.message}`);
    for (const [, entryPoint] of code.matchAll(/@compute[^{]*?fn (\w+)/g)) { await dev.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint } }).then(() => made++, e => errors.push(`${entryPoint}: ${e.message}`)); }
  }
  dev.destroy(); return { errors, made, names: [...text['telescope-split.wgsl'].matchAll(/^\s*fn (\w+)/gm)].map(x => x[1]) };
}
