import { selectView, whenLeft } from '../engine/view-choice';
import { chooseFields, fieldList, findFields, MOST_FIELDS, sciences, type ListedField } from '../search/field-list';
import { scales } from '../search/field';
import type { PageEngine as Engine } from './page-engine';

const row = (f: ListedField) => `${f.id}  ${f.name}${f.unit ? ' (' + f.unit + ')' : ''}  ${f.scale}, ${f.science}${f.why ? '  not in yet: ' + f.why : ''}`;

export function showFields(session: Parameters<typeof selectView>[0] & { debug: Engine['session']['debug'] }, words: string) {
  const choice = chooseFields(words);
  if (choice) selectView(session, 'bare');
  session.debug.fields = choice;
  if (choice) whenLeft(session, () => { session.debug.fields = undefined; });
  return choice;
}

/** `/view fields <words>` lists the register; `/view field <id>,<id> [side|height]` shows up to six on the bare picture. */
export function fieldCommand(e: Engine, args: string): string {
  const [verb = '', ...rest] = args.trim().split(/\s+/), words = rest.join(' ');
  if (verb.toLowerCase() === 'fields') {
    if (!words) return `${fieldList.length} fields. Search by name, scale (${scales.join(', ')}) or science (${sciences.join(', ')}): /view fields geology planet`;
    const found = findFields(words);
    return found.length ? found.map(row).join('\n') : 'No field matches ' + words;
  }
  if (!words) return `Usage: /view field <id>[,<id>] [side|height], at most ${MOST_FIELDS}, or /view field off`;
  let choice;
  try { choice = showFields(e.session, words); } catch (error) { return error instanceof Error ? error.message : String(error); }
  e.changed();
  return choice ? 'Fields: ' + choice.list.map(f => f.why ? `${f.id} not in yet: ${f.why}` : f.id).join(', ') : 'Fields off';
}
