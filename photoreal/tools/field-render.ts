// vite-node tools/field-render.ts. Isolate the production sky functions in a
// blank pointing, with no primary galaxy, observer stars or foreground dust.
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { chromium } from '@playwright/test';
import { REGISTERED_BANDS } from '../src/photometric/generated/config';
import { projectCone } from '../src/photometric/light-cone';
import { localBytes, fieldTable } from '../src/photometric/deep-field';
import { skyAndLensingShaderCode } from '../src/photometric/sky-and-lensing-shader';
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage();
  await page.route('https://localhost/**', (route) =>
    route.fulfill({ body: '<html></html>', contentType: 'text/html' }),
  );
  await page.goto('https://localhost/');
  page.on('console', (msg) => console.log(msg.text()));
  for (const [name, n, ids] of [
    ['xdf', 2560, ['hst.acs.f814w', 'hst.acs.f606w', 'hst.acs.f435w']],
    ['goods', 960, ['hst.acs.f775w', 'hst.acs.f606w', 'hst.acs.f435w']],
    ['primer', 960, ['jwst.nircam.f444w', 'jwst.nircam.f200w', 'jwst.nircam.f150w']],
    ['cosmos', 960, ['jwst.nircam.f444w', 'jwst.nircam.f277w', 'jwst.nircam.f150w']],
    ['jades', 1536, ['jwst.nircam.f200w', 'jwst.nircam.f150w', 'jwst.nircam.f115w']],
  ] as const) {
    if (process.env.FIELD_ONLY && !process.env.FIELD_ONLY.split(',').includes(name)) continue;
    const pitch = name === 'primer' || name === 'cosmos' ? 0.0312 : 0.03;
    const catalogue = fieldTable(ids, []);
    const cone = projectCone({
      width: n,
      height: n,
      eye: [0, 0, 101],
      rotation: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
      focal: 206264.806 / pitch,
      density: 1,
      seed: 534567,
    });
    const table = new Float32Array(catalogue.length + localBytes / 4 + cone.length);
    table.set(catalogue);
    table[catalogue.length + 3] = localBytes / 16;
    table.set(cone, catalogue.length + localBytes / 4);
    const file = (process.env.OUT ?? tmpdir()) + '/' + name + '.raw';
    fs.writeFileSync(file, '');
    await page.exposeFunction(name, (b: string) =>
      fs.appendFileSync(file, Buffer.from(b, 'base64')),
    );
    const code =
      skyAndLensingShaderCode() +
      `
 @group(0) @binding(20) var<storage,read_write> out_field: array<vec3f>;
 @compute @workgroup_size(8,8) fn sample_field(@builtin(global_invocation_id) i:vec3u) {
   out_field[i.y*${n}u+i.x]=${pitch * pitch}*cone_field(vec2f(i.xy)+.5,${pitch},1);
 }`;
    await page.evaluate(
      async ({ code, n, name, data, wavelengths }) => {
        const device = await (await navigator.gpu.requestAdapter())!.requestDevice();
        device.onuncapturederror = (e) => console.log(e.error.message);
        const module = device.createShaderModule({ code });
        const pipeline = await device.createComputePipelineAsync({
          layout: 'auto',
          compute: { module, entryPoint: 'sample_field' },
        });
        const size = n * n * 16;
        function buf(size: number, usage: number) {
          return device.createBuffer({ size, usage });
        }
        const t = buf(data.length * 4, 136),
          out = buf(size, 132),
          read = buf(size, 9);
        device.queue.writeBuffer(t, 0, new Float32Array(data));
        // The knot continuum uses the same observed wavelengths as the viewer.
        const sky = buf(144, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
        device.queue.writeBuffer(sky, 16 * 4, new Float32Array(wavelengths));
        const entries = [
          { binding: 1, resource: { buffer: sky } },
          { binding: 4, resource: { buffer: t } },
          { binding: 20, resource: { buffer: out } },
        ];
        const enc = device.createCommandEncoder(),
          pass = enc.beginComputePass();
        pass.setPipeline(pipeline);
        pass.setBindGroup(
          0,
          device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries }),
        );
        pass.dispatchWorkgroups(n / 8, n / 8);
        pass.end();
        enc.copyBufferToBuffer(out, 0, read, 0, size);
        device.queue.submit([enc.finish()]);
        await read.mapAsync(1);
        const bytes = new Uint8Array(read.getMappedRange());
        for (let i = 0; i < size; i += 1048576) {
          let b = '';
          for (let j = i; j < Math.min(i + 1048576, size); j += 32768)
            b += String.fromCharCode(...bytes.subarray(j, j + 32768));
          await window[name](btoa(b));
        }
        device.destroy();
      },
      { code, n, name, data: Array.from(table),
        wavelengths: ids.map(id => REGISTERED_BANDS.find(b => b.id === id)!.effectiveWavelengthUm) },
    );
    console.log(file);
  }
} finally {
  await browser.close();
}
