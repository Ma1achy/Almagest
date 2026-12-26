import type { Mpc, WebBall } from './web-load';

/**
 * The web is made in balls about what one looks at. Once that has left the inner half of every ball made so far, a ball is begun about it,
 * which adds what no earlier one held. Past `most` galaxies all is begun anew.
 */
export class WebGrowth {
  private readonly balls: Mpc[] = [];
  /** Galaxies sent since the last beginning. */ total = 0;

  /** `home`: where the first ball stands while what one looks at is within its inner half. */
  constructor(readonly radiusMpc: number, readonly most: number, private readonly home: Mpc) {}

  get centres(): readonly Mpc[] { return this.balls; }

  private holds(centre: Mpc, at: Mpc) { return Math.hypot(at[0] - centre[0], at[1] - centre[1], at[2] - centre[2]) <= this.radiusMpc / 2; }

  /** The ball to make now, `anew` when what was made is to be dropped for it; none while a made one still holds the place. */
  next(at: Mpc): WebBall & { anew: boolean } | undefined {
    if (this.balls.some(c => this.holds(c, at))) return;
    const anew = this.total > this.most;
    if (anew) { this.balls.length = 0; this.total = 0; }
    const centreMpc: Mpc = !this.balls.length && this.holds(this.home, at) ? this.home : [...at];
    const earlier = [...this.balls];
    this.balls.push(centreMpc);
    return { centreMpc, earlier, anew };
  }
}
