// source: lensing study masses.py (masses in GM/c^2, bends in rad)
export type Terms = readonly (readonly [w: number, s: number])[];
export function termsBend(x: number, y: number, q: number, terms: Terms): [number, number] {
  let gx = 0, gy = 0; const e = 1 - q * q, base = q * q * x * x + y * y;
  for (const [w, s] of terms) { const psi = Math.sqrt(q * q * s * s + base), a = psi + s, k = w * q / (s * (a * a + e * x * x)), r = a / psi; gx += k * (r * q * q + e) * x; gy += k * r * y; }
  return [4 * Math.PI * gx, 4 * Math.PI * gy];
}
export function termsBendPart(x: number, y: number, q: number, terms: Terms, S: number): [number, number] {
  let gx = 0, gy = 0; const e = 1 - q * q, base = q * q * x * x + y * y, b2 = x * x + y * y, r = Math.sqrt(b2 + S * S);
  for (const [w, s] of terms) {
    const psi = Math.sqrt(q * q * s * s + base), c = psi + s, k = w * q / (s * (c * c + e * x * x)), a = Math.sqrt(b2 + s * s), gi = 0.5 * Math.PI * b2 / (s * a * (a + s));
    const f = gi > 1e-7 / s ? 0.5 * (1 + Math.min(Math.max((S * Math.atan(r / s) / (s * r) - Math.atan(S / a) / a) / gi, -1), 1)) : 0.5 + (S * a / (a * a + S * S) + Math.atan(S / a)) / Math.PI, t = c / psi;
    gx += f * k * (t * q * q + e) * x; gy += f * k * t * y;
  }
  return [4 * Math.PI * gx, 4 * Math.PI * gy];
}
