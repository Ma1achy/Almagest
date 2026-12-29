// Small seeded draws for scene layout on the CPU.
export { mulberry as random } from '../../core/stirs';
export const gaussian = (u: () => number) => Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u());
