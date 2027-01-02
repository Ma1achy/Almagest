import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { able, runNative } from '../../../helpers/native';
import { SHEETS } from '../../../../../src/engine/render/matter/panels.dev';
import { sheetJob } from '../../../../../src/session/substances/sheet.dev';
import { valueOf } from '../../../names/value';

function pixels(name: string, px: number, counted: boolean) {
  const job = valueOf(sheetJob({ ...SHEETS[name]!, px }, counted));
  const code = job.shader.replace('id: vec3u) {', `linear: vec3u) {
    let id = vec3u(linear.x % ${px}u, linear.x / ${px}u % ${px}u, linear.x / ${px * px}u);`);
  const count = px * px * job.panels.length;
  const out = runNative(code, [Uint32Array.from(job.tableU32), Float32Array.from(job.givenF32), new Float32Array(job.outputFloats)], count);
  return { rgb: out.slice(0, 3 * count), work: out.slice(3 * count), panels: job.panels };
}

it.runIf(able)('counts material lattice evaluations per pixel without changing the picture', () => {
  const plain = pixels('coast', 4, false);
  const counted = pixels('coast', 4, true);
  expect(plain.work).toHaveLength(0);
  expect(counted.rgb).toEqual(plain.rgb);
  expect(counted.work).toHaveLength(counted.rgb.length / 3);
  expect(counted.work[0]).toBeGreaterThan(counted.work[48]!);
});

const target = process.env.MATTER_PROOF;
if (target) for (const name of process.env.MATTER_VIEWS!.split(',')) {
  it.runIf(able)('records the live material shader and work for ' + name, () => {
    const px = Number(process.env.MATTER_PX);
    const { rgb, work, panels } = pixels(name, px, true);
    expect(rgb.every(Number.isFinite)).toBe(true);
    const summary = panels.map(({ label }, i) => ({
      label, hashes: work.subarray(px * px * i, px * px * (i + 1)).reduce((a,b) => a + b) / (px * px),
    }));
    writeFileSync(target + name + '.json', JSON.stringify(summary));
    writeFileSync(target + name + '.rgb', Uint8Array.from(rgb, x => Math.round(255 * x)));
  });
}

it.runIf(able)('counts both material samples and the eight terrain corners for a fracture noise sample', () => {
  const job = valueOf(sheetJob({ ...SHEETS.coast!, px: 1 }, true));
  const code = job.shader.slice(0, job.shader.indexOf('@compute')) + `
@compute @workgroup_size(1) fn main() {
  let h = mh(1, 2, 3, 4u);
  let value = terrainNoise(vec3f(0.25), h);
  out[0] = f32(materialHashes);
  out[1] = value;
}`;
  const out = runNative(code, [Uint32Array.from(job.tableU32), Float32Array.from(job.givenF32), new Float32Array(2)], 1);
  expect(out[0], 'Count both lattice paths at their shared hash function.').toEqual(9);
});
