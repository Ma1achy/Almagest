// source: tools/light/film.py (cloud/light-everywhere)
export const GREY = .18;
export interface FilmCurve {
  white: number;
  contrast: number; latitude: number; toe: number;
  glare: number;
}
export const FILM: FilmCurve = { white: 5772, contrast: 1.4, latitude: 5.5, toe: .0012, glare: .012 };
export interface FilmUse { share: number; zone: number }

export function filmK(f: FilmCurve): number { const p = f.contrast, G = GREY ** p, W = (GREY * 2 ** f.latitude) ** p; return (1 - GREY) * W * G / (GREY * W - G); }
export function filmTone(y: number, f: FilmCurve = FILM): number {
  const k = filmK(f), W = (GREY * 2 ** f.latitude) ** f.contrast, q = (Math.max(y - f.toe, 0) * GREY / (GREY - f.toe) + 1e-9) ** f.contrast;
  return Math.min(1, Math.max(0, q / (q + k) * (W + k) / W));
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
export interface LitBall { radiusPx: number; offPx: number; halfPx: number; inside: boolean; /** height of the brightest sun over the ground below the eye, degrees */ sunUp: number }
export function filmUse(balls: readonly LitBall[]): FilmUse {
  let share = 0, zone = .8;
  for (const b of balls) {
    const seen = b.inside ? 1 : smooth(10, 60, b.radiusPx) * (1 - smooth(1, 1.6, (b.offPx - b.radiusPx) / b.halfPx + 1));
    if (seen > share) { share = seen; zone = .8 + (b.inside ? Math.min(0, Math.max(b.sunUp, -14) - 8) * .055 : 0); }
  }
  return { share, zone };
}
