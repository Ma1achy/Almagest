import { expect, it } from 'vitest';
import { able } from '../../../../helpers/native';
import { GalaxyHead } from '../../../../../../src/engine/render/volume/galaxies/layout';
import { BASE_GALAXY_RECORDS, proceduralParamsFromRecord } from '../../../../../../src/makers/cosmos/galaxy/laws/records';
import { buildGalaxyStructureContext } from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { askPoints, openGalaxy, store } from './run';

it.runIf(able)('bounds every band of the whole march across the disc, including stellar grain', () => {
  const ctx = buildGalaxyStructureContext(proceduralParamsFromRecord(BASE_GALAXY_RECORDS[1]!), true);
  const open = openGalaxy(ctx, 64), { at } = store(open);
  const points = Float32Array.from({ length: 4 * 256 }, (_, i) => Math.sin(i + 1) ** 2);
  const answer = askPoints(open, `
    let d = normalize(2.0 * q.xyz - 1.0);
    let eye = vec3f(1.5, 0.0, 0.0);
    galOpen(0u, base, ${at[1]}u, ${at[2]}u, eye, d, 0.0, 2.0, 0.003, q.w);
    let peak = galPeak(0u, vec3f(1.0));
    let part = galGo(0u, 2.0, true);
    told[id.x] = vec4f(peak - part.light, f32(part.samples));
  `, points);
  expect(Math.min(...answer)).toBeGreaterThan(0);
  const { rows } = open.matter;
  const peaks = rows.slice(GalaxyHead.float('starPeaks'), GalaxyHead.float('gasPeaks'));
  expect(Math.max(...peaks)).toBeGreaterThan(0);
  for (let i = 4; i < peaks.length; i++) expect(peaks[i]).toBeLessThanOrEqual(peaks[i - 4]!);
}, 60000);
