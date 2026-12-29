import { isTile } from '../../names/change/record';
import { addressKey } from '../../names/change/address';
import type { UniverseChanges } from '../../names/change/updates';
import { usage } from '../verbs.mjs';

export interface ChangeDoors {
  readonly changes: UniverseChanges;
  moved(): void;
  undo(): boolean;
  redo(): boolean;
  fly?(key: string): boolean | Promise<boolean>;
}

function list(store: UniverseChanges) {
  return {
    changes: store.entries().map(({ scope, record, tile }, n) => {
      const x = tile ?? record!, { star, body } = x.address;
      return { n, scope, address: addressKey(x.address), ...star ? { star: star.seed } : {}, ...body ? { body } : {},
        ...isTile(x) ? { field: 'ground.tile', ground: x.address.ground, scaleM: x.scaleM, note: 'Applying ground edits is not in yet' }
          : { op: x.op, field: x.field, value: x.value }, since: x.since, order: x.order };
    }),
    looking: store.looking, clashes: store.clashes().length,
    unplaced: store.unplaced.map(u => ({ body: u.change.address.body, field: u.change.field, why: u.why })),
  };
}

export async function changeVerb(doors: ChangeDoors, name: string, args: string[]): Promise<object> {
  const store = doors.changes;
  if (name === 'undo' || name === 'redo') {
    if (!(name === 'undo' ? doors.undo() : doors.redo())) usage(`There is nothing to ${name}`);
    return list(store);
  }
  const [action, at] = args;
  if (action === 'keep') { store.keep(); doors.moved(); }
  else if (action === 'drop') { store.unlook(); doors.moved(); }
  else if (action === 'undo' || action === 'fly') {
    const entry = store.entries()[Number(at)];
    if (at === undefined || !entry) usage('Run changes for their numbers');
    if (action === 'undo') { store.revert(entry.key); doors.moved(); }
    else if (!doors.fly) usage('Flying to a change is not in yet on this engine');
    else if (!await doors.fly(entry.key)) usage('The changed place could not be reached');
  } else if (action !== undefined) usage('Use changes, changes undo N, changes fly N, changes keep or changes drop');
  return list(store);
}
