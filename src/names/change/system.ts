import { applyEdits, hangsOn, isAddedBodyId, seedValue, withAdds, type Edits } from '../../universe/systems/edit';
import type { StarSystem } from '../../universe/systems/record';
import { cloneAddress, type ChangeAddress } from './address';
import { cloneChange, type ChangeRecord, type UnplacedChange } from './record';
import { OLD_ADDED, type UniverseChanges } from './updates';
import { cleanName } from '../own';
import type { GalaxyAt } from '../../universe/address/index';
import type { StarAt } from '../place/where';

type AddKind = 'planet' | 'moon' | 'twin' | 'belt' | 'star';
const kindOfAdd = (id: string, v: unknown): AddKind => v === 'moon' || v === 'twin' ? v : id.includes('~') ? 'belt' : v === 'star' ? 'star' : 'planet';
const hostOf = (id: string, kind: AddKind) => kind === 'star' ? '' : kind === 'belt' ? id.slice(0, id.lastIndexOf('~')) : kind === 'planet' ? id.replace(/(?:#\d+|[1-9]\d?)$/, '') : id.slice(0, id.lastIndexOf('-'));

export function renumbered(changes: Record<string, number | string | undefined>, number: (host: string, kind: AddKind, id: string) => string): Record<string, number | string | undefined> {
  const names = new Map<string, string>();
  const rename = (id: string): string => {
    const own = names.get(id);
    if (own) return own;
    for (const [was, now] of names) {
      if (was === 'B' && /^[A-F]B(?![#])/.test(id)) return id.replace(/^([A-F])B/, `$1${now}`);
      if (hangsOn(id, was)) return now + id.slice(was.length);
    }
    return id;
  };
  const plain = Object.entries(changes).filter(([k, v]) => k[0] === '+' && v !== undefined && !isAddedBodyId(k)).sort(([a], [b]) => a.length - b.length || a.localeCompare(b));
  for (const [k, v] of plain) {
    const id = k.slice(1), kind = kindOfAdd(id, v);
    names.set(id, number(rename(hostOf(id, kind)), kind, id));
  }
  if (!names.size) return changes;
  return Object.fromEntries(Object.entries(changes).map(([path, v]) => {
    const sign = path[0] === '+' || path[0] === '-' ? path[0] : '', rest = path.slice(sign.length), dot = rest.indexOf('.'), id = dot < 0 ? rest : rest.slice(0, dot);
    return [sign + rename(id) + (dot < 0 ? '' : rest.slice(dot)), v];
  }));
}

export function editSystem(store: UniverseChanges, galaxy: GalaxyAt, star: StarAt, changes: Record<string, number | string | undefined>, made: StarSystem, drag = false): void {
  const edits = renumbered(changes, (host, kind) => store.allocateBodyId(host, kind));
  const at = (body: string): ChangeAddress => ({ galaxy, star, body });
  store.transaction(() => {
    const entries = Object.entries(edits);
    for (const [path, v] of entries) if (path[0] === '+') { if (v === undefined) drop(store, at(path.slice(1))); else store.add(at(path.slice(1)), v); }
    for (const [path, v] of entries) {
      if (path[0] !== '-') continue;
      const id = path.slice(1);
      if (v === undefined) store.restore(at(id)); else if (isAddedBodyId(id)) drop(store, at(id)); else store.takeAway(at(id));
    }
    const base = withAdds(made, store.systemEdits(galaxy, star) ?? {});
    for (const [path, v] of entries) {
      const dot = path.indexOf('.');
      if (path[0] === '+' || path[0] === '-' || dot <= 0) continue;
      const address = at(path.slice(0, dot)), field = path.slice(dot + 1);
      const to = field === 'name' && typeof v === 'string' ? cleanName(v) : v;
      if (to === undefined || to === '') store.unset(address, field);
      else store.set(address, field, to, seedValue(base, path));
    }
  }, drag);
}
function drop(store: UniverseChanges, address: ChangeAddress) {
  const id = address.body!;
  store.drop(address, body => hangsOn(body, id) || /^B#\d+$/.test(id) && body.includes(id));
}

export function applySystem(store: UniverseChanges, galaxy: GalaxyAt, star: StarAt, made: StarSystem): { system: StarSystem; unplaced: UnplacedChange[] } {
  const edits = store.systemEdits(galaxy, star);
  if (!edits) return { system: made, unplaced: [] };
  const { system, unplaced: raw } = applyEdits(made, edits);
  const unplaced = raw.flatMap(x => {
    const record = store.recordAt(galaxy, star, x.path);
    return record ? [{ change: cloneChange(record), why: x.why }] : [];
  });
  store.recordUnplaced(unplaced);
  return { system, unplaced };
}

export function changesOfEdits(galaxy: GalaxyAt, star: StarAt, edits: Edits): ChangeRecord[] {
  const numbered = renumbered(edits, (host, kind, id) => {
    const tail = /(\d+)$/.exec(id)?.[1] ?? String(Math.max(1, id.charCodeAt(id.length - 1) - 96));
    const n = OLD_ADDED + Number(tail);
    return kind === 'star' ? `B#${n}` : `${host}${kind === 'belt' ? '~' : kind === 'planet' ? '' : '-'}#${n}`;
  });
  return Object.entries(numbered).flatMap(([path, value]) => {
    if (value === undefined) return [];
    const sign = path[0] === '+' || path[0] === '-' ? path[0] : '', rest = path.slice(sign.length), dot = rest.indexOf('.');
    if (!sign && dot <= 0) return [];
    const address = cloneAddress({ galaxy, star, body: sign ? rest : rest.slice(0, dot) });
    const made = { address, since: '0', order: 0 };
    return [sign === '+' ? { op: 'add', ...made, field: '', value } : sign === '-' ? { op: 'remove', ...made, field: '' } : { op: 'set', ...made, field: rest.slice(dot + 1), value }] as ChangeRecord[];
  });
}
