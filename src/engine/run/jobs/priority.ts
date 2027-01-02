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
// source: the same jump, 578 tiles of the far web by day on Mars: each was wrong by a tiny part of a pixel, for daylight hides it, and so counted as seen
const changesNothing = (w: Wish) => lack(w) < PERHAPS_PX;
export const unseen = (w: Wish) => rank(w) === urgency.going && changesNothing(w);
// source: OURS, the cheap true first form of a kind comes before every fine form of any other, so that nothing is missing while another thing grows sharper
export const isFirstForm = (w: Wish) => (w.plan.first ?? w.plan.isFirst?.(w.data) ?? false) && (rank(w) >= urgency.screen || rank(w) === urgency.going && !changesNothing(w));
export const isAhead = (w: Wish) => isFirstForm(w) || leads(w);
export function order(w: Wish) {
  if (w.plan.atRest) return -2;
  const priority = rank(w);
  // source: a cold jump to Mars on the twin (1 January 2027), the first sky lacked 346 px and stood 3.6 s behind far web, gas and spectra that were asked for with frame, and of which daylight showed nothing: whoever tells what a picture lacks goes by that, and the word alone counts only where nobody can
  if (priority === urgency.frame && lack(w) > 0) return changesNothing(w) ? -1 : urgency.standing + 1;
  if (priority >= urgency.pressed || priority === urgency.finer) return priority;
  if (unseen(w)) return -1;
  return isAhead(w) || priority >= urgency.going && lack(w) > ERROR_PX ? urgency.standing + 1 : priority;
}
// source: making-ahead, chosen destination, motion, proximity and search estimates
export const chances: Partial<Record<Reason, number>> = { chosen: .9, perhaps: .6, nearby: .4, search: .2 };
export function chance(w: Wish) {
  let best = w.priority === undefined ? 0 : chances.perhaps!;
  for (const waiter of w.waiters) best = Math.max(best, chances[waiter.reason] ?? 1);
  return best;
}
export const canStart = (w: Wish) => rank(w) !== urgency.perhaps ||
  w.plan.estimateMs <= SHORT_MS || !!w.plan.steps || w.plan.inPieces || [...w.waiters].some(a => a.reason === 'chosen');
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
  return [-order(w), of === urgency.perhaps ? -chance(w) : 0, isFirstForm(w) ? -1 : 0, leads(w) ? -estimateMs - (opens ?? 0) : 0, seen && px >= COVER_PX ? -px : 0,
    seen ? -px / Math.max(HANDED_MS, estimateMs - (w.spentMs ?? 0)) : 0, -px, pieceLevel(w), estimateMs];
}
function before(a: readonly number[], b: readonly number[], keyA: string, keyB: string): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return keyA < keyB ? -1 : 1;
}
export const compare = (a: Wish, b: Wish) => before(placing(a), placing(b), a.key, b.key);
export const inTurn = (list: readonly Wish[]): Wish[] => list.map(w => ({ w, at: placing(w) })).sort((a, b) => before(a.at, b.at, a.w.key, b.w.key)).map(({ w }) => w);

// source: a cold jump to Mars on the chip (1 January 2027): the picture lacked its sky while up to all six hands made far web, gas and nebulae that no pixel waited for. What the picture can wait for leaves it a third of the hands
const CAN_WAIT_SHARE = 2 / 3;
export const canWait = (w: Wish) => unseen(w) || rank(w) < urgency.going || rank(w) === urgency.finer;
// source: scene/jobs.ts, a slice of the gas of a galaxy; what is over sooner gives way by its end
const SOON_OVER_MS = 100;
export const givesWay = (w: Wish) => w.plan.estimateMs <= SOON_OVER_MS || !!w.plan.sliceMs || !!w.plan.steps;
// source: OURS, what is long and cannot be put aside leaves those hands also while nothing seen is asked for, for an arrival asks for one thing after another
export function roomToWait(hands: number, running: ReadonlyMap<string, Wish>, pending: ReadonlyMap<string, Wish>): (w: Wish) => boolean {
  let held = 0;
  for (const w of running.values()) held += Number(canWait(w));
  if (held < Math.max(1, Math.floor(CAN_WAIT_SHARE * hands))) return () => true;
  const isAsked = asksNow(running) || asksNow(pending);
  return w => !canWait(w) || !isAsked && givesWay(w);
}
function asksNow(all: ReadonlyMap<string, Wish>) {
  for (const w of all.values()) if (!canWait(w)) return true;
  return false;
}

export function roomForUnseen(hands: number, running: ReadonlyMap<string, Wish>, pending: ReadonlyMap<string, Wish>) {
  if (running.size >= Math.max(1, hands - 1)) return false;
  for (const w of pending.values()) if (!w.telling && !changesNothing(w) && (hands > 1 || rank(w) > urgency.marked) && canStart(w)) return false;
  return true;
}
