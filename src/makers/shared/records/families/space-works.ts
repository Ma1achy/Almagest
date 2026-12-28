import { listSpaceBasesByGroup, SPACE_GROUPS, type SpaceBaseSourceGroup, type SpaceDesignBase } from '../../../built/space-works/design/bases';
import { HOLDS, type Family } from '../family';
import type { Choice, Handles, NumberHandle, Path } from '../form';
import { FRAME } from '../sketch/svg';

export type WorkBody = Readonly<Record<string, unknown>>;
const isObject = (x: unknown): x is WorkBody => typeof x === 'object' && x !== null && !Array.isArray(x);
const keysOf = (at: string): Path => at.split('.').map(k => /^\d+$/.test(k) ? Number(k) : k);
const TECH_TOP = 1.01;

function valueAt(body: unknown, at: Path): unknown {
  return at.reduce<unknown>((here, key) => Array.isArray(here) ? here[Number(key)] : isObject(here) ? here[key] : undefined, body);
}
function withPart(body: unknown, [key, ...rest]: Path, part: unknown): unknown {
  if (key === undefined) return part;
  if (Array.isArray(body)) return body.map((x: unknown, i) => i === key ? withPart(x, rest, part) : x);
  return isObject(body) ? { ...body, [key]: withPart(body[key], rest, part) } : body;
}

function handlesOf(base: SpaceDesignBase) {
  return (body: WorkBody): Handles => {
    const numbers: Record<string, NumberHandle> = {}, choices: Record<string, Choice> = {};
    for (const [key, { range, unit = '' }] of Object.entries(base.numbers)) { const at = keysOf(key), v = valueAt(body, at); if (typeof v === 'number') numbers[key] = { scale: range[0] > 0 && v > 0 ? 'factor' : 'even', at: [at], unit, range: [Math.min(v, range[0]), Math.max(v, range[1])] }; }
    for (const [key, { from }] of Object.entries(base.choices)) { const at = keysOf(key), v = valueAt(body, at); if (typeof v === 'string') choices[key] = { at, options: [...new Set([v, ...from])] }; }
    return { numbers, choices, parts: Object.fromEntries(Object.entries(base.parts).flatMap(([slot, { fits }]) => valueAt(body, keysOf(slot)) === undefined ? [] : [[slot, { fits: fits[0] ?? slot }]])) };
  };
}
const strengthOf = (body: WorkBody) => { const v = valueAt(body, ['craft', 'strength']); return typeof v === 'number' ? v : 0; };
// source: base/holds.rs of the made core: over 3 GPa no known stuff holds
const KNOWN_STRENGTH_PA = 3e9;

function familyOf(group: SpaceBaseSourceGroup): Family<WorkBody, WorkBody> {
  const byId = new Map(listSpaceBasesByGroup(group).map(b => [b.id, b])), baseIn = (body: WorkBody) => byId.get(String(body.id));
  return {
    name: `space work: ${group}`, kind: 'machine',
    laws: [{ name: 'Known works are made of known stuff', judge: (body, original) => strengthOf(original) > KNOWN_STRENGTH_PA || strengthOf(body) <= KNOWN_STRENGTH_PA ? HOLDS : { holds: false, why: 'stronger than any known stuff' } }],
    originals: () => [...byId.values()].map(b => {
      const [least = 0] = b.causes.techLevel ?? [];
      return { id: `${group}:${b.id}`, name: b.name, author: 'hand', body: { ...b.body, id: b.id }, goesWith: [group, ...b.wants], imagined: 'peoples', where: group === 'instrument' || group === 'alien-machine' ? 'ground' : 'space', causes: { tech: [Number(least) - 0.01, Number(least), TECH_TOP, TECH_TOP + 1] } };
    }),
    handles(body) { const base = baseIn(body); return base ? handlesOf(base)(body) : { numbers: {}, choices: {}, parts: {} }; },
    lent(body, slot, donor, donorSlot) { const next = withPart(body, keysOf(slot), valueAt(donor, keysOf(donorSlot))); return isObject(next) ? next : body; },
    named: (body, id, name) => ({ ...body, id, base: name, ...'name' in body && { name }, ...'what' in body && { what: '' } }),
    build: body => body,
    rough: body => `<rect x="60" y="50" width="${FRAME.width - 120}" height="${FRAME.height - 100}" fill="none" stroke="#ccc"/><text x="${FRAME.width / 2}" y="${FRAME.height - 6}" fill="#ccc" font-size="9" text-anchor="middle">${group}, ${Object.keys(body).length} fields</text>`,
  };
}
export const spaceWorks = SPACE_GROUPS.map(familyOf);
