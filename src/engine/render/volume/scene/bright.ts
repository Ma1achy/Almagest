// source: the widest regions of a galaxy reach a hundredth of its radius, and show a form from three pixels on
export const SHAPED_PX = 100;
export const WIDEST = .01;
// source: ESTIMATE, the eye tells no dot that is a hundredth brighter than what it stands on
const TOLD = .01;

// source: OURS, each list costs a hand the whole census, some 10 s, so a flight towards a galaxy asks for three, and then for all with their forms
const NAMED_PX = [16, 32, SHAPED_PX] as const;

// source: OURS, a galaxy's light spread evenly over its face; in a band of its gas alone a dot tells most
function leastShare(radiusPx: number): number | undefined {
  const widePx = NAMED_PX.find(px => radiusPx < px);
  return widePx && TOLD / (Math.PI * widePx ** 2);
}

export function shareToName(radiusPx: number, had?: number): number | undefined {
  const finer = leastShare(radiusPx);
  if (had === undefined || finer === undefined) return finer ?? had;
  return finer < had || (leastShare(2 * radiusPx) ?? 0) > had ? finer : had;
}
