import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import { paths } from '../../../../../src/core/physics/light/lens/bent-paths';
import numbersWgsl from '../../../../../src/core/math/numbers.wgsl?raw';
import pathsWgsl from '../../../../../src/engine/render/light/lens/path/paths.wgsl?raw';
import bentHost from '../../../../../src/kinds/cosmos/black-hole/bent-host.wgsl?raw';
import type { DiscTables } from '../../../../../src/kinds/cosmos/black-hole/core';
import discWgsl from '../../../../../src/kinds/cosmos/black-hole/disc.wgsl?raw';
import kindWgsl from '../../../../../src/kinds/cosmos/black-hole/kind.wgsl?raw';
import { HEAD, ROW, rowsWgsl } from '../../../../../src/kinds/cosmos/black-hole/disc/rows';
import { runNative } from '../../../helpers/native';

const SECOND = 1n << 32n;

const marchShader = `
const HD_WHOLE = true;
const HD_FED = false;
${kindWgsl.slice(0, kindWgsl.indexOf('@group(0) @binding(1)'))}
@group(0) @binding(1) var<storage, read> planck_rows: array<vec4f>;
@group(0) @binding(2) var<storage, read> path_table: array<vec4f>;
@group(0) @binding(3) var<storage, read> path_all: array<f32>;
@group(0) @binding(4) var<storage, read> rays: array<vec4f>;
@group(0) @binding(5) var<storage, read> head: array<f32>;
@group(0) @binding(6) var<storage, read_write> out: array<vec4f>;
fn planck(lt: f32) -> vec3f { let n = head[0]; let x = clamp((lt - 5.703782474656201) / 13.815510557964274 * (n - 1.0), 0.0, n - 1.001); let i = u32(x); return exp(mix(planck_rows[i].xyz, planck_rows[i + 1u].xyz, fract(x))); }
fn store_cells(row: u32) -> vec3f { return vec3f(1.0); }
fn store_age(row: u32, uvw: vec3f) -> f32 { return 0.0; }
fn store_read(row: u32, at: vec3f, cells: f32) -> vec4f { return vec4f(0.0); }
${rowsWgsl}
${numbersWgsl}
${discWgsl}
${pathsWgsl.replace(/@group\(0\) @binding\([45]\)[^\n]*\n/g, '')}
${bentHost.slice(0, bentHost.indexOf('@group(0) @binding(6)'))}
var<private> view: View;
${bentHost.slice(bentHost.indexOf('const RAYS_RING'), bentHost.indexOf('fn look('))}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let e = rays[2u * id.x];
  let d = rays[2u * id.x + 1u];
  view.eye = e.xyz; view.reach = e.w; view.pixel = head[1]; view.step = head[2]; view.depth = head[3]; view.row = 0u; view.finest = 1.0;
  let r = one(vec2u(id.x, 0u), d.xyz);
  out[id.x] = vec4f(r.light, r.through);
}`;

export function marchDisc(
  disc: DiscTables,
  outerRg: number,
  eye: readonly [number, number, number],
  dirs: readonly Vector3[],
  planck: Float32Array,
  options: { timeRg?: number; step?: number; depth?: number; pixel?: number } = {},
): Float32Array {
  const allRows = new Float32Array(ROW.all * 4);
  allRows.set(disc.rows(), 0);
  allRows[HEAD.indexOf('contrast')] = 1;
  const ticks = BigInt(Math.round((options.timeRg ?? 1e5) * disc.unitS * 1024)) * (SECOND / 1024n);
  allRows.set(disc.clocks(ticks), ROW.clocks * 4);
  allRows.set(disc.law(), ROW.law * 4);
  const r0 = Math.hypot(...eye), { table, all } = paths(r0, 256, 128), reach = 1.5 * outerRg;
  const rays = Float32Array.from(dirs.flatMap(d => [eye[0], eye[1], eye[2], reach, d[0], d[1], d[2], 0]));
  const head = Float32Array.of(planck.length / 4, options.pixel ?? 0, options.step ?? 0.5, options.depth ?? 0.3);
  return runNative(marchShader, [allRows, planck, table, all, rays, head, new Float32Array(4 * dirs.length)], dirs.length);
}
