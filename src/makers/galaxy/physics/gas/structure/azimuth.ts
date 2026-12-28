export const bins = 64;

export const turn = 2 * Math.PI;
export function normalise(a: Float64Array) {
  const mean = a.reduce((s, v) => s + v) / a.length;
  if (!mean) return a.fill(1);
  for (let i = 0; i < a.length; i++) a[i]! /= mean;
}
