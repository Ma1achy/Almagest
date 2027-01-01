import { expect, it } from 'vitest';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { groundPhaseWgsl } from '../../../../../src/engine/render/matter/surface/ground';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { family } from '../../../../../src/engine/simulate/matter/families';
import { SHEETS } from '../../../../../src/engine/render/matter/panels.dev';
import { able, runNative } from '../../../helpers/native';

const code = matterCode() + groundPhaseWgsl + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read> inputs: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> means: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = id.x / 2u;
  let g = inputs[row];
  let wall = g.x > 0.0;
  let n = select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, -1.0, 0.0), wall);
  let fp = select(g.z, g.w, id.x % 2u != 0u);
  var sum = vec4f(0.0);
  for (var k = 0u; k < 1024u; k++) {
    let uv = vec2f(groundPhase(k)) / 4294967296.0;
    let recipe = unpack_material(row);
    let blade = recipe.piece.xy * (uv - vec2f(0.0, 0.5));
    let q = select(100.0 * uv, blade, recipe.family == ${family('leaf')}u);
    let p = select(vec3f(q, 0.0), vec3f(q.x, 0.0, q.y), wall);
    let base = mat_at(row, p, n, fp, Cause(0.0, 0.5, n.z, g.y));
    let skin = matter_skin(surfaceMaterial(recipe, p, n, fp, base));
    // source: da19a2ffa, what passes through a grain of a bed comes back from the bed behind it and is already in what the grain sends; no light comes from behind a bed
    let behind = f32(recipe.family != LOOSE_BED);
    let light = matter_sky(skin, vec3f(3.14159265), n) + behind * matter_sky_behind(skin, vec3f(3.14159265), n);
    sum += vec4f(light, skin.open);
  }
  means[id.x] = sum / 1024.0;
}`;

it.runIf(able)('measures the same ground beneath near and far pixels for every material', () => {
  const table = new MatterTable();
  const { panels, px } = SHEETS.all!;
  const inputs = Float32Array.from(panels.flatMap(({ row, wall, age }) => {
    table.add(row);
    return [+wall, age, .05 / px, 100 / px];
  }));
  const means = runNative(code, [table.words(EYE), inputs, new Float32Array(8 * panels.length)], 2 * panels.length);
  for (const [i, panel] of panels.entries()) {
    const near = means.slice(8 * i, 8 * i + 4), far = means.slice(8 * i + 4, 8 * i + 8);
    // source: observed maxima on the 43 reference panels with this sequence, 0.018 in linear light and 0.038 in sky access, rounded up
    for (let band = 0; band < 3; band++) expect(Math.abs(near[band]! - far[band]!), panel.label).toBeLessThan(.02);
    expect(Math.abs(near[3]! - far[3]!), panel.label).toBeLessThan(.04);
  }
});

it.runIf(able)('keeps mean reflected light and sky access through consecutive doublings of pixel width', () => {
  const table = new MatterTable();
  const { panels } = SHEETS.all!;
  const sizes = 26;
  const inputs = Float32Array.from(panels.flatMap(({ row, wall, age }) => {
    table.add(row);
    return [+wall, age, .000125, 0];
  }));
  const sweep = code.replace('id.x / 2u', 'id.x / ' + sizes + 'u')
    .replace('select(g.z, g.w, id.x % 2u != 0u)', 'g.z * exp2(f32(id.x % ' + sizes + 'u))');
  const count = sizes * panels.length;
  const means = runNative(sweep, [table.words(EYE, 'surface'), inputs, new Float32Array(4 * count)], count);
  for (const [i, panel] of panels.entries()) {
    for (let k = 1; k < sizes; k++) for (let channel = 0; channel < 4; channel++) {
      const index = (sizes * i + k) * 4 + channel;
      const change = Math.abs(means[index]! - means[index - 4]!);
      expect.soft(change, panel.label + ' ' + k + ' ' + channel).toBeLessThan(channel === 3 ? .04 : .02);
    }
  }
});
