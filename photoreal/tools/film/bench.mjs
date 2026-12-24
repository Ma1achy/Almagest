// Stock comparison bench. Feeds calibrated layer exposures of a spectral
// ColorChecker, a neutral wedge, a flat grain field and halation targets
// through the same FilmPass as the renderer and writes per-stock patch
// statistics. Usage:
//   node tools/film/bench.mjs <outDir> [--stocks a,b,c] [--sheets] [--no-grain]
// Chart reflectances (e.g. the BabelColor ColorChecker average, Pascale
// 2012) are not redistributable here: pass --chart <json> with {nm, names,
// patches}; default $LAB/refs/film/chart/babel.json. Illuminants are Planck spectra in the
// renderer's Fν convention, normalised at 555 nm (layerBasis reference).
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { freePort } from '../free-port.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2];
if (!out) throw Error('Pass an output directory');
mkdirSync(out, {recursive: true});
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i+1] : undefined; };
const only = arg('--stocks')?.split(',');
const sheets = process.argv.includes('--sheets');
const grain = !process.argv.includes('--no-grain');
const halation = process.argv.includes('--halation');
const chartsOn = !process.argv.includes('--no-charts');
const night = process.argv.includes('--night');
// --defects: full-frame chart per stock with handling defects and ageing (sheets).
const defectsOn = process.argv.includes('--defects');
const timing = process.argv.includes('--timing');
const sourcesOn = process.argv.includes('--sources');
const sceneOnly = arg('--scenes')?.split(',');
const scales = arg('--scales')?.split(',').map(Number) ?? [.25,.5,1];
const stops = arg('--stops')?.split(',').map(Number) ?? [-6,-3,0,3,6];
const nightPx = Number(arg('--night-px') ?? 768);
const chart = JSON.parse(readFileSync(arg('--chart') ?? `${process.env.LAB}/refs/film/chart/babel.json`, 'utf8'));
// --spd <dir>: measured source spectra (CSV nm,value on 360-900 nm), kept
// outside the repo (CIE 15:2018, LICA-UCM, NIST CQS; see NOTES).
const SPD_FILES = {screen: 'cie_LED_B5', tungsten: 'cie_A', neon_pink: 'lica_neon_pink_tube', sodium_hps: 'lica_HPS_2005K', sodium_lps: 'lica_LPS_1701K', led_3000: 'lica_LED_street_3045K_Madrid',
  led_4000: 'lica_LED_street_3969K', led_5000: 'lica_LED_5945K_white', mercury: 'philips_H38HT-100_mercury_clear',
  metal_halide: 'lica_MH_4044K', fluorescent: 'cie_FL11', neon_red: 'lica_neon_red_penray', neon_blue: 'lica_neon_blue_tube',
  led_red: 'lica_LED_traffic_red_634', led_green: 'lica_LED_traffic_green_501', led_amber: 'lica_LED_amber_596',
  led_tail: 'led_red_AlInGaP_627dom_synth', halogen: 'lica_halogen_2911K', moon: 'moon_full_synth_HSRSx62231'};
const spdDir = arg('--spd');
const measured = spdDir ? Object.fromEntries(Object.entries(SPD_FILES).map(([k, f]) => [k,
  readFileSync(join(spdDir, f+'.csv'), 'utf8').trim().split('\n').slice(1).map(r => Number(r.split(',')[1] || NaN))])) : null;

// --root <photoreal dir> renders another checkout (e.g. a baseline worktree).
const server = await createServer({configFile: false, envFile: false, root: arg('--root') ?? join(here, '..', '..'),
  server: {host: '127.0.0.1', port: await freePort(), strictPort: true}});
