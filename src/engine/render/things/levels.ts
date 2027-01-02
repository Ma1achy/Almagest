import type { Item, Made, SurfaceError } from '../../../makers/shared/records/things';
import { jobKey, recordText } from '../../run/jobs/queue';
import { LIGHT_ERROR } from '../../run/level/choose';
import type { AnyKind, LevelMesh } from '../../run/things/kind';
import type { SolidLevel } from './scene';
import { measuredM } from '../../simulate/surface/measure';

export interface MeshFacts { readonly error?: SurfaceError; readonly index: number; readonly corners: number; readonly bytes: number }
export const factsOf = (made: Made): MeshFacts => ({ error: made.error, index: made.index.length, corners: made.corners ?? 0, bytes: made.index.byteLength + made.words.byteLength });

export interface SlotUse { readonly triangles?: number; readonly job?: string; readonly key?: string; readonly corners: number; readonly omitted?: string; readonly measuresWhole?: true }
export interface FormLevel { readonly stands?: true; readonly bytes: number; readonly whole: boolean; readonly slots: readonly SlotUse[]; readonly nominalM: number; readonly needs: readonly string[] }
export interface FormLevels {
  readonly key: string;
  readonly kind: AnyKind;
  readonly data: object;
  readonly scale: number;
  readonly levels: readonly FormLevel[];
  readonly near: number;
}

export const inputOf = (kind: AnyKind, job: string, data: object): object => (kind.jobs![job]!.of?.(data) ?? data);

type Parted = Pick<Item<object, object>, 'data' | 'groups' | 'whole'>;
const known = new WeakMap<object, Map<string, FormLevels>>();
export function levelsOf(kind: AnyKind, { data, groups, whole }: Parted): FormLevels {
  const filled = (slot: number) => !!whole || !groups || groups.some(g => (g.mesh ?? 0) === slot && g.count > 0);
  const some = kind.levels[0]!, empty = [some, ...some.more ?? []].flatMap((_, slot) => filled(slot) ? [] : [slot]).join(), forms = known.get(data) ?? new Map<string, FormLevels>(), had = forms.get(empty);
  if (had?.kind === kind) return had;
  const scale = kind.detailScale?.(data) ?? 1;
  const slot = ({ needs, corners = 0, omitted, measuresWhole, triangles }: LevelMesh): SlotUse => ({
    corners, measuresWhole, triangles: triangles?.(data), ...needs?.job && { job: needs.job, key: jobKey(kind, needs.job, inputOf(kind, needs.job, data)) },
    ...omitted && { omitted: jobKey(kind, omitted, inputOf(kind, omitted, data)) },
  });
  const lightAllowed = Math.max(LIGHT_ERROR, kind.levels.at(-1)!.error(data).light);
  const levels = kind.levels.map((level): FormLevel => {
    const slots = [level, ...level.more ?? []].map((mesh, n): SlotUse => filled(n) ? slot(mesh) : { corners: 0 }), { lengthM, light } = level.error(data);
    return { bytes: level.bytes(data), whole: !!level.whole, ...level.stands && { stands: true as const }, slots, needs: slots.flatMap(use => use.key ? [use.key] : []), nominalM: light > lightAllowed ? Infinity : lengthM / scale };
  });
  const near = Math.max(0, levels.findIndex(level => !level.whole));
  const inputs = new Set(levels.flatMap(level => level.slots.flatMap(use => use.job ? [recordText(inputOf(kind, use.job, data))] : [])));
  const nominal = kind.detailScale ? [] : levels.map(level => level.nominalM.toPrecision(6));
  const form: FormLevels = { key: [kind.id, ...inputs, ...nominal, ...empty && [`without ${empty}`], ...kind.room ? ['room ' + kind.room(data)] : []].join('|'), kind, data, scale, levels, near };
  forms.set(empty, form); known.set(data, forms);
  return form;
}

