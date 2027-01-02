// source: cubic Hermite interpolation with zero endpoint derivatives.
export function smoothstep01(start: number, end: number, value: number): number {
  if (start === end) return value >= end ? 1 : 0;
  const t = Math.min(Math.max((value - start) / (end - start), 0), 1);
  return t * t * (3 - 2 * t);
}

// source: minimum transition width of the galaxy generator, formerly smoothstep01.
export function risingRamp(start: number, end: number, value: number) {
  return smoothstep01(0, Math.max(end - start, 1e-6), value - start);
}

// source: cubic Hermite interpolation with zero endpoint derivatives, rounded per f32 operation.
export function hermiteWeightF32(t: number): number {
  const f = Math.fround;
  return f(f(t * t) * f(3 - f(2 * t)));
}
