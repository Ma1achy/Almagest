import { heldFile } from '../../../../core/loading/held-file';
import { noteFault } from '../../../../core/workers/spawn';
import { unpacked } from './pack';

// source: node tools/build/wasm.mjs src/makers/built/made/rust, which writes it again with each build of the maker
const FILE = heldFile('first forms', () => new URL('./forms.bin', import.meta.url));
export type Answer = 'about' | 'places' | 'turns' | 'stuff' | 'runs' | 'lamps';
export type Span = readonly [from: number, size: number];
export interface KeptLine { readonly fires: boolean; readonly answers: Readonly<Record<Answer, Span>>; readonly forms: Readonly<Record<string, Span>> }
export interface Head { readonly maker: string; readonly lines: Readonly<Record<string, KeptLine>> }
export const formKey = (run: { shape: number; from: number }) => `${run.shape} ${run.from}`;

interface Opened { readonly head: Head; readonly file: ArrayBuffer; readonly body: number }
let read: Opened | 'none' | undefined;
export function readHead(file: ArrayBuffer): Opened {
  const long = new Uint32Array(file, 0, 1)[0]!;
  return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(file, 8, long))) as Head, file, body: 8 + 8 * Math.ceil(long / 8) };
}
function opened(maker: string): Opened | undefined {
  if (read) return read === 'none' ? undefined : read;
  const bytes = FILE.bytes();
  if (!bytes.ok) {
    if (bytes.error.kind === 'pending') return;
    noteFault('Could not read the first forms. Making them.', bytes.error.message);
    read = 'none';
    return;
  }
  const found = readHead(bytes.value);
  if (found.head.maker !== maker) noteFault('The first forms are of another build of the maker. Making them.', found.head.maker);
  read = found.head.maker === maker ? found : 'none';
  return read === 'none' ? undefined : read;
}

export const keptLine = (maker: string, line: string): KeptLine | undefined => opened(maker)?.head.lines[line];
export function keptAnswer(maker: string, line: string, answer: Answer): ArrayBuffer | undefined {
  const all = opened(maker), span = all?.head.lines[line]?.answers[answer];
  if (all && span) return all.file.slice(all.body + span[0], all.body + span[0] + span[1]);
}
export function keptForm(maker: string, line: string, run: { shape: number; from: number }): Uint32Array<ArrayBuffer> | undefined {
  const all = opened(maker), span = all?.head.lines[line]?.forms[formKey(run)];
  if (all && span) return unpacked(all.file, all.body + span[0], span[1]);
}
