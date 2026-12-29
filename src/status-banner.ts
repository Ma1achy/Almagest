/** What the program has to say in passing, for whatever shows it. Said before anyone listens, it waits. The engine's own state comes as an event (gpu/context.ts). */
export interface Note { text: string; kind: 'error' | 'notice' }
const notes: Note[] = [];
let hear: ((n: Note) => void) | null = null;
export function onNote(listener: (n: Note) => void) { hear = listener; notes.splice(0).forEach(listener); }

export function showStatus(message: string, kind: Note['kind'] = 'error'): void {
  const note = { text: message, kind };
  if (hear) hear(note); else if (notes.length < 5) notes.push(note);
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
export const buildName = () => __ALMAGEST_BUILD_SOURCE__.mode === 'build'
  ? (__ALMAGEST_BUILD_SOURCE__.commit?.slice(0, 7) ?? 'unknown') + (__ALMAGEST_BUILD_SOURCE__.dirty ? ' and changes' : '') : 'Development';
