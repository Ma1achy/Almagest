import { attemptAsync, type Result } from '../../core/result';
import { heard } from '../../core/workers/spawn';
import type { FindPage } from '../../search/find/verb';
import type { VerbFault } from '../../session/plug/contract';
import { sayFault } from '../../session/plug/register';
import type { Row } from '../drawing/rows';

interface SearchVisit {
  ask(words: string, tags: string): Promise<Result<FindPage, VerbFault>>;
  mark(marks: FindPage['marks']): void;
  changed(): void;
}

export function searchRows(visit: SearchVisit) {
  let words = '', tags = '', pending = 0, status = '', page: FindPage | undefined;
  async function submit(text: string) {
    words = text.trim();
    const request = ++pending;
    status = 'Finding places and things';
    page = undefined;
    visit.changed();
    const reply = await attemptAsync(() => visit.ask(words, tags), why => ({ kind: 'not-loaded', face: 'Find', why: String(why) } as const));
    if (request !== pending) return;
    const found = reply.ok ? reply.value : reply;
    page = found.ok ? found.value : undefined;
    visit.mark(page?.marks ?? []);
    status = found.ok ? found.value.matches.length ? '' : 'No matches here'
      : found.error.kind === 'usage' ? found.error.say : sayFault(found.error);
    visit.changed();
  }
  function rows(): Row[] {
    const result: Row[] = [
      { id: 'find', name: 'Find', typed: words, type: text => {
        heard(submit(text), 'Find did not finish');
        return true;
      } },
      { id: 'tags', name: 'Tags', typed: tags, type: text => {
        tags = text.trim();
        if (words) heard(submit(words), 'Find did not finish');
        return true;
      } },
    ];
    if (status) result.push({ id: 'find-status', name: 'Status', text: status, held: true });
    for (const { address, name, tags, numbers } of page?.matches ?? []) {
      result.push({ id: address, name: name.name, text: tags.join(', '),
        says: [name.full, ...numbers.map(({ what, value, unit }) => `${what} ${Number(value.toPrecision(4))} ${unit}`)].join('. ') });
    }
    const missing = page?.unavailable[0];
    if (missing) result.push({ id: 'find-unavailable', name: missing.stage, text: sayFault(missing.fault), held: true });
    return result;
  }
  return { rows, submit };
}
