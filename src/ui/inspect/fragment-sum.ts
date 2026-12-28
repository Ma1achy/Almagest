export interface Fragment {
  draw: number;
  row: number;
  depth: number;
  depthM?: number;
  rgba: number;
  address?: string;
  level: string;
  thing?: string;
  distanceM?: number;
  why?: unknown;
}

export function fragmentSum<T extends Fragment>(fragments: T[], screenRgb8: number[]) {
  const sumRgb8 = [0, 0, 0];
  let depth = 0;
  // source: flatPipelines, greater-equal depth with writes, source-alpha over black in draw order.
  const drawn = fragments.sort((a, b) => a.draw - b.draw || a.row - b.row).map(fragment => {
    const passed = fragment.depth >= depth;
    if (passed) depth = fragment.depth;
    return { ...fragment, passed };
  });
  let through = 1;
  const parts = drawn.reverse().map(part => {
    const alpha = (part.rgba >>> 24) / 255;
    const source = [0, 8, 16].map(shift => ((part.rgba >>> shift) & 255) * alpha);
    const sent = source.map((value, band) => {
      const seen = part.passed ? through * value : 0;
      sumRgb8[band]! += seen;
      return seen;
    });
    if (part.passed) through *= 1 - alpha;
    const heldBack = source.map((value, band) => value - sent[band]!);
    return { ...part, alpha, sent, heldBack };
  }).sort((a, b) => (a.distanceM ?? 0) - (b.distanceM ?? 0) || b.depth - a.depth);
  const differenceRgb8 = screenRgb8.map((value, band) => value - sumRgb8[band]!);
  return { parts, sumRgb8, screenRgb8, differenceRgb8 };
}
