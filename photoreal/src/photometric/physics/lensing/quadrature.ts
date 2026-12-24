// Adaptive Gauss-Legendre on smooth finite intervals. Compare each component
// against its own absolute integral to allow cancellation in signed fields.
const nodes = [
  [.1834346424956498, .362683783378362],
  [.525532409916329, .3137066458778873],
  [.7966664774136267, .2223810344533745],
  [.9602898564975363, .1012285362903763],
] as const;

export function integrate(f: (x: number) => number[], lo: number, hi: number, tolerance = 1e-10) {
  function rule(a: number, b: number) {
    const h = (b-a)/2, mid = a+h;
    const sum: number[] = [], norm: number[] = [];
    for (const [x,w] of nodes) {
      for (const t of [mid-h*x, mid+h*x]) {
        f(t).forEach((value,i) => {
          sum[i] = (sum[i] ?? 0) + h*w*value;
          norm[i] = (norm[i] ?? 0) + h*w*Math.abs(value);
        });
      }
    }
    return { sum, norm };
  }
  const initial = rule(lo, hi);
  function refine(a: number, b: number, whole: number[], depth: number): number[] {
    const mid = (a+b)/2, left = rule(a, mid), right = rule(mid, b);
    const sum = left.sum.map((v,i) => v + right.sum[i]!);
    if (sum.every((v,i) => Math.abs(v - whole[i]!) <= tolerance *
      (left.norm[i]! + right.norm[i]! + initial.norm[i]! * (b-a)/(hi-lo)))) return sum;
    if (!depth) throw new RangeError('Lens quadrature failed to converge');
    const l = refine(a, mid, left.sum, depth-1), r = refine(mid, b, right.sum, depth-1);
    return l.map((v,i) => v + r[i]!);
  }
  return refine(lo, hi, initial.sum, 24);
}
