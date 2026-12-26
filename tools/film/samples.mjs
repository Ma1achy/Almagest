// The scene of the film page (scene.py) on every film, by the engine's own film model on the processor: small and large pictures for src/ui/samples.ts, about two seconds a film.
// node tools/film/samples.mjs <scene.f32> <width> <height> <out> [films, by commas]
import { createRequire } from 'node:module'; import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'; import { join, resolve } from 'node:path'; import { pathToFileURL } from 'node:url'; import { tmpdir } from 'node:os';
const root = resolve(import.meta.dirname, '../..'), [scene, w, h, out, only] = process.argv.slice(2), W = +w, H = +h, need = createRequire(join(root, 'package.json')); for (const s of ['small', 'large']) mkdirSync(join(out, s), { recursive: true });
const { chromium } = need('@playwright/test'), { createServer } = await import(pathToFileURL(join(root, 'node_modules/vite/dist/node/index.js')).href), { softBrowser } = await import(pathToFileURL(join(root, 'tools/soft-browser.mjs')).href), { freePort } = await import(pathToFileURL(join(root, 'tools/free-port.mjs')).href);
const server = await createServer({ configFile: false, envFile: false, root, cacheDir: join(tmpdir(), 'film-samples'), server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, watch: null } }); await server.listen();
const browser = await softBrowser(chromium); let code = 0;
try {
  const page = await browser.newPage(); page.on('console', m => console.log(m.text().slice(0, 300))); page.setDefaultTimeout(0);
  await page.route('**/scene.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); await page.route('**/scene.f32', r => r.fulfill({ contentType: 'application/octet-stream', body: readFileSync(scene) }));
  await page.exposeFunction('save', (size, name, url) => writeFileSync(join(out, size, name + '.webp'), Buffer.from(url.split(',')[1], 'base64')));
  await page.goto(server.resolvedUrls.local[0] + 'scene.html');
  await page.evaluate(async ({ W, H, only }) => {
    const { FilmPass } = await import('/src/photometric/film/pass.ts'), { filmDevice, layerBasis, presetDocuments } = await import('/src/photometric/film/device.ts'), { loadTable } = await import('/src/photometric/film/halation.ts'), { rigOf } = await import('/src/photometric/film/rig.ts'), { nameOf } = await import('/src/ui/samples.ts');
    const device = await (await navigator.gpu.requestAdapter()).requestDevice(); device.onuncapturederror = e => console.log('GPU ' + e.error.message);
    const light = new Float32Array(await (await fetch('/scene.f32')).arrayBuffer()), N = light.length / W / H, grid = Array.from({ length: N }, (_, i) => (380 + 20 * i) / 1000);
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; const g = canvas.getContext('2d'), row = Math.ceil(W * 4 / 256) * 256, shown = device.createTexture({ size: [W, H], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC }), back = device.createBuffer({ size: row * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const pass = new FilmPass(device, W, H, 'rgba8unorm'), tex = device.createTexture({ size: [W, H], format: 'rgba32float', usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC }), data = new Float32Array(W * H * 4);
    // One picture for a film, whichever camera it is in.
    const small = document.createElement('canvas'); small.width = 144; small.height = 96; const sg = small.getContext('2d'); sg.imageSmoothingQuality = 'high';
    const stocks = new Map(); for (const d of presetDocuments) if (!stocks.has(rigOf(d.id).stock)) stocks.set(rigOf(d.id).stock, d.id);
    const ids = [...stocks].filter(([s]) => !only || only.split(',').includes(s)).map(x => x[1]);
    for (const id of ids) try {
      const t = performance.now(), { stock, lens, reflection } = filmDevice(id), w = [0, 1, 2].map(c => layerBasis(stock, c, grid, 0).weights); if (!reflection) await loadTable(stock.id).catch(() => {});
      for (let p = 0; p < W * H; p++) for (let c = 0; c < 3; c++) { let s = 0; for (let i = 0; i < N; i++) s += w[c][i] * light[p * N + i]; data[4 * p + c] = s; }
      device.queue.writeTexture({ texture: tex }, data, { bytesPerRow: W * 16 }, [W, H]);
      // The meter settles over a few frames of the same light.
      for (let k = 0; k < 2; k++) { const enc = device.createCommandEncoder(); pass.encode(enc, tex, shown.createView(), { id, cdPerUnit: 1500, skyCd: 0, seconds: 1 / 125, fNumber: lens.fRange[0], automatic: true, program: 'Auto', metering: 'centre', tracking: false, still: true, crop: 1, frame: 714 }); if (k) enc.copyTextureToBuffer({ texture: shown }, { buffer: back, bytesPerRow: row }, [W, H]); device.queue.submit([enc.finish()]); await device.queue.onSubmittedWorkDone(); if (k) { await back.mapAsync(GPUMapMode.READ); const from = new Uint8Array(back.getMappedRange()), px = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) px.set(from.subarray(y * row, y * row + W * 4), y * W * 4); for (let i = 3; i < px.length; i += 4) px[i] = 255; back.unmap(); g.putImageData(new ImageData(px, W, H), 0, 0); sg.drawImage(canvas, 0, 0, 144, 96); const name = nameOf('film ' + rigOf(id).stock); await window.save('large', name, canvas.toDataURL('image/webp', .88)); await window.save('small', name, small.toDataURL('image/webp', .86)); } await new Promise(r => setTimeout(r, 50)); }
      console.log(id, Math.round(performance.now() - t) + ' ms');
    } catch (e) { console.log(id + ' FAILED ' + e.message); }
  }, { W, H, only });
} catch (e) { console.error(e); code = 1; } finally { await browser.close(); await server.close(); process.exit(code); }
