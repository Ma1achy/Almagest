import { validateWgsl } from '../../../../helpers/native/validate';
import { expect, it } from 'vitest';
import { materialFrame } from '../../../../../../src/kinds/land/planet/land/page/material';
import { shaderStats, surfaceCode, surfaceFarCode, surfaceNearCode, surfaceReadCode, surfaceSkyCode, surfaceVertexCode } from '../../../../../../src/engine/render/matter/surface/shader';

// source: the surfaceCode(materialFrame()) measurement cited in d00a18b03~1.
const BASELINE_LINES = 4253;
const BASELINE_BRANCHES = 832;

it('validates every split surface shader variant with naga and cuts size to a third or less', () => {
  const ground = materialFrame();
  const variants: [string, string][] = [
    ['vertex', surfaceVertexCode()],
    ['sky', surfaceSkyCode()],
    ['far-soil', surfaceFarCode(ground, 'soil')],
    ['far-triangles', surfaceFarCode(ground, 'triangles')],
    ['near-crystal-soil', surfaceNearCode(ground, new Set(['crystal']), 'soil')],
    ['near-layered-soil', surfaceNearCode(ground, new Set(['layered']), 'soil')],
    ['near-crystal-metal-tri', surfaceNearCode(ground, new Set(['crystal', 'metal']), 'triangles')],
    ['near-grains-soil', surfaceNearCode(ground, new Set(['grains']), 'soil')],
    ['near-grains-crystal-soil', surfaceNearCode(ground, new Set(['grains', 'crystal']), 'soil')],
    ['read-far-soil', surfaceReadCode(ground, undefined, 'soil')],
    ['read-far-triangles', surfaceReadCode(ground, undefined, 'triangles')],
    ['compat-full', surfaceCode(ground)],
  ];
  const report: Record<string, ReturnType<typeof shaderStats>> = {};
  for (const [name, code] of variants) {
    validateWgsl(name, code);
    report[name] = shaderStats(code);
  }
  console.log('SHADER_STATS', JSON.stringify(report));

  expect(report['vertex']!.lines).toBeLessThanOrEqual(BASELINE_LINES / 3);
  expect(report['vertex']!.branches).toBeLessThanOrEqual(BASELINE_BRANCHES / 3);
  expect(report['sky']!.lines).toBeLessThanOrEqual(BASELINE_LINES / 3);
  expect(report['sky']!.branches).toBeLessThanOrEqual(BASELINE_BRANCHES / 3);
  expect(report['far-soil']!.lines).toBeLessThanOrEqual(BASELINE_LINES / 3);
  expect(report['far-soil']!.branches).toBeLessThanOrEqual(BASELINE_BRANCHES / 3);
  expect(report['far-triangles']!.lines).toBeLessThanOrEqual(BASELINE_LINES / 3);
  expect(report['far-triangles']!.branches).toBeLessThanOrEqual(BASELINE_BRANCHES / 3);
  for (const target of ['soil', 'triangles']) {
    expect(report['read-far-' + target]!.lines).toBeLessThanOrEqual(BASELINE_LINES / 3);
    expect(report['read-far-' + target]!.branches).toBeLessThanOrEqual(BASELINE_BRANCHES / 3);
  }
  expect(report['near-crystal-soil']!.lines).toBeLessThanOrEqual(1900);
  expect(report['near-crystal-soil']!.branches).toBeLessThanOrEqual(360);
  expect(report['near-layered-soil']!.lines).toBeLessThanOrEqual(1900);
  expect(report['near-layered-soil']!.branches).toBeLessThanOrEqual(360);
  expect(report['near-crystal-metal-tri']!.lines).toBeLessThanOrEqual(1900);
  expect(report['near-crystal-metal-tri']!.branches).toBeLessThanOrEqual(360);
  expect(report['near-grains-soil']!.lines).toBeLessThanOrEqual(2450);
  expect(report['near-grains-soil']!.branches).toBeLessThanOrEqual(480);
});

