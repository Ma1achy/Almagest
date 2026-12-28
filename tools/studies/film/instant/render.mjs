// Render linear scenes through the live FilmPass for instant-film sheets.
// node tools/studies/film/instant/render.mjs job.json out/
// job: {scenes:[{name,f32,width,height,cdPerUnit?}], runs:[{name,scene,frame:{...FilmFrame}}]}
// Each scene .f32 holds linear sRGB-referred reflectance (rgb, row major).
// The page converts it to layer radiance for each stock through a smooth
// three-basis spectral upsampling lit by the stock's reference Planck source.
// GALAXY_GPU_LOCK (mkdir protocol) is honoured when set.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { acquireLock } from '../../../measure/perf/lib.mjs';
import { freePort } from '../../../cli/browser/free-port.mjs';
import { openBrowser } from '../../../cli/browser/soft-browser.mjs';

const [jobPath, out] = process.argv.slice(2);
if (!jobPath || !out) throw Error('usage: render.mjs job.json outdir');
mkdirSync(out, {recursive: true});
const job = JSON.parse(readFileSync(jobPath, 'utf8'));
const scenes = job.scenes.map(s => ({...s,
  data: Buffer.from(readFileSync(resolve(s.f32))).toString('base64')}));
const lock = process.env.GALAXY_GPU_LOCK ? await acquireLock(resolve(process.env.GALAXY_GPU_LOCK)) : null;
const server = await createServer({configFile: false, envFile: false, logLevel: 'error',
  server: {host: '127.0.0.1', port: await freePort(), strictPort: true}});
await server.listen();
const browser = await openBrowser(chromium);
try {
  const page = await browser.newPage();
  page.on('console', msg => console.log(msg.text().slice(0, 400)));
  await page.route('**/blank.html', route => route.fulfill({contentType: 'text/html', body: '<!doctype html>'}));
  await page.goto(server.resolvedUrls.local[0] + 'blank.html');
  await page.exposeFunction('save', (name, url) =>
    writeFileSync(join(out, name + '.png'), Buffer.from(url.split(',')[1], 'base64')));
  await page.evaluate(async ({scenes, runs}) => {
    const {FilmPass} = await import('/src/engine/render/film/pass.gpu.ts');
    const {filmDevice, layerBasis} = await import('/src/makers/cosmos/galaxy/spectrum/film-device.ts');
    const device = await (await navigator.gpu.requestAdapter()).requestDevice();
    const errors = [];
    device.onuncapturederror = e => { errors.push(e.error.message); console.error(e.error.message); };
    const nm = Array.from({length: 331}, (_, i) => 370 + i);
    const s = (x, c, w) => 1/(1+Math.exp(-(x-c)/w));
    // Smooth non-negative basis that sums to a flat reflector.
    const red = nm.map(x => s(x, 585, 14)), blue = nm.map(x => 1-s(x, 492, 12));
    const basis = [red, nm.map((_, i) => 1-red[i]-blue[i]), blue];
    const cache = new Map();
    for (const run of runs) {
      const scene = scenes.find(x => x.name === run.scene);
      const {width: w, height: h} = scene;
      const key = w+'x'+h;
      if (!cache.has(key)) {
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('webgpu');
        ctx.configure({device, format: 'rgba8unorm'});
        const pass = new FilmPass(device, w, h, 'rgba8unorm');
        const tex = device.createTexture({size: [w, h], format: 'rgba32float',
          usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC});
        cache.set(key, {canvas, ctx, pass, tex});
      }
      const {canvas, ctx, pass, tex} = cache.get(key);
      const id = run.frame.id;
      const {stock, lens} = filmDevice(id);
      const a = 14387769/stock.params.kelvin;
      const planck = nm.map(x => (555/x)**3*Math.expm1(a/555)/Math.expm1(a/x));
      const M = [0, 1, 2].map(c => {
        const wts = layerBasis(stock, c, nm.map(x => x/1000), 0).weights;
        return basis.map(b => wts.reduce((sum, v, i) => sum + v*b[i]*planck[i], 0));
      });
      const raw = Uint8Array.from(atob(scene.data), ch => ch.charCodeAt(0));
      const rgb = new Float32Array(raw.buffer);
      const data = new Float32Array(w*h*4);
      for (let i = 0; i < w*h; i++) for (let c = 0; c < 3; c++)
        data[4*i+c] = M[c][0]*rgb[3*i] + M[c][1]*rgb[3*i+1] + M[c][2]*rgb[3*i+2];
      device.queue.writeTexture({texture: tex}, data, {bytesPerRow: w*16}, [w, h]);
      const frame = {cdPerUnit: scene.cdPerUnit ?? 3000, skyCd: 0, seconds: 1/125, fNumber: Math.min(lens.fRange[1], Math.max(8, lens.fRange[0])),
        automatic: true, program: 'Auto', tracking: false, crop: 1, frame: 714, ...run.frame};
      // Two encodes settle the temporal meter blend, as in the app.
      for (let k = 0; k < 3; k++) {
        const enc = device.createCommandEncoder();
        pass.encode(enc, tex, ctx.getCurrentTexture().createView(), frame);
        device.queue.submit([enc.finish()]);
        await device.queue.onSubmittedWorkDone();
        await new Promise(r => setTimeout(r, 900));
      }
      await window.save(run.name, canvas.toDataURL());
      if (errors.length) throw Error(errors[0]);
    }
  }, {scenes, runs: job.runs});
} finally {
  await browser.close();
  await server.close();
  lock?.release();
}
