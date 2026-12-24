/**
 * What the program has to say about itself, for whatever shows it. Said before anyone listens, it waits; the engine's state (`graphics`)
 * stands until it is cleared, notes pass.
 */
export interface Said { graphics: { text: string; retry?: () => void } | null; notes: { text: string; kind: 'error' | 'notice' }[] }
const said: Said = { graphics: null, notes: [] };
let hear: ((s: Said) => void) | null = null;
export function onStatus(listener: (s: Said) => void) { hear = listener; if (said.graphics || said.notes.length) listener(said); }

export function showStatus(message: string, kind: 'error' | 'notice' = 'error'): void {
  if (said.notes.some(n => n.text === message)) return;
  said.notes.push({ text: message, kind });
  if (said.notes.length > 5) said.notes.shift();
  hear?.(said);
}
export function graphicsStatus(message: string, retry?: () => void): void {
  if (!message && !said.graphics) return;
  said.graphics = message ? { text: message, ...(retry ? { retry } : {}) } : null;
  hear?.(said);
}
export function installErrorReporting(): void {
  window.addEventListener('error', e => {
    if (e.message) showStatus(`Error: ${e.message}${e.filename ? ` (${e.filename.split('/').pop()}:${e.lineno})` : ''}`);
  });
  window.addEventListener('unhandledrejection', e => {
    showStatus(`Error: ${e.reason instanceof Error ? e.reason.message : String(e.reason)}`);
  });
}
/** The build, so that a report can name it. */
export const buildName = () => __ROSSE_BUILD_SOURCE__.mode === 'build'
  ? (__ROSSE_BUILD_SOURCE__.commit?.slice(0, 7) ?? 'unknown') + (__ROSSE_BUILD_SOURCE__.dirty ? ' and changes' : '') : 'Development';
