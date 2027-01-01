import { ERROR_PX } from '../level/choose';
import type { Wish } from './queue';

export const urgency = { frame: 8, standing: 6, screen: 5, going: 4, sheet: 3, marked: 2, preview: 1, chosen: 0, perhaps: 0, nearby: 0, search: 0 };
export type Reason = keyof typeof urgency;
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
export const leads = (w: Wish) => w.plan.opens !== undefined && rank(w) >= urgency.screen;
export const unseen = (w: Wish) => rank(w) === urgency.going && lack(w) <= 0;
export function order(w: Wish) {
  const priority = rank(w);
  if (priority === urgency.frame) return priority;
  if (unseen(w)) return -1;
  return leads(w) || priority >= urgency.going && lack(w) > ERROR_PX ? urgency.standing + 1 : priority;
}
// source: making-ahead, chosen destination, motion, proximity and search estimates
const chances: Partial<Record<Reason, number>> = { chosen: .9, perhaps: .6, nearby: .4, search: .2 };
export function chance(w: Wish) {
  let best = w.priority === undefined ? 0 : chances.perhaps!;
  for (const waiter of w.waiters) best = Math.max(best, chances[waiter.reason] ?? 1);
  return best;
}
export const canStart = (w: Wish) => rank(w) !== urgency.perhaps ||
  w.plan.estimateMs <= SHORT_MS || 'steps' in w.plan || [...w.waiters].some(a => a.reason === 'chosen');
function pieceLevel(w: Wish): number {
  const fromPiece = w.plan.piece?.(w.data).level;
  if (fromPiece !== undefined) return fromPiece;
  if (w.data && typeof w.data === 'object' && 'level' in w.data && typeof w.data.level === 'number') return w.data.level;
  return Infinity;
}
const chainMs = (w: Wish) => leads(w) ? w.plan.estimateMs + w.plan.opens! : 0;
// source: OURS, a place wrong by as many pixels as this has no ground, tree or star of its own yet, whatever stands there
const COVER_PX = 32;
const cover = (w: Wish) => rank(w) < urgency.going || lack(w) < COVER_PX ? 0 : lack(w);
// source: Smith 1956, weighted jobs one after another wait least together when the one that mends the most in each ms goes first; the hand over of a job costs some 2 ms
const HANDED_MS = 2;
const mendsPxPerMs = (w: Wish) => rank(w) < urgency.going ? 0 : lack(w) / Math.max(HANDED_MS, w.plan.estimateMs - (w.spentMs ?? 0));
export const compare = (a: Wish, b: Wish) => order(b) - order(a)
  || (rank(a) === urgency.perhaps ? chance(b) - chance(a) : 0)
  || chainMs(b) - chainMs(a)
  || cover(b) - cover(a)
  || mendsPxPerMs(b) - mendsPxPerMs(a)
  || lack(b) - lack(a)
  || pieceLevel(a) - pieceLevel(b)
  || a.plan.estimateMs - b.plan.estimateMs
  || (a.key < b.key ? -1 : 1);

export function roomForUnseen(hands: number, running: ReadonlyMap<string, Wish>, pending: ReadonlyMap<string, Wish>) {
  if (running.size >= Math.max(1, hands - 1)) return false;
  for (const w of pending.values()) if (lack(w) > 0 && (hands > 1 || rank(w) > urgency.marked) && canStart(w)) return false;
  return true;
}
