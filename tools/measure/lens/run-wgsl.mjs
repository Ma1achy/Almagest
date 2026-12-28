// Runs one compute shader on the software adapter and hands back what it wrote: numbers of the chip's own arithmetic, for checks against the page's twins. Nothing is ever sent to a real chip.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { chromium } from '@playwright/test';
import { softBrowser } from '../../cli/browser/soft-browser.mjs';

/** A shader file with its `// #import ./x.wgsl` lines put in, each once. */
export function wgsl(file, seen = new Set()) {
  if (seen.has(file)) return ''; seen.add(file); if (!existsSync(file)) throw Error(`No shader ${file}`);
  return readFileSync(file, 'utf8').replace(/^\/\/ #import (\S+)$/gm, (_, f) => wgsl(join(dirname(file), f), seen));
}
/** Each job: { code, entry, buffers: [{ binding, data: typed array, uniform? }], out: { binding, bytes }, groups: [x, y, z] }. Returns the bytes of each. */
export async function runWgsl(jobs) {
  const browser = await softBrowser(chromium);
  try {
    const page = await browser.newPage(), url = 'http://localhost/wgsl';
    await page.route(url, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); await page.goto(url); const all = [];
    for (const j of jobs) {
      const s = await page.evaluate(async j => {
        const a = await navigator.gpu.requestAdapter(), d = await a.requestDevice(), U = GPUBufferUsage, un = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)); d.pushErrorScope('validation');
        const module = d.createShaderModule({ code: j.code }), said = (await module.getCompilationInfo()).messages.filter(m => m.type === 'error'); if (said.length) return { error: said.map(m => `${m.lineNum}: ${m.message}`).join('\n') };
        const pipe = await d.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: j.entry } }), out = d.createBuffer({ size: j.out.bytes, usage: U.STORAGE | U.COPY_SRC }), back = d.createBuffer({ size: j.out.bytes, usage: U.MAP_READ | U.COPY_DST });
        const entries = j.buffers.map(b => { const v = un(b.data), x = d.createBuffer({ size: Math.max(16, v.length), usage: U.COPY_DST | (b.uniform ? U.UNIFORM : U.STORAGE) }); d.queue.writeBuffer(x, 0, v); return { binding: b.binding, resource: { buffer: x } }; });
        const e = d.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [...entries, { binding: j.out.binding, resource: { buffer: out } }] })); p.dispatchWorkgroups(...j.groups); p.end(); e.copyBufferToBuffer(out, 0, back, 0, j.out.bytes); d.queue.submit([e.finish()]);
        const bad = await d.popErrorScope(); if (bad) return { error: bad.message };
        await back.mapAsync(1); const v = new Uint8Array(back.getMappedRange()); let s = ''; for (let i = 0; i < v.length; i += 8192) s += String.fromCharCode(...v.subarray(i, i + 8192)); return { s: btoa(s) };
      }, { ...j, buffers: j.buffers.map(b => ({ ...b, data: Buffer.from(b.data.buffer, b.data.byteOffset, b.data.byteLength).toString('base64') })) });
      if (s.error) throw Error(s.error); const b = Buffer.from(s.s, 'base64'); all.push(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    }
    return all;
  } finally { await browser.close(); }
}
