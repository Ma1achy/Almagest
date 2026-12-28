import { childOf, draw } from '../../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { Bases } from '../../../shared/records/design/bases';
import type { Animal } from '../../../shared/records/families/life/creature';
import type { RecordFault } from '../../../shared/records/faults';
import type { DesignRecord } from '../../../shared/records/form';
import { lend } from '../../../shared/records/design/lend';
import { vary } from '../../../shared/records/design/vary';
import { isParkedDesignId, type BaseBodyDesign } from './bases';
import { designOfPlan } from './bases/plan';

const isDesign = (body: unknown): body is BaseBodyDesign => typeof body === 'object' && body !== null && 'parts' in body && 'rootPosM' in body;
const isAnimal = (body: unknown): body is Animal => typeof body === 'object' && body !== null && 'plan' in body && typeof body.plan === 'object' && body.plan !== null && 'axes' in body.plan;
export type NoBody = { readonly kind: 'no-body'; readonly id: string } | { readonly kind: 'parked-design'; readonly designId: string; readonly reason: string };
export function designOf({ id, body, name }: DesignRecord): Result<BaseBodyDesign, NoBody> {
  if (isParkedDesignId(name)) return failed({ kind: 'parked-design', designId: id, reason: 'birds and deer are parked and excluded' });
  if (isDesign(body)) return succeeded(body);
  return isAnimal(body) ? succeeded(designOfPlan(id, body)) : failed({ kind: 'no-body', id });
}

export interface Kin { readonly relation: 'founder' | 'close' | 'far'; readonly howFar: number; readonly record: DesignRecord; readonly lent: readonly string[] }
export interface KinAsk { readonly founderId: string; readonly seed: number; readonly close?: number; readonly far?: number }
const CLOSE = [0.15, 0.4] as const, FAR = [0.6, 0.9] as const;
const at = ([least, most]: readonly [number, number], i: number, n: number): number => least + (most - least) * (n > 1 ? i / (n - 1) : 0);

function withPart(record: DesignRecord, seed: number, bases: Bases): DesignRecord {
  const donors = bases.originals.filter(o => o.family === record.family && o.id !== record.id), slots = Object.entries(record.parts);
  const fitting = slots.flatMap(([slot, { fits }]) => donors.flatMap(d => Object.entries(d.parts).filter(([, p]) => p.fits === fits).map(([fromSlot]) => ({ slot, from: d.id, fromSlot }))));
  const chosen = fitting[Math.floor(draw(seed, 'kin.part') * fitting.length)], made = chosen && lend(record, chosen.slot, chosen.from, chosen.fromSlot, bases);
  return made?.ok ? made.value : record;
}
export function kinOf({ founderId, seed, close = 3, far = 2 }: KinAsk, bases: Bases): Result<readonly Kin[], RecordFault> {
  const founder = bases.original(founderId);
  if (!founder.ok) return founder;
  const kin: Kin[] = [{ relation: 'founder', howFar: 0, record: founder.value, lent: [] }];
  for (let i = 0; i < close + far; i++) {
    const own = childOf(seed, 'species', i), isClose = i < close, howFar = isClose ? at(CLOSE, i, close) : at(FAR, i - close, far);
    const made = vary(isClose ? founder.value : withPart(founder.value, own, bases), own, howFar, bases);
    if (!made.ok) return made;
    kin.push({ relation: isClose ? 'close' : 'far', howFar, record: made.value, lent: made.value.recipe.lent.map(l => l.from) });
  }
  return succeeded(kin);
}
