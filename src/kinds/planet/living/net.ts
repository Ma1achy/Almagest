// source: Points a side of the grid from which the net of light on the bed is cast (draw.rs, Net).
export const NET = 1300;
// source: Where the net is cast and how fine, from the eye's place on the water, its height over it and the way it looks (stretch.rs, surface): its low corner and its step, m; null where the old program cast none. The grid moves in steps, that it is not cast again for every small move.
export function netAt(eye: readonly number[], look: readonly number[], up: number, sunUp: number): { at: [number, number]; dx: number } | null {
  const hw = Math.max(up, 0.1); if (sunUp <= 0.05 || hw >= 30) return null;
  const r = Math.min(Math.max(3 * hw, 1.2), 14), t = look[2]! < -0.05 ? Math.min(hw / -look[2]!, 1.4 * r) : r, dx = 2 * r / NET, step = 65 * dx;
  return { at: [0, 1].map(k => Math.round((eye[k]! + look[k]! * t) / step) * step - NET / 2 * dx) as [number, number], dx };
}
