import { attemptAsync } from '../../core/result';
import { noteFault } from '../../core/workers/spawn';
import { scales, type Field } from '../../search/field';
import { plugs } from './cards';
import type { Plug } from './contract';
import { facesFor } from './faces';

export async function withPlugged(own: readonly Field[], list: readonly Plug[] = plugs) {
  const take = facesFor(list), faults: string[] = [], fields = [...own], ids = new Set(own.map(f => f.id));
  const fieldPlugs = list.filter(plug => plug.fields).sort((a, b) => (a.fields!.order ?? 0) - (b.fields!.order ?? 0));
  const opened = await Promise.all(fieldPlugs.map(plug =>
    attemptAsync(() => plug.fields!.open(take(plug)), why => ({ kind: 'not-loaded', why: String(why) })).then(made => ({ plug, made })),
  ));
  const tell = (text: string) => { faults.push(text); noteFault(text); };
  for (const { plug, made } of opened) {
    if (!made.ok) { tell(`The fields of ${plug.name} did not load: ${made.error.why}`); continue; }
    for (const field of made.value) {
      if (ids.has(field.id)) { tell(`${plug.name}: there is a field ${field.id} already`); continue; }
      ids.add(field.id);
      fields.push(plug.fields!.science ? { science: plug.fields!.science, ...field } : field);
    }
  }
  fields.sort((a, b) => scales.indexOf(a.scale) - scales.indexOf(b.scale));
  return { fields, faults };
}
