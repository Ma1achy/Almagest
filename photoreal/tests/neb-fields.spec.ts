// Real-GPU check of the brick volume's composition and nebular field
// functions (neb-fields.wgsl through its probe host) against the CPU twin
// (physics/nebular/fields.ts). The unit suite runs the same WGSL on the
// interpreter; this one compiles it with the browser's WGSL compiler.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { DIG_AGE_YR, DIG_LOG_U, compSample, compositionTable, nebBandTable, nebWeight } from '../src/photometric/physics/nebular/fields';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, '../src/shaders/photometric/volume');
const CODE = fs.readFileSync(path.join(dir, 'neb-fields.wgsl'), 'utf8') +
  fs.readFileSync(path.join(dir, 'neb-fields-probe.wgsl'), 'utf8').replace(/^\/\/\s*#import.*$/m, '');

test('nebular field functions match their CPU twin on the GPU', async ({ page }) => {
  const comp = compositionTable(), neb = nebBandTable(['hst.acs.f814w', 'hst.acs.f658n', 'hst.acs.f435w']);
  const n = 256, pts = new Float32Array(4 * n);
  for (let i = 0; i < n; i++) {
    const r = (k: number) => ((Math.sin(12.9898 * (i + 1) * (k + 1)) * 43758.5453) % 1 + 1) % 1;
    pts.set([7 + 2.4 * r(0), r(1), 10 ** (5.7 + 1.6 * r(2)), -4 + 3 * r(3)], 4 * i);
  }
  const frame = [-3, 3e6, DIG_LOG_U, DIG_AGE_YR, 1e15, 0, 0, 0];
  await page.goto('/');
  const out: number[] = await page.evaluate(async ({ code, comp, neb, frame, pts, n }) => {
    const device = await (await navigator.gpu.requestAdapter())!.requestDevice();
    const module = device.createShaderModule({ code });
    const errors = (await module.getCompilationInfo()).messages.filter(m => m.type === 'error');
    if (errors.length) throw new Error(errors.map(m => `${m.lineNum}: ${m.message}`).join('\n'));
    const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'main' } });
    const buf = (data: number[], usage: number) => {
      const b = device.createBuffer({ size: 4 * data.length, usage: usage | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(b, 0, new Float32Array(data));
      return b;
    };
    const outb = device.createBuffer({ size: 48 * n, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const read = device.createBuffer({ size: 48 * n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: buf(comp, GPUBufferUsage.STORAGE) } },
      { binding: 1, resource: { buffer: buf(neb, GPUBufferUsage.STORAGE) } },
      { binding: 2, resource: { buffer: buf(frame, GPUBufferUsage.UNIFORM) } },
      { binding: 3, resource: { buffer: buf(pts, GPUBufferUsage.STORAGE) } },
      { binding: 4, resource: { buffer: outb } },
    ] });
    const enc = device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(pipeline); pass.setBindGroup(0, bind); pass.dispatchWorkgroups(Math.ceil(n / 64)); pass.end();
    enc.copyBufferToBuffer(outb, 0, read, 0, 48 * n);
    device.queue.submit([enc.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    return Array.from(new Float32Array(read.getMappedRange()));
  }, { code: CODE, comp: Array.from(comp), neb: Array.from(neb), frame, pts: Array.from(pts), n });
  let worst = 0;
  for (let i = 0; i < n; i++) {
    const [oh, f, age, u] = [pts[4 * i]!, pts[4 * i + 1]!, pts[4 * i + 2]!, pts[4 * i + 3]!];
    const c = compSample(comp, oh, f), w = nebWeight(neb, oh, age, u);
    for (let k = 0; k < 4; k++) {
      worst = Math.max(worst, Math.abs(out[12 * i + k]! - c[k]!) / Math.max(Math.abs(c[k]!), 1e-3));
      worst = Math.max(worst, Math.abs(out[12 * i + 4 + k]! / w[k]! - 1));
    }
  }
  console.log('neb-fields GPU vs twin worst relative error', worst.toExponential(2));
  expect(worst).toBeLessThan(1e-4);
});
