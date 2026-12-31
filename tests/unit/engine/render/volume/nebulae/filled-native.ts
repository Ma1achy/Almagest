import { filledBuildCode, fineWords, jobOf, madeFilled, veilWords, workFloats, ENTRIES } from '../../../../../../src/engine/render/volume/nebulae/filled/maps.gpu';
import type { FilledGas } from '../../../../../../src/engine/render/volume/nebulae/filled/gas';
import type { MadeMap } from '../../../../../../src/engine/render/volume/nebulae/maps.gpu';
import { drawNative } from '../../../../helpers/native';

const WORK = 1, CELLS = 2, STATE = 3;
const only = (entry: string) => ENTRIES.reduce((code, other) => other === entry ? code : code.replace(new RegExp(`@compute[^\\n]*\\bfn ${other}\\(`), `fn ${other}(`)
  .replace(new RegExp(`(fn ${other}\\()@builtin\\(global_invocation_id\\) `), '$1'), filledBuildCode());

/** The builder's passes on the processor, one after another, as the chip runs them. */
export function buildFilled(gas: FilledGas, threads = 3): MadeMap {
  const { n, m, own } = gas, word = (x: Float32Array) => new Uint32Array(x.buffer, x.byteOffset, x.length);
  let work: Float32Array = new Float32Array(workFloats(n, m)), cells: Float32Array = new Float32Array(fineWords(n, m) + veilWords(n, m)), state: Float32Array = new Float32Array(8);
  const run = (entry: string, side: number, output: number) => drawNative(only(entry), [jobOf(gas, 0, side), work, cells, state, own], [side, side], threads, output);
  work = run('fb_gas', n, WORK);
  state = run('fb_need', 1, STATE);
  work = run('fb_spend', n, WORK);
  cells = run('fb_light', n + 2, CELLS);
  cells = run('fb_veil', n / 2 + 2, CELLS);
  // the pass of the light also wrote what each direction gives off
  work = run('fb_light', n + 2, WORK);
  state = run('fb_whole', 1, STATE);
  return madeFilled('filled', gas, word(cells), state);
}
