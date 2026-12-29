import { expect, it } from 'vitest';
import { KINDS } from '../../../../../../src/engine/simulate/matter/kinds';
import { MatterTable } from '../../../../../../src/engine/render/matter/table';
import { draw, EYE } from '../../../../../../src/engine/render/matter/sheet.dev';
import { SHEETS } from '../../../../../../src/engine/render/matter/panels.dev';
import { able, runNative } from '../../../../helpers/native';
import { materialProbe } from '../probe';

function panelPixels(view: string) {
  const job = draw(SHEETS[view]!.panels, 1);
  return runNative(job.code.replace('id: vec3u) {', 'lane: vec3u) { let id = lane.yzx;'),
    [job.table, job.given, new Float32Array(job.size)], job.panels.length);
}

it.runIf(able)('draws every reference panel through the live kernel', () => {
  const pixels = panelPixels('all');
  expect(pixels).toHaveLength(43 * 3);
  expect([...pixels].every(value => value > 0 && value <= 1)).toBe(true);
});

it('sees the backing through ice and separates the two widths of a brushed reflection', () => {
  const table = new MatterTable();
  table.add(KINDS.ice());
  table.add(KINDS['brushed aluminium']());
  const probe = materialProbe(4, `
    let n = vec3f(0.0, 0.0, 1.0);
    let skin = matter_skin(mat_at(i, vec3f(0.0), n, 0.02, Cause(0.0, 0.5, 1.0, 0.0)));
    let view = mirrorView(skin, n, n);
    let light = matterSurroundings(skin, n, vec3f(0.0), vec3f(0.0), vec3f(1.0));
    out[o] = light.x;
    out[o + 1u] = view.spread.x;
    out[o + 2u] = view.spread.y;
    out[o + 3u] = dot(skin.n, view.along);`);
  const values = probe(table.words(EYE), new Float32Array(8), 2);
  expect(values[0]).toBeGreaterThan(0);
  expect(values[4]).toBe(0);
  expect(values[5]).toBeLessThan(values[6]!);
  expect(values[7]).toBeCloseTo(0);
});

it.runIf(able)('gives the same rock a rising red radiance as it approaches melting', () => {
  const pixels = panelPixels('heat');
  expect(pixels[3]).toBeGreaterThan(pixels[0]!);
  expect(pixels[6]).toBeGreaterThan(pixels[3]!);
  expect(pixels[6]! - pixels[0]!).toBeGreaterThan(pixels[8]! - pixels[2]!);
});

it.runIf(able)('turns the plate reflection from sky to shingle when the eye rises', () => {
  const pixels = panelPixels('mirrors');
  expect(pixels).toHaveLength(27);
  expect([...pixels].every(Number.isFinite)).toBe(true);
  expect(pixels[2]! / pixels[0]!).toBeGreaterThan(pixels[8]! / pixels[6]!);
});
