import { attemptAsync, type Result } from '../../core/result';
import { heard } from '../../core/workers/spawn';
import type { FindPage } from '../../search/find/verb';
import type { VerbFault } from '../../session/plug/contract';
import { sayFault } from '../../session/plug/register';
import type { Row } from '../drawing/rows';

interface SearchVisit {
  ask(words: string, tags: string, nearby?: true): Promise<Result<FindPage, VerbFault>>;
  stream?(words: string, tags: string, nearby: true | undefined, signal: AbortSignal, progress: (page: FindPage) => void): Promise<Result<FindPage, VerbFault>>;
  mark(marks: FindPage['marks']): void;
  over?(address?: string): void;
  changed(): void;
}

export function searchRows(visit: SearchVisit) {
  let marked = new Set<string>();
  let words = '', tags = '', pending = 0, status = '', page: FindPage | undefined;
  let active: AbortController | undefined;
  const show = (next: FindPage | undefined) => {
    page = next;
    marked = new Set(page?.marks.map(mark => mark.address));
    visit.mark(page?.marks ?? []);
  };
  async function submit(text: string, nearby?: true) {
    words = text.trim();
    active?.abort();
    const control = new AbortController();
    active = control;
    const request = ++pending;
    status = 'Finding places and things';
    page = undefined;
    visit.changed();
    const progress = (next: FindPage) => {
      if (request !== pending) return;
      if (next.covered && next.covered.coveredMpc > 0) {
        status = `Searched ${next.covered.coveredMpc} Mpc`;
      }
      if (next.matches.length) show(next);
      visit.changed();
    };
    const reply = await attemptAsync(() => visit.stream ? visit.stream(words, tags, nearby, control.signal, progress)
      : nearby ? visit.ask(words, tags, nearby) : visit.ask(words, tags), why => ({ kind: 'not-loaded', face: 'Find', why: String(why) } as const));
    if (request !== pending) return;
    const found = reply.ok ? reply.value : reply;
    show(found.ok ? found.value : undefined);
    active = undefined;
    status = found.ok ? found.value.covered?.truncated ? 'Search budget reached'
      : found.value.matches.length ? '' : 'No matches here'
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
        if (words || tags) heard(submit(words), 'Find did not finish');
        return true;
      } },
      { id: 'find-nearby', name: 'Nearby', run: () => heard(submit('', true), 'Find did not finish') },
    ];
    if (status) result.push({ id: 'find-status', name: 'Status', text: status, held: true });
    for (const { address, name, tags, numbers } of page?.matches ?? []) {
      result.push({ id: address, over: x => visit.over?.(x === null ? undefined : address), name: name.name, text: tags.join(', '), lit: marked.has(address),
        says: [name.full, ...numbers.map(({ what, value, unit }) => `${what} ${Number(value.toPrecision(4))} ${unit}`)].join('. ') });
    }
    const missing = page?.unavailable[0];
    if (missing) result.push({ id: 'find-unavailable', name: missing.stage, text: sayFault(missing.fault), held: true });
    return result;
  }
  return { rows, submit };
}
