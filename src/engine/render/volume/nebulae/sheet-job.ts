import noise from '../../../../core/random/lattice-noise.wgsl?raw';
import lattice from '../../../../core/random/lattice.wgsl?raw';
import { aroundRows, paces } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/surroundings';
import { SHOCK_WGSL } from '../../../../makers/cosmos/galaxy/physics/remnant/shock';
import { ShellKind, type Shell } from '../../../../makers/cosmos/galaxy/physics/remnant/shells';
import build from './shaders/sheet-build.wgsl?raw';

// source: e0d9805e3 kinds/remnant/maps.gpu.ts, with fewer of each, so that all maps stay under half of the smallest storage binding; the widest takes 18 MB
export const SHEET_SIZES = [{ n: 512, count: 1, px: 80 }, { n: 256, count: 4, px: 36 }, { n: 128, count: 12, px: 14 }, { n: 64, count: 60, px: 3 }] as const;
export const shapeSize = (n: number) => n >= 256 ? 2 * n : n;
export const shapeBox = (n: number) => [shapeSize(n) * 1.5 + 4, shapeSize(n) + 6] as const;
export const lightBox = (n: number) => [n * 2.5 + 6, n + 6] as const;
export const shapeRow = (n: number) => Math.ceil(shapeBox(n)[0] / 32) * 32;
export const lightRow = (n: number) => Math.ceil(lightBox(n)[0] / 32) * 32;
export const shapeWords = (n: number) => 2 * shapeRow(n) * shapeBox(n)[1];
export const lightWords = (n: number) => 2 * lightRow(n) * lightBox(n)[1];
export const sheetSteps = (n: number) => n >= 256 ? 72 : 40;
export const sheetFront = (n: number) => n >= 256 ? 128 : 64;
export const workFloats = (n: number) => {
  const side = shapeSize(n);
  return Math.ceil(6 * sheetFront(n) ** 2 + 16 * side + 4 / 3 * side * side + 28 / 3 * n * n) + 64;
};
export const SHEET_STATE = 16;
export const JOB_ROWS = 16;
export const JOB_BYTES = 16 * JOB_ROWS;
export const sheetBuildCode = () => [lattice, noise, SHOCK_WGSL, build].join('\n');

const isFront = (kind: number) => kind !== ShellKind.EJECTA && kind !== ShellKind.THREADS && kind !== ShellKind.BOW;

export const ENTRIES = ['rb_mean', 'rb_init', 'rb_push', 'rb_grow', 'rb_ease', 'rb_sum_depth', 'rb_calm', 'rb_calmed', 'rb_cut', 'rb_shape', 'rb_sum_shape', 'rb_mean_shape', 'rb_norm_shape', 'rb_mip_shape', 'rb_store_shape', 'rb_light', 'rb_tidy', 'rb_sum_light', 'rb_total', 'rb_norm', 'rb_mip', 'rb_store'] as const;
export type Entry = (typeof ENTRIES)[number];
export interface SheetPass { readonly entry: Entry; readonly x: number; readonly y: number; readonly block: number }

export function sheetPasses(kind: number, n: number): { shape: SheetPass[]; light: SheetPass[] } {
  const side = shapeSize(n), g = n / 8, f = sheetFront(n) / 8, steps = sheetSteps(n), shape: SheetPass[] = [], light: SheetPass[] = [];
  const add = (to: SheetPass[], entry: Entry, x: number, y: number, block = 0) => to.push({ entry, x, y, block });
  add(shape, 'rb_mean', 1, 1); add(shape, 'rb_init', f, f);
  if (isFront(kind)) {
    for (let s = 0; s < steps; s++) { add(shape, 'rb_push', f, f, s); add(shape, 'rb_grow', f, f, s); add(shape, 'rb_ease', f, f, s); }
    for (let k = 0; k < 4; k++) { add(shape, 'rb_calm', f, f, k); add(shape, 'rb_calmed', f, f, k); }
  }
  add(shape, 'rb_sum_depth', Math.ceil(n / 16), 1); add(shape, 'rb_cut', 1, 1);
  add(shape, 'rb_shape', side / 8, side / 8); add(shape, 'rb_sum_shape', side / 16, 1); add(shape, 'rb_mean_shape', 1, 1); add(shape, 'rb_norm_shape', side / 8, side / 8);
  const shapes = Math.log2(side / 8), lights = Math.log2(n / 8);
  for (let l = 1; l <= shapes; l++) add(shape, 'rb_mip_shape', Math.ceil((side >> l) / 8), Math.ceil((side >> l) / 8), steps + l);
  for (let l = 0; l <= shapes; l++) { const w = Math.ceil(((side >> l) + 2) / 8); add(shape, 'rb_store_shape', w, w, steps + l); }
  add(light, 'rb_light', g, g); add(light, 'rb_tidy', g, g); add(light, 'rb_sum_light', n / 16, 1); add(light, 'rb_total', 1, 1); add(light, 'rb_norm', g, g);
  for (let l = 1; l <= lights; l++) add(light, 'rb_mip', Math.ceil((n >> l) / 8), Math.ceil((n >> l) / 8), steps + l);
  for (let l = 0; l <= lights; l++) { const w = Math.ceil(((n >> l) + 2) / 8); add(light, 'rb_store', w, w, steps + l); }
  return { shape, light };
}

// source: e0d9805e3 kinds/remnant/shell-view.ts phase
export const sheetPhase = (key: number) => [0.6180339, 0.7548777, 0.5698403].map(x => 97 * ((key * x) % 1)) as [number, number, number];

export function sheetBlocks(shell: Shell, n: number, gas: { side: number; halfPc: number }): ArrayBuffer {
  const side = shapeSize(n), steps = sheetSteps(n), blocks = steps + Math.log2(side / 8) + 1;
  const front = isFront(shell.kind) ? paces(shell.around, shell.radiusPc, steps, shell.stretch, shell.axis) : null;
  const speed = front ? shell.speed / (front.v.reduce((a, x) => a + x, 0) / front.v.length) : shell.speed;
  const out = new ArrayBuffer(JOB_BYTES * blocks), floats = new Float32Array(out), words = new Uint32Array(out), phase = sheetPhase(shell.key);
  for (let b = 0; b < blocks; b++) {
    const o = 4 * JOB_ROWS * b;
    floats.set([0, 0, 0, gas.halfPc, ...shell.axis, shell.stretch, ...shell.field, shell.along, ...phase, shell.slope,
      shell.radiusPc, shell.soft, shell.kind === ShellKind.OLD ? shell.nitrogen : shell.cover, speed], o);
    words.set([shell.kind, n, gas.side, Math.min(b, steps), Math.max(0, b - steps), side, steps, sheetFront(n)], o + 20);
    floats.set(aroundRows(shell.around, shell.n, front?.paces[b] ?? 0), o + 28);
  }
  return out;
}
