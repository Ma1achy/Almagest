import { build } from 'esbuild';
import { expect, it } from 'vitest';

// source: MEASURED, the built page (2 January 2027, 16aab81079), 1.2 s from asking for the Earth to standing there, most of it for 9.9 MB of code that the flight did not use; MEASURED, 2.4 MB stand here now
const MOST_KB = 3000;

it('flies to a world with little code, and with no designed place, library of spectra or scenario in it', async () => {
  const entries = ['src/ui/flight/address.ts', 'src/session/flight/travel.ts', 'src/session/saving/kept-changes.ts', 'src/session/plug/visit-faces.ts'];
  const { metafile } = await build({ entryPoints: entries, bundle: true, splitting: true, minify: true, format: 'esm', outdir: 'unwritten', write: false, metafile: true, logLevel: 'silent',
    loader: { '.wgsl': 'text' }, plugins: [{ name: 'files beside the code', setup(made) { made.onResolve({ filter: /\?/ }, ({ path }) => ({ path, external: true })); } }] });
  const files = new Set<string>(), wait = [...entries];
  for (let file = wait.pop(); file; file = wait.pop()) {
    if (files.has(file)) continue;
    files.add(file);
    wait.push(...metafile.inputs[file]?.imports.flatMap(({ path, kind, external }) => kind === 'import-statement' && !external ? [path] : []) ?? []);
  }
  const bytes = Object.values(metafile.outputs).flatMap(({ inputs }) => Object.entries(inputs)).reduce((sum, [file, { bytesInOutput }]) => sum + (files.has(file) ? bytesInOutput : 0), 0);
  expect([...files].filter(file => /worlds\/design\/index|default_sed_v2|galaxy\/presets\/index|filter-curves/.test(file))).toEqual([]);
  expect(bytes / 1024).toBeLessThan(MOST_KB);
}, 60_000);
