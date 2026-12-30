import { succeeded } from '../../core/result';
import { readFacts } from '../inquiry/facts/verb';
import type { Picked } from '../inquiry/pick';
import type { VerbAsk } from '../plug/contract';
import { plugs } from '../plug/cards';
import { placeParts } from '../../universe/address/place-key';

// source: OURS, the nearest parts under a pixel carry nearly all of its colour
const NEAREST = 3;
interface PixelAnswer { candidates?: readonly { address: string; level: string; depthM: number; drawnAs: string; law?: unknown; record?: { words: readonly number[] }; parts?: unknown }[] }
import { inquired, liveIn, unusable, type Answer } from './answer';

export async function whatIsAt(ask: VerbAsk): Answer {
  const live = liveIn(ask);
  if (!live.ok) return live;
  const [x, y] = ask.args.map(Number);
  const pixel = ask.args.length === 2 && Number.isFinite(x) && Number.isFinite(y);
  const question = pixel ? { of: 'what' as const, at: [x!, y!] as const } : { of: 'what' as const, ...ask.args.length && { name: ask.args.join(' ') } };
  const began = performance.now();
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
  if (!ask.flags.why) return succeeded({ summary, ...found });
  const chain = await chainAt(ask, found.hit.place, pixel ? [x!, y!] : undefined);
  const costMs = performance.now() - began;
  if (!found.hit.place) return succeeded({ summary, ...found, ...chain, costMs, facts: { kind: 'part-not-in-yet', what: 'an address for the thing under the pointer' } });
  const facts = await readFacts(ask.take, { address: found.hit.place, moment: found.moment }, '');
  return facts.ok ? succeeded({ summary, ...found, ...chain, costMs, facts: facts.value }) : facts;
}

// The light the pixel got and from what record, and what can be changed at that place through the one saved change.
async function chainAt(ask: VerbAsk, place: string | undefined, at: readonly [number, number] | undefined) {
  const drawn = at && ask.visit?.tools ? await ask.visit.tools.pixel(at.map(String), { why: 'true' }) : undefined;
  const light = drawn?.ok ? (drawn.value as PixelAnswer).candidates?.slice(0, NEAREST).map(part => ({
    address: part.address, level: part.level, depthM: part.depthM, drawnAs: part.drawnAs, law: part.law, recordBytes: part.record && part.record.words.length * 4, parts: part.parts,
  })) : undefined;
  const parts = place === undefined ? undefined : placeParts(place);
  const scope = parts?.ok ? parts.value.thing ? 'thing' : parts.value.ground ? 'ground' : parts.value.body ? 'body' : parts.value.star ? 'star' : 'galaxy' : undefined;
  const changeable = scope === undefined ? [] : plugs.flatMap(plug => typeof plug.changes === 'object' ? Object.entries(plug.changes)
    .filter(([, change]) => change.of === scope)
    .map(([key, change]) => ({ field: `@${plug.id}.${key}`, name: change.name, unit: change.unit, range: change.range, ask: `change @${plug.id}.${key} VALUE --address ${place}` })) : []);
  return { ...light && { light }, changeable, undo: 'undo' };
}
