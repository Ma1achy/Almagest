export type MessageKind = 'error' | 'warning' | 'info' | 'debug';

export interface LogOptions {
  ms?: number;
  tone?: 'green';
  act?: () => void;
  label?: string;
  actionId?: string;
}

export interface Listener { log(text: string, kind?: MessageKind, opts?: LogOptions): unknown }

interface QueuedNote { text: string; kind: MessageKind; opts?: LogOptions }
const pending: QueuedNote[] = [];
let sink: Listener | null = null;

export function connectConsole(target: Listener | null): void {
  sink = target;
  if (!sink) return;
  for (const n of pending.splice(0)) sink.log(n.text, n.kind, n.opts);
}

export function logMessage(text: string, kind: MessageKind = 'info', opts?: LogOptions): void {
  if (sink) sink.log(text, kind, opts);
  else {
    pending.push({ text, kind, opts });
    if (pending.length > 500) pending.shift();
  }
}

let errorReportingInstalled = false;
export function installErrorReporting(): void {
  if (errorReportingInstalled || typeof window === 'undefined') return;
  errorReportingInstalled = true;
  window.addEventListener('error', e => {
    if (e.message) logMessage(`Error: ${e.message}${e.filename ? ` (${e.filename.split('/').pop()}:${e.lineno})` : ''}`, 'error');
  });
  window.addEventListener('unhandledrejection', e => {
    logMessage(`Error: ${e.reason instanceof Error ? e.reason.message : String(e.reason)}`, 'error');
  });
}
