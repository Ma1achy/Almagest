import { tape } from '../tape';
// Small seeded draws for scene layout on the CPU.
export function random(seed: number) {
  let s = seed>>>0;
  let n = 0;
  return () => { s = s+0x6d2b79f5>>>0; let t = Math.imul(s^s>>>15, 1|s); t = t+Math.imul(t^t>>>7, 61|t)^t; const v = ((t^t>>>14)>>>0)/4294967296; return tape ? tape.draw('scene.random', seed+':'+n++, v) : v; };
}
export const gaussian = (u: () => number) => Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u());
