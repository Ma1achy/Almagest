import { it } from 'vitest';
import { WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';
const scenes = import.meta.glob<any>('../../../../../src/kinds/*/*/scenes.ts');
const want = (process.env.K ?? '').split(',');
it('stat', async () => {
  for (const [path, load] of Object.entries(scenes)) {
    const id = path.split('/').at(-2)!; if (!want.includes(id)) continue;
    const m = await load(); const list = (Object.values(m).find(Array.isArray) ?? []) as any[];
    console.log('##', id, list.map(s => s.name).join(' ').slice(0, 300));
    const s = list[0]; if (!s) continue; const t0 = performance.now();
    const items = s.items; console.log(s.name, 'items', items.length, 'ms', performance.now() - t0 | 0);
    for (const kind of WORLD_KINDS) { let it0; try { kind.fixed(items[0].data); kind.reachM(items[0]); it0 = items[0]; } catch { continue; }
      if (!path.includes('/' + kind.id + '/') && !(process.env.ALSO ?? '').split(',').includes(kind.id)) continue;
      console.log(kind.id, 'levels', kind.levels.length, 'pieces', it0.pieces?.length, 'groups', it0.groups?.length, JSON.stringify(it0.groups?.slice(0, 2)), 'reach', kind.reachM(it0), 'size', it0.size, kind.detailScale?.(it0.data), JSON.stringify(it0.pieces?.[0])?.slice(0, 200));
      for (const [i, l] of kind.levels.entries()) for (const [slot, u] of [l, ...l.more ?? []].entries()) {
        const job = u.needs?.job; let say = '';
        if (job) { const j = kind.jobs![job]!; const t = performance.now(); const made: any = j.run(j.of?.(it0.data) ?? it0.data); say = `${performance.now() - t | 0} ms index ${made.index.length} words ${made.words.length} corners ${made.corners} parts ${made.parts?.pieces.length}/${made.parts?.groups.length} regions ${made.regions?.length} err ${JSON.stringify(made.error && { l: made.error.lengthM, p: made.error.projectedM, a: made.error.appearanceM, c: made.error.coverage })}`; }
        console.log(' ', i, slot, l.whole ? 'whole' : '', job ?? '', 'c', u.corners, u.omitted ?? '', u.measuresWhole ? 'mw' : '', JSON.stringify(l.error(it0.data)), say);
      } }
  }
}, 600000);