it('omits unused families from near shaders and uses one data loop without family switches in far shaders', () => {
  const ground = materialFrame();
  for (const far of [surfaceFarCode(ground, 'soil'), surfaceFarCode(ground, 'triangles')]) {
    expect(far).not.toContain('switch r.family');
    expect(far).not.toContain('fn mat_grains');
    expect(far).not.toContain('fn mat_crystal');
    expect(far).not.toContain('fn fur_light');
  }

  const crystalOnly = surfaceNearCode(ground, new Set(['crystal']), 'soil');
  expect(crystalOnly).toContain('fn mat_crystal');
  expect(crystalOnly).not.toContain('fn mat_grains');
  expect(crystalOnly).not.toContain('fn mat_layered');
  expect(crystalOnly).not.toContain('fn mat_sawn');
  expect(crystalOnly).not.toContain('fn mat_leaf');
  expect(crystalOnly).not.toContain('fn mat_coat');
  expect(crystalOnly).not.toContain('fn fur_light');
  expect(crystalOnly).not.toContain('fn ripples(');
  expect(crystalOnly).not.toContain('fn conchoid(');
});

it('keeps only helpers reachable from each surface entry, including calls through other helpers', () => {
  const ground = materialFrame();
  const rock = surfaceNearCode(ground, new Set(['crystal']), 'soil');
  expect(rock).toContain('fn rockFacets(');
  expect(rock).not.toContain('fn jointDepthM(');
  expect(rock).not.toContain('fn hexColumns(');
  const columns = surfaceNearCode(ground, new Set(['crystal', 'columnar']), 'soil');
  expect(columns).toContain('fn hexColumns(');
  validateWgsl('columns', columns);
  const beds = surfaceNearCode(ground, new Set(['layered']), 'soil');
  expect(beds).toContain('fn jointDepthM(');
  expect(beds).not.toContain('fn hexColumns(');
  const sediment = surfaceNearCode(ground, new Set(['grains']), 'soil');
  expect(sediment).not.toContain('fn throughRock(');
  expect(sediment).not.toContain('fn scratchCuts(');
  expect(surfaceNearCode(ground, new Set(['grains', 'layered']), 'soil')).toContain('fn throughRock(');
  validateWgsl('mud', surfaceNearCode(ground, new Set(['courses']), 'soil'));
});

it('keeps vertex declarations out of fragment modules and rejects a missing view export', async () => {
  const { reachableShader } = await import('../../../../../../src/engine/render/matter/surface/reachable');
  expect(() => reachableShader('fn renamed() {}', ['clip'])).toThrow('Export the requested shader declaration clip');
  for (const target of ['triangles', 'soil'] as const) {
    const code = surfaceFarCode(materialFrame(), target);
    expect(code).not.toContain('@vertex');
    expect(code).not.toContain('fn apartM');
    expect(code.includes('fn sampleGround(')).toBe(target !== 'triangles');
    expect(code.includes('fn sampleTriangle(')).toBe(target !== 'soil');
  }
});

it('reads standing shade on soil, triangle and inspection fragments only', () => {
  const ground = materialFrame();
  for (const target of ['soil', 'triangles'] as const) {
    for (const code of [surfaceFarCode(ground, target), surfaceNearCode(ground, new Set(['crystal']), target), surfaceReadCode(ground, undefined, target)]) {
      validateWgsl('standing-' + target, code);
      expect(code).toContain('@group(2) @binding(1) var shadeDepth');
      expect(code).toContain('textureSampleCompareLevel');
      expect(code.includes('shadeShare(pages[page].frame')).toBe(target !== 'triangles');
      expect(code.includes('shadeShare(p.frame')).toBe(target !== 'soil');
    }
  }
  for (const code of [surfaceSkyCode(), surfaceVertexCode()]) expect(code).not.toContain('shadeDepth');
});
