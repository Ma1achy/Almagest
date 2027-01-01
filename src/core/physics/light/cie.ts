// source: Wyman, Sloan & Shirley 2013, JCGT 2(2), CIE 1931 asymmetric Gaussian fit.
import { exp } from '../../math/det.ts';
export function observer(nm: number): [number, number, number] {
  const g = (m: number, a: number, b: number) => {
    const offset = (nm - m) * (nm < m ? a : b);
    return exp(-.5 * (offset * offset));
  };
  return [.362*g(442, .0624, .0374) + 1.056*g(599.8, .0264, .0323) - .065*g(501.1, .049, .0382),
    .821*g(568.8, .0213, .0247) + .286*g(530.9, .0613, .0322),
    1.217*g(437, .0845, .0278) + .681*g(459, .0385, .0725)];
}

export const cie = (um: number) => observer(um * 1000);

// source: IEC 61966-2-1, XYZ to linear sRGB.
export const linearSrgb = [[3.2406, -1.5372, -.4986], [-.9689, 1.8758, .0415], [.0557, -.204, 1.057]] as const;
export function xyzToRgb(xyz: readonly number[]): [number, number, number] {
  const channel = (row: readonly [number, number, number]) => row[0] * xyz[0]! + row[1] * xyz[1]! + row[2] * xyz[2]!;
  return [channel(linearSrgb[0]), channel(linearSrgb[1]), channel(linearSrgb[2])];
}
