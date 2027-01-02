import { succeeded } from '../../core/result';
import { cutAlone } from '../../engine/render/picture/work-bounds';
import type { VerbAsk } from '../plug/contract';
import { liveIn, unusable, type Answer } from './answer';

const TERM = /^\s*([\w./]+)\s*(!=|>=|<=|=|>|<)\s*(-?\d+(?:\.\d+)?)\s*$/;
const HOLDS: Record<string, (a: number, b: number) => boolean> = {
  '=': (a, b) => a === b, '!=': (a, b) => a !== b, '>': (a, b) => a > b, '>=': (a, b) => a >= b, '<': (a, b) => a < b, '<=': (a, b) => a <= b,
};
const WITHIN_S = 30, TRAIL = 6;
// source: OURS, a pixel whose ray is cut in so many sweeps one after another will not get through
const CUT_AGAIN = 3;

export async function until(ask: VerbAsk): Answer {
  const live = liveIn(ask);
  if (!live.ok) return live;
  const terms = ask.args.join(' ').split(/\s*(?:,|\band\b)\s*/).map(text => TERM.exec(text));
  const names = Object.keys(live.value.numbers());
  if (!ask.args.length || terms.some(t => !t)) return unusable(`Use: until late=0 or until "late=0,frame>50". Names: ${names.join(', ')}`);
  const read = () => {
    const numbers = live.value.numbers();
    return terms.map(t => ({ name: t![1]!, value: numbers[t![1]!] ?? 0, holds: HOLDS[t![2]!]!(numbers[t![1]!] ?? 0, Number(t![3])) }));
  };
  const unknown = terms.filter(t => !names.includes(t![1]!) && !t![1]!.startsWith('chosen.'));
  if (unknown.length) return unusable(`No number called ${unknown.map(t => t![1]).join(', ')}. Names: ${names.join(', ')}`);
  const withinS = Number(ask.flags.within ?? WITHIN_S), began = live.value.ms(), deadline = AbortSignal.timeout(withinS * 1000);
  const trail: { atS: number; values: Record<string, number> }[] = [];
  const cut = { sweep: NaN, rays: 0, pixel: '', again: 0 };
  for (let last = '';;) {
    const now = read(), values = Object.fromEntries(now.map(t => [t.name, t.value])), atS = Math.round(Math.max(0, live.value.ms() - began)) / 1000;
    const text = JSON.stringify(values);
    if (text !== last) { trail.push({ atS, values }); last = text; }
    const told = live.value.failure(), alone = cutAlone(told), sweep = live.value.numbers().lightSweepsSent ?? 0;
    if (sweep !== cut.sweep) {
      cut.again = alone?.pixel && alone.pixel === cut.pixel ? cut.again + 1 : Number(!!alone);
      cut.pixel = alone?.pixel ?? '';
      cut.sweep = sweep;
    }
    cut.rays = Math.max(cut.rays, alone?.rays ?? 0);
    const failure = alone && cut.again < CUT_AGAIN ? '' : told, holds = now.every(t => t.holds) && !failure;
    if (holds || failure || deadline.aborted) return succeeded({
      summary: failure ? `The page has failed, so no number can be waited for: ${failure.slice(0, 300)}` :
        `${holds ? 'Holds' : `Still not so after ${withinS} s`} at ${atS} s: ${now.map(t => `${t.name} is ${t.value}`).join(', ')}${holds ? '' : '. Next: why-late'}`,
      ...cut.rays && { raysCut: { most: cut.rays, pixel: cut.pixel || undefined, sweepsInTurn: cut.again } },
      holds, seconds: atS, changes: trail.length, trail: trail.slice(-TRAIL),
    });
    await live.value.turn();
  }
}
