// The layered average of the volume march (volume-layers.ts, .wgsl) on two
// dust sheets whose filaments cross on the same pixels and slide past each
// other, in bands that see through the dust, stop at it, or both at once.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import ts from 'typescript';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const WGSL = fs.readFileSync(path.join(src, 'shaders/photometric/volume-layers.wgsl'), 'utf8');
const MODULE = ts.transpileModule(fs.readFileSync(path.join(src, 'photometric/volume-layers.ts'), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;

// Extinction per tau_V, from bands the dust does not touch to bands it blocks,
// and mixes where one channel stops at the first sheet and another sees through.
const BANDS = [[0, 0, 0], [0.01, 0.01, 0.01], [0.1, 0.1, 0.1], [0.5, 0.5, 0.5], [1, 1, 1], [2.5, 2.5, 2.5], [10, 10, 10],
  [0, 0.5, 2], [0.01, 1, 10], [0, 0, 2.5]];

for (const k of BANDS) for (const every of [1, 8]) {
  test(`two sheets, extinction ${k.join(' ')}, far one seen in 1 frame of ${every}`, async ({ page }) => {
    await page.goto('/');
    const out = await page.evaluate(async ({ code, wgsl, k, every }) => {
      const { VolumeLayers } = await import(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
      const dev = await (await navigator.gpu.requestAdapter())!.requestDevice();
      const w = 192, h = 128, focal = 2600, scale = 1 / 16, depth = [0.05, 2], speed = 0.5, n = 64;
      let seed = 1;
      const noise = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return 1 + 0.4 * Math.sqrt(3) * (seed / 2 ** 31 - 1); };
      const filament = (x: number, y: number, slope: number) => { const a = (((x + slope * y) % 16) + 16) % 16 - 8; return Math.exp(-a * a / 2); };
      const pack = (c: number[]) => { const e = Math.floor(Math.log2(Math.max(...c))), q = c.map(v => Math.min(511, Math.round(v * 2 ** (8 - e)))); return (q[0]! | q[1]! << 9 | q[2]! << 18 | (e + 15) << 27) >>> 0; };
      const make = (format: GPUTextureFormat) => dev.createTexture({ size: [w, h], format, usage: 15 });
      const march = (['rgba32float', 'rgba32float', 'rgba32float', 'rgba32uint'] as const).map(make), out = [0, 1, 2].map(() => make('rgba32float'));
      const layers = new VolumeLayers(dev, wgsl);
      let near = new Float32Array(0), far = near;
      for (let i = 0; i < n; i++) {
        const dx = i * speed * 2 * depth[0]! / focal;
        const data = [0, 1, 2].map(() => new Float32Array(4 * w * h)), light = new Uint32Array(4 * w * h);
        near = new Float32Array(w * h); far = new Float32Array(w * h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const q = y * w + x, p = 4 * q, seen = ((y >> 1) * 3 + (x >> 4) * 5 + i) % 8 % every === 0;
          near[q] = filament(x + dx * focal / depth[0]! / 2, y, 0.35);
          far[q] = filament(x + dx * focal / depth[1]! / 2, y + 8, -0.35);
          const a = (0.5 + near[q]!) * noise(), b = seen ? (0.5 + far[q]!) * noise() : 0;
          data[2]![p] = a; data[2]![p + 3] = b;
          // Sources: each sheet's light over (1 - e^-x) / x of its own dust.
          const source = (c: number, tau: number) => pack(k.map(kb => c * scale * (kb * tau < 1e-3 ? 1 : kb * tau / (1 - Math.exp(-kb * tau)))));
          light[p] = source(0.3, a); light[p + 3] = seen ? source(1 - 0.6 * far[q]!, b) : 0xffffffff;
          for (let j = 0; j < 8; j++) data[j >> 2]![p + (j & 3)] = j / 7 * (a + b) <= a + 1e-9 ? depth[0]! : depth[1]!;
        }
        [...data, light].forEach((a, t) => dev.queue.writeTexture({ texture: march[t]! }, a, { bytesPerRow: 16 * w }, [w, h]));
        const enc = dev.createCommandEncoder(), pass = enc.beginComputePass();
        layers.encode(pass, march, out, { rows: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], origin: [dx, 0, 0], cx: w, cy: h, focal, shift: 0 }, [0.1, 0.35, 1.2], k, scale);
        pass.end();
        dev.queue.submit([enc.finish()]);
      }
      const buffer = dev.createBuffer({ size: 16 * w * h, usage: 9 }), enc = dev.createCommandEncoder();
      enc.copyTextureToBuffer({ texture: out[2]! }, { buffer, bytesPerRow: 16 * w }, [w, h]);
      dev.queue.submit([enc.finish()]);
      await buffer.mapAsync(1);
      const o = new Float32Array(buffer.getMappedRange());
      // Slope of the output on a filament, holding the other one fixed.
      const slope = (y: (q: number) => number, a: Float32Array, b: Float32Array, weight: (q: number) => number) => {
        const s = new Float64Array(9);
        for (let v = 12; v < h - 12; v++) for (let x = 24; x < w - 24; x++) {
          const q = v * w + x, g = weight(q), A = a[q]!, B = b[q]!, Y = y(q);
          [1, A, B, Y, A * A, A * B, B * B, A * Y, B * Y].forEach((z, j) => { s[j]! += g * z; });
        }
        const c = (j: number, p: number, r: number) => s[j]! / s[0]! - s[p]! * s[r]! / s[0]! ** 2;
        const aa = c(4, 1, 1), ab = c(5, 1, 2), bb = c(6, 2, 2), ay = c(7, 1, 3), by = c(8, 2, 3);
        return { slope: (ay * bb - by * ab) / (aa * bb - ab * ab), mean: s[3]! / s[0]! };
      };
      const one = () => 1, tau = (q: number) => o[4 * q]!;
      return {
        near: slope(tau, near, far, one).slope, far: slope(tau, far, near, one).slope,
        bands: k.map((kb, b) => {
          const front = (q: number) => Math.exp(-kb * (0.5 + near[q]!));
          const behind = (q: number) => (o[4 * q + 1 + b]! - 0.3) / front(q);
          const truth = (q: number) => 0.3 + front(q) * (1 - 0.6 * far[q]!);
          return { far: slope(behind, far, near, front).slope / -0.6, mean: slope(q => o[4 * q + 1 + b]!, near, far, one).mean / slope(truth, near, far, one).mean, print: slope(q => o[4 * q + 1 + b]!, near, far, one).slope };
        }),
      };
    }, { code: MODULE, wgsl: WGSL, k, every });
    console.log(k.join(), every, JSON.stringify(out));
    expect(out.near).toBeGreaterThan(0.8);
    expect(out.far).toBeGreaterThan(0.75);
    out.bands.forEach((band, b) => {
      expect(band.far).toBeGreaterThan(0.75);
      expect(Math.abs(band.mean - 1)).toBeLessThan(0.01);
      // A band the dust does not touch must not show the near filaments.
      if (k[b] === 0) expect(Math.abs(band.print)).toBeLessThan(0.005);
    });
  });
}
