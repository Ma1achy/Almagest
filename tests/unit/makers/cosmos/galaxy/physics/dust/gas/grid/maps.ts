import latticeWgsl from '../../../../../../../../../src/core/random/lattice.wgsl?raw';
import { WgslExec, WgslParser, WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { broken } from '../../../../../../../../../src/core/result';
import { isAccepted } from '../../../../../../../../../src/makers/cosmos/galaxy/generator';
import * as accepted from '../../../../../../../../../src/makers/cosmos/galaxy/generator/gas/maps';
import { DIG_REACH_KPC, GAS_MAP_R, prepareGasMaps, rasterRows } from '../../../../../../../../../src/makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import source from '../../../../../../../../../src/makers/cosmos/galaxy/physics/dust/gas/grid/maps.wgsl?raw';
import { runNative } from '../../../../../../../helpers/native';

const row = new WgslReflect(source).structs.find(s => s.name === 'Row')!;
const word = (field: string) => row.members.find(m => m.name === field)!.offset / 4;
const geometry = word('geom'), emission = word('emission'), corr = word('corr');
const passes = source.slice(source.indexOf('fn digSide'), source.indexOf('}', source.indexOf('fn digLayer')) + 1)
  .replaceAll('@compute @workgroup_size(8, 8)', '').replaceAll('@builtin(global_invocation_id) ', '');
const code = `${latticeWgsl}${source.slice(0, source.indexOf('@group'))}
@group(0) @binding(0) var<storage, read> rows: array<Row>;
@group(0) @binding(1) var<storage, read> weights: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> dig: array<f32>;
${source.slice(source.indexOf('const TURN'), source.indexOf('fn barWeight'))}
${passes}`;

export function gasMaps(gas: Parameters<typeof prepareGasMaps>[0], ctx = gas.frame, n = GAS_MAP_R, columns = n, named = true, emulator: 'native' | 'reflect' = 'native') {
  if (isAccepted(ctx.params)) return accepted.buildGasMaps(gas, ctx, n, columns, named);
  if (columns !== n) broken('Give the gas shader a square grid');
  const { rows, ...header } = prepareGasMaps(gas, ctx, n, n, named);
  const maps = rasterRows(gas, ctx, rows, header, n);
  const radial = new Float32Array(n * row.size / 4);
  rows.forEach((r, i) => {
    const start = i * row.size / 4;
    radial.set([r.r, 0, r.offset, n], start + geometry);
    radial.set([r.digNorm, 1], start + emission);
    radial.set([DIG_REACH_KPC, maps.lnSpan], start + corr + 2);
  });
  const weights = new Float32Array(maps.aux.length);
  for (let i = 0; i < n * n; i++) weights[4 * i + 1] = maps.aux[4 * i + 2]!;
  const leaks = header.leaks.grid, m = Math.sqrt(leaks.length);
  const dig = new Float32Array(2 * leaks.length);
  dig.set(leaks, leaks.length);
  for (const pass of ['digGather', 'digSpread', 'digLayer']) {
    const last = pass === 'digLayer', side = last ? n : m;
    const shader = `${code}
      ${last ? '@group(0) @binding(3) var<storage, read_write> layer: array<f32>;' : ''}
      @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
        let n = ${last ? 'u32(rows[0].geom.w)' : 'digSide()'};
        let at = vec3u(id.x / n, id.x % n, 0u);
        ${last ? 'layer[id.x] = digLayer(rows[at.x], at.xy, n);' : pass + '(at);'}
      }`;
    const buffers = [radial, weights, dig];
    if (last) buffers.push(new Float32Array(n * n));
    const count = side * side;
    let result: Float32Array;
    if (emulator === 'reflect') {
      new WgslExec(new WgslParser().parse(shader)).dispatchWorkgroups('main', [count, 1, 1], { 0: buffers });
      result = buffers.at(-1)!;
    } else {
      result = runNative(shader.replaceAll('arrayLength(&dig)', `${dig.length}u`), buffers, count);
    }
    if (last) result.forEach((x, i) => { maps.aux[4 * i + 1] = x; });
    else dig.set(result);
  }
  return maps;
}
