export function gone(s: number, total: number, near: number, stop: number) {
  const a = Math.log(near / (total + stop)), b = Math.log((total + near) / stop), e = Math.exp(a + (b - a) * s);
  return Math.min(total, Math.max(0, (e * (total + stop) - near) / (1 + e)));
}
