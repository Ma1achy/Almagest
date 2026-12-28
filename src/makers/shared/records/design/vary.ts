import { bellDraw, byName, draw } from '../../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { Bases } from './bases';
import type { RecordFault } from '../faults';
import type { Amount, DesignRecord, Light, NumberHandle, Tint } from '../form';
import { grown } from './grown';
import { chosen, isTint, NO_TINT, settingOf } from '../places';

const between = (least: number, most: number, x: number): number => Math.min(most, Math.max(least, x));

function pullOn(handle: NumberHandle, key: string, seed: number, use: string): number {
  const own = bellDraw(byName(seed, 'part', key), use), hangs = handle.group ? handle.hangs ?? 0 : 0;
  // source: two draws of a bell with correlation r, z = r g + sqrt(1 - r^2) e (Cholesky)
  return hangs * bellDraw(byName(seed, 'part', `group ${handle.group}`), use) + Math.sqrt(1 - hangs * hangs) * own;
}
const REACH = 2;
const step = (z: number, howFar: number): number => between(-1, 1, z * howFar / REACH);

function movedAmount(handle: Amount, from: number, t: number): number {
  const edge = handle.range[t < 0 ? 0 : 1], share = Math.abs(t);
  const to = handle.scale === 'factor' ? from * (edge / from) ** share : from + (edge - from) * share;
  return between(...handle.range, handle.whole ? Math.round(to) : to);
}
const WARMTH = 1 / 3;
function movedTint(handle: Light, from: Tint, light: number, warm: number): Tint {
  const [least, most] = handle.range, k = light < 0 ? least ** -light : most ** light, w = most ** (warm * WARMTH);
  return [between(least, most, from[0] * k * w), between(least, most, from[1] * k), between(least, most, from[2] * k / w)];
}

export function vary(record: DesignRecord, seed: number, howFar: number, bases: Bases): Result<DesignRecord, RecordFault> {
  if (!(howFar >= 0 && howFar <= 1)) return failed({ kind: 'bad-amount', what: 'How far', value: howFar });
  if (howFar === 0) return succeeded(record);
  const numbers: Record<string, number | Tint> = { ...record.recipe.numbers }, choices: Record<string, string> = { ...record.recipe.choices };
  for (const [key, handle] of Object.entries(record.numbers)) {
    const t = step(pullOn(handle, key, seed, 'records.vary'), howFar);
    if (handle.scale === 'light') {
      const had = numbers[key];
      numbers[key] = movedTint(handle, isTint(had) ? had : NO_TINT, t, step(pullOn(handle, key, seed, 'records.warm'), howFar));
    } else {
      const had = settingOf(record.body, handle);
      if (typeof had === 'number') numbers[key] = movedAmount(handle, had, t);
    }
  }
  for (const [key, choice] of Object.entries(record.choices)) {
    const own = byName(seed, 'part', key), others = choice.options.filter(o => o !== chosen(record.body, choice));
    if (others.length && draw(own, 'records.choose') < howFar / 2) choices[key] = others[Math.floor(draw(own, 'records.choice') * others.length)]!;
  }
  return grown({ ...record.recipe, numbers, choices }, bases);
}
