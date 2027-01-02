import { grains } from '../../../../../src/engine/simulate/matter/families/grains';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { it, expect } from 'vitest';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { groundPhaseWgsl } from '../../../../../src/engine/render/matter/surface/ground';
import { fragments, sections } from '../../../../../src/engine/simulate/matter/sections';
import { able, runNative } from '../../../helpers/native';

it.runIf(able)('packs a second course behind the gaps with outlines determined by fracture', () => {
  const table = new MatterTable();
  for (const rock of [sections.granite,sections.flint,sections.slate]) table.add(fragments(rock));
  const shader = matterCode() + groundPhaseWgsl + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3f(vec2f(groundPhase(id.x)) * (5.0 / 4294967296.0),0);
  var hits = vec3u(0);
  var floorShare = 0.0;
  for (var i = 0u; i < 3u; i++) {
    let m = mat_at(i,p,vec3f(0,0,1),0.0001,Cause(0,0.5,1,0.3));
    hits[i] = grainId;
    if (grainRank < 0.0) { floorShare += 1.0 / 3.0; }
  }
  result[id.x] = vec4f(floorShare,select(vec3f(0),vec3f(1),hits != hits.yzx));
}`;
  const values = runNative(shader,[table.words(EYE,'surface'),new Float32Array(32768)],8192);
  const mean = (k: number) => values.filter((_,i) => i%4 === k).reduce((a,b) => a+b)/8192;
  expect.soft(mean(0)).toBeLessThan(.09);
  for (const k of [1,2,3]) expect.soft(mean(k)).toBeGreaterThan(.1);
});

it.runIf(able)('matches the unresolved contact area to the projected area of the upper course', () => {
  const table = new MatterTable();
  for (const make of [KINDS.shingle,KINDS.scree,KINDS.gravel,KINDS.soil]) table.add(make());
  // source: grains.ts, the loop that lays the grains, after the one that reckons their mean
  const loops = matterCode().split('level < bed.count');
  expect(loops).toHaveLength(3);
  const shader = loops[0] + 'level < bed.count' + loops[1] + 'level < 1u' + loops[2] + groundPhaseWgsl + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec2f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3f(vec2f(groundPhase(id.x)) * (20.0 / 4294967296.0),0);
  let m = mat_at(id.x / 16384u,p,vec3f(0,0,1),0.0001,Cause(0,0.5,1,0.3));
  result[id.x] = vec2f(select(0.0,1.0,grainRank >= 0.0),1.0 - grainGap);
}`;
  const values = runNative(shader,[table.words(EYE,'surface'),new Float32Array(131072)],65536);
  for (let i = 0; i < 4; i++) {
    const mean = (k: number) => values.slice(i*32768,(i+1)*32768).filter((_,j) => j%2 === k).reduce((a,b) => a+b)/16384;
    expect.soft(mean(1),String(mean(0))).toBeCloseTo(mean(0),1);
  }
});

it.runIf(able)('retains gravel contrast at one clast per pixel and different bars beyond the last visible stone', () => {
  const table = new MatterTable();
  const rows = [KINDS.gravel(), KINDS.shingle(), KINDS['seabed sand'](), KINDS.soil()];
  for (const row of rows) table.add(row);
  const shader = matterCode() + groundPhaseWgsl + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3f(vec2f(groundPhase(id.x)) * (60.0 / 4294967296.0),0);
  var row = unpack_material(id.x / 4096u);
  row.transportMS = vec3f(1,0,0);
  let n = vec3f(0,0,1);
  let c = Cause(0,0.5,1,0);
  let middle = mat_young(row,p,n,8.0/256.0,c);
  let distant = mat_young(row,p,n,60.0/256.0,c);
  result[id.x] = vec4f(middle.n.x, distant.n.xy, heightM);
}`;
  const values = runNative(shader,[table.words(EYE,'surface'),new Float32Array(65536)],16384);
  const read = (i: number,k: number) => values.slice(i*16384,(i+1)*16384).filter((_,j) => j%4 === k);
  const rms = (x: Float32Array) => Math.sqrt(x.reduce((a,b) => a+b*b,0)/x.length);
  expect.soft(rms(read(0,0))).toBeGreaterThan(.12);
  expect.soft(rms(read(3,2))).toBeLessThan(.07);
  for (const [index,row] of rows.entries()) {
    expect.soft(rms(read(index,1)),row.design).toBeGreaterThan(.015);
    expect.soft(rms(read(index,3)),row.design).toBeGreaterThan(.005);
  }
});

it.runIf(able)('keeps stones on the fine side of the bar and channels wider than a single sorting patch', () => {
  const table = new MatterTable();
  table.add(KINDS.gravel());
  const shader = matterCode() + groundPhaseWgsl + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec2f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3f(vec2f(groundPhase(id.x)) * (60.0 / 4294967296.0),0);
  var row = unpack_material(0u);
  row.transportMS = vec3f(1,0,0);
  row.shoreGrade = -1.0;
  let n = vec3f(0,0,1);
  let c = Cause(0,0.5,1,0);
  let middle = mat_young(row,p,n,8.0/256.0,c);
  let far = mat_young(row,p,n,repeatLayer(row,0u).changeM,c);
  result[id.x] = vec2f(length(middle.n.xy), length(far.n.xy));
}`;
  const data = runNative(shader,[table.words(EYE,'surface'),new Float32Array(8192)],4096);
  const rms = (k: number) => Math.sqrt(data.filter((_,j) => j%2 === k).reduce((a,b) => a+b*b,0)/4096);
  expect.soft(rms(0)).toBeGreaterThan(.12);
  expect.soft(rms(1)).toBeGreaterThan(.015);
});

