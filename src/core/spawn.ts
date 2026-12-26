/** Workers whose failures always reach somebody. A failure that nobody hears leaves its work asked for and never done. */
import { logMessage } from './messages';

/** What failed off the page's thread, first to last: for the page's own report. */
export const workerFaults: string[] = [];
const KEPT = 40, said = new Set<string>();
/** Said once for each `what`; `detail`, such as a stack, may differ from time to time. */
export function noteFault(what: string, detail = ''): void {
  if (said.has(what)) return;
  const text = detail ? `${what}\n${detail}` : what;
  if (workerFaults.length < KEPT) { said.add(what); workerFaults.push(text); }
  console.error(text);
  logMessage(what, 'error');
}
/** `make` must name the script itself, or the build does not find it. `failed` gives back what was asked of the worker: it did not start, threw, or gave an answer that cannot be read. */
export function spawn(name: string, make: () => Worker, failed: (why: string) => void): Worker {
  const worker = make();
  worker.onerror = worker.onmessageerror = (e: Event) => {
    e.preventDefault();
    const why = (e as Partial<ErrorEvent>).message || (e.type === 'messageerror' ? 'an answer that cannot be read' : 'the script did not start');
    noteFault(`Worker '${name}': ${why}`); failed(why);
  };
  return worker;
}
/** On the worker's side, for work that waits: what it throws reaches the page's handler, which a rejected promise does not. */
export const answering = <E>(work: (event: E) => Promise<void>) => (event: E): void => { work(event).catch((error: unknown) => { setTimeout(() => { throw error; }); }); };
/** For work that nobody waits for: its failure is said by name, once. Work that was called off is no failure. */
export function heard(work: Promise<unknown>, what: string): void {
  work.catch((error: unknown) => {
    if (error instanceof Error && error.name === 'AbortError') return;
    noteFault(what, error instanceof Error ? error.stack ?? error.message : String(error));
  });
}
