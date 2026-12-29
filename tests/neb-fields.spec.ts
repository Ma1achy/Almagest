// Real-GPU check of the brick volume's composition and nebular field
// functions (neb-fields.wgsl through its probe host) against the CPU twin
// (makers/galaxy/physics/nebular/fields.ts). The unit suite runs the same WGSL on the
// interpreter; this one compiles it with the browser's WGSL compiler.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, '../src');
const CODE = fs.readFileSync(path.join(dir, 'kinds/nebula/shaders/neb-fields.wgsl'), 'utf8') +
  fs.readFileSync(path.join(dir, 'kinds/nebula/shaders/neb-fields-probe.wgsl'), 'utf8').replace(/^\/\/\s*#import.*$/m, '');

test('nebular field functions match their CPU twin on the GPU', async ({ page }) => {
  const twin = JSON.parse(execFileSync('npx', ['vite-node', 'tools/nebular/neb-fields-twin.ts'],
    { cwd: path.resolve(here, '..'), encoding: 'utf8', maxBuffer: 1 << 26 }));
  await page.goto('/');
  const out: number[] = await page.evaluate(async ({ code, comp, neb, frame, hii, pts, n }) => {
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
    const outb = device.createBuffer({ size: 64 * n, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const read = device.createBuffer({ size: 64 * n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: buf(comp, GPUBufferUsage.STORAGE) } },
      { binding: 1, resource: { buffer: buf(neb, GPUBufferUsage.STORAGE) } },
      { binding: 2, resource: { buffer: buf(frame, GPUBufferUsage.UNIFORM) } },
      { binding: 3, resource: { buffer: buf(pts, GPUBufferUsage.STORAGE) } },
      { binding: 4, resource: { buffer: outb } },
      { binding: 5, resource: { buffer: buf(hii, GPUBufferUsage.UNIFORM) } },
    ] });
    const enc = device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(pipeline); pass.setBindGroup(0, bind); pass.dispatchWorkgroups(Math.ceil(n / 64)); pass.end();
    enc.copyBufferToBuffer(outb, 0, read, 0, 64 * n);
    device.queue.submit([enc.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    return Array.from(new Float32Array(read.getMappedRange()));
  }, { code: CODE, ...twin });
  let worst = 0;
  for (let i = 0; i < twin.n; i++) {
    const w = twin.want.slice(10 * i, 10 * i + 10) as number[];
    for (let k = 0; k < 4; k++) {
      worst = Math.max(worst, Math.abs(out[16 * i + k]! - w[k]!) / Math.max(Math.abs(w[k]!), 1e-3));
      worst = Math.max(worst, Math.abs(out[16 * i + 4 + k]! / w[4 + k]! - 1));
    }
    worst = Math.max(worst, Math.abs(out[16 * i + 12]! / w[8]! - 1), Math.abs(out[16 * i + 13]! - w[9]!));
  }
  console.log('neb-fields GPU vs twin worst relative error', worst.toExponential(2));
  expect(worst).toBeLessThan(1e-4);
});
