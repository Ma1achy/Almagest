import { broken } from '../../../core/result';
import type { Amount, Choice, Handles, Light, NumberHandle, Path, Tint } from './form';

type Holder = Record<string | number, unknown>;
const isHolder = (x: unknown): x is Holder => typeof x === 'object' && x !== null;

function holderOf(body: unknown, at: Path): Holder {
  let here = body;
  for (const key of at.slice(0, -1)) here = isHolder(here) ? here[key] : undefined;
  return isHolder(here) ? here : broken(`a handle points to ${at.join('.')}, which is not in the body`);
}
export const valueAt = (body: unknown, at: Path): unknown => holderOf(body, at)[at.at(-1)!];
export function numberAt(body: unknown, at: Path): number {
  const x = valueAt(body, at);
  return typeof x === 'number' && Number.isFinite(x) ? x : broken(`a handle points to ${at.join('.')}, which is no number`);
}
const amountOf = (body: unknown, handle: Amount): number => numberAt(body, handle.at[0]!);
const changed = (body: unknown, at: Path, value: unknown): void => { holderOf(body, at)[at.at(-1)!] = value; };

function moveAmount(body: unknown, handle: Amount, to: number): void {
  const from = amountOf(body, handle);
  if (from === to) return;
  for (const at of handle.at) {
    const x = numberAt(body, at);
    changed(body, at, at === handle.at[0] ? to : handle.scale === 'factor' ? x * (to / from) : x + (to - from));
  }
}
function tintLight(body: unknown, handle: Light, tint: Tint): void {
  for (const at of handle.at) {
    const colour = tint.map((k, i) => k * numberAt(body, [...at, i])), brightest = Math.max(...colour);
    const down = handle.unit === 'reflectance' && brightest > 1 ? 1 / brightest : 1;
    changed(body, at, colour.map(c => c * down));
  }
}

export const NO_TINT: Tint = [1, 1, 1];
export const isTint = (x: unknown): x is Tint => Array.isArray(x) && x.length === 3 && x.every(Number.isFinite);
export const settingOf = (body: unknown, handle: NumberHandle): number | Tint => handle.scale === 'light' ? NO_TINT : amountOf(body, handle);
const SLACK = 1e-9;
export function inRange(handle: NumberHandle, value: number | Tint): boolean {
  const [least, most] = handle.range, slack = SLACK * Math.max(Math.abs(least), Math.abs(most)), within = (x: number) => x >= least - slack && x <= most + slack;
  return typeof value === 'number' ? handle.scale !== 'light' && within(value) : handle.scale === 'light' && value.every(within);
}

export function moveInto(body: unknown, handles: Handles, numbers: Readonly<Record<string, number | Tint>>, choices: Readonly<Record<string, string>>): void {
  for (const [key, value] of Object.entries(numbers)) {
    const handle = handles.numbers[key]!;
    if (handle.scale === 'light') { if (typeof value !== 'number') tintLight(body, handle, value); }
    else if (typeof value === 'number') moveAmount(body, handle, value);
  }
  for (const [key, value] of Object.entries(choices)) changed(body, handles.choices[key]!.at, value);
}
export const chosen = (body: unknown, choice: Choice): string => String(valueAt(body, choice.at));
