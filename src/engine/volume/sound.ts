type Numbers = ArrayLike<number>;

export function unsound(parts: Record<string, Numbers>): string | null {
  for (const [name, v] of Object.entries(parts)) {
    for (let i = 0; i < v.length; i++) if (!Number.isFinite(Math.fround(v[i]!))) return `${name} is ${Array.from(v).join(', ')}`;
  }
  return null;
}

export function rayParts(obs: Numbers): Record<string, Numbers> {
  const at = (...i: number[]) => i.map(k => obs[k]!);
  return { 'camera axes': at(12, 13, 14, 16, 17, 18, 20, 21, 22), 'camera centre (pixels)': at(3, 7), 'camera shift': at(26),
    'focal length (pixels) and its inverse': [obs[49]!, 1 / obs[49]!], 'near end of the rays': at(50) };
}
