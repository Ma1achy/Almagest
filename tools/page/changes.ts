import type { FieldId } from '../../src/engine/fields';
import type { AnyKind } from '../../src/engine/kind';
import type { Things } from '../../src/engine/things';
import type { JobSource } from '../../src/engine/jobs';

export function readers(kinds: readonly AnyKind[], changed: ReadonlySet<string>, allFields: boolean) {
  const ids = new Set(changed), fields = new Set<FieldId>();
  for (;;) {
    const n = ids.size;
    for (const k of kinds) if (ids.has(k.id)) {
      for (const f of [...k.fields?.owns ?? [], ...k.fields?.changes ?? []]) fields.add(f.field);
    }
    for (const k of kinds) {
      const f = k.fields;
      const reads = [...f?.reads ?? [], ...[...f?.owns ?? [], ...f?.changes ?? []].flatMap(o => o.reads ?? [])];
      if (reads.some(r => allFields || fields.has(r)) || k.with && ids.has(k.with)) ids.add(k.id);
    }
    if (ids.size === n) return ids;
  }
}

export function replaceRecords(things: Things, next: readonly AnyKind[], ids: ReadonlySet<string>, stamp: number) {
  const placer = things.placer, placed = placer['held'];
  const manual = [...things.index['cells'].values()].flatMap(({ cell, kinds }) =>
    [...kinds].flatMap(([id, entries]) => {
      if (!ids.has(id) || !entries.length || entries[0]!.came !== -Infinity) return [];
      const kind = next.find(k => k.id === id)!;
      const items = entries.map(e => e.item);
      for (const item of items) {
        const r = kind.reachM(item);
        if (!(r > 0 && Number.isFinite(r))) throw Error(`Check the bounds of ${id} before applying this change`);
      }
      return [{ cell, kind, items }];
    }));
  return () => {
    for (const [key, h] of placed) if (ids.has(h.kind.id)) {
      if (h.there) things.index.drop(h.cell, h.kind);
      placed.delete(key);
    }
    for (const { cell, kind, items } of manual) things.index.put(cell, kind, items);
    for (const k of next) if (ids.has(k.id)) (k as JobSource).revision = stamp;
    placer['key'] = '';
    things['asked'] = null;
    things['from'] = null;
    things['changed']();
  };
}
