import blur from './blur.wgsl?raw';
import dome from './index.wgsl?raw';
import { marchCode, type Vector3 } from '../sky';

export const DOME = [1024, 256] as const, DOME_LEVELS = 6, DOME_BYTES = 192;
export const domeCode = () => `${marchCode()}\n${dome}`, blurCode = () => blur;
/** Row 0..1 to elevation, rad. */
export const elevation = (v: number) => v * v * Math.PI / 2;
/** Place on the dome, 0..1 both ways, of a direction with z up. */
export const onDome = (d: Vector3): [number, number] => { const a = Math.atan2(d[1], d[0]) / (2 * Math.PI); return [a < 0 ? a + 1 : a, Math.sqrt(Math.atan2(Math.max(d[2], 0), Math.hypot(d[0], d[1])) / (Math.PI / 2))]; };
export function domeLevel(d: Vector3, wide: number, size: readonly [number, number] = DOME, levels = DOME_LEVELS): number {
  const flat = Math.hypot(d[0], d[1]), [, v] = onDome(d), texel = Math.max(2 * Math.PI * flat / size[0], Math.PI * Math.max(v, 0.05) / size[1]); return Math.min(Math.log2(Math.max(wide / texel, 1)), levels - 1.001);
}
export function domeWords(o: { shares: readonly (readonly number[])[]; altKm: number; x: number; y: number }): ArrayBuffer {
  const b = new ArrayBuffer(DOME_BYTES), f = new Float32Array(b); for (let l = 0; l < 10; l++) f.set([o.shares[0]![l]!, o.shares[1]![l]!, o.shares[2]![l]!], 4 * l);
  f.set([o.altKm, DOME[1]], 40); new Uint32Array(b).set([o.x, o.y, DOME[0], DOME[1]], 44); return b;
}
