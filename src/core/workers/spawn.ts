import { logMessage } from '../messages/log';

export const workerFaults: string[] = [];
const KEPT = 40, resolved = new Set<string>();
const headlineOf = (text: string) => text.split('\n')[0] ?? '';

export function noteFault(what: string, detail = ''): void {
  const headline = headlineOf(what);
  const already = workerFaults.some(entry => headlineOf(entry) === headline);
  resolved.delete(headline);
  if (already) return;
  const text = detail ? `${what}\n${detail}` : what;
  if (workerFaults.length < KEPT) workerFaults.push(text);
  console.error(text);
  logMessage(what, 'error');
}

export function resolveFault(what: string): void {
  const headline = headlineOf(what);
  if (workerFaults.some(entry => headlineOf(entry) === headline)) resolved.add(headline);
}

export function readWorkerFaults(): { readonly standing: readonly string[]; readonly past: readonly string[] } {
  const standing: string[] = [], past: string[] = [];
  const present = new Set<string>(), seenStanding = new Set<string>(), seenPast = new Set<string>();
  for (const entry of workerFaults) {
    const headline = headlineOf(entry);
    if (!headline) continue;
    present.add(headline);
    if (resolved.has(headline)) {
      if (!seenPast.has(headline)) { seenPast.add(headline); past.push(headline); }
    } else if (!seenStanding.has(headline)) {
      seenStanding.add(headline);
      standing.push(headline);
    }
  }
  for (const headline of resolved) if (!present.has(headline)) resolved.delete(headline);
  return { standing, past };
}
export interface WorkerErrors {
  onerror?: ((e: ErrorEvent) => void) | null;
  onmessageerror?: ((e: MessageEvent) => void) | null;
}

export function spawn<W extends WorkerErrors = Worker>(name: string, make: () => W, failed: (why: string) => void): W {
  const worker = make();
  worker.onerror = worker.onmessageerror = (e: Event) => {
    e.preventDefault?.();
    const { message, filename, lineno } = e as Partial<ErrorEvent>, why = message || (e.type === 'messageerror' ? 'an answer that cannot be read' : 'the script did not start');
    noteFault(`Worker '${name}': ${why}`, filename && `${filename}:${lineno}`); failed(why);
  };
  return worker;
}
export const answering = <E>(work: (event: E) => Promise<void>) => (event: E): void => { work(event).catch((error: unknown) => globalThis.reportError(error)); };
export const cancelled = (error: unknown): boolean => error instanceof Error && error.name === 'AbortError';
export function noteFailure(what: string, error: unknown): void {
  if (!cancelled(error)) noteFault(what, error instanceof Error ? error.stack ?? error.message : String(error));
}
export function heard(work: Promise<unknown>, what: string): void {
  work.catch((error: unknown) => noteFailure(what, error));
}
