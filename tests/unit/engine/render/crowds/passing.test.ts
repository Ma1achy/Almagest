import { expect, it } from 'vitest';
import { pickLevels } from '../../../../../src/engine/render/crowds/reference';
import { ALL_CROWD_SWITCHES, NO_PARENT_CELL, type CrowdLodSpec, type CrowdSceneInput } from '../../../../../src/engine/render/crowds/types';
import passing from '../../../../../src/engine/render/crowds/passing.wgsl?raw';
import { rayStartCode, rayStartWords } from '../../../../../src/engine/render/picture/grain/ray-start';
import { able, drawNative } from '../../../helpers/native';
import { runGpuCrowd } from './wgsl-run';
import { evaluateReferenceCrowd } from '../../../../../src/engine/render/crowds/reference';

const lod = (errorM: number, ripe = 1) => ({ key: String(errorM), indexCount: 12, firstIndex: 0, baseVertex: 0, resident: ripe > 0, ripe, errorM, lowerM: 0 }) as unknown as CrowdLodSpec;
const passes = { lodSelect: true, levelsPass: true };
function shares(lods: readonly CrowdLodSpec[], pxPerM: number, switches: { lodSelect: boolean; levelsPass?: boolean } = passes) {
  const out = new Float64Array(lods.length);
  for (const { level, begins, ends } of pickLevels(lods, pxPerM, 1, switches).levels) out[level]! += (ends - begins) / 255;
  return out;
}
const apart = (a: Float64Array, b: Float64Array) => a.reduce((sum, x, i) => sum + Math.abs(x - b[i]!), 0) / 2;

const whole = (a: Float64Array) => Math.abs(a.reduce((sum, x) => sum + x, 0) - 1) < 1e-9;
const errorsM = { 'far apart': [0.01, 0.05, 0.2, 1], 'an oak': [0.0467, 0.101, 0.289, 0.326, 0.6], 'all close': [0.1, 0.112, 0.125, 0.14] };

it.each(Object.entries(errorsM))('gives no level more than a hundredth of the pixels at once while the eye comes nearer, whatever is here, %s', (_, all) => {
  for (let here = 1; here < 2 ** all.length; here++) for (const part of [-1, ...all.keys()]) {
    const lods = all.map((errorM, i) => lod(errorM, i === part ? 0.4 : here >> i & 1));
    const jumps = (switches: typeof passes | { lodSelect: true }) => { let most = 0, was = shares(lods, 0.5, switches), sums = whole(was); for (let k = 0.5; k < 200; k *= 1.001) { const now = shares(lods, k, switches); sums &&= whole(now); most = Math.max(most, apart(was, now)); was = now; } expect(sums).toBe(true); return most; };
    expect(jumps(passes), JSON.stringify({ here, part })).toBeLessThan(0.013);
    if (here === 2 ** all.length - 1 && part < 0) expect(jumps({ lodSelect: true })).toBe(1);
  }
});

it.each(Object.entries(errorsM))('lets a level come in evenly over what stood for it, whatever stands beside, %s', (_, all) => {
  for (let here = 1; here < 2 ** all.length - 1; here++) for (const comes of all.keys()) if (!(here >> comes & 1)) for (let k = 0.5; k < 200; k *= 1.1) {
    const at = (ripe: number) => shares(all.map((e, i) => lod(e, i === comes ? ripe : here >> i & 1)), k);
    let was = at(0), most = 0;
    for (let r = 1; r <= 64; r++) { const now = at(r / 64); most = Math.max(most, apart(was, now)); was = now; }
    expect(most, JSON.stringify({ here, comes, k })).toBeLessThan(0.025);
  }
});

it('draws on the chip the two levels of the reference, each with its share', () => {
  const lods = [0.02, 0.1, 0.11, 0.5, 2.5].map((errorM, i) => lod(errorM, i === 1 ? 0.3 : 1));
  const input = { width: 640, height: 360, nearM: 0.1, targetErrorPx: 1, minSizePx: 1, switches: { ...ALL_CROWD_SWITCHES, occlusionCull: false, levelsPass: true },
    archetypes: [{ key: 'a', emittedWm2Sr: [0, 0, 0], transmission: 0, pointRadiusM: 0, lods }],
    cells: [{ key: 'c', owner: 't', frameIndex: 0, center: [0, 0, 900], radiusM: 1000, parentIndex: NO_PARENT_CELL, ready: true, replaced: false, bornS: 0, growS: 0, coarseLowerM: 0, minPixelSize: 0 }],
    instances: Array.from({ length: 150 }, (_, i) => ({ cellIndex: 0, archetypeIndex: 0, position: [0, 0, 6 * 1.035 ** i], radiusM: 2, scaleM: 1, rotation: [0, 0, 0, 1], reflectance: [0, 0, 0] })),
  } as unknown as CrowdSceneInput;
  const told = (from: { visible: readonly { instanceIndex: number; bucketIndex: number; passing?: { begins: number; ends: number } }[] }) => from.visible.map(v => [v.instanceIndex, v.bucketIndex, v.passing?.begins ?? 0, v.passing?.ends ?? 255].join('/')).sort();
  for (const useIndirectFirstInstance of [true, false]) {
    const chip = runGpuCrowd(input, undefined, 400, { useIndirectFirstInstance }), slow = evaluateReferenceCrowd(input, undefined, 400);
    expect(told(chip)).toEqual(told(slow));
    expect(chip.visible.length).toBeGreaterThan(chip.counts.drawnInstances + 20);
    expect(chip.counts.trianglesDrawn).toBe(4 * chip.visible.length);
    expect(chip.draws.map(d => [d.indexCount, d.instanceCount, d.firstInstance])).toEqual(slow.draws.map(d => [d.indexCount, d.instanceCount, d.firstInstance]));
  }
});

