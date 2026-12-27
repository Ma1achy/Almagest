export const FRAME = { width: 220, height: 160 } as const;
const MARGIN = 14;
export const escaped = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const linear = (c: readonly number[]): string => `color(srgb-linear ${c.slice(0, 3).map(v => v.toFixed(3)).join(' ')})`;

export interface Onto { x(m: number): string; y(m: number): string; long(m: number): string }
export function onto([left, low, right, high]: readonly [number, number, number, number]): Onto {
  const scale = Math.min((FRAME.width - 2 * MARGIN) / Math.max(right - left, 1e-6), (FRAME.height - 2 * MARGIN) / Math.max(high - low, 1e-6));
  const middle = (left + right) / 2;
  return { x: m => (FRAME.width / 2 + (m - middle) * scale).toFixed(1), y: m => (FRAME.height - MARGIN - (m - low) * scale).toFixed(1), long: m => (m * scale).toFixed(1) };
}
