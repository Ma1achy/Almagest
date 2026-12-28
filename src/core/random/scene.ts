import { tape } from '../tape/record';
import { mulberry32 } from './mulberry';

export function random(seed: number) {
  const draw = mulberry32(seed);
  let n = 0;
  return () => {
    const value = draw();
    return tape ? tape.draw('scene.random', seed + ':' + n++, value) : value;
  };
}

export const gaussian = (u: () => number) => Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u());
