/**
 * The film a lit thing is developed on: ground, water, planets, moons, whatever a sun or a lamp shines on. It is the display curve of the
 * offline tracers (tools/light/film.py on branch cloud/light-everywhere), so a scene keeps its look when it is ported; the golden numbers in
 * tests/unit/engine/film/curve.test.ts come from there. The shader's twin is `film_tone` and `film_colour` in engine/light/sky/look.wgsl, and the
 * light it is exposed for is `lit_key` in auto-exposure-hist.wgsl.
 *
 * Nothing here lifts a shadow. Drama comes from the hour, the weather and the place to stand (src/engine/body/arrive.ts).
 */
export const GREY = .18;
export interface FilmCurve {
  /** Colour temperature that prints neutral: daylight, fixed. Evening stays warm. */
  white: number;
  /** Slope at middle grey, log against log; stops above middle grey that reach white; light lost at the foot. */
  contrast: number; latitude: number; toe: number;
  /** Share of all light the lens throws over the frame. */
  glare: number;
}
export const FILM: FilmCurve = { white: 5772, contrast: 1.4, latitude: 5.5, toe: .0012, glare: .012 };
/** Share of the picture developed as film, and stops over middle grey at which the metered light prints. */
export interface FilmUse { share: number; zone: number }

/** Of x^p / (x^p + k): the k that leaves middle grey where it is. */
export function filmK(f: FilmCurve): number { const p = f.contrast, G = GREY ** p, W = (GREY * 2 ** f.latitude) ** p; return (1 - GREY) * W * G / (GREY * W - G); }
export function filmTone(y: number, f: FilmCurve = FILM): number {
  const k = filmK(f), W = (GREY * 2 ** f.latitude) ** f.contrast, q = (Math.max(y - f.toe, 0) * GREY / (GREY - f.toe) + 1e-9) ** f.contrast;
  return Math.min(1, Math.max(0, q / (q + k) * (W + k) / W));
}
/** The light to expose for: log mean of what lies within three stops of the bright end (98th hundredth) of what is not empty. */
export function litKey(light: ArrayLike<number>): number {
  const s = Array.from(light).filter(x => x > 0).map(Math.log2).sort((a, b) => a - b); if (!s.length) return 0;
  const top = s[Math.min(s.length - 1, Math.floor(.98 * s.length))]!, lit = s.filter(x => x <= top && x > top - 3); return 2 ** (lit.reduce((a, b) => a + b, 0) / lit.length);
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
/** A lit ball as the picture has it: radius in pixels, distance of its middle from the picture's, both in half heights where told so; is the eye within its air. */
export interface LitBall { radiusPx: number; offPx: number; halfPx: number; inside: boolean; /** height of the brightest sun over the ground below the eye, degrees */ sunUp: number }
/**
 * How much of this picture is film, and how bright the metered light prints. Among the stars, and with a planet as a point, none: the
 * galaxy's own look holds. A lit ball a few dozen pixels wide in the middle, or ground under one's feet: all. In between it grows with the
 * ball, so that nothing steps. An evening is printed as an evening: a third of a stop less for each six degrees the sun stands under eight.
 */
export function filmUse(balls: readonly LitBall[]): FilmUse {
  let share = 0, zone = .8;
  for (const b of balls) {
    const seen = b.inside ? 1 : smooth(10, 60, b.radiusPx) * (1 - smooth(1, 1.6, (b.offPx - b.radiusPx) / b.halfPx + 1));
    if (seen > share) { share = seen; zone = .8 + (b.inside ? Math.min(0, Math.max(b.sunUp, -14) - 8) * .055 : 0); }
  }
  return { share, zone };
}
