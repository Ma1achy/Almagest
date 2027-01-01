import { RANGES } from '../../makers/cosmos/galaxy/presets/ranges';
import { SCENARIO_BY_ID } from '../../makers/cosmos/galaxy/presets/index';
import { ensureParamDefaults } from '../../engine/render/camera/defaults';
import { fieldRefusal, isAddedBodyId } from '../../universe/systems/edit';
import { isAddedId } from '../change/address';
import { registeredField, soundChange, type ChangeRecord } from '../change/record';
import type { SaveView } from './write';

export const MOST_JSON = 16e6, MOST_CHANGES = 200_000, MOST_TILES = 4096, MOST_POINTS = 2e6;
export interface Refused { what: string; why: string }

const triple = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
export function soundView(v: unknown): v is SaveView {
  const x = v as Partial<SaveView> | null, c = x?.camera;
  return !!x && typeof x === 'object' && !!x.scene && typeof x.scene === 'object' && !!c && triple(c.offset) && Array.isArray(c.turn) && c.turn.length === 4 && c.turn.every(Number.isFinite)
    && Number.isFinite(c.fov) && c.fov > 0 && c.fov < 180 && (c.mode === 'orbit' || c.mode === 'fly')
    && (c.walking === undefined || typeof c.walking === 'boolean')
    && (c.about === undefined || typeof c.about === 'string' && c.about.length <= 32)
    && (c.walkMs === undefined || typeof c.walkMs === 'number' && Number.isFinite(c.walkMs) && c.walkMs > 0 && c.walkMs <= 1000)
    && (c.instrument === undefined || typeof c.instrument === 'string' && c.instrument.length > 0 && c.instrument.length < 64);
}

let galaxyFields: Map<string, string> | undefined;
function fields() {
  if (galaxyFields) return galaxyFields;
  galaxyFields = new Map([['pitchOffsetDeg', 'number'], ['unrestricted', 'boolean'], ['gasFraction', 'number'], ['jets', 'number'], ['uneven', 'number'], ['groupMembers', 'number'], ['mType2', 'string']]);
  for (const s of SCENARIO_BY_ID.values()) for (const [k, v] of Object.entries(ensureParamDefaults(structuredClone(s.params)))) if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') galaxyFields.set(k, typeof v);
  for (const k of ['seed', 'qualityTier', 'nStellar', 'nDustEmit']) galaxyFields.delete(k);
  return galaxyFields;
}

export function refusal(c: ChangeRecord): string | undefined {
  if (c.field.startsWith('@')) return registeredField(c.field) && soundChange(c) ? undefined : 'not a registered change';
  const { star, body, thing, ground } = c.address, v = c.value;
  if (c.op === 'add') {
    if (thing) return isAddedId(thing) ? undefined : 'a thing that is added needs a number of its own';
    if (!body || !isAddedBodyId(body)) return 'a body that is added needs a number of its own';
    return v === 'planet' || v === 'moon' || v === 'twin' || v === 'star' || typeof v === 'number' && v > 0 && v < 1e18 ? undefined : 'not a sort of body';
  }
  if (c.op === 'remove') return body ? undefined : 'nothing is named to take away';
  if (v === undefined) return 'no value';
  if (!star) {
    const sort = fields().get(c.field);
    if (!sort) return 'no such value';
    if (typeof v !== sort) return `not a ${sort === 'boolean' ? 'yes or no' : sort === 'string' ? 'word' : 'number'}`;
    const range = Object.hasOwn(RANGES, c.field) ? RANGES[c.field as keyof typeof RANGES] : undefined;
    if (typeof v !== 'number') return undefined;
    return (range ? v >= range[0] && v <= range[1] : Math.abs(v) <= 1e9) ? undefined : 'out of its range';
  }
  if (thing || ground) return typeof v !== 'number' || Math.abs(v) <= 1e12 ? undefined : 'out of its range';
  if (!body) return 'no body is named';
  return typeof v === 'boolean' ? 'not a number' : fieldRefusal(c.field, v);
}
export const describe = (c: unknown): string => {
  const x = c as Partial<ChangeRecord> | null, a = x?.address;
  return [a?.body ?? (a && !a.star ? 'galaxy' : 'change'), typeof x?.field === 'string' && x.field ? x.field.slice(0, 40) : String(x?.op ?? '')].join(' ');
};
