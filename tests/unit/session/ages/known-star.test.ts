import { build } from 'esbuild';
import { expect, it } from 'vitest';
import type { StarReading } from '../../../../src/search/distance/addressed';
import { knownStar } from '../../../../src/search/distance/known';
import { questionKey, rememberStar } from '../../../../src/search/distance/notes';
import { plugs } from '../../../../src/session/plug/cards';
import { facesFor } from '../../../../src/session/plug/faces';
import { HOME_SYSTEM_KEY } from '../../../../src/universe/address/home';
import { commonIn } from '../../../../src/universe/common';
import { valueOf } from '../../names/value';

const universe = { seed: 1, how: commonIn({ systems: { 'laid-records.realSky': 1 } }) };

it('knows the Sun by its record and another star by the word of whoever read it', async () => {
  const sun = { ...universe, address: HOME_SYSTEM_KEY, moment: 0n }, other = { ...sun, address: '10/273/448/247/0>11/0/0/0/39' };
  const read = valueOf(knownStar(sun)!);
  expect(read.star.massSun).toBe(1);
  expect(knownStar(other)).toBeUndefined();
  const reading = { ...read, unitPc: 7 } satisfies StarReading;
  rememberStar({ key: questionKey(other), reading });
  expect(valueOf(knownStar(other)!)).toBe(reading);
  const ages = valueOf(await facesFor(plugs, universe)({ id: 'known-star', name: 'Known star', ticket: 'test', reads: ['ages'] })('ages'));
  expect(valueOf(await ages.of({ address: HOME_SYSTEM_KEY, moment: 0n })).system?.system.bodies.length).toBeGreaterThan(8);
}, 30_000);

it('loads none of the makers of galaxies with the ages, which the frame worker reads for a system', async () => {
  const { metafile } = await build({ entryPoints: ['src/session/ages/catalogue.ts'], bundle: true, splitting: true, format: 'esm', outdir: 'unwritten', write: false, metafile: true, logLevel: 'silent', loader: { '.wasm': 'binary', '.wgsl': 'text' } });
  const files = new Set<string>(), wait = ['src/session/ages/catalogue.ts'];
  for (let file = wait.pop(); file; file = wait.pop()) {
    if (files.has(file)) continue;
    files.add(file);
    wait.push(...metafile.inputs[file]?.imports.flatMap(({ path, kind, external }) => kind === 'import-statement' && !external ? [path] : []) ?? []);
  }
  expect([...files].filter(file => /^src\/makers\/cosmos\/galaxy\/(?!catalogue\/milky-way)/.test(file))).toEqual([]);
}, 60_000);
