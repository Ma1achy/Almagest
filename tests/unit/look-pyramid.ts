interface Level { w: number; h: number; v: Float64Array }

export function level(w: number, h: number, f: (x: number, y: number) => number): Level {
  const v = new Float64Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v[y * w + x] = f(x, y);
  return { w, h, v };
}

export function tap(t: Level, u: number, v: number) {
  const x = Math.min(t.w - 1, Math.max(0, u * t.w - .5)), y = Math.min(t.h - 1, Math.max(0, v * t.h - .5));
  const a = Math.floor(x), b = Math.floor(y), c = Math.min(t.w - 1, a + 1), d = Math.min(t.h - 1, b + 1);
  const f = x - a, g = y - b, at = (i: number, j: number) => t.v[j * t.w + i]!;
  return (at(a, b) * (1 - f) + at(c, b) * f) * (1 - g) + (at(a, d) * (1 - f) + at(c, d) * f) * g;
}

// look.wgsl down and up, in a single channel.
export function blur(w2: number, h2: number, n: number, first: (x: number, y: number) => number) {
  const down = [level(w2, h2, first)];
  for (let i = 1; i < n; i++) {
    const s = down[i - 1]!, w = Math.max(1, w2 >> i), h = Math.max(1, h2 >> i), dx = .75 / s.w, dy = .75 / s.h;
    down.push(level(w, h, (x, y) => {
      const u = (x + .5) / w, v = (y + .5) / h;
      return .25 * (tap(s, u - dx, v - dy) + tap(s, u + dx, v + dy) + tap(s, u + dx, v - dy) + tap(s, u - dx, v + dy));
    }));
  }
  return down;
}

export function scatter(down: Level[], weights: number[], old = false) {
  const n = down.length;
  const wide = (t: Level, u: number, v: number) => old ? tap(t, u, v) : .25 * (
    tap(t, u - .5 / t.w, v - .5 / t.h) + tap(t, u + .5 / t.w, v - .5 / t.h)
    + tap(t, u - .5 / t.w, v + .5 / t.h) + tap(t, u + .5 / t.w, v + .5 / t.h));
  let sum: Level | null = null;
  for (let i = n - 2; i >= 0; i--) {
    const here = down[i]!, before: Level = sum ?? { ...down[n - 1]!, v: down[n - 1]!.v.map(v => v * weights[n - 1]!) };
    sum = level(here.w, here.h, (x, y) =>
      wide(before, (x + .5) / here.w, (y + .5) / here.h) + weights[i]! * here.v[y * here.w + x]!);
  }
  return sum!;
}
