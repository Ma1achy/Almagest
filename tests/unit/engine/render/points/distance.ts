import source from '../../../../../src/engine/render/points/dist.wgsl?raw';
import { broken } from '../../../../../src/core/result';
import { compute } from '../shaders/compute';

export interface DistScale { near: number; p: number; c: number }
export interface DistSoft { light: number; dust: number; lo: number; hi: number; nebula: boolean }
type Point = readonly [number, number, number];

const probe = (body: string, width = 1) => {
  const run = compute(source, body, width);
  return (...input: number[]) => run(Float32Array.from(input));
};
const scalar = (call: string) => {
  const read = probe(`result[0] = f32(${call});`);
  return (...input: number[]) => read(...input)[0]!;
};
const constants = probe('result[0] = DIST_LIGHT; result[1] = DIST_DUST; result[2] = DIST_FAR;', 3)();
export const DIST_LIGHT = constants[0]!, DIST_DUST = constants[1]!, DIST_FAR = constants[2]!;
export const distHard = scalar('dist_hard(given[0])');
export const distNearer = scalar('dist_nearer(given[0], given[1])');
const before = scalar('dist_before(given[0], given[1])');
export const distBefore = (a: number, b: number) => !!before(a, b);
export const distIn = scalar('dist_in(given[0], given[1])');
export const distToDepth = scalar('dist_to_depth(given[0], given[1], given[2])');
export const distFromDepth = scalar('dist_from_depth(given[0], given[1], given[2])');
const moveHit = probe(`
  let hit = dist_hard_move(vec3f(given[0], given[1], given[2]), given[3], vec3f(given[4], given[5], given[6]));
  for (var k = 0u; k < 4u; k++) { result[k] = hit[k]; }`, 4);
export function distHardMove(d: Point, t: number, step: Point) {
  const hit = moveHit(...d, t, ...step);
  return { d: [hit[0]!, hit[1]!, hit[2]!], t: hit[3]! };
}

const scale = (call: string) => {
  const run = probe(`let s = ${call}; result[0] = s.near; result[1] = s.p; result[2] = s.c;`, 3);
  return (...args: number[]): DistScale => {
    const out = run(...args);
    return { near: out[0]!, p: out[1]!, c: out[2]! };
  };
};
const finite = scale('dist_scale(given[0], given[1])');
const open = scale('dist_scale_open(given[0])');
const even = scale('dist_scale_even(given[0], given[1])');
export function distScale(near: number, depth: number) {
  if (!(near > 0 && near < Infinity && depth > 0)) broken('Give a distance scale a positive near end and depth');
  return depth === Infinity ? open(near) : finite(near, depth);
}
export function distScaleEven(near: number, depth: number) {
  if (!(near >= 0 && depth > 0 && near + depth < Infinity)) broken('Give an even distance scale a depth and a finite end');
  return even(near, depth);
}
const row = (s: DistScale) => [s.near, s.p, s.c];
const fields = (v: DistSoft) => [v.light, v.dust, v.lo, v.hi, +v.nebula];
const first = 'DistScale(given[0], given[1], given[2], 0.0)';
const second = 'DistScale(given[4], given[5], given[6], 0.0)';
const scaled = (call: string) => {
  const read = scalar(call);
  return (s: DistScale, ...args: number[]) => read(...row(s), ...args);
};
export const distU = scaled(`dist_u(${first}, given[3])`);
export const distInverse = scaled(`dist_inverse(${first}, given[3])`);
export const distPlace = scaled(`dist_place(${first}, given[3], given[4])`);
const fits = scaled(`dist_fits(${first}, given[3])`);
export const distFits = (s: DistScale, x: number) => !!fits(s, x);
const ahead = scaled(`dist_ahead(${first}, given[3], ${second}, given[7])`);
export const distAhead = (a: DistScale, x: number, b: DistScale, y: number) => ahead(a, x, ...row(b), y);

const readWord = (call: string) => {
  const run = compute(`${source}
    @group(0) @binding(2) var<storage, read_write> packed: array<u32>;`, `packed[0] = ${call};`, 1);
  return (...args: number[]) => {
    const packed = new Uint32Array(1);
    run(Float32Array.from(args), 1, packed);
    return packed[0]!;
  };
};
const halves = (w: number) => [w & 65535, w >>> 16];
const word = '(u32(given[0]) | (u32(given[1]) << 16u))';
const withScale = '(u32(given[3]) | (u32(given[4]) << 16u))';
const pack = readWord(`dist_pack(${first}, DistSoft(given[3], given[4], given[5], given[6], u32(given[7])))`);
export const distPack = (s: DistScale, v: DistSoft) => pack(...row(s), ...fields(v));
const unpack = probe(`let v = dist_unpack(${first}, ${withScale});
  result[0] = v.light; result[1] = v.dust; result[2] = v.lo; result[3] = v.hi; result[4] = f32(v.nebula);`, 5);
export function distUnpack(s: DistScale, w: number): DistSoft {
  const v = unpack(...row(s), ...halves(w));
  return { light: v[0]!, dust: v[1]!, lo: v[2]!, hi: v[3]!, nebula: !!v[4] };
}
const empty = scalar(`dist_empty(${word})`), rank = scalar(`dist_rank(${word})`);
export const distEmpty = (w: number) => !!empty(...halves(w));
export const distRank = (w: number) => rank(...halves(w));
const shown = scaled(`dist_shown(${first}, ${withScale})`);
export const distShown = (s: DistScale, w: number) => shown(s, ...halves(w));
const move = readWord(`dist_move(${first}, (u32(given[7]) | (u32(given[8]) << 16u)), ${second}, given[3])`);
export const distMove = (a: DistScale, w: number, b: DistScale, x: number) => move(...row(a), x, ...row(b), ...halves(w));
const share = scalar('dist_share(DistSoft(given[0], given[1], given[2], given[3], u32(given[4])), given[5])');
export const distShare = (v: DistSoft, x: number) => share(...fields(v), x);
