import type { Vector3 } from '../../../../core/math/vec';
import { broken } from '../../../../core/result';

export const withinViews = ['light', 'diffuse', 'radius', 'thickness', 'side', 'off'] as const;

export interface WithinHit {
  readonly diffuseWm2Sr: Vector3;
  readonly radiusPx: Vector3;
  readonly pixelM: number;
  readonly thicknessM: number;
  readonly side: 'front' | 'rear';
  readonly view?: typeof withinViews[number];
}

// source: bfloat16 truncation keeps the binary32 exponent over the full range of projected sizes.
const pairs = { redGreen: [0, 1], bluePitch: [2, 3] } as const;
const shifts = [7, 14, 21] as const;
const maximum = (1 << shifts[0]) - 1;
const viewShift = 4, inside = 4, rear = 8;

export function encodeWithin(hit: WithinHit, reflectedWm2Sr: Vector3) {
  const { radiusPx, thicknessM, pixelM, diffuseWm2Sr, side, view = 'light' } = hit;
  const sizes = new Float32Array([...radiusPx, pixelM]);
  const bits = new Uint32Array(sizes.buffer);
  if (!(sizes[3]! > 0 && Number.isFinite(sizes[3]) && Math.fround(thicknessM) > 0 && Number.isFinite(Math.fround(thicknessM)))) {
    return broken('Supply a positive pixel footprint and surface thickness in metres.');
  }
  let flags = inside | (side === 'rear' ? rear : 0) | (withinViews.indexOf(view) << viewShift);
  for (const [c, shift] of shifts.entries()) {
    const diffuse = Math.fround(diffuseWm2Sr[c]!), total = Math.fround(reflectedWm2Sr[c]!);
    if (!(sizes[c]! >= 0 && Number.isFinite(sizes[c]) && diffuse >= 0 && diffuse <= total && Number.isFinite(total))) {
      return broken('Include the diffuse part in the reflected radiance and supply a finite nonnegative radius.');
    }
    const fraction = total > 0 ? Math.fround(diffuse / total) : 0;
    flags |= Math.round(Math.fround(maximum * fraction)) << shift;
  }
  const word = ([lo, hi]: readonly [number, number]) => ((bits[lo]! >>> 16) | (bits[hi]! & 0xffff0000)) >>> 0;
  return { flags, redGreen: word(pairs.redGreen), bluePitch: word(pairs.bluePitch), thicknessM };
}

export function withinHitCode(): string {
  const word = ([lo, hi]: readonly [number, number]) => '(sizes[' + lo + '] >> 16u) | (sizes[' + hi + '] & 0xffff0000u)';
  return `
struct WithinSurface {
  reflectedWm2Sr: vec3f,
  flags: u32,
  redGreen: u32,
  bluePitch: u32,
  thicknessM: f32,
  transmission: vec3f,
}

fn within_hit(light: WithinLight, sharpWm2Sr: vec3f, pixelM: f32, thicknessM: f32, rearFace: bool, mode: u32) -> WithinSurface {
  let reflected = sharpWm2Sr + light.singleWm2Sr + light.diffuseWm2Sr;
  let sizes = bitcast<vec4u>(vec4f(light.radiusPx, pixelM));
  var flags = ${inside}u | select(0u, ${rear}u, rearFace) | (mode << ${viewShift}u);
  let shifts = vec3u(${shifts.map(i => i + 'u').join(', ')});
  for (var c = 0u; c < 3u; c++) {
    if (reflected[c] > 0.0) {
      let fraction = light.diffuseWm2Sr[c] / reflected[c];
      flags |= u32(floor(${maximum}.0 * fraction + 0.5)) << shifts[c];
    }
  }
  return WithinSurface(reflected, flags, ${word(pairs.redGreen)}, ${word(pairs.bluePitch)}, thicknessM, light.transmission);
}`;
}
