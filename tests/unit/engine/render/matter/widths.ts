import { runNative } from '../../../helpers/native';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { groundRows, type GroundPlace } from '../../../../../src/engine/render/matter/surface/ground-rows';
import { FAMILIES } from '../../../../../src/engine/simulate/matter/families/index';

export const WIDTHS_M = [.001, .003, .01, .02, .05, .1, .3, 1, 10] as const;
// source: beds of rock lie level, so places at one height would meet only one or two of them
const SPAN_M = 6, DEEP_M = 40, GREEN = { seed: 21, gravity: 9.81, ageGyr: 1, air: true, rainMm: 500 };

type Sent = { name: string; sent: number[][] };

// Light sent back by a flat bed, the mean over many places, by the width of a pixel.
export function lightByWidth(names: readonly string[], wet: number, places: number, world: GroundPlace = GREEN): Sent[] {
  const table = new MatterTable(), count = WIDTHS_M.length;
  const beds = groundRows(names, world).slice(0, names.length).flatMap((row, i) => row ? [{ name: names[i]!, at: table.add(row) }] : []);
  const rows = 1 + Math.max(...beds.map(bed => bed.at));
  const code = matterCode(FAMILIES, undefined, { extras: false, mixed: false, read: false, unresolved: true }) + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let r = unpack_material(id.x / ${count}u);
  let fp = array<f32, ${count}>(${WIDTHS_M.map(w => w.toFixed(5)).join()})[id.x % ${count}u];
  let n = vec3f(0.0, 0.0, 1.0);
  let c = Cause(0.0, 0.5, 1.0, 1.0);
  surfaceWeather = vec2f(${wet.toFixed(3)}, 285.0);
  var sent = vec3f(0.0);
  for (var k = 0u; k < ${places}u; k++) {
    let p = fract(f32(k) * vec3f(0.819172513, 0.671043607, 0.549700478)) * vec3f(${SPAN_M.toFixed(1)}, ${SPAN_M.toFixed(1)}, ${DEEP_M.toFixed(1)});
    var young: Matter;
    if (largestFeatureM(r) <= fp) { young = mat_unresolved(r, p, n, fp); } else { young = mat_young(r, p, n, fp, c); }
    sent += matter_skin(surfaceMaterial(r, p, n, fp, mat_aged(r, young, p, fp, c))).sent;
  }
  result[3u * id.x] = sent.x / ${places}.0; result[3u * id.x + 1u] = sent.y / ${places}.0; result[3u * id.x + 2u] = sent.z / ${places}.0;
}`;
  const out = runNative(code, [table.words(visibleBands, 'surface'), new Float32Array(3 * rows * count)], rows * count);
  return beds.map(({ name, at }) => ({ name, sent: WIDTHS_M.map((_, k) => [...out.subarray(3 * (at * count + k), 3 * (at * count + k) + 3)]) }));
}

// The largest difference between two neighbouring widths, as a share of the light sent back.
export function worstStep(sent: readonly number[][]): { step: number; widthM: number } {
  let step = 0, widthM = 0;
  for (let k = 1; k < sent.length; k++) for (let b = 0; b < 3; b++) {
    const a = sent[k - 1]![b]!, z = sent[k]![b]!, off = Math.abs(z - a) / Math.max(a, z, 1e-6);
    if (off > step) { step = off; widthM = WIDTHS_M[k]!; }
  }
  return { step, widthM };
}
