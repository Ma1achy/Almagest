import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { childFrame, universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { FlatView } from '../../../../../../src/engine/render/debug-picture/view';
import { volumeTiles, type VolumeSpace } from '../../../../../../src/engine/render/volume/march';
import { packRemnantVolume, remnantVolumeCode } from '../../../../../../src/engine/render/volume/march/remnant';
import { valueOf } from '../../../../names/value';

const frame = childFrame(universeFrame(), { id: 'remnant-test', kind: 'body', unitPc: 1 });

function sampleRemnantRays(dustPerUnit: number) {
  const radius = 5.0;
  const vol = packRemnantVolume({
    center: [0, 0, 0],
    radius,
    fieldAxis: [0.3, 0.85, 0.43],
    along: 1.15,
    slope: 0.06,
    behind: 0.055,
    strandAmp: 0.85,
    dustPerUnit,
    o3Rgb: [0.18, 0.82, 0.96],
    haRgb: [0.95, 0.24, 0.16],
    s2Rgb: [0.78, 0.14, 0.08],
    smoothGlow: 0.05,
    shellThick: 0.12,
    seed: 19,
  });
  const eye: [number, number, number] = [0, 0, 22];
  const view = new FlatView();
  view.rows.next();
  view.rows.floats.set([...eye, 2 / 32, 0, 0, 0, -2 / 32, 1, 0, 0, 32, 0, 1, 0, 1, 0, 0, 1, 0]);
  const space: VolumeSpace = { cell: [0, 0, 0], frame, volumes: [vol] };
  const tiled = valueOf(volumeTiles([space], view, 32, 32, 1, 16, 1e7));

  const code = remnantVolumeCode() + `
@group(0) @binding(14) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn probeRemnant() {
  let centerRay = normalize(vec3f(0.0, 0.0, -1.0));
  let limbRay = normalize(vec3f(4.8, 0.0, -22.0));
  let missRay = normalize(vec3f(18.0, 0.0, -22.0));
  let c = marchVolume(0u, centerRay, 0.002, 0.5, 1e30);
  let l = marchVolume(0u, limbRay, 0.002, 0.5, 1e30);
  let m = marchVolume(0u, missRay, 0.002, 0.5, 1e30);
  out[0] = vec4f(c.light, c.transmission.x);
  out[1] = vec4f(f32(c.steps), f32(c.mediumReads), f32(c.shadowSteps), c.firstM);
  out[2] = vec4f(l.light, l.transmission.x);
  out[3] = vec4f(f32(l.steps), f32(l.mediumReads), f32(l.shadowSteps), l.firstM);
  out[4] = vec4f(m.light, m.transmission.x);
  out[5] = vec4f(f32(m.steps), f32(m.mediumReads), 0.0, 0.0);
}`;
  const out = new Float32Array(24);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('probeRemnant', 1, {
    0: {
      4: tiled.data[0]!, 5: tiled.data[1]!, 6: tiled.data[2]!, 7: tiled.data[3]!, 8: tiled.data[4]!,
      9: tiled.extras[0]!, 14: out,
    },
  });
  return {
    center: { rgb: [out[0]!, out[1]!, out[2]!], t: out[3]!, steps: out[4]!, reads: out[5]! },
    limb: { rgb: [out[8]!, out[9]!, out[10]!], t: out[11]!, steps: out[12]!, reads: out[13]! },
    miss: { rgb: [out[16]!, out[17]!, out[18]!], t: out[19]!, steps: out[20]! },
  };
}

it('marches a supernova remnant shell with unchanged march.wgsl, limb-brightening and zero miss cost', () => {
  const thin = sampleRemnantRays(0);
  const centerLum = thin.center.rgb[0]! + thin.center.rgb[1]! + thin.center.rgb[2]!;
  const limbLum = thin.limb.rgb[0]! + thin.limb.rgb[1]! + thin.limb.rgb[2]!;
  expect(centerLum).toBeGreaterThan(0.1);
  expect(limbLum).toBeGreaterThan(centerLum * 1.4);
  expect(thin.center.t).toBeCloseTo(1, 5);
  expect(thin.miss.steps).toBe(0);
  expect(thin.miss.rgb).toEqual([0, 0, 0]);
  expect(thin.center.steps).toBeLessThan(140);

  const dusty = sampleRemnantRays(0.8);
  expect(dusty.limb.t).toBeLessThan(0.99);
});
