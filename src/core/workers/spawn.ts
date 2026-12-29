import { logMessage } from '../messages/log';

export const workerFaults: string[] = [];
const KEPT = 40, said = new Set<string>();
export function noteFault(what: string, detail = ''): void {
  if (said.has(what)) return;
  const text = detail ? `${what}\n${detail}` : what;
  if (workerFaults.length < KEPT) { said.add(what); workerFaults.push(text); }
  console.error(text);
  logMessage(what, 'error');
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
