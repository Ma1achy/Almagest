import { FLOWN } from '../flights/pose';
import { EACH, MADE_MAKER, answersOf, foldedAway, runsOf, trianglesOf, type Run } from '../core';
import { PICTURES } from '../pictures';
import { TRIANGLE, packed } from './pack';
import { formKey, type Answer, type Head, type KeptLine, type Span } from './file';

// source: OURS, the first form is cut to 5 cells of the length of each run
const CELLS = 5, FINER = [10, 25, 60, 150] as const;
const PICTURED = ['row-ours', 'part', 'part-boosters', 'part-tank', 'landed'];
export const KEPT_LINES: readonly string[] = [
  ...PICTURES.filter(([name]) => PICTURED.includes(name)).map(([, line]) => line),
  ...Object.entries(FLOWN).flatMap(([id, { centres }]) => Object.keys(centres).map(body => `craft look id=${id} only=${body}`)),
];
export function formOf(line: string, run: Run): Uint32Array<ArrayBuffer> {
  const wideM = Math.hypot(...run.high.map((x, i) => x - run.low[i]!));
  for (const cells of [CELLS, ...FINER]) {
    const words = trianglesOf(line, run, wideM / cells);
    if (words.length) return words;
    if (foldedAway(line, run, wideM / cells)) return new Uint32Array(TRIANGLE);
  }
  return trianglesOf(line, run, 0);
}

export function writtenForms(): Uint8Array<ArrayBuffer> {
  const parts: ArrayBuffer[] = [], known = new Map<string, number>(), lines: Record<string, KeptLine> = {};
  let long = 0;
  const put = (part: ArrayBuffer): number => {
    const key = new TextDecoder('latin1').decode(part), was = known.get(key);
    if (was !== undefined) return was;
    const at = long;
    known.set(key, at); parts.push(part); long += 8 * Math.ceil(part.byteLength / 8);
    return at;
  };
  for (const line of KEPT_LINES) {
    const { answers, fires } = answersOf(line);
    const span = (a: Answer): Span => [put(answers[a]), answers[a].byteLength], forms: Record<string, Span> = {};
    const spans = { about: span('about'), places: span('places'), turns: span('turns'), stuff: span('stuff'), runs: span('runs'), lamps: span('lamps') };
    for (const run of runsOf(line, EACH)) { const words = formOf(line, run); forms[formKey(run)] = [put(packed(words)), words.length / TRIANGLE]; }
    lines[line] = { fires, answers: spans, forms };
  }
  const head: Head = { maker: MADE_MAKER, lines }, text = new TextEncoder().encode(JSON.stringify(head)), body = 8 + 8 * Math.ceil(text.length / 8);
  const out = new Uint8Array(body + long);
  new Uint32Array(out.buffer, 0, 1)[0] = text.length;
  out.set(text, 8);
  let at = body;
  for (const part of parts) { out.set(new Uint8Array(part), at); at += 8 * Math.ceil(part.byteLength / 8); }
  return out;
}
