import type { Bands } from './bands';

export function lineIn(bands: Bands, c: number, um: number): number {
  const at = um * (1 + bands.z), width = bands.widths?.[c], nodes = [...bands.channels[c]!].sort((a, b) => a[0] - b[0]);
  if (width != null) return Math.abs(Math.log(nodes[nodes.length >> 1]![0] / at)) <= width / 2 ? 1 / (width * at) : 0;
  if (nodes.length === 1) return Math.abs(Math.log(nodes[0]![0] / at)) <= BROAD / 2 ? 1 / (BROAD * at) : 0;
  const dense = nodes.map(([x, w], i) => w / ((i + 1 < nodes.length ? nodes[i + 1]![0] : 2 * x - nodes[i - 1]![0]) - (i ? nodes[i - 1]![0] : 2 * x - nodes[1]![0])) * 2), last = nodes.length - 1, lap = (i: number) => (nodes[Math.min(i + 1, last)]![0] - nodes[Math.max(i - 1, 0)]![0]) / (i && i < last ? 4 : 2);
  if (at < nodes[0]![0] - lap(0) || at > nodes[last]![0] + lap(last)) return 0;
  const j = nodes.findIndex(n => n[0] >= at); if (j < 0) return dense[last]!; if (!j) return dense[0]!;
  const t = (at - nodes[j - 1]![0]) / (nodes[j]![0] - nodes[j - 1]![0]); return dense[j - 1]! * (1 - t) + dense[j]! * t;
}
const BROAD = 0.25;
