import { ERROR_PX } from '../level/choose';
import type { Wish } from './queue';

// source: OURS, what a press has asked for stands before all that the picture it leaves still wants, for that picture goes with it
// source: OURS, what stands in the picture and only grows sharper far off (finer) goes behind all that is wrong by more than a pixel, and before what is wrong by less: an arrival asks for that without end, and the sky of one (1 January 2027) stayed coarse for 25 s
export const urgency = { frame: 8, pressed: 7.5, standing: 6, finer: 5.5, screen: 5, going: 4, sheet: 3, marked: 2, preview: 1, chosen: 0, perhaps: 0, nearby: 0, search: 0 };
export type Reason = keyof typeof urgency;
// source: OURS, work that is asked for the sake of a place and does not name it, as a galaxy for one of its stars
export type Errand = Reason | { readonly reason: Reason; readonly of: string };
export const inNameOf = (of: string | undefined, reason: Reason): Errand => of === undefined ? reason : { reason, of };
export const reasonOf = (errand: Errand): Reason => typeof errand === 'string' ? errand : errand.reason;
export const SHORT_MS = 10;
export const needed = (w: Wish) => w.priority !== undefined || w.waiters.size > 0;
export const PERHAPS_PX = 0.05;
export function rank(w: Wish): number {
  let order = w.priority === undefined ? -1 : w.screen || w.priority >= ERROR_PX ? urgency.screen : w.priority >= PERHAPS_PX ? urgency.going : urgency.perhaps;
  for (const a of w.waiters) order = Math.max(order, urgency[a.reason]);
  return order;
}
export function lack(w: Wish) {
  let px = w.priority ?? 0;
  for (const a of w.waiters) px = Math.max(px, a.errorPx());
  return px;
}
// source: Kelley and Walker 1959, the critical path: of the work that a picture waits for, the piece with the longest way still to go behind it goes first; no pixel shows yet how wrong the picture is without it
export const pressed = (w: Wish) => rank(w) === urgency.pressed;
export const leads = (w: Wish) => w.plan.opens !== undefined && rank(w) >= urgency.screen || pressed(w);
export const unseen = (w: Wish) => rank(w) === urgency.going && lack(w) <= 0;
export function order(w: Wish) {
  const priority = rank(w);
  if (priority >= urgency.pressed || priority === urgency.finer) return priority;
  if (unseen(w)) return -1;
  return leads(w) || priority >= urgency.going && lack(w) > ERROR_PX ? urgency.standing + 1 : priority;
}
// source: making-ahead, chosen destination, motion, proximity and search estimates
export const chances: Partial<Record<Reason, number>> = { chosen: .9, perhaps: .6, nearby: .4, search: .2 };
export function chance(w: Wish) {
  let best = w.priority === undefined ? 0 : chances.perhaps!;
  for (const waiter of w.waiters) best = Math.max(best, chances[waiter.reason] ?? 1);
  return best;
}
export const canStart = (w: Wish) => rank(w) !== urgency.perhaps ||
  w.plan.estimateMs <= SHORT_MS || 'steps' in w.plan || w.plan.inPieces || [...w.waiters].some(a => a.reason === 'chosen');
function pieceLevel(w: Wish): number {
  const fromPiece = w.plan.piece?.(w.data).level;
  if (fromPiece !== undefined) return fromPiece;
  if (w.data && typeof w.data === 'object' && 'level' in w.data && typeof w.data.level === 'number') return w.data.level;
  return Infinity;
}
// source: OURS, a place wrong by as many pixels as this has no ground, tree or star of its own yet, whatever stands there
const COVER_PX = 32;
// source: Smith 1956, weighted jobs one after another wait least together when the one that mends the most in each ms goes first; the hand over of a job costs some 2 ms
const HANDED_MS = 2;
function placing(w: Wish): readonly number[] {
  const { estimateMs, opens } = w.plan, of = rank(w), px = lack(w), seen = of >= urgency.going;
  return [-order(w), of === urgency.perhaps ? -chance(w) : 0, leads(w) ? -estimateMs - (opens ?? 0) : 0, seen && px >= COVER_PX ? -px : 0,
    seen ? -px / Math.max(HANDED_MS, estimateMs - (w.spentMs ?? 0)) : 0, -px, pieceLevel(w), estimateMs];
}
function before(a: readonly number[], b: readonly number[], keyA: string, keyB: string): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return keyA < keyB ? -1 : 1;
}
export const compare = (a: Wish, b: Wish) => before(placing(a), placing(b), a.key, b.key);
export const inTurn = (list: readonly Wish[]): Wish[] => list.map(w => ({ w, at: placing(w) })).sort((a, b) => before(a.at, b.at, a.w.key, b.w.key)).map(({ w }) => w);

export function roomForUnseen(hands: number, running: ReadonlyMap<string, Wish>, pending: ReadonlyMap<string, Wish>) {
  if (running.size >= Math.max(1, hands - 1)) return false;
  for (const w of pending.values()) if (lack(w) > 0 && (hands > 1 || rank(w) > urgency.marked) && canStart(w)) return false;
  return true;
}
