// Lets plain Node (22.15 or later) run the TypeScript census as it is: no install, no build.
import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
registerHooks({
  resolve(spec, ctx, next) {
    if (/^\.\.?\//.test(spec) && ctx.parentURL && !/\.(ts|mjs|js|json)$/.test(spec)) {
      const u = new URL(spec + '.ts', ctx.parentURL);
      if (existsSync(fileURLToPath(u))) return next(u.href, ctx);
    }
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (!url.endsWith('.json')) return next(url, ctx);
    return { format: 'module', shortCircuit: true, source: 'export default ' + readFileSync(fileURLToPath(url), 'utf8') };
  },
});
