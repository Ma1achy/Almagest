/** The Sun's table of light by temperature and angle against the study's (cloud/stars-look-3, stars-close/star.py, Table), at three wavelengths. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { lightTable, starLight, surfacesOf } from '../../../../../src/kinds/cosmos/star/sun/light';
import { sunLaws } from '../../../../../src/makers/cosmos/magnetism/star/sun-rows';
import sunWgsl from '../../../../../src/kinds/cosmos/star/sun/index.wgsl?raw';
import { channelBands } from '../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import { scenarioState } from '../../../engine/run/config/scenario-state';
import { compute } from '../../../engine/render/shaders/compute';

const k = JSON.parse(readFileSync(new URL('./sun/light.json', import.meta.url), 'utf8')) as { teff: number; logg: number; lum: number; radius: number; period: number; seed: number; um: number[]; T: number[]; mu: number[]; light: number[][][]; surfaces: number[] };

const readSunTable = compute(`
  const SUN_SURFACES = 14u;
  const SUN_ANGLES = 12u;
  const SUN_LIGHT = 9u;
  @group(0) @binding(2) var<storage, read> sun_rows: array<vec4f>;
  fn sun_row(i: u32) -> vec4f { return sun_rows[i]; }
  ${sunWgsl.slice(sunWgsl.indexOf('fn sun_angle'), sunWgsl.indexOf('fn sun_own'))}`, `
  let c = sun_table(given[2u * i], given[2u * i + 1u]);
  result[offset] = c.r; result[offset + 1u] = c.g; result[offset + 2u] = c.b;`, 3);

it('gives the light the study gives, from umbra to faculae and from the middle to the edge', () => {
  const asks = surfacesOf(sunLaws(k), k.logg); asks.forEach((a, i) => expect(Math.abs(a.teff - k.surfaces[i]!)).toBeLessThan(.06));
  const table = lightTable(asks.map(a => starLight.jobs.surface.run(a)), { channels: k.um.map(u => [[u, 1]]) as never, z: 0 });
  const rows = new Float32Array((9 + table.length / 4) * 4);
  const from = 1 / asks[0]!.teff;
  rows[7] = from;
  rows[11] = (1 / asks[asks.length - 1]!.teff - from) / (asks.length - 1);
  rows.set(table, 9 * 4);
  const queries = Float32Array.from(k.T.flatMap(T => k.mu.flatMap(mu => [T, mu])));
  const out = readSunTable(queries, k.T.length * k.mu.length, rows);
  let most = 0;
  k.T.forEach((_, i) => k.mu.forEach((__, j) => {
    const idx = i * k.mu.length + j;
    k.um.forEach((___, c) => { most = Math.max(most, Math.abs(out[3 * idx + c]! / k.light[c]![i]![j]! - 1)); });
  }));
  expect(most).toBeLessThan(1e-3);
});

it('shows spots and penumbra redder than the quiet face, however the bands of titanium oxide lie', () => {
  const asks = surfacesOf(sunLaws(k), k.logg), table = lightTable(asks.map(a => starLight.jobs.surface.run(a)), { channels: channelBands(scenarioState(800, 500).obs), z: 0 }), middle = 11;
  const redOverGreen = asks.map((_, i) => table[4 * (12 * i + middle)]! - table[4 * (12 * i + middle) + 1]!);
  for (let i = 1; i < asks.length; i++) expect(redOverGreen[i]!, `${asks[i]!.teff.toFixed(0)} K beside ${asks[i - 1]!.teff.toFixed(0)} K`).toBeGreaterThan(redOverGreen[i - 1]!);
});
