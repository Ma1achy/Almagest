import { axisOf } from '../../../core/math/geometry/cube';
import { mix, type Vector3 } from '../../../core/math/vec';

interface Grid {
  readonly pointsM: readonly Vector3[];
  readonly rows?: Uint32Array;
  readonly names: readonly string[];
  readonly shares: Float32Array;
}

function refine(a: number, b: number, t: number, fine: number, share: number) {
  const edge = a + (b - a) * t;
  return edge + (fine - edge) * share;
}

export function refineGrid(parent: Grid, fine: Grid, side: number, tile: { face: number; i: number; j: number },
  share: number, nodeFields: (rows: Uint32Array, index: number) => Float32Array, sameLevel = false) {
  const row = side + 1, axis = axisOf(tile.face);
  const channels = nodeFields(fine.rows!, 0).length;
  const fields = new Float32Array(channels * fine.pointsM.length);
  const shares = new Float32Array(fine.shares.length);
  const indices = fine.names.map(name => parent.names.indexOf(name));
  const pointsM = fine.pointsM.map((point, n) => {
    // source: gridFaces splits each square along the upper right to lower left diagonal
    const x = (tile.i & 1) * side + n % row, y = (tile.j & 1) * side + Math.floor(n / row);
    const from = (y >> 1) * row + (x >> 1);
    const left = sameLevel ? n : from + (x & 1), right = sameLevel ? n : from + (y & 1) * row;
    const a = parent.pointsM[left]!, b = parent.pointsM[right]!;
    // source: the midpoint in cube face coordinates divides the edge in inverse proportion to depth
    const t = left === right ? 0 : a[axis]! / (a[axis]! + b[axis]!);
    const first = nodeFields(parent.rows!, left), second = nodeFields(parent.rows!, right), last = nodeFields(fine.rows!, n);
    for (let k = 0; k < channels; k++)
      fields[n * channels + k] = refine(first[k]!, second[k]!, t, last[k]!, share);
    for (let k = 0; k < indices.length; k++) {
      const previous = indices[k]!, at = n * indices.length + k;
      const lo = previous < 0 ? 0 : parent.shares[left * parent.names.length + previous]!;
      const hi = previous < 0 ? 0 : parent.shares[right * parent.names.length + previous]!;
      shares[at] = refine(lo, hi, t, fine.shares[at]!, share);
    }
    return mix(mix(a, b, t), point, share);
  });
  return { pointsM, fields, shares };
}
