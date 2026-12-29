/**
 * Work that has to be done by given frames, shared out over them. Shells and tiles alike: due is the frame at which what is shown errs as much as
 * is allowed. The order of the work is the caller's; nothing is kept between frames.
 */
export interface Work {
  /** The first frame it must be done in time for. */
  due: number;
  /** What is left of it, in any unit of cost that is the same for all. */
  left: number;
}

/** What an item gets this frame: an even share of what is left. All of it, once it is due. */
export function share(w: Work, clock: number): number { return w.left > 0 ? w.left / Math.max(1, w.due - clock) : 0; }

/** A tile of a stored picture: the frame it was made for, the frames it may be shown before it errs as much as is allowed, and what a new one costs. */
export interface Tile { made: number; life: number; price: number }

/** What a frame may spend on tiles: its budget, and how much more than the frame before, as a share of the budget. */
export interface Allowance { budget: number; grow: number }

/**
 * The tiles to make anew this frame, the most worn first, and what they cost. The work asked for is what keeps every tile within its life, evenly
 * spread; it is granted up to the budget, and rises from one frame to the next by no more than `grow` of it. Beyond that nothing is marched in a
 * tile's place: it is shown longer, all of them by about the same factor, asked / granted. A tile whose life is one frame is made for every frame's
 * own eye: that is what a part marched live is, so there is no other.
 */
export function renewNow<T extends Tile>(tiles: readonly T[], clock: number, spent: number, { budget, grow }: Allowance): { now: T[]; cost: number; asked: number } {
  const asked = tiles.reduce((n, t) => n + t.price / Math.max(1, t.life), 0);
  const most = Math.min(asked, budget, spent + grow * budget), worn = (t: Tile) => (clock - t.made) / Math.max(1, t.life);
  const now: T[] = []; let cost = 0;
  for (const t of [...tiles].sort((a, b) => worn(b) - worn(a))) {
    // The last one may go over by a part of its price, but only when its time has come.
    if (cost >= most || worn(t) <= 0 || (cost + t.price > most && worn(t) < 1)) break;
    now.push(t); cost += t.price;
  }
  return { now, cost, asked };
}
