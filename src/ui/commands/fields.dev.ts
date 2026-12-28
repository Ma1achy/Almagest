import { selectView, whenLeft } from '../../engine/render/views/view-choice.dev';
import { chooseFields, fieldList, findFields, MOST_FIELDS, sciences, type ListedField } from '../../search/field/list.dev';
import { scales } from '../../search/field';
import type { ViewHost } from '../../engine/render/views/view-choice.dev';

const row = (f: ListedField) => `${f.id}  ${f.name}${f.unit ? ' (' + f.unit + ')' : ''}  ${f.scale}, ${f.science}${f.why ? '  not in yet: ' + f.why : ''}`;

export function showFields(session: ViewHost, words: string) {
  const result = chooseFields(words);
  if (!result.ok) return result;
  const choice = result.value;
  if (choice) selectView(session, 'bare');
  session.debug.fields = choice;
  if (choice) whenLeft(session, () => { session.debug.fields = undefined; });
  return result;
}

export function fieldCommand(e: { session: ViewHost; changed(): void }, args: string): string {
  const [verb = '', ...rest] = args.trim().split(/\s+/), words = rest.join(' ');
  if (verb.toLowerCase() === 'fields') {
    if (!words) return `${fieldList.length} fields. Search by name, scale (${scales.join(', ')}) or science (${sciences.join(', ')}): /view fields geology planet`;
    const found = findFields(words);
    return found.length ? found.map(row).join('\n') : 'No field matches ' + words;
  }
  if (!words) return `Usage: /view field <id>[,<id>] [side|height], at most ${MOST_FIELDS}, or /view field off`;
  const result = showFields(e.session, words);
  if (!result.ok) return result.error.message;
  const choice = result.value;
  e.changed();
  return choice ? 'Fields: ' + choice.list.map(f => f.why ? `${f.id} not in yet: ${f.why}` : f.id).join(', ') : 'Fields off';
}
