import { each } from '../../../../../src/core/math/geometry/components';
import { dot, len, sub, type Vector3 } from '../../../../../src/core/math/vec';
import { failed, succeeded, type Result } from '../../../../../src/core/result';
import type { FlatSpace } from '../../../../../src/engine/render/debug-picture/scene';
import type { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import type { CloudSpace, LitBrick } from '../../../../../src/engine/render/volume/clouds/samples';

interface Projected {
  brick: LitBrick;
  frame: number;
  leastM: Vector3;
  eyeM: Vector3;
  distanceM: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function project(brick: LitBrick, frame: number, view: FlatView, width: number, height: number): Projected | undefined {
  const eyeM = view.eye(frame), leastM = sub(brick.leastM, eyeM);
  const { floats, stride } = view.rows;
  const vector = (start: number) => each(i => floats[frame * stride + start + i]!);
  const horizontal = vector(8), vertical = vector(12), back = vector(16), focal = floats[frame * stride + 11]!;
  let left = width, right = 0, top = height, bottom = 0;
  let front = false, behind = false;
  for (let i = 0; i < 8; i++) {
    const point = each(k => leastM[k]! + ((i >> k) & 1) * brick.edgeM);
    const depth = -dot(point, back);
    if (depth <= 0) { behind = true; continue; }
    front = true;
    const x = width / 2 + focal * dot(point, horizontal) / depth;
    const y = height / 2 + focal * dot(point, vertical) / depth;
    left = Math.min(left, Math.floor(x));
    right = Math.max(right, Math.ceil(x));
    top = Math.min(top, Math.floor(y));
    bottom = Math.max(bottom, Math.ceil(y));
  }
  if (!front) return;
  if (behind) { left = top = 0; right = width; bottom = height; }
  left = Math.max(0, left); right = Math.min(width, right);
  top = Math.max(0, top); bottom = Math.min(height, bottom);
  if (left >= right || top >= bottom) return;
  const distanceM = len(each(k => Math.max(leastM[k]!, -leastM[k]! - brick.edgeM, 0)));
  return { brick, frame, eyeM, leastM, distanceM, left, right, top, bottom };
}

export function cloudTiles(spaces: readonly FlatSpace[], view: FlatView, width: number, height: number, exposure: number, tilePx: number, limitBytes: number):
  Result<{ readonly count: number; readonly data: Float32Array<ArrayBuffer>[] }, { readonly kind: 'cloud-room'; readonly says: string }> {
  const visible: Projected[] = [];
  let count = 0, layerWords = 0, densities = 0;
  for (const [frame, space] of spaces.entries()) {
    const bricks = (space as Partial<CloudSpace>).cloudBricks;
    if (!bricks) continue;
    for (const brick of bricks) {
      const item = project(brick, frame, view, width, height);
      if (!item) continue;
      visible.push(item);
      count += Math.ceil((item.right - item.left) / tilePx) * Math.ceil((item.bottom - item.top) / tilePx);
      layerWords += brick.layers.length;
      densities += brick.density.length;
    }
  }
  // source: CloudTile, Brick and Layer layouts in sliced-brick.wgsl, in 32-bit words.
  const lengths = [count * 8, visible.length * 16, Math.max(8, layerWords), Math.max(4, densities)];
  if (Math.max(...lengths) * 4 > limitBytes) return failed({ kind: 'cloud-room', says: 'Reduce the cloud tile or voxel count to fit the storage limit.' });
  const data = lengths.map(n => new Float32Array(n));
  const tiles = data[0]!, bricks = data[1]!, layers = data[2]!, density = data[3]!;
  const indices = new Uint32Array(tiles.buffer), words = new Uint32Array(bricks.buffer);
  let next = 0, layer = 0, offset = 0;
  visible.sort((a, b) => b.distanceM - a.distanceM);
  for (const [index, { brick, frame, leastM, eyeM, left, right, top, bottom }] of visible.entries()) {
    bricks.set([...leastM, brick.edgeM, ...eyeM, brick.surfaceM, len(eyeM) - brick.surfaceM, brick.side, brick.groundPass, brick.axis], index * 16);
    words.set([layer / 8, brick.layers.length / 8, offset / 4, brick.groundStart], index * 16 + 12);
    layers.set(brick.layers, layer);
    density.set(brick.density, offset);
    layer += brick.layers.length;
    offset += brick.density.length;
    for (let y = top; y < bottom; y += tilePx) for (let x = left; x < right; x += tilePx) {
      tiles.set([x, y, Math.min(right, x + tilePx), Math.min(bottom, y + tilePx)], next);
      indices.set([index, frame], next + 4);
      tiles[next + 6] = exposure;
      next += 8;
    }
  }
  return succeeded({ count, data });
}
