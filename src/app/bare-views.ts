/** Every view of the one list, chosen on the bare page: those it can draw, the others named as not in yet. */
import { viewByName, views, type View } from '../engine/debug-views';

/** The marks, the cells of the tree, and the ground's pages by level. */
export const drawsOnBare = (v: View) => !!v.bare || !!v.channel || v.id === 'patches';

export function viewOptions() {
  return [...views].sort((a, b) => Number(drawsOnBare(b)) - Number(drawsOnBare(a)))
    .map(v => ({ id: v.id, label: drawsOnBare(v) ? v.label : v.label + ': not in yet', drawn: drawsOnBare(v) }));
}

/** The view an address or a list asks for, if the page draws it. */
export function bareView(name: string) {
  const view = viewByName(name);
  if (!view) throw Error('Choose a view from views');
  return drawsOnBare(view) ? view : undefined;
}
