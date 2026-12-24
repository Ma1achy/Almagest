/**
 * What a ray's walk through the tree is made of, checked before it goes to the graphics card: a place that is not a number there is
 * never past the end of the ray. vt_walk (vt-sample.wgsl) has caps against it; this names the value that would need them.
 */
type Numbers = ArrayLike<number>;

/** The first of the parts with a value that is no finite 32-bit number, as the card would hold it; null where all are sound. */
export function unsound(parts: Record<string, Numbers>): string | null {
  for (const [name, v] of Object.entries(parts)) {
    for (let i = 0; i < v.length; i++) if (!Number.isFinite(Math.fround(v[i]!))) return `${name} is ${Array.from(v).join(', ')}`;
  }
  return null;
}

/** Every number of the observation uniform (splat-types.wgsl ObsUniform) that the march makes a ray from. */
export function rayParts(obs: Numbers): Record<string, Numbers> {
  const at = (...i: number[]) => i.map(k => obs[k]!);
  return { 'camera axes': at(12, 13, 14, 16, 17, 18, 20, 21, 22), 'camera centre (pixels)': at(3, 7), 'camera shift': at(26),
    'focal length (pixels) and its inverse': [obs[49]!, 1 / obs[49]!], 'near end of the rays': at(50) };
}
