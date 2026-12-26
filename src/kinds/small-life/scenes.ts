import { item, type Copy, type Laid, type Thing } from '../../makers/craft/laid/kind';
import { onSite, type KindScene } from '../../engine/scene';
import type { SmallAsk } from '../../makers/fauna/small/small';
import { smallLaid } from './index';

/** One animal by itself, as the makers' own check asks for it, as large in the picture as any other. */
function alone(name: string, words = '', heavy = false): KindScene<Thing, Copy> {
  const ask: SmallAsk = { alone: name, ...words && { words } }, box = (l: readonly Laid[]) => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const { shape: { mid, half }, copies } of l) for (const { m } of copies) for (let r = 0; r < 3; r++) { const c = m[4 * r]! * mid[0] + m[4 * r + 1]! * mid[1] + m[4 * r + 2]! * mid[2] + m[4 * r + 3]!, h = Math.abs(m[4 * r]!) * half[0] + Math.abs(m[4 * r + 1]!) * half[1] + Math.abs(m[4 * r + 2]!) * half[2]; lo[r] = Math.min(lo[r]!, c - h); hi[r] = Math.max(hi[r]!, c + h); } return { mid: lo.map((v, r) => (v + hi[r]!) / 2), wide: Math.hypot(...lo.map((v, r) => hi[r]! - v)) }; };
  return {
    name: `${name} alone`, ...heavy && { heavy: true as const }, sun: { heightDeg: 45, azimuthDeg: 120 }, fovDeg: 30,
    get items() { return smallLaid(ask).map((l, n) => item(n, onSite(n, [0, 0, 0], 0).place as never, l)); },
    get eye() { const { mid, wide } = box(smallLaid(ask)); return [mid[0]! - 1.4 * wide, mid[1]! - 1.4 * wide, mid[2]! + 0.9 * wide] as const; }, get to() { return box(smallLaid(ask)).mid as [number, number, number]; },
  };
}
/** The first is made in a moment, for the free tests. */
export const scenes: readonly KindScene<Thing, Copy>[] = [alone('ant'), ...['snail', 'peacock'].map(n => alone(n, '', true))];
