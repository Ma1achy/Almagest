import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { chipBrowser, softBrowser } from '../../cli/browser/soft-browser.mjs';
import { buildId, guardPage } from '../../cli/gpu-safe/guard.mjs';
import { permitted } from '../../cli/session/guard.mjs';
import { bareGuard } from '../../cli/session/page-guard.mjs';
import { acquireLock } from '../../measure/perf/lib.mjs';

const root = resolve(import.meta.dirname, '../../..'), chip = process.argv.includes('--chip'), PLACES = 4096, GROUPS = PLACES / 64;
// source: Dekker 1971, each low part leaves 2^-24 of itself; at a thousand million metres it is up to 32 m
const MOST_OFF_M = 4 * 32 * 2 ** -24;
const radii = [6371000, 1737400, 1e9], draw = k => { const x = Math.sin(12.9898 * k + 4.1) * 43758.5453; return 2 * (x - Math.floor(x)) - 1; };
const rows = new Float32Array(16 * PLACES), truth = new Float64Array(3 * PLACES);
for (let n = 0; n < PLACES; n++) for (let c = 0; c < 3; c++) {
  rows[16 * n + 7] = 1;
  const from = radii[n % 3] * draw(6 * n + c), to = from + 10 ** (3 * draw(6 * n + c + 3)) * Math.sign(draw(6 * n + c + 5));
  const high = [Math.fround(to), Math.fround(from)], low = [Math.fround(to - high[0]), Math.fround(from - high[1])];
  rows[16 * n + c] = high[0]; rows[16 * n + 4 + c] = low[0]; rows[16 * n + 8 + c] = high[1]; rows[16 * n + 12 + c] = low[1];
  truth[3 * n + c] = (high[0] - high[1]) + (low[0] - low[1]);
}
const code = `${readFileSync(join(root, 'src/engine/render/gpu/apart.wgsl'), 'utf8')}
@group(0) @binding(0) var<storage, read> rows: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let o = 4u * id.x; let to = rows[o]; let toLow = rows[o + 1u]; let at = rows[o + 2u]; let atLow = rows[o + 3u];
  // the sums that a vertex shader goes on with, for a compiler takes them all together
  out[2u * id.x] = vec4f((apart(to.xyz, toLow.xyz, at.xyz, atLow.xyz, at.w) + to.w * vec3f(0.6, 0.0, 0.8)) * toLow.w, 0.0);
  out[2u * id.x + 1u] = vec4f(((to.xyz - at.xyz) + (toLow.xyz - atLow.xyz) + to.w * vec3f(0.6, 0.0, 0.8)) * toLow.w, 0.0);
}`;

const lock = chip && await acquireLock(permitted());
let browser, bad = true;
try {
  browser = await (chip ? chipBrowser : softBrowser)(chromium);
  const page = await browser.newPage(), url = 'http://localhost/apart';
  await page.route(url, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><canvas></canvas>' }));
  const guard = chip ? await guardPage(page, bareGuard('almagest apart', buildId(join(root, 'src')))) : undefined;
  await page.goto(url);
  const found = await page.evaluate(async ({ code, rows, groups }) => {
    const device = await (await navigator.gpu.requestAdapter()).requestDevice(), given = Float32Array.from(rows), { STORAGE, COPY_DST, COPY_SRC, MAP_READ } = GPUBufferUsage;
    const from = device.createBuffer({ size: given.byteLength, usage: STORAGE | COPY_DST }), to = device.createBuffer({ size: given.byteLength / 2, usage: STORAGE | COPY_SRC }), read = device.createBuffer({ size: to.size, usage: MAP_READ | COPY_DST });
    device.queue.writeBuffer(from, 0, given);
    const pipeline = await device.createComputePipelineAsync({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'main' } });
    const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [from, to].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
    pass.dispatchWorkgroups(groups);
    pass.end();
    encoder.copyBufferToBuffer(to, 0, read, 0, to.size);
    device.queue.submit([encoder.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    return [...new Float32Array(read.getMappedRange())];
  }, { code, rows: [...rows], groups: GROUPS });
  await guard?.finish();
  const off = [0, 0];
  for (let n = 0; n < PLACES; n++) for (let way = 0; way < 2; way++) for (let c = 0; c < 3; c++) {
    const want = truth[3 * n + c];
    off[way] = Math.max(off[way], Math.abs(found[8 * n + 4 * way + c] - want) - 2 ** -23 * Math.abs(want));
  }
  bad = !(off[0] <= MOST_OFF_M);
  console.log(`${chip ? 'chip' : 'soft'}: ${PLACES} split places, apart() at most ${Math.max(0, off[0]).toExponential(2)} m off, the same sum written out ${Math.max(0, off[1]).toExponential(2)} m off. ${bad ? 'Refused.' : 'Right.'}`);
} finally { await browser?.close(); if (lock) lock.release(); }
process.exit(bad ? 1 : 0);
