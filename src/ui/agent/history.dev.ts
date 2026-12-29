import { usage } from '../verbs.mjs';

interface Note { readonly asked: string; readonly went: string }

const notes: Note[] = [];
// source: OURS, enough for a day of asking
const MOST_SAID = 500;
const HISTORY_COMMANDS: ReadonlySet<string> = new Set(['export', 'copy', 'clear']);

export function keep(verb: string, note: Note) {
  if (HISTORY_COMMANDS.has(verb)) return;
  notes.push(note);
  if (notes.length > MOST_SAID) notes.shift();
}

const textOf = () => notes.map(({ asked, went }) => `${asked}\n  ${went}`).join('\n');

export const history = () => ({ lines: notes.length, text: textOf() });

export async function copyHistory() {
  if (typeof navigator === 'undefined' || !('clipboard' in navigator)) usage('No clipboard here. Use export, which gives the text');
  const { text, lines } = history();
  await navigator.clipboard.writeText(text).catch((error: unknown) => usage(`The clipboard refused: ${String(error)}`));
  return { copied: lines };
}

export function clearHistory() {
  const cleared = notes.length;
  notes.length = 0;
  return { cleared };
}
