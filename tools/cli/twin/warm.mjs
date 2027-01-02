// The code of a twin, made once before many processes ask for it: node tools/cli/twin/warm.mjs
import { bundled } from './bundle.mjs';
import { settings } from '../session/driver.mjs';

for (const file of ['src/app/main.ts', 'src/session/workers/address.worker.ts', 'src/session/workers/crew.worker.ts', 'src/session/workers/star.worker.ts', 'src/ui/agent/apart.worker.ts']) {
  const startMs = performance.now(), code = await bundled(`import './${file}';`, settings.define);
  console.log(`${file}  ${(code.length / 1048576).toFixed(1)} MB  ${((performance.now() - startMs) / 1000).toFixed(1)} s`);
}
