import { labOf, separation } from './map-colours';

export function limitColours(pixels: Uint32Array, count: number, outline: number) {
  const counts = new Map<number, number>();
  for (const p of pixels) if (p) counts.set(p, 1 + (counts.get(p) ?? 0));
  if (counts.size <= count) return pixels;
  const sorted = [...counts].sort((a, b) => b[1] - a[1]);
  const samples = sorted.map(([p]) => ({pixel: p, lab: labOf(p), distance: Infinity, nearest: p}));
  let next = samples.find(s => s.pixel === outline) ?? samples[0]!;
  for (let i = 0; i < count; i++) {
    const chosen = next;
    let farthest = -1;
    for (const s of samples) {
      const distance = separation(s.lab, chosen.lab);
      if (distance < s.distance) {
        s.distance = distance;
        s.nearest = chosen.pixel;
      }
      if (s.distance > farthest) { farthest = s.distance; next = s; }
    }
  }
  const indexed = new Map(samples.map(s => [s.pixel, s.nearest]));
  return pixels.map(p => p ? indexed.get(p)! : 0);
}
