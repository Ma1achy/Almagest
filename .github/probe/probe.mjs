// Diagnostic (temporary): times SwiftShader's compile of one compute pipeline in headless Chromium,
// with the flags of tools/gpu-test/browser.mjs. Usage: node .github/probe/probe.mjs <wgsl> <entry>…
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const code = readFileSync(process.argv[2], 'utf8');
const entries = process.argv.slice(3);
const srv = http.createServer((_q, r) => {
  r.setHeader('content-type', 'text/html');
  r.end('<html></html>');
});
await new Promise((ok) => srv.listen(0, 'localhost', () => ok(undefined)));
const url = `http://localhost:${String(srv.address().port)}/`;
const browser = await chromium.launch({
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan'],
});
const page = await browser.newPage();
page.on('console', (m) => console.log('console:', m.text()));
await page.goto(url);
// a variant that takes past the cap is reported as such, so a pathological one frees its runner
const CAP_MS = 420_000;
setTimeout(() => {
  console.log(`PROBE ${process.argv[2]}: over ${String(CAP_MS)} ms`);
  process.exit(0);
}, CAP_MS).unref();
for (const entry of entries) {
  const r = await page.evaluate(
    async ({ code, entry }) => {
      const a = await navigator.gpu.requestAdapter();
      const l = a.limits;
      const d = await a.requestDevice({
        requiredLimits: {
          maxStorageBuffersPerShaderStage: l.maxStorageBuffersPerShaderStage,
          maxStorageBufferBindingSize: l.maxStorageBufferBindingSize,
        },
      });
      const m = d.createShaderModule({ code });
      const ci = await m.getCompilationInfo();
      const errs = ci.messages
        .filter((x) => x.type === 'error')
        .map((x) => `${x.lineNum}: ${x.message}`);
      const t = performance.now();
      try {
        await d.createComputePipelineAsync({
          layout: 'auto',
          compute: { module: m, entryPoint: entry },
        });
      } catch (e) {
        return { info: a.info.architecture, errs, err: String(e), ms: performance.now() - t };
      }
      return { info: a.info.architecture, errs, ms: Math.round(performance.now() - t) };
    },
    { code, entry },
  );
  console.log(`PROBE ${process.argv[2]} ${entry}: ${JSON.stringify(r)}`);
}
await browser.close();
srv.close();
