import { PRESETS } from '../src/makers/cosmos/galaxy/presets/galaxies';
import { findScenario } from '../src/makers/cosmos/galaxy/presets';
import { buildGalaxyStructureContext } from '../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { buildGasMaps } from '../src/makers/cosmos/galaxy/generator/gas/maps';
import { createGasMapBuilder } from '../src/engine/render/volume/gas/dust.gpu';

// Relative L1 error separately for every channel. H-alpha alone would
// otherwise dominate the auxiliary plane by ~40 orders of magnitude.
async function compare(device: GPUDevice, texture: GPUTexture, plane: Float32Array) {
  const n = texture.width, bytesPerRow = n * 16;
  const out = device.createBuffer({ size: n * bytesPerRow, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const encoder = device.createCommandEncoder();
  encoder.copyTextureToBuffer({ texture }, { buffer: out, bytesPerRow }, [n, n]);
  device.queue.submit([encoder.finish()]);
  await out.mapAsync(GPUMapMode.READ);
  const gpu = new Float32Array(out.getMappedRange());
  let worst = 0;
  for (let c = 0; c < 4; c++) {
    let diff = 0, scale = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = plane[(i*n+j)*4+c]!;
      diff += Math.abs(v - gpu[(j*n+i)*4+c]!);
      scale += Math.abs(v);
    }
    worst = Math.max(worst, diff / (scale || 1));
  }
  out.destroy();
  return worst;
}

export async function measure() {
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('No WebGPU adapter');
  const device = await adapter.requestDevice();
  const initial = buildGalaxyStructureContext(PRESETS.spiral);
  const start = performance.now();
  const ready = await createGasMapBuilder(device);
  if (!ready.ok) return ready.error;
  const build = ready.value;
  const compileMs = performance.now() - start;
  const preview = build(initial.gas!, initial, 64);
  await device.queue.onSubmittedWorkDone();
  const previewMs = performance.now() - start;
  const settled = build(initial.gas!, initial);
  await device.queue.onSubmittedWorkDone();
  const settledMs = performance.now() - start;
  settled.destroy();
  const reference = buildGasMaps(initial.gas!, initial, 64, 64);
  const previewError = Math.max(await compare(device, preview.map, reference.map), await compare(device, preview.aux, reference.aux));
  preview.destroy();
  const rows = [];
  for (const [name, params] of [
    ['spiral', PRESETS.spiral], ['MW', findScenario('milky_way')!.params],
    ['blend', { ...PRESETS.barred, arms: 2.4 }],
  ] as const) {
    const ctx = buildGalaxyStructureContext(params), gas = ctx.gas!;
    for (const n of [64, 512]) {
      device.pushErrorScope('validation');
      const t = performance.now();
      const gpu = build(gas, ctx, n);
      const submitMs = performance.now() - t;
      await device.queue.onSubmittedWorkDone();
      const readyMs = performance.now() - t;
      const error = await device.popErrorScope();
      if (error) throw new Error(error.message);
      const t0 = performance.now();
      const cpu = buildGasMaps(gas, ctx, n, n);
      const cpuMs = performance.now() - t0;
      rows.push({ name, n, submitMs, readyMs, cpuMs,
        mapError: await compare(device, gpu.map, cpu.map), auxError: await compare(device, gpu.aux, cpu.aux) });
      gpu.destroy();
    }
  }
  device.destroy();
  return { previewMs, compileMs, settledMs, previewError, rows };
}
