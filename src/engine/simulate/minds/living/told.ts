import { dot, len, scale, sub, unit } from '../../../../core/math/vec';
import { succeeded } from '../../../../core/result';
import type { HappeningsFace, PlaceHappening } from '../../../../makers/life/minds/faces';
import { floorDiv } from '../../../../makers/life/minds/day/grid';
import type { Happenings } from '../../../../makers/shared/happenings/gives';
import { overlaps } from '../../../../makers/shared/happenings/record';
import type { Answer, AnswerFault } from '../../../../universe/address/faces';
import { SECOND, type Moment } from '../../../../universe/time/clock';
import type { tileFrame } from './ground';

// source: ESTIMATE, a herd takes in what happens round it four times in twenty-four hours
const WATCH = 6n * 3600n * SECOND;
// source: Beaufort scale, a gale blows from 17.2 m/s; ESTIMATE, it is felt within the inner half of the storm
const GALE_MS = 17.2, FELT_SHARE = 0.5;
const DANGERS: ReadonlySet<string> = new Set(['fire', 'eruption', 'fall']), KINDS = ['storm', ...DANGERS];

export type Watches = Map<bigint, readonly PlaceHappening[]>;
type Frame = ReturnType<typeof tileFrame>;

const watchOf = (moment: Moment) => floorDiv(moment, WATCH);
export const toldBefore = (watch: bigint): Moment => watch * WATCH - 1n;

function toldTo({ originM, axes: [east, north, up] }: Frame, radiusM: number, reachM: number, told: Happenings, watch: bigint): Answer<readonly PlaceHappening[]> {
  const span = { from: watch * WATCH, to: (watch + 1n) * WATCH, area: { middle: up, radiusM: reachM } }, found: PlaceHappening[] = [];
  for (const kind of KINDS.filter(each => told.kinds.includes(each))) {
    const answer = told.between(span, kind);
    if (!answer.ok) return answer;
    for (const { id, label, start, end, strength, onGround, reachM: wideM = 0 } of answer.value.happenings) {
      if (!onGround) continue;
      const atM = scale(unit([...onGround]), radiusM), by = sub(atM, originM);
      if (kind === 'storm' && (strength < GALE_MS || len(by) > FELT_SHARE * wideM)) continue;
      found.push({ id, label, start, end, strength: 1, kind: kind === 'storm' ? 'storm' : 'danger', placeM: [dot(by, east), dot(by, north)], radiusM: wideM });
    }
  }
  return succeeded(found);
}

export async function watchOver(calendarAt: (moment: Moment) => Promise<Answer<Happenings>>, frame: Frame, radiusM: number, reachM: number, { from, to }: { readonly from: Moment; readonly to: Moment }, watches: Watches): Promise<Answer<Watches>> {
  for (let watch = watchOf(from); watch <= watchOf(to); watch++) {
    if (watches.has(watch)) continue;
    const calendar = await calendarAt(toldBefore(watch));
    if (!calendar.ok) return calendar;
    const told = toldTo(frame, radiusM, reachM, calendar.value, watch);
    if (!told.ok) return told;
    watches.set(watch, told.value);
  }
  return succeeded(watches);
}

export function happeningsOf(watches: Watches, shift: bigint) {
  let fault: AnswerFault | undefined;
  const face: HappeningsFace = { between(localStart, localEnd) {
    const span = { from: localStart - shift, to: localEnd - shift }, found = new Map<string, PlaceHappening>();
    for (let watch = watchOf(span.from); watch <= watchOf(span.to); watch++) {
      const told = watches.get(watch);
      if (!told) fault ??= { kind: 'part-not-in-yet', what: 'happenings of a watch that the herd did not ask for' };
      for (const one of told ?? []) if (overlaps(one, span)) found.set(one.id, { ...one, start: one.start + shift, end: one.end + shift });
    }
    return [...found.values()];
  } };
  return { face, get fault() { return fault; } };
}
