// Camera attitudes in the renderer's convention (src/ui/arm-pose.ts): rows right, down, back.
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = a => { const n = Math.hypot(...a); return a.map(x => x / n); };
export const add = (a, b, s = 1) => a.map((x, i) => x + s * b[i]);
export const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

export function quat(m) {
  const t = m[0][0] + m[1][1] + m[2][2];
  if (t > 0) { const s = 2 * Math.sqrt(t + 1); return unit([(m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, s / 4]); }
  const i = m[0][0] > m[1][1] && m[0][0] > m[2][2] ? 0 : m[1][1] > m[2][2] ? 1 : 2, j = (i + 1) % 3, k = (i + 2) % 3;
  const s = 2 * Math.sqrt(1 + m[i][i] - m[j][j] - m[k][k]), q = [0, 0, 0, (m[k][j] - m[j][k]) / s];
  q[i] = s / 4; q[j] = (m[j][i] + m[i][j]) / s; q[k] = (m[k][i] + m[i][k]) / s;
  return unit(q);
}
/** Rows of a camera looking along `f`, level with the disc. */
export function basis(f) {
  const back = unit(f).map(x => -x), up = Math.abs(back[2]) > 0.999 ? [0, 1, 0] : [0, 0, 1];
  const right = unit(cross(up, back.map(x => -x)));
  return [right, cross(back, right), back];
}
export const look = f => quat(basis(f));
/** Direction through the point (x, y) of a view, in tangents right and down of its axis. */
export const through = (rows, x, y) => unit([0, 1, 2].map(i => x * rows[0][i] + y * rows[1][i] - rows[2][i]));