it('draws on the chip the part of a thing that comes or goes, at one level and at two, and two that change places leave no pixel out', () => {
  const lods = [0.02, 0.1, 0.5].map(errorM => lod(errorM)), shares = [0, 0.02, 0.4, 1];
  const cells = shares.flatMap(s => [[0, s], [s, 1]] as const).map((shows, i) => ({ key: 'c' + i, owner: 't', frameIndex: 0, center: [0, 0, 300], radiusM: 1000, parentIndex: NO_PARENT_CELL, ready: true, replaced: false, shows, bornS: 0, growS: 0, coarseLowerM: 0, minPixelSize: 0 }));
  const input = { width: 640, height: 360, nearM: 0.1, targetErrorPx: 1, minSizePx: 1, switches: { ...ALL_CROWD_SWITCHES, occlusionCull: false, levelsPass: true },
    archetypes: [{ key: 'a', emittedWm2Sr: [0, 0, 0], transmission: 0, pointRadiusM: 0, lods }], cells,
    instances: Array.from({ length: 320 }, (_, i) => ({ cellIndex: i % 8, archetypeIndex: 0, position: [0, 0, 6 * 1.1 ** (i >> 3)], radiusM: 2, scaleM: 1, rotation: [0, 0, 0, 1], reflectance: [0, 0, 0] })),
  } as unknown as CrowdSceneInput;
  const told = (from: { visible: readonly { instanceIndex: number; bucketIndex: number; passing?: { begins: number; ends: number } }[] }) => from.visible.map(v => [v.instanceIndex, v.bucketIndex, v.passing?.begins ?? 0, v.passing?.ends ?? 255].join('/')).sort();
  const chip = runGpuCrowd(input, undefined, 400, {}), slow = evaluateReferenceCrowd(input, undefined, 400);
  expect(told(chip)).toEqual(told(slow));
  for (let at = 0; at < 320; at += 2) {
    const steps = new Uint8Array(255);
    for (const { instanceIndex, passing: p } of chip.visible) if (instanceIndex >> 1 === at >> 1) for (let k = p?.begins ?? 0; k < (p?.ends ?? 255); k++) steps[k]!++;
    expect(steps.every(x => x === 1), `pair ${at}`).toBe(true);
  }
});

it.runIf(able)('gives each pixel to one of two levels at every look, and in the mean of eight looks the share that is asked', () => {
  const side = 64, looks = 8;
  const code = passing + rayStartCode.replace('@binding(8)', '@binding(0)') + `
@group(0) @binding(1) var<storage, read> given: array<f32>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let at = grain_ray_start(id.x, id.y % ${side}u, id.y / ${side}u);
  out[id.y * ${side}u + id.x] = f32(passing_shows(passing_word(0u, u32(given[0] * PASSING_STEPS + 0.5)), at)) + 10.0 * f32(passing_shows(passing_word(u32(given[0] * PASSING_STEPS + 0.5), 255u), at));
}`;
  for (const share of [0, 0.1, 0.5, 0.93, 1]) {
    const out = drawNative(code, [rayStartWords(), Float32Array.of(share), new Float32Array(side * side * looks)], [side, side * looks], 1);
    expect(out.every(x => x === 1 || x === 10)).toBe(true);
    let worst = 0, each = 0;
    for (let p = 0; p < side * side; p++) { let coarse = 0; for (let l = 0; l < looks; l++) coarse += Number(out[l * side * side + p] === 1); worst = Math.max(worst, Math.abs(coarse / looks - share)); }
    for (let l = 0; l < looks; l++) { let coarse = 0; for (let p = 0; p < side * side; p++) coarse += Number(out[l * side * side + p] === 1); each = Math.max(each, Math.abs(coarse / side ** 2 - share)); }
    expect(worst, 'in one pixel over the looks').toBeLessThan(1 / looks + .003);
    expect(each, 'over one look').toBeLessThan(.003);
  }
});
