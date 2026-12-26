import { createServer } from 'vite';

const vite = await createServer({ configFile: false, envFile: false, define: { __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }) }, logLevel: 'error', server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true } });
try {
  const { frameKernels } = await vite.ssrLoadModule('/tools/perf/frame-kernels.ts');
  const { kernelStock } = await vite.ssrLoadModule('/tools/perf/kernel-stock.ts');
  const args = process.argv.slice(2);
  for (const [module, code] of frameKernels(args.includes('--all'), args.filter(a => !a.startsWith('--')), args.includes('--mixes'))) {
    for (const row of kernelStock(code)) console.log(JSON.stringify({ module, ...row }));
  }
} finally { await vite.close(); }
