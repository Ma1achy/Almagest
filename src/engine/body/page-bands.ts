import type { Bands } from '../../core/bands';
import { EYE_WAVELENGTHS_UM, CONES } from '../../makers/galaxy/physics/cones';

// source: The lights a screen makes its colours of, by their dominant wavelengths, um: the pages were made to be looked at on one.
/** A screen's red, green and blue as CIE XYZ (IEC 61966-2-1). */
const XYZ = [[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]] as const;
const SCREEN = [0.6114, 0.5491, 0.4643] as const, LAM = [0.61, 0.55, 0.465] as const;
export function pageBands(bands: Bands): number[][] {

  if (bands.channels.every((c, i) => c.length === 1 && Math.abs(c[0]![0] - EYE_WAVELENGTHS_UM[i]!) < 1e-4)) return CONES.map(r => { const v = [0, 1, 2].map(p => r[0]! * XYZ[0]![p]! + r[1]! * XYZ[1]![p]! + r[2]! * XYZ[2]![p]!), all = v[0]! + v[1]! + v[2]!; return v.map(x => x / all); });
  const near = bands.channels.map(c => { const all = c.reduce((a, [, x]) => a + x, 0) || 1; return c.reduce((a, [um, x]) => {
    const l = um / (1 + bands.z), [r, g, b] = LAM, q = l >= r ? [1, 0, 0] : l <= b ? [0, 0, 1] : l > g ? [(l - g) / (r - g), (r - l) / (r - g), 0] : [0, (l - b) / (g - b), (g - l) / (g - b)];
    return a.map((v, i) => v + x / all * q[i]!);
  }, [0, 0, 0]); });

  const curve = bands.channels.map(c => { const all = c.reduce((a, [, x]) => a + x, 0) || 1, wide = Math.max(0.02, ...c.slice(1).map(([um], i) => Math.abs(um - c[i]![0]) / (1 + bands.z))); return SCREEN.map(l => c.reduce((a, [um, x]) => a + x / all * Math.max(0, 1 - Math.abs(um / (1 + bands.z) - l) / wide), 0)); });
  const det = (m: readonly (readonly number[])[]) => m[0]![0]! * (m[1]![1]! * m[2]![2]! - m[1]![2]! * m[2]![1]!) - m[0]![1]! * (m[1]![0]! * m[2]![2]! - m[1]![2]! * m[2]![0]!) + m[0]![2]! * (m[1]![0]! * m[2]![1]! - m[1]![1]! * m[2]![0]!), D = det(curve), top = Math.max(...curve.flat());
  if (!(Math.abs(D) > 1e-4 * top ** 3)) return near;
  const power = [0, 1, 2].map(p => det(curve.map(r => r.map((v, i) => i === p ? 1 : v))) / D);
  return power.every(x => x > 0) ? curve.map(r => r.map((v, p) => v * power[p]!)) : near;
}
