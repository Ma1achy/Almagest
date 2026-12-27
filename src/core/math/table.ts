export function interp(x: number, at: readonly number[], v: readonly number[]): number {
  if (x <= at[0]!) return v[0]!;
  const n = at.length;
  if (x >= at[n - 1]!) return v[n - 1]!;
  let i = 1; while (at[i]! < x) i++;
  if (at[i] === x) return v[i]!;
  return v[i - 1]! + (v[i]! - v[i - 1]!) / (at[i]! - at[i - 1]!) * (x - at[i - 1]!);
}