export function errorsOf({ kind, levels }: FormLevels, facts: ReadonlyMap<string, MeshFacts>): number[] {
  const errors = levels.map(({ slots, nominalM, stands }) => {
    if (stands) return Infinity;
    if (!kind.detailScale) return nominalM;
    let mostM = 0, measured = false;
    for (const use of slots) {
      const error = use.key && facts.get(use.key)?.error;
      if (error) {
        measured = true;
        const lengthM = measuredM(error, kind.distributed);
        if (use.measuresWhole) return lengthM;
        mostM = Math.max(mostM, lengthM);
      } else if (use.key) return nominalM;
      if (use.omitted) mostM = Math.max(mostM, facts.get(use.omitted)?.error?.omittedM ?? nominalM);
    }
    return measured ? mostM : nominalM;
  });
  for (let i = errors.length - 2; i >= 0; i--) errors[i] = Math.max(errors[i]!, errors[i + 1]!);
  return errors;
}

export function levelAt(errors: readonly number[], allowedM: number): number {
  const level = errors.findIndex(error => error <= allowedM);
  return level < 0 ? errors.length - 1 : level;
}

export function addBytes({ slots, bytes }: FormLevel, facts: ReadonlyMap<string, MeshFacts>, counted: Set<string>): number {
  const parts = slots.filter(use => use.key).length;
  let all = 0;
  for (const { key } of slots) if (key && !counted.has(key)) { counted.add(key); all += facts.get(key)?.bytes ?? bytes / parts; }
  return all;
}

export const cornersOf = (use: SlotUse, facts: ReadonlyMap<string, MeshFacts>): number => {
  const mesh = use.key ? facts.get(use.key) : undefined;
  const all = mesh && (mesh.corners || mesh.index);
  return all ? Math.min(all, use.corners || all) : use.key ? 0 : use.corners;
};

export const activeSlots = ({ levels, near: from }: FormLevels, near: boolean): boolean[] =>
  levels[0]!.slots.map((_, slot) => levels.slice(0, near ? undefined : from).some(level => level.slots[slot]!.key || level.slots[slot]!.corners));

// source: MEASURED on the herbs of the meadow (31 December 2026), 2,072 KB for some 13,000 triangles
const BYTES_PER_CORNER = 53;
// source: OURS, what is reckoned without a mesh gives way to a mesh about as fine, and to no other
const AS_FINE = { least: 1 / 3, most: 1.3 };
type Shown = Pick<SolidLevel, 'errorM' | 'stands'>;
type Waits = Shown & Pick<SolidLevel, 'needs'>;
// source: OURS, and where all that the picture asks for is there, every copy has the level that was reckoned for it and none needs a stand-in
export const outdone = (one: Waits, here: readonly Waits[], settled = false): boolean => !!one.stands && here.some(mesh => mesh.needs.length && (settled ? !mesh.stands
  : (!mesh.stands || !one.needs.length) && mesh.errorM <= AS_FINE.most * one.errorM && mesh.errorM >= AS_FINE.least * one.errorM));
export const shownLevels = ({ levels }: FormLevels, errors: readonly number[], here: readonly number[]): (Shown & { readonly level: number })[] => here.map(level => {
  const { stands, nominalM } = levels[level]!;
  return { level, errorM: stands ? nominalM : Number.isFinite(errors[level]!) ? errors[level]! : 1e30, ...stands && { stands } };
}).sort((a, b) => a.errorM - b.errorM || b.level - a.level);

function standingFor({ levels }: FormLevels, errorM: number): FormLevel | undefined {
  const all = levels.filter(({ stands }) => stands);
  return all.find(({ nominalM }) => nominalM <= errorM) ?? all.at(-1);
}
// source: OURS, what is not made yet counts for what it will take and for what stands in its place, whichever is more, so that nothing which arrives finds no room
export function cornersFor(form: FormLevels, level: number, slot: number, facts: ReadonlyMap<string, MeshFacts>): number {
  const { slots, bytes, needs, nominalM } = form.levels[level]!, use = slots[slot]!;
  if (needs.every(key => facts.has(key))) return cornersOf(use, facts);
  const stood = standingFor(form, nominalM)?.slots[slot]?.corners ?? 0;
  if (!use.key) return Math.max(use.corners, stood);
  const corners = facts.has(use.key) ? cornersOf(use, facts) : Math.min(use.triangles ? 3 * use.triangles : bytes / slots.filter(({ key }) => key).length / BYTES_PER_CORNER, use.corners || Infinity);
  return Math.max(corners, stood);
}
