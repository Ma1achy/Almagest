import { drawsNothing } from '../../engine/render/gpu/processor';
import { attemptAsync, succeeded } from '../../core/result';
import { readingOf } from '../../engine/render/views/ground/decode.dev';
import { groundReport, PARTS, say, type Part } from '../../engine/render/views/ground/report.dev';
import { unusable, type Answer } from '../../session/agent-tools/answer';
import type { BareSession } from '../../session/index';
import { sayFault } from '../../universe/address/faces';
import { turn } from '../flight/moves.dev';
import type { BareSteer } from '../../app/flight/steer';
import type { GroundFault } from '../../engine/render/views/ground/report.dev';
import { resume, stop } from '../agent/frames/data.gpu';
import { lateness, type Waits } from '../agent/settled';

const stepped = new WeakMap<BareSession, Set<string>>();
const nameOf = ({ kind, pages }: GroundFault) => kind + ' ' + pages.join(' ');
async function nextFault(session: BareSession, steer: BareSteer, waits: Waits, flags: Readonly<Record<string, string>>): Answer {
  const measured = await measure(session, waits, 'all', Infinity, flags);
  if (!measured.ok) return measured;
  let shown = stepped.get(session);
  if (!shown) stepped.set(session, shown = new Set());
  const { worst, widthPx, heightPx } = measured.value, fault = worst.find(f => !shown.has(nameOf(f)));
  if (!fault) {
    const said = shown.size ? 'All faults in this picture have been shown. Ask again to begin anew' : 'No faults found in this picture';
    shown.clear();
    return succeeded({ left: 0, lines: [said] });
  }
  shown.add(nameOf(fault));
  await turn(session, steer, waits, widthPx / 2 - fault.x, heightPx / 2 - fault.y);
  const left = worst.filter(f => !shown.has(nameOf(f))).length;
  return succeeded({ fault, left, lines: [say(fault), left + ' more'] });
}

const isPart = (word: string): word is Part => (PARTS as readonly string[]).includes(word);
export async function inspectGround(session: BareSession, waits: Waits, steer: () => Promise<BareSteer>, [part = 'all']: readonly string[], flags: Readonly<Record<string, string>>): Answer {
  const most = Number(flags.most ?? 10);
  if (part === 'next') return nextFault(session, await steer(), waits, flags);
  if (!isPart(part)) return unusable('Choose ' + PARTS.join(', ') + ' or next');
  if (!Number.isSafeInteger(most) || most < 1) return unusable('Give --most a whole number above 0');
  return measure(session, waits, part, most, flags);
}

async function measure(session: BareSession, waits: Waits, part: Part, most: number, flags: Readonly<Record<string, string>>) {
  const wasHeld = session.held;
  if (drawsNothing(session.gpu.adapter?.info)) return unusable('The twin draws nothing, so there is no ground to measure. Open with on soft or chip');
  const picture = session.flat?.host.picture, opened = await picture?.openGround();
  if (!picture || !opened) return unusable('The ground is not here yet');
  if (!opened.ok) return unusable(sayFault(opened.error));
  let reply: ReturnType<typeof picture.readGround>;
  const told = await attemptAsync(async () => {
    await stop(session, waits, Number(flags.within ?? 0), () => { reply = picture.readGround(); });
    const read = await reply;
    if (!read) return unusable('The ground is not here yet');
    if (!read.ok) return unusable('The ground is not here yet. ' + sayFault(read.error));
    const report = groundReport(readingOf(read.value), part, most), { late } = lateness(session), { widthPx, heightPx } = read.value;
    return succeeded({ ...report, late, widthPx, heightPx,
      lines: [...late.length ? ['Still being made: ' + late.slice(0, 8).join(', ') + '. Numbers may change'] : [], ...report.lines] });
  }, why => ({ kind: 'usage', say: 'Could not measure the ground. ' + String(why) } as const));
  if (!wasHeld) resume(session);
  return told.ok ? told.value : told;
}
