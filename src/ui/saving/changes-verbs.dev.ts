import { unhandled } from '../../core/result';
import type { BareChanges } from '../../session/saving/kept-changes';
import type { UniverseChanges } from '../../names/change/updates';
import { buildSave, saveHash, saveToJson } from '../../names/saving/write';
import { summarizeChangeList } from '../../session/saving/changes';
import { designsInStore } from '../../session/saving/designs';
import { groupedChangeEntries, openSavedChanges, revertSavingKey } from '../../session/saving/history';
import { routesInStore } from '../../session/saving/routes';
import { usage } from '../verbs.mjs';

export interface ChangeDoors {
  readonly changes: UniverseChanges;
  readonly visit?: Pick<BareChanges, 'shareLink' | 'shareJson' | 'open'>;
  moved(): void;
  undo(): boolean;
  redo(): boolean;
  fly?(key: string): boolean | Promise<boolean>;
}

export async function changeVerb(doors: ChangeDoors, name: string, args: string[]): Promise<object> {
  const store = doors.changes;
  if (name === 'undo' || name === 'redo') {
    if (!(name === 'undo' ? doors.undo() : doors.redo())) usage(`There is nothing to ${name}`);
    return summarizeChangeList(store);
  }
  const [action, at] = args;
  if (action === 'link') {
    const link = doors.visit ? doors.visit.shareLink() : saveHash(buildSave({ changes: store, moment: store.clock() }));
    return { link, chars: link.length };
  }
  if (action === 'file') {
    const json = doors.visit ? doors.visit.shareJson() : saveToJson(buildSave({ changes: store, moment: store.clock() }));
    return { json, bytes: json.length };
  }
  if (action === 'open') {
    const payload = args.slice(1).join(' ');
    if (!payload) usage('Give a #save= link or universe JSON to open');
    if (doors.visit) {
      const opened = await doors.visit.open(payload);
      if (!opened.ok) {
        switch (opened.error.kind) {
          case 'damaged file': return usage('That save link or file could not be read');
          case 'foreign universe': return usage('That save is for another universe seed or recipe');
          case 'saved scene': case 'saved sight': case 'galaxy visit': case 'saved star': case 'saved frame': case 'body':
            return usage(opened.error.message);
          default: return unhandled(opened.error);
        }
      }
      return { ...summarizeChangeList(store), refused: opened.value.refused };
    }
    const opened = openSavedChanges(payload);
    if (!opened.ok) usage('That save link or file could not be read');
    if (opened.value.changes.universe !== store.universe) usage('That save is for another universe seed or recipe');
    store.look(opened.value.save.name ?? 'Save', opened.value.save.changes, opened.value.save.tiles);
    doors.moved();
    return { ...summarizeChangeList(store), refused: opened.value.refused };
  }
  if (action === 'routes') {
    const routes = routesInStore(store);
    if (!routes.ok) usage(routes.error.kind === 'outside-law' ? routes.error.says : routes.error.kind);
    return { count: routes.value.length, routes: routes.value };
  }
  if (action === 'designs') {
    const designs = designsInStore(store);
    if (!designs.ok) usage(designs.error.kind === 'outside-law' ? designs.error.says : designs.error.kind);
    return { count: designs.value.length, designs: designs.value };
  }
  if (action === 'keep') { store.keep(); doors.moved(); }
  else if (action === 'drop') { store.unlook(); doors.moved(); }
  else if (action === 'undo' || action === 'fly') {
    const entry = groupedChangeEntries(store)[Number(at)];
    if (at === undefined || !entry) usage('Run changes for their numbers');
    if (action === 'undo') { revertSavingKey(store, entry.key); doors.moved(); }
    else if (!doors.fly) usage('Flying to a change is not in yet on this engine');
    else if (!await doors.fly(entry.key)) usage('The changed place could not be reached');
  } else if (action !== undefined && action !== 'list') {
    usage('Use changes, changes undo N, changes fly N, changes keep, changes drop, changes link, changes file, changes open LINK, changes routes or changes designs');
  }
  return summarizeChangeList(store);
}
