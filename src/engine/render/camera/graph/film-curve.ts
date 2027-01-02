import { smoothstep01 as smooth } from '../../../../core/math/smooth';
import type { Degrees } from '../../../../core/units';
export { FILM, GREY, filmK, filmTone } from '../../picture/camera';
export interface FilmUse { share: number; zone: number }

export interface LitBall { radiusPx: number; offPx: number; halfPx: number; inside: boolean; sunUp: Degrees }
export function filmUse(balls: readonly LitBall[]): FilmUse {
  let share = 0, zone = .8;
  for (const b of balls) {
    const seen = b.inside ? 1 : smooth(10, 60, b.radiusPx) * (1 - smooth(1, 1.6, (b.offPx - b.radiusPx) / b.halfPx + 1));
    if (seen > share) { share = seen; zone = .8 + (b.inside ? Math.min(0, Math.max(b.sunUp, -14) - 8) * .055 : 0); }
  }
  return { share, zone };
}