await server.listen();
const browser = await chromium.launch({channel: 'chrome',
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist']});
try {
  const page = await browser.newPage();
  page.on('console', msg => console.log(msg.text().slice(0, 300)));
  await page.route('**/bench.html', route => route.fulfill({contentType: 'text/html', body: '<!doctype html>'}));
  await page.goto(server.resolvedUrls.local[0] + 'bench.html');
  await page.exposeFunction('save', (name, url) =>
    writeFileSync(join(out, name + '.png'), Buffer.from(url.split(',')[1], 'base64')));
  await page.exposeFunction('emit', (id, json) => writeFileSync(join(out, id + '.json'), json));
  const done = await page.evaluate(async ({chart, only, timing, sheets, grain, halation, chartsOn, night, nightPx, sourcesOn, measured, sceneOnly, scales, stops, defectsOn}) => {
    const {FilmPass} = await import('/src/photometric/film/pass.ts');
    const {filmDevice, layerBasis, stockOptions, sample} = await import('/src/photometric/film/device.ts');
    const device = await (await navigator.gpu.requestAdapter()).requestDevice();
    const errors = [];
    device.onuncapturederror = e => { errors.push(e.error.message); console.error(e.error.message); };
    const bench = (w, h) => {
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('webgpu');
      ctx.configure({device, format: 'rgba8unorm'});
      const pass = new FilmPass(device, w, h, 'rgba8unorm');
      const scene = device.createTexture({size: [w, h], format: 'rgba32float',
        usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC});
      const data = new Float32Array(w*h*4);
      const read = device.createBuffer({size: pass.density.size,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST});
      async function run(patch, tap, name) {
        device.queue.writeTexture({texture: scene}, data, {bytesPerRow: w*16}, [w, h]);
        const enc = device.createCommandEncoder();
        pass.encode(enc, scene, ctx.getCurrentTexture().createView(), {
          id: 'portra', cdPerUnit: 100, skyCd: 0, seconds: .01, fNumber: 4, automatic: false,
          tracking: true, crop: 1, frame: 714, ...patch});
        if (tap === 'density') enc.copyBufferToBuffer(pass.density, 0, read, 0, pass.density.size);
        device.queue.submit([enc.finish()]);
        if (name) await window.save(name, canvas.toDataURL());
        if (tap === 'scan') {
          const copy = document.createElement('canvas');
          copy.width = w; copy.height = h;
          const c2 = copy.getContext('2d');
          c2.drawImage(canvas, 0, 0);
          return c2.getImageData(0, 0, w, h).data;
        }
        if (tap === 'density') {
          await read.mapAsync(GPUMapMode.READ);
          const r = new Float32Array(read.getMappedRange().slice(0));
          read.unmap();
          // Rows are padded to the pass stride.
          const out = new Float32Array(w*h*4);
          for (let y = 0; y < h; y++) out.set(r.subarray(y*pass.stride*4, y*pass.stride*4 + w*4), y*w*4);
          return out;
        }
      }
      return {run, data, w, h};
    };
    if (timing) {
      // Device and JS modules loaded, no FilmPass, pipelines or stencils yet.
      const start=performance.now();
      await FilmPass.warmup(device,'rgba8unorm');
      const setup=performance.now();
      const first=bench(1024,768);
      const allocated=performance.now();
      const frames=[];
      for (const id of ['cinestill','cinestill','cinestill','portra','cinestill']) {
        const t=performance.now();
        await first.run({id},'timing');
        const submitted=performance.now();
        await device.queue.onSubmittedWorkDone();
        frames.push({id,cpu:submitted-t,ms:performance.now()-t});
      }
      if(errors.length) throw Error(errors[0]);
      await window.emit('timing',JSON.stringify({prepare:setup-start,allocate:allocated-setup,
        first:allocated-start+frames[0].ms,frames}));
      return 1;
    }
    const grid = chart.nm.map(n => n/1000);
    const planck = (kelvin) => {
      const a = 14387769/kelvin;
      return chart.nm.map(nm => (555/nm)**3*Math.expm1(a/555)/Math.expm1(a/nm));
    };
    const illum = {day: planck(5500), tungsten: planck(3200)};
    const ids = only ?? ['portra', 'ektar', 'trix', 'cinestill', ...Object.values(stockOptions)];
    const swatch = bench(384, 256);
    const patchMeans = (img, w, tile, inset, n, channels = 4) => Array.from({length: n}, (_, i) => {
      const mean = [0, 0, 0];
      const x0 = tile*(i%6), y0 = tile*Math.floor(i/6);
      let k = 0;
      for (let y = y0+inset; y < y0+tile-inset; y++) for (let x = x0+inset; x < x0+tile-inset; x++) {
        for (let c = 0; c < 3; c++) mean[c] += img[channels*(y*w+x)+c];
        k++;
      }
      return mean.map(v => v/k);
    });
    if (defectsOn) {
      const full = bench(720, 480);
      for (const id of ids) {
        const {stock, lens} = filmDevice(id);
        const response = [0, 1, 2].map(c => layerBasis(stock, c, grid, 0).weights);
        const fNumber = Math.max(4, lens.fRange[0]);
        const gain = 4*fNumber**2/(Math.PI*lens.transmission);
        const h = chart.patches.map(rho => response.map(row => row.reduce((s, w, i) => s+w*rho[i]*illum.day[i], 0)*.65*12.5/stock.params.iso/.18));
        for (let y = 0; y < 480; y++) for (let x = 0; x < 720; x++) {
          const i = (y/120|0)*6+(x/120|0);
          for (let c = 0; c < 3; c++) full.data[4*(y*720+x)+c] = gain*h[i][c];
        }
        const variants = {clean: {}, defects: {dust: .7, hair: .6, scratches: .5, pressureMarks: .6},
          leak: {lightPiping: .6, backingFog: .5, frameNumber: 1}, aged15: {ageYears: 15}, aged15hot: {ageYears: 15, storageC: 32},
          // Common practice: rate expired film about a stop slower per decade.
          aged15comp: {ageYears: 15, seconds: .01*2**1.5}, aged15hotcomp: {ageYears: 15, storageC: 32, seconds: .01*2**3}};
        for (const [tag, v] of Object.entries(variants)) await full.run({id, fNumber, crop: 1, ...v}, 'scan', id+'-'+tag);
      }
      return {defects: true};
    }
    for (const id of ids) {
      const {stock, lens, body, reflection, mono} = filmDevice(id);
      const short = Math.min(...body.formatMm);
      const response = [0, 1, 2].map(c => layerBasis(stock, c, grid, 0).weights);
      const integrate = (rho, spd) => response.map(row => row.reduce((s, w, i) => s+w*rho[i]*spd[i], 0));
      const fNumber = Math.max(4, lens.fRange[0]);
      const gain = 4*fNumber**2/(Math.PI*lens.transmission);
      const crop = short*1000/256/47;
      const render = async (targets, spd, ev, name) => {
        const h = targets.map(rho => integrate(rho, spd).map(x => x*.65*12.5/stock.params.iso/.18*2**ev));
        for (let y = 0; y < 256; y++) for (let x = 0; x < 384; x++) {
          const i = (y >> 6)*6+(x >> 6);
          for (let c = 0; c < 3; c++) swatch.data[4*(y*384+x)+c] = gain*h[i][c];
        }
        const patch = {id, fNumber, crop};
        const scan = await swatch.run(patch, 'scan', sheets ? name : undefined);
        const dens = await swatch.run(patch, 'density');
        return {srgb: patchMeans(scan, 384, 64, 14, 24), density: patchMeans(dens, 384, 64, 14, 24),
          logH: h.map(v => v.map(x => Math.log10(Math.max(x, 1e-30))))};
      };
      const result = {id, label: stock.label ?? id, iso: stock.params.iso, kelvin: stock.params.kelvin,
        impl: stock.impl, mono, reflection, charts: {}, ramp: null, grain: null};
      if (chartsOn) for (const ev of [-3, -2, -1, 0, 1, 2, 3])
        result.charts['day'+(ev < 0 ? ev : '+'+ev)] = await render(chart.patches, illum.day, ev, id+'-chart'+ev);
      if (chartsOn) result.charts.tungsten = await render(chart.patches, illum.tungsten, 0, id+'-tungsten');
      // Neutral wedge: 24 patches spaced 1/2 stop from -8 to +3.5 stops about 18% grey.
      const wedge = Array.from({length: 24}, (_, i) => chart.nm.map(() => .18*2**((i-16)/2)));
      if (chartsOn) result.ramp = await render(wedge, illum.day, 0, id+'-ramp');
      if (chartsOn) result.ramp.stops = Array.from({length: 24}, (_, i) => (i-16)/2);
      if (grain) {
        // Flat field at net green density 1.0 (Kodak/Fuji RMS convention),
        // sampled at 4000 ppi (6.35 µm). Report the 48 µm aperture RMS, the
        // scan luminance noise and its radial power spectrum.
        const g = bench(256, 256);
        const col = mono ? 1 : 2;
        const reversal = stock.impl === 'photochemical_reversal';
        const inverse = stock.hd.map(r => [r[col], r[0]]);
        if (reversal) inverse.reverse();
        // Slides: absolute D = 1.0 (Fuji RMS convention); negatives: base + 1.0.
        const logH = sample(inverse, reversal ? 1 : stock.hd[0][col]+(reflection ? .7 : 1));
        const h = [0, 1, 2].map(() => 10**logH);
        for (let i = 0; i < 256*256; i++) for (let c = 0; c < 3; c++) g.data[4*i+c] = gain*h[c];
        const pitch = 6.35;
        const crop = short*1000/256/pitch;
        const scan = await g.run({id, fNumber, crop}, 'scan', sheets ? id+'-grain' : undefined);
        const dens = await g.run({id, fNumber, crop}, 'density');
        const lin = v => { v /= 255; return v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4; };
        const Y = new Float64Array(256*256), D = new Float64Array(256*256);
        for (let i = 0; i < 256*256; i++) {
          Y[i] = .2126*lin(scan[4*i])+.7152*lin(scan[4*i+1])+.0722*lin(scan[4*i+2]);
          D[i] = dens[4*i+1];
        }
        const stats = (a) => { const m = a.reduce((s, v) => s+v, 0)/a.length;
          return [m, Math.sqrt(a.reduce((s, v) => s+(v-m)**2, 0)/a.length)]; };
        // 48 µm circular aperture RMS on green density (Kodak convention).
        const r = 48/2/pitch, samples = [];
        for (let y = 12; y < 256-12; y += 8) for (let x = 12; x < 256-12; x += 8) {
          let v = 0, n = 0;
          for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++)
            if (i*i+j*j <= r*r) { v += D[(y+j)*256+x+i]; n++; }
          samples.push(v/n);
        }
        result.grain = {pitchUm: pitch, scanY: stats(Y), density: stats(D),
          rms48: 1000*stats(samples)[1], datasheetRms: stock.params.rms};
        // Radial power spectrum of the scan luminance via separable DFT
        // on a 128 px window (cycles/mm bins of 1/(128 pitch)).
        const N = 128, re = new Float64Array(N*N), im = new Float64Array(N*N);
        const m = stats(Y)[0];
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) re[y*N+x] = Y[(y+64)*256+x+64]-m;
        const dft = (stride, step) => {
          for (let line = 0; line < N; line++) {
            const ar = new Float64Array(N), ai = new Float64Array(N);
            for (let k = 0; k < N; k++) for (let n = 0; n < N; n++) {
              const idx = line*stride+n*step, t = -2*Math.PI*k*n/N;
              ar[k] += re[idx]*Math.cos(t)-im[idx]*Math.sin(t);
              ai[k] += re[idx]*Math.sin(t)+im[idx]*Math.cos(t);
            }
            for (let k = 0; k < N; k++) { re[line*stride+k*step] = ar[k]; im[line*stride+k*step] = ai[k]; }
          }
        };
        dft(N, 1); dft(1, N);
        const bins = Array.from({length: N/2}, () => [0, 0]);
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
          const fy = y < N/2 ? y : y-N, fx = x < N/2 ? x : x-N;
          const k = Math.round(Math.hypot(fx, fy));
          if (k < N/2) { bins[k][0] += (re[y*N+x]**2+im[y*N+x]**2)/(N*N); bins[k][1]++; }
        }
        result.grain.psd = bins.map(([p, n], k) => [k*1000/(N*pitch), n ? p/n : 0]);
      }
      if (halation && !reflection) {
        // Night-scene halation targets at 12 µm film pitch (a 3000 px
        // 135 scan): tungsten-white discs of 0.025, 0.15, 0.3 and 0.6 mm, 3 mm
        // apart, and a lit window edge, on a dim background 6 stops below grey, at
        // +4, +7, +10 and +13 stops over grey. Scans and returned light saved.
        const W = 1088, H = 640, pitch = 12;
        const hb = bench(W, H);
        const crop = short*1000/H/pitch;
        const lamp = integrate(chart.nm.map(() => 1), illum.tungsten);
        const grey = .65*12.5/stock.params.iso;
        result.halation = {pitchUm: pitch, sources: [[160, 200, 25], [416, 200, 150], [672, 200, 300], [928, 200, 600]],
          edge: [160, 928, 520, 640], stops: [4, 7, 10, 13], profiles: {}};
        for (const stops of result.halation.stops) {
          hb.data.fill(0);
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const k = 4*(y*W+x);
            let level = .18*2**-6;
            for (const [cx, cy, um] of result.halation.sources)
              if (Math.hypot(x+.5-cx, y+.5-cy)*pitch <= Math.max(um/2, pitch*.5)) level = 2**stops*.18;
            if (x >= 160 && y >= 520 && x < 928) level = 2**stops*.18/4;
            for (let c = 0; c < 3; c++) hb.data[k+c] = gain*grey*level/.18*lamp[c];
          }
          const patch = {id, fNumber, crop};
          const scan = await hb.run(patch, 'scan', 'halo-'+id+'-'+stops);
          const dens = await hb.run(patch, 'density');
          // Radial scan profiles (sRGB code values) around each source.
          result.halation.profiles[stops] = result.halation.sources.map(([cx, cy]) => {
            const rows = Array.from({length: 90}, () => [0, 0, 0, 0, 0]);
            for (let y = cy-89; y <= cy+89; y++) for (let x = cx-89; x <= cx+89; x++) {
              const r = Math.round(Math.hypot(x+.5-cx, y+.5-cy));
              if (r >= 90 || y < 0 || x < 0 || y >= H || x >= W) continue;
              const k = 4*(y*W+x);
              for (let c = 0; c < 3; c++) rows[r][c] += scan[k+c];
              rows[r][3] += dens[k+3];
              rows[r][4]++;
            }
            return rows.map(([r, g, b, ret, n], i) => [i*pitch, r/n, g/n, b/n, ret/n]);
          });
        }
      }
      if (sourcesOn && !reflection) {
        // Real source types (tools/film/scenes.mjs): emission spectra on a
        // 1 nm grid through the stock's own layer basis, luminance in cd/m².
        // Night exposure f/2 1/30 s at box speed; day sunny-16 (f/16, 1/ISO)
        // plus one stop for backlight. 12 µm pitch (3000 px 135 scan); three object
        // scales and source luminance -6..+6 stops in 3-stop steps (matched to real
        // crops by clipped-core size and ring brightness).
        const S = await import('/tools/film/scenes.mjs');
        if (measured) S.useMeasured(measured);
        // Unit reference: the renderer's Planck(3200 K) normalised at 555 nm.
        const ref = S.nm.map(l => (555/l)**3*Math.expm1(14387769/3200/555)/Math.expm1(14387769/3200/l));
        const Yref = ref.reduce((a, v, i) => a+v/S.nm[i]**2*S.vbar[i], 0);
        const W = 640, H = 512, pitch = 12, sb = bench(W, H);
        const crop = short*1000/H/pitch;
        const grey = .65*12.5/stock.params.iso;
        const iso = stock.params.iso;
        result.sources = {pitchUm: pitch, W, H, renders: []};
        for (const s of scales) {
          for (const scene of [...S.scenes(s), ...S.dayScenes(s)].filter(x => !sceneOnly || sceneOnly.includes(x.name))) {
            const aperture=scene.day ? 16 : Math.max(2,lens.fRange[0]);
            const Lmid = scene.day ? 12.5*256/2 : 12.5*aperture**2*30/iso;
            // Carry actual source amplitudes through rasterisation. A scene
            // spans at most three independent SPDs, including the sky.
            const basis = [];
            const coefficients = spd => {
              if (!basis.includes(spd)) basis.push(spd);
              if (basis.length>3) throw Error('Too many spectra in '+scene.name);
              return [0,1,2].map(i=>Number(basis[i]===spd));
            };
            const paint=S.paint(scene,W,H,pitch,coefficients,gain*(aperture/fNumber)**2*grey/Lmid);
            const spectra = basis.map(spd=>({nm:S.nm, fnu:spd.map((v,i)=>v*S.nm[i]**2*Yref)}));
            for (const ev of stops) {
              paint(sb.data,ev);
              const name = `src-${id}-${scene.name}-s${s}-e${ev}`;
              await sb.run({id, fNumber:aperture, crop, spectra}, 'scan', name);
              result.sources.renders.push({name, type: scene.type, scale: s, ev, sourceEV:ev, LmidCd: Lmid});
            }
          }
        }
      }
      if (night && !reflection) {
        // Synthetic night street, full 36 mm frame at 768 px (47 µm, like
        // a 1000 px web scan). Exposure for the lit facades; lamps, neon
        // and headlights are 6-10 stops over. All spectra enter as
        // reflectance x illuminant through the stock's own layer basis.
        const W = nightPx, H = Math.round(nightPx*2/3), nb = bench(W, H), q = 768/W;
        const planckK = (kelvin) => { const a = 14387769/kelvin;
          return chart.nm.map(nm => (555/nm)**3*Math.expm1(a/555)/Math.expm1(a/nm)); };
        const flat = chart.nm.map(() => 1);
        const grey = .65*12.5/stock.params.iso*2;
        const L = (rho, spd, stops) => integrate(rho, spd).map(x => gain*grey*x*2**stops);
        const sky = L(chart.patches[12], illum.day, -7.5), wall = L(chart.patches[21], planckK(2800), -3);
        const win = L(flat, planckK(3000), 2.5), sodium = L(flat, planckK(2100), 8);
        const head = L(flat, planckK(4300), 10), neonR = L(chart.patches[14], planckK(3000), 6.5);
        const neonC = L(chart.patches[17], illum.day, 6.5), neonM = L(chart.patches[16], illum.day, 6.5);
        let seed = 7;
        const rnd = () => (seed = (Math.imul(seed, 1664525)+1013904223) >>> 0)/4294967296;
        const blocks = Array.from({length: 7}, (_, i) => [i*110+rnd()*20, 120+rnd()*180, 90+rnd()*20]);
        for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
          const x = (px+.5)*q-.5, y = (py+.5)*q-.5;
          let v = y > 430 ? L(chart.patches[22], planckK(2800), -6) : sky;
          for (const [bx, top, bw] of blocks) if (x >= bx && x < bx+bw && y >= top && y <= 430) {
            v = wall;
            const wx = (x-bx)%18, wy = (y-top)%26;
            if (wx > 5 && wx < 14 && wy > 7 && wy < 19 && ((Math.floor((x-bx)/18)*7+Math.floor((y-top)/26)*3)%5) < 3) v = win;
          }
          if (Math.abs(x-150) < 3 && y > 200 && y < 330) v = neonR;
          if (Math.abs(y-210) < 3 && x > 300 && x < 460) v = neonC;
          if (Math.hypot(x-600, y-250) < 30 && Math.hypot(x-600, y-250) > 26) v = neonM;
          for (const lx of [80, 280, 480, 680]) {
            if (Math.abs(x-lx) < 1.5 && y > 330 && y < 430) v = L(chart.patches[23], planckK(2800), -5);
            if (Math.hypot(x-lx, y-328) < 3.2) v = sodium;
          }
          for (const hx of [360, 392]) if (Math.hypot(x-hx, y-410) < 4.5) v = head;
          if (Math.hypot(x-560, y-418) < 3) v = L(chart.patches[14], planckK(3000), 7);
          nb.data.set([v[0], v[1], v[2]], 4*(py*W+px));
        }
        await nb.run({id, fNumber, crop: 1}, 'scan', 'night-'+id+(W === 768 ? '' : '-'+W));
      }
      if (errors.length) throw Error(errors[0]);
      await window.emit(id, JSON.stringify(result));
    }
    return ids.length;
  }, {chart, only, timing, sheets, grain, halation, chartsOn, night, nightPx, sourcesOn, measured, sceneOnly, scales, stops, defectsOn});
  console.log('stocks', done);
} finally {
  await browser.close();
  await server.close();
}
