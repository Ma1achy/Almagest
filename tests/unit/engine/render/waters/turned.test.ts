import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { resolveWgslImports } from '../../../../../src/engine/render/gpu/wgsl-imports.mjs';
import { waterPart } from '../../../../../src/engine/render/waters/part';
import turned from '../../../../../src/engine/render/waters/turned.wgsl?raw';
import { able, runNative } from '../../../helpers/native';

const shade = resolveWgslImports('src/engine/render/waters/surface/shade.wgsl', file => readFileSync(file, 'utf8'));
const phases = waterPart.modules.find(text => text.startsWith('const WATER_PHASES'))!;
// source: underwater/planet-ocean/src/dive/field.rs Field::new, chlorophyll 0.10, brown matter 0.004, sun 0.809 down in the water, sky 0.03 round, 6 m over a floor of 0.35 and 60 m over a black one: light turned toward the eye for each metre at 456, 531 and 606 nm, looking (azimuth from the sun, height)
const looks = [[180, 60], [180, 20], [180, 0], [180, -20], [0, -80], [0, -20], [0, 0], [0, 20], [90, 0]] as const;
const solved = [
  { deepM: 6, zM: 1, unit: [7.76e-4, 4.84e-4, 2.77e-4], share: [[4.00, 3.69, 3.44, 4.15, 4.71, 4.33, 4.91, 9.03, 3.38], [4.46, 2.67, 2.25, 3.16, 4.26, 3.43, 3.98, 9.56, 2.26], [4.58, 1.00, 0.84, 0.98, 1.20, 1.26, 2.62, 9.13, 0.88]] },
  { deepM: 6, zM: 4, unit: [7.05e-4, 4.01e-4, 1.17e-4], share: [[4.27, 3.80, 3.94, 4.98, 5.39, 5.18, 5.65, 10.10, 3.93], [4.73, 2.79, 2.97, 4.68, 5.71, 4.97, 4.94, 10.71, 3.02], [4.91, 1.13, 1.11, 1.87, 3.04, 2.16, 2.98, 9.87, 1.17]] },
  { deepM: 60, zM: 4, unit: [7.05e-4, 4.01e-4, 1.17e-4], share: [[3.44, 1.82, 1.79, 1.81, 1.40, 2.10, 3.60, 8.15, 1.75], [4.06, 1.32, 1.19, 1.24, 0.99, 1.56, 3.19, 9.25, 1.23], [4.83, 1.00, 0.82, 0.89, 0.76, 1.18, 2.70, 9.78, 0.88]] },
];

it.runIf(able)('turns light toward the eye as the solved layers of the old sea do', () => {
  const rays = looks.map(([az, up]) => { const a = az * Math.PI / 180, h = up * Math.PI / 180; return `vec3f(${Math.cos(a) * Math.cos(h)}, ${Math.sin(a) * Math.cos(h)}, ${Math.sin(h)})`; });
  const mu = 0.809, airX = Math.sqrt(1 - mu * mu) * 1.34, high = Math.sqrt(1 - airX * airX);
  const cases = solved.map(({ deepM, zM }) => `vec2f(${deepM}, ${zM})`);
  const out = runNative(`${shade}\n${phases}\n${turned}
@group(0) @binding(0) var<storage, read_write> result: array<vec4f>;
var<private> rays: array<vec3f, ${rays.length}> = array(${rays.join(', ')});
var<private> places: array<vec2f, ${cases.length}> = array(${cases.join(', ')});
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let up = vec3f(0.0, 0.0, 1.0);
  let place = places[id.x / ${rays.length}u];
  let sun = vec3f(${airX}, 0.0, ${high});
  let w = WaterAt(up, place.x, up, 0.0, sun, 1.34, vec3f(${mu / high} / (1.0 - fresnel(${high}, 1.34))), 0.0, vec3f(0.1), 0.0, water_even_loss(vec3f(0.0262, 0.0505, 0.2334)), 0.0, vec3f(0.0));
  let turns = WaterTurns(vec3f(0.00434, 0.00225, 0.00127), vec3f(0.0868, 0.0745, 0.0653));
  let shone = water_shone(w, 1.0);
  let here = water_source(w, turns, shone, rays[id.x % ${rays.length}u], place.y, 1.0);
  result[id.x] = vec4f(here * exp(-water_loss_depth(w.loss, place.y / shone.downCos)), 0.0);
}`, [new Float32Array(4 * rays.length * cases.length)], rays.length * cases.length);
  const off: number[] = [], said: string[] = [];
  solved.forEach(({ deepM, zM, unit, share }, k) => share.forEach((row, band) => row.forEach((value, i) => {
    const ratio = out[4 * (k * looks.length + i) + band]! / (value * unit[band]!);
    off.push(Math.log(ratio));
    said.push(`${deepM}/${zM}/${band}/${looks[i]!.join(',')} ${ratio.toFixed(2)}`);
  })));
  const mean = off.reduce((a, b) => a + b, 0) / off.length, spread = Math.sqrt(off.reduce((a, b) => a + (b - mean) ** 2, 0) / off.length);
  expect(Math.abs(mean), said.join('; ')).toBeLessThan(0.15);
  expect(spread, said.join('; ')).toBeLessThan(0.25);
});
