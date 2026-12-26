/**
 * The shaders of carried gas and uneven discs, read by a browser's own compiler: seconds, where a frame in software takes minutes.
 *   npx vite-node tools/galaxies/shaders.ts
 */
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { lightLayers } from '../../src/engine/volume/light-layers';
import { resolveShaderImports } from '../../src/engine/shader-imports';
import { VT_MARCH_WGSL } from '../../src/engine/volume/fill';
import { marchWith } from '../../src/engine/volume/march-wgsl';
import { withCarried } from '../../src/engine/volume/carried-wgsl';
import { UNEVEN_GAS_WGSL, withUneven } from '../../src/engine/volume/uneven-gpu';
// @ts-expect-error a plain script
import { softBrowser } from '../soft-browser.mjs';

const read = (n: string) => readFileSync(new URL(`../../src/${n}`, import.meta.url), 'utf8');
const march = resolveShaderImports(marchWith(VT_MARCH_WGSL), 'engine/volume/shaders/dust-volume-march.wgsl'), carried = withCarried(march, read('engine/volume/shaders/carried.wgsl'));
const sources = { 'march': march, 'march, carried gas': carried, 'march, carried gas, 3 layers': lightLayers(carried, 3), 'gas of uneven discs': UNEVEN_GAS_WGSL, 'star map of uneven discs': withUneven(resolveShaderImports(read('engine/volume/shaders/stellar-source.wgsl'), 'engine/volume/shaders/stellar-source.wgsl')) };
const browser = await softBrowser(chromium), page = await browser.newPage();
await page.route('http://localhost/x', (r: { fulfill: (o: object) => void }) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
await page.goto('http://localhost/x');
const found = await page.evaluate(async (all: [string, string][]) => {
  const device = await (await navigator.gpu.requestAdapter())!.requestDevice(), out: [string, string[]][] = [];
  for (const [name, code] of all) out.push([name, (await device.createShaderModule({ code }).getCompilationInfo()).messages.filter(m => m.type === 'error').map(m => `${m.lineNum}: ${m.message} | ${code.split('\n')[m.lineNum - 1]}`)]);
  return out;
}, Object.entries(sources));
await browser.close();
for (const [name, errors] of found) console.log(errors.length ? 'ERR' : 'OK ', name, ...errors.map(e => `\n    ${e}`));
process.exit(found.some(([, e]) => e.length) ? 1 : 0);
