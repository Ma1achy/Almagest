import type { MaterialRow } from '../../core/physics/matter/types';
import { failed, succeeded, type Result } from '../../core/result';
import type { SoundSolid } from '../../makers/shared/sound/making';
import type { SoundMedium } from '../../makers/shared/sound/wave/medium';
import { SOUND_RECORDS } from '../../makers/shared/sound/records/catalogue';
import type { SoundRecord } from '../../makers/shared/sound/records/form';
import { renderRecord, type Asked, type Heard } from '../../makers/shared/sound/render';
import type { HeardApart } from '../../makers/shared/sound/far-sum';
import { AS_IT_LIES, solidNamed, solidOf, type GroundState, type NoSuchMaterial } from '../simulate/matter/surface/solid';

export interface NoSuchSlot { readonly kind: 'no-such-slot'; readonly record: string; readonly slot: string; readonly has: readonly string[] }
export type Stuffs = Readonly<Record<string, string | MaterialRow>>;
export function solidsFor(record: SoundRecord, given: Stuffs, state: GroundState = AS_IT_LIES): Result<Readonly<Record<string, SoundSolid>>, NoSuchMaterial | NoSuchSlot> {
  const own = record.stuffs ?? {}, out: Record<string, SoundSolid> = {}, extra = Object.keys(given).find(slot => own[slot] === undefined);
  if (extra) return failed({ kind: 'no-such-slot', record: record.id, slot: extra, has: Object.keys(own) });
  for (const [slot, stuff] of Object.entries({ ...own, ...given })) {
    if (typeof stuff !== 'string') { out[slot] = solidOf(stuff, state); continue; }
    const solid = solidNamed(stuff, state);
    if (!solid.ok) return solid;
    out[slot] = solid.value;
  }
  return succeeded(out);
}

export interface NoSuchSound { readonly kind: 'no-such-sound'; readonly name: string }
export interface NoCabin { readonly kind: 'heard-only-inside-the-hull'; readonly record: string }
export type SoundFault = NoSuchSound | NoCabin | HeardApart | (ReturnType<typeof solidsFor> & { ok: false })['error'] | (ReturnType<typeof renderRecord> & { ok: false })['error'];
export interface Surroundings { readonly outside: SoundMedium | null; readonly cabin?: SoundMedium | null; readonly ground?: GroundState; readonly gravityMs2?: number }
export type AskedOf = Omit<Asked, 'medium' | 'stuffs' | 'gravityMs2'> & { readonly stuffs?: Stuffs };

export const soundNamed = (name: string): Result<SoundRecord, NoSuchSound> => { const record = SOUND_RECORDS.get(name); return record ? succeeded(record) : failed({ kind: 'no-such-sound', name }); };
export function hear(record: SoundRecord, asked: AskedOf, { outside, cabin, ground, gravityMs2 }: Surroundings): Result<Heard, SoundFault> {
  const medium = record.insideHull ? cabin : outside;
  if (medium === undefined) return failed({ kind: 'heard-only-inside-the-hull', record: record.id });
  const stuffs = solidsFor(record, asked.stuffs ?? {}, ground);
  return stuffs.ok ? renderRecord(record, { ...asked, medium, gravityMs2, stuffs: stuffs.value }) : stuffs;
}
