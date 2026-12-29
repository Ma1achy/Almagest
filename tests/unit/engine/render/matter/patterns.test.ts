import { expect, it } from 'vitest';
import { RECIPES } from '../../../../../src/engine/simulate/matter/kinds';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { groundPhaseWgsl } from '../../../../../src/engine/render/matter/surface/ground';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { able, runNative } from '../../../helpers/native';

const code = matterCode() + groundPhaseWgsl + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read> widths: array<f32>;
@group(0) @binding(2) var<storage, read_write> measurements: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = id.x / 300u;
  let spanM = pow(10.0, f32(id.x / 100u % 3u + 1u));
  let q = vec2f(groundPhase(id.x % 100u + 1u)) * (spanM / 4294967296.0);
  let pitchM = widths[row];
  let offsets = array<vec2f,7>(vec2f(0),vec2f(spanM,0),vec2f(0,spanM),vec2f(pitchM,0),vec2f(0,pitchM),vec2f(pitchM*0.5,0),vec2f(0,pitchM*0.5));
  for (var i = 0u; i < 7u; i++) {
    let p = vec3f(q + offsets[i],0);
    let a = mat_at(row,p,vec3f(0,0,1),pitchM / 16.0,Cause(0.0,0.5,1.0,0.5));
    measurements[id.x * 8u + i] = vec4f(a.n.xy, a.share.w, a.shade + select(heightM / pitchM, 0.0, repeatLayer(unpack_material(row),0u).regularity == 1.0));
  }
  let average = mat_at(row,vec3f(q,0),vec3f(0,0,1),pitchM,Cause(0.0,0.5,1.0,0.5));
  measurements[id.x * 8u + 7u] = vec4f(average.share.w,0,0,0);
}`;

function correlation(a: number[], b: number[]) {
  const centre = (v: number[]) => {
    const mean = v.reduce((x,y) => x + y) / v.length;
    return v.map(x => x - mean);
  };
  const dot = (x: number[], y: number[]) => x.reduce((sum, value, i) => sum + value * y[i]!, 0);
  const x = centre(a), y = centre(b);
  return dot(x, y) / Math.sqrt(dot(x,x) * dot(y,y));
}

const recipes = Object.values(RECIPES).map(make => make(1));
function survey(detail: 'surface' | 'intrinsic') {
  const table = new MatterTable();
  const widths = Float32Array.from(recipes, recipe => {
    table.add(recipe);
    return recipe.layers.relief.pattern === 'ridges' ? recipe.layers.relief.spacingM : recipe.layers.pieces.spacingM;
  });
  const count = recipes.length * 300;
  const values = runNative(code, [table.words(EYE, detail), widths, new Float32Array(count * 32)], count);
  expect(values.every(Number.isFinite)).toBe(true);
  return (row: number, scale: number, channel: number, offset = 0) =>
    Array.from({ length: 100 }, (_, i) => values[((row * 3 + scale) * 100 + i) * 32 + offset * 4 + channel]!);
}

it.runIf(able)('checks one hundred positions per recipe for stamped copies at 10, 100 and 1000 m', () => {
  const read = survey('surface');
  for (const [row, recipe] of recipes.entries()) for (let scale = 0; scale < 3; scale++) {
    for (let channel = 0; channel < 4; channel++) {
      const values = read(row, scale, channel);
      if (Math.max(...values) - Math.min(...values) < .0001) continue;
      const pieces = recipe.layers.pieces;
      const shifts = pieces.pattern === 'scatter' ? 4 : 2;
      for (let offset = 1; offset <= shifts; offset++) {
        if (pieces.regularity === 1 && channel < 3) continue;
        const r = correlation(values, read(row, scale, channel, offset));
        if (Number.isNaN(r)) continue;
        if (offset > 2 && r < correlation(values, read(row, scale, channel, offset + 2))) continue;
        expect.soft(r, [recipe.design, scale, offset, channel].join(' ')).toBeLessThan(.98);
      }
    }
  }
  const copied = read(0, 0, 0);
  expect(correlation(copied, copied)).toBeGreaterThan(.98);
});

it.runIf(able)('breaks the fixed crest direction and sorts clods and beach stones into patches', () => {
  const read = survey('surface'), before = survey('intrinsic');
  for (const [row, recipe] of recipes.entries()) for (let scale = 0; scale < 3; scale++) {
    const direction = (at: typeof read) => {
      const x = at(row, scale, 0), y = at(row, scale, 1);
      const xx = x.reduce((s,v) => s + v*v, 0), yy = y.reduce((s,v) => s + v*v, 0);
      const xy = x.reduce((s,v,i) => s + v*y[i]!, 0);
      return Math.hypot(xx - yy, 2 * xy) / (xx + yy);
    };
    if (['dune sand','seabed sand'].includes(recipe.design)) {
      expect(direction(read)).toBeLessThan(direction(before));
      expect(direction(read)).toBeLessThan(.5);
    }
    if (['shingle','soil'].includes(recipe.design)) {
      expect(direction(read)).toBeLessThan(.5);
      const range = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
      expect(range(read(row, scale, 0, 7))).toBeGreaterThan(range(before(row, scale, 0, 7)));
      const cover = read(row, scale, 2);
      const old = before(row, scale, 2);
      expect(Math.abs(cover.reduce((sum, x, i) => sum + x - old[i]!, 0)) / 100).toBeLessThan(.2);
      expect(correlation(cover, old)).toBeLessThan(.5);
    }
  }
});

it.runIf(able)('lets the artist fix the pitch of beds and masonry independently of piece colour', () => {
  const table = new MatterTable();
  for (const make of [RECIPES.sandstone, RECIPES['laid stone']]) {
    for (const [regularity, colourSpread] of [[1, 0], [1, .25], [0, 0]] as const) {
      const row = make();
      row.layers.pieces.regularity = regularity;
      row.layers.pieces.colourSpread = colourSpread;
      table.add(row);
    }
  }
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> results: array<vec2f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = id.x / 100u;
  var r = unpack_material(row);
  let along = f32(id.x % 100u);
  let bed = row < 3u;
  if (bed) { r.own[6] = 0.0; } else { r.own[5] = 0.0; }
  let p = select(vec3f(along * r.piece.x,0,0.5 * r.piece.y),vec3f(0,0,along * r.piece.y),bed);
  let m = mat_young(r,p,vec3f(0,-1,0),0.0001,Cause(0,1,0,0));
  results[id.x] = vec2f(m.open,m.shade);
}`;
  const values = runNative(shader, [table.words(EYE, 'surface'), new Float32Array(1200)], 600);
  const range = (row: number, channel: number) => {
    const samples = values.slice(row * 200, (row + 1) * 200).filter((_, i) => i % 2 === channel);
    return Math.max(...samples) - Math.min(...samples);
  };
  for (const row of [0,3]) {
    expect(range(row, 0)).toBeLessThan(.001);
    expect(range(row, 1)).toBeLessThan(.001);
    expect(range(row + 1, 0)).toBeLessThan(.001);
    expect(range(row + 2, 0)).toBeGreaterThan(.1);
  }
  expect(range(1, 1)).toBeGreaterThan(.1);
});
