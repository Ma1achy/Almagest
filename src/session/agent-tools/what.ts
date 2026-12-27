import { succeeded } from '../../core/result';
import type { Picked } from '../bare/inquiry-pick';
import type { VerbAsk } from '../plug/contract';
import { inquired, liveIn, unusable, type Answer } from './answer';

export async function whatIsAt(ask: VerbAsk): Answer {
  const live = liveIn(ask);
  if (!live.ok) return live;
  const [x, y] = ask.args.map(Number);
  const pixel = ask.args.length === 2 && Number.isFinite(x) && Number.isFinite(y);
  const question = pixel ? { of: 'what' as const, at: [x!, y!] as const } : { of: 'what' as const, ...ask.args.length && { name: ask.args.join(' ') } };
  const asked = await inquired<Picked>(live.value, question);
  if (!asked.ok) return asked;
  const found = asked.value;
  if (!found.hit) {
    const { names, nearest } = found;
    if (ask.args.length && !pixel) return unusable(`Nothing drawn or chosen is called ${ask.args.join(' ')}. Chosen now: ${names?.join(', ')}`);
    return succeeded({ summary: `Nothing drawn within reach of ${found.at.join(' ')}` + (nearest ? `. Next: what ${nearest.pixel.join(' ')} (${nearest.level}, ${nearest.awayPx} px away)` : ''), ...found });
  }
  const { level, thing, address } = found.hit, shown = found.shown;
  const summary = `${level} ${thing ?? address}` + (shown ? `, ${Math.round(shown.radiusPx * 10) / 10} px in radius, ${shown.finerWanted ? `finer wanted (off by ${Math.round(shown.errorPx)} px, allowed 1)` : 'fine enough'}` : '') +
    (found.waitsFor?.length ? `, waits for ${found.waitsFor.length}` : '');
  return succeeded({ summary, ...found });
}