it.runIf(able)('allows ripple crests to end in pairs of oppositely oriented forks in one current', () => {
  const table = new MatterTable();
  table.add(KINDS['seabed sand']());
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  var row = unpack_material(0u);
  row.transportMS = vec3f(1,0,0);
  let p = vec2f(f32(id.x % 256u), f32(id.x / 256u)) * row.own[4] / 12.0;
  let wave = rippleProfile(row,p,vec2f(0));
  result[id.x] = atan2(wave.z,wave.w);
}`;
  const phase = runNative(shader,[table.words(EYE,'surface'),new Float32Array(65536)],65536);
  let positive = 0, negative = 0;
  for (let y = 0; y < 255; y++) for (let x = 0; x < 255; x++) {
    const i = 256*y+x;
    const loop = [i,i+1,i+257,i+256,i];
    let turns = 0;
    for (let k = 0; k < 4; k++) {
      const d = phase[loop[k+1]!]! - phase[loop[k]!]!;
      turns += Math.round(d / (2 * Math.PI));
    }
    if (turns > 0) positive++;
    if (turns < 0) negative++;
  }
  expect.soft(positive).toBeGreaterThan(0);
  expect.soft(negative).toBeGreaterThan(0);
});

it('keeps projected size, contact area and resolved stone geometry on one calibration', () => {
  const source = grains.wgsl.split('fn stone_at(')[1]!;
  expect.soft(source, 'Use the common mean radius for each projected and resolved size.').not.toMatch(/\b0\.39\b/);
  expect.soft(source, 'Read the isolated footprint from the shared area calibration.').not.toMatch(/\b0\.456\b/);
});

it.runIf(able)('loses ripple relief where sand slides, with no grain-size switch at a twentieth of a pitch', () => {
  const table = new MatterTable();
  const sand = KINDS['seabed sand'](1);
  const code = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec2f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  var row = unpack_material(0u);
  let slope = 0.5 + 0.025 * f32(id.x % 5u);
  let normal = normalize(vec3f(0, -slope, 1));
  let p = vec3f(0.589, 0.258, 0);
  let cause = Cause(0, 0.5, normal.z, 0.3);
  row.piece.x = row.own[4] * select(0.049, 0.051, id.x >= 5u);
  let wet = mat_young(row, p, normal, 0.001, cause);
  let first = heightM;
  row.own[5] = 0.0;
  let flatBed = mat_young(row, p, normal, 0.001, cause);
  result[id.x] = vec2f(first - heightM, length(wet.n - flatBed.n));
}`;
  table.add(sand);
  const data = runNative(code, [table.words(EYE, 'surface'), new Float32Array(20)], 10);
  // source: land-kinds/matter.ts sand at (0.589, 0.258), slope 0.5 to 0.6, normalised by the height change at 0.5.
  const fractions = [1, .84375, .5, .15625, 0];
  expect(Math.abs(data[0]!)).toBeGreaterThan(1e-6);
  for (let i = 0; i < 10; i++) {
    expect(data[2 * i]! / data[0]!).toBeCloseTo(fractions[i % 5]!, 4);
    if (i % 5 === 4) expect(data[2 * i + 1]).toBe(0);
  }
});
