// The kernels that port-mends adds after the march's text, compiled by the software WebGPU browser: every module whole, and which bindings each entry uses.
//   node tools/objects/port-mends/compile.mjs
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { softBrowser } from '../../soft-browser.mjs';
import { freePort } from '../../free-port.mjs';
const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'), { chromium } = createRequire(path.join(here, 'package.json'))('playwright'), { createServer } = await import('vite');
const server = await createServer({ root: here, configFile: path.join(here, 'vite.config.ts'), logLevel: 'error', cacheDir: path.join(process.env.TMPDIR ?? '/tmp', `vite-kernels-${process.pid}`), server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false } });
await server.listen();
const browser = await softBrowser(chromium);
try {
  const page = await browser.newPage();
  // The app itself is not wanted, only its modules.
  await page.route('**/src/headless.ts*', r => r.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.goto(`${server.resolvedUrls.local[0]}headless.html`);
  const said = await page.evaluate(async () => {
    const at = x => import(/* @vite-ignore */ x), text = async x => (await at(`/src/shaders/photometric/${x}?raw`)).default;
    const [R, F, S, B, G] = await Promise.all([at('/src/photometric/renderer.ts'), at('/src/photometric/volume/fill.ts'), at('/src/photometric/gpu/dust-shafts.ts'), at('/src/photometric/body/pass.ts'), at('/src/photometric/body/ring.ts')]);
    const march = R.resolveShaderImports((await text('dust-volume-march.wgsl')).replace('// #import ./volume/vt-sample.wgsl', `// #import ./dust-field.wgsl\n${F.VT_MARCH_WGSL}`));
    const device = await (await navigator.gpu.requestAdapter()).requestDevice(), out = {};
    for (const [name, code] of Object.entries({ march, numbers: `${march}\n${await text('numbers.wgsl')}`, shafts: S.shaftText(march), dust: B.bodyTraceCode(true), 'dust and rings': G.withRings(B.bodyTraceCode(true)) })) {
      const info = await device.createShaderModule({ code }).getCompilationInfo();
      out[name] = info.messages.filter(m => m.type === 'error').map(m => `${m.lineNum}: ${m.message} | ${code.split('\n')[m.lineNum - 1]?.trim()}`);
    }
    return out;
  });
  for (const [k, v] of Object.entries(said)) console.log(v.length ? 'FAILED' : 'ok', k, v.join('\n'));
  if (Object.values(said).some(v => v.length)) process.exitCode = 1;
} finally { await browser.close(); await server.close(); }
