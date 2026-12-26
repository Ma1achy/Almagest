/** Bent paths of light round a hole without spin, for hole/lens.wgsl: one table a distance of the eye (GM/c^2), laid out by angle. */
export function paths(r0: number, n = 256, half = 128, crowd = 12): { table: Float32Array; all: Float32Array } {
  const table = new Float32Array(4 * n * 2 * half), all = new Float32Array(2 * half), u0 = 1 / r0, lapse = Math.sqrt(1 - 2 * u0), edge = Math.asin(Math.min(5.196152422706632 * u0 * lapse, 1));
  const f = (u: number) => u * (3 * u - 1), df = (u: number) => 6 * u - 1;
  for (let j = 0; j < 2 * half; j++) {
    const falls = j < half, k = (j % half) / (half - 1), off = Math.min(Math.max((Math.exp(crowd * k) - 1) / (Math.exp(crowd) - 1), 1e-5), 0.99999), turn = falls ? edge * (1 - off) : edge + (Math.PI - edge) * off, b = Math.sin(turn) * r0 / lapse;
    const wait = (u: number) => 1 / (b * u * u * Math.max(1 - 2 * u, 1e-3));
    const go = (y: [number, number], h: number): [number, number] => { const [u, v] = y, a = f(u), v1 = v + h / 2 * a, a1 = f(u + h / 2 * v), v2 = v + h / 2 * a1, a2 = f(u + h / 2 * v1); return [u + h / 6 * (v + 2 * v1 + 2 * v2 + v + h * a2), v + h / 6 * (a + 2 * a1 + 2 * a2 + f(u + h * v2))]; };
    let y: [number, number] = [u0, Math.cos(turn) / b], swept = 0;
    for (let i = 0; i < 6000; i++) { const z = go(y, 0.01); if (z[0] <= 0) { swept += 0.01 * y[0] / (y[0] - z[0]); break; } if (z[0] >= 0.495) { swept += 0.01 * (0.495 - y[0]) / (z[0] - y[0]); break; } swept += 0.01; y = z; }
    all[j] = swept; const piece = swept / (n - 1); y = [u0, Math.cos(turn) / b]; let t = -r0;
    // how the path moves with its impact parameter at the same angle: q = du/db, by its own equation along the path
    const c0 = Math.cos(turn); let q0 = 0, q1 = -(c0 / b ** 2 + Math.sign(c0) * (lapse / r0) ** 2 / Math.max(Math.abs(c0), 1e-6));
    for (let c = 0; c < n; c++) {
      table.set([b * y[0], b * y[1], Math.min(Math.max(t, -1e3), 1e3), b * b * q0], 4 * (j * n + c));
      for (let to = piece; to > 1e-9 * piece;) { const h = Math.min(to, 0.01, 0.1 * b * Math.max(y[0], 1e-4)); to -= h; const z = go(y, h), q = go(y, h / 2); if (y[0] > 1e-4) { const e = (g: (u: number) => number) => h / 6 * (g(y[0]) + 4 * g(Math.max(q[0], 1e-4)) + g(Math.max(z[0], 1e-4))); t += e(wait); }
        const a = q1, a1 = df(y[0]) * q0, B = q1 + h / 2 * a1, B1 = df(q[0]) * (q0 + h / 2 * a), C = q1 + h / 2 * B1, C1 = df(q[0]) * (q0 + h / 2 * B), D = q1 + h * C1, D1 = df(z[0]) * (q0 + h * C); q0 += h / 6 * (a + 2 * B + 2 * C + D); q1 += h / 6 * (a1 + 2 * B1 + 2 * C1 + D1); y = z; }
    }
  }
  return { table, all };
}
