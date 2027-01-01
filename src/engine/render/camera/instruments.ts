import { DEFAULT_LOOK, PLAIN, WHOLE_GALAXY_LOOK } from './default-look';
import { LOOKS, type LookId } from './graph/looks';

// source: OURS, the visitor leaves the choice to the page
export const AUTOMATIC = 'automatic';
export interface PageInstrument { readonly id: string; readonly name: string; readonly look?: LookId }

const idOf = (name: string) => name.toLowerCase().replaceAll(' ', '-');
const developed: readonly PageInstrument[] = [
  { id: PLAIN, name: LOOKS.plain.name, look: 'plain' },
  ...(Object.keys(LOOKS) as LookId[]).filter(look => look !== 'plain').map(look => ({ id: idOf(LOOKS[look].name), name: LOOKS[look].name, look })),
];

export const instrumentByItself = (wholeGalaxy: boolean) => idOf(LOOKS[wholeGalaxy ? WHOLE_GALAXY_LOOK : DEFAULT_LOOK].name);
export const developedHere = (id: string): PageInstrument | undefined => developed.find(one => one.id === id);

export async function pageInstrument(id: string): Promise<PageInstrument | undefined> {
  if (id === AUTOMATIC) return { id, name: 'Automatic' };
  const own = developedHere(id);
  if (own) return own;
  const record = (await import('./capture/presets')).resolveInstrumentRecord(id);
  return record && { id, name: record.name };
}

export async function pageInstruments(): Promise<readonly PageInstrument[]> {
  const { builtInInstrumentRecords, listInstrumentRecords } = await import('./capture/presets');
  const named = Object.entries(builtInInstrumentRecords()), held = new Set(named.map(([, { id }]) => id));
  return [{ id: AUTOMATIC, name: 'Automatic' }, ...developed, ...named.map(([id, { name }]) => ({ id, name })), ...listInstrumentRecords().filter(({ id }) => !held.has(id)).map(({ id, name }) => ({ id, name }))];
}
