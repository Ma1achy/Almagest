// Times the nebulae on a real graphics card: node tools/variety/bench.mjs, then open the address it prints. See BENCH.md.
//   --software   run it here in the software renderer instead (checks that it works; its times mean nothing)
import fs from 'node:fs';
import { launch, sceneOf, serve } from './open.mjs';
console.log('Laying out the scene (about ten seconds)...');
let done; const result = new Promise(r => { done = r; });
const site = await serve(sceneOf('{"class":"bench","n":512,"alone":true}'), fs.readFileSync(new URL('./bench.html', import.meta.url)), done);
let browser;
if (process.argv.includes('--software')) { browser = await launch(); const p = await browser.newPage(); p.on('console', m => console.log(m.text())); await p.goto(`${site.url}?frames=1&quick`); }
else console.log(`Open ${site.url} in Chrome or Edge, and leave the tab in front until it says Done.`);
const r = await result; await browser?.close(); site.close();
if (r.failed) { console.error(r.failed); process.exit(1); }
console.log(`${r.card || 'unnamed card'}, ${r.clock} clock`); console.table(r.results);
process.exit(0);
