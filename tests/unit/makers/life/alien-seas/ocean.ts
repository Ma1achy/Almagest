import { it } from 'vitest';
import { allSeaScene, type AllSeaView } from '../../../../../src/makers/life/alien-seas/all-sea';
import old from './all-sea.reference.json';
import { readTold, sameLife } from './sea-told';

function subject(view: string) {
  const [kind, name] = view.split(' ');
  return kind === 'beast' ? name! < 'n' ? 'animals-a-to-m' : 'animals-n-to-z' : kind;
}

export function oceanViews(group: 'animals-a-to-m' | 'animals-n-to-z' | 'hand' | AllSeaView): void {
  const views = Object.entries(old).filter(([view]) => subject(view) === group);
  it.each(views)('%s is as the old program set it out', (view, was) => sameLife(allSeaScene(view as AllSeaView).life, readTold(was)), 600_000);
}
